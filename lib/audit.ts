// The meter classifies the match sequence zxcvbn returns by kind and coverage
// instead of running regexes on the raw string, prices random-looking parts
// honestly, and takes extra dictionaries that the worker loads later.
// It only ever describes a password. It never emits guesses, rules or lists.
import { ZxcvbnFactory, type MatchEstimated } from "@zxcvbn-ts/core";
import { dictionary as common, adjacencyGraphs } from "@zxcvbn-ts/language-common";
import * as en from "@zxcvbn-ts/language-en";
import { train, cost as markovCost } from "./markov";
import { detectors as patternDetectors, lists, listLabels, phoneShape, pinyinName, fold, arabicNicknames, arabicFold, type Detector } from "./patterns";

export type Pack = {
  // zxcvbn dictionaries: name -> ranked words
  dictionary?: Record<string, string[]>;
  // Hindi words in English letters, ranked, already folded
  words?: string[];
};

const dictionaries: Record<string, string[]> = { ...common, ...en.dictionary, ...lists };
const labels: Record<string, string> = { ...listLabels };
const hinglish = new Map<string, number>();
const arabic = new Set<string>(arabicNicknames.map(arabicFold));
let listed = new Set<string>();
let known = new Set<string>();
let eff: string[] = [];
let markov = new Uint8Array(0);
let meter: ZxcvbnFactory;
const isKnown = (w: string) => known.has(w);

// Built-in: a whole word hidden behind look-alike swaps ("Tr0ub4dour") when
// zxcvbn's own l33t search misses it. Only runs of 5+ characters that contain
// letters and decode to a known word count, so a stray "a7L" never does.
const LEET: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "3": "e", $: "s", "5": "s", "7": "t" };
const leet: Detector = {
  id: "leet",
  label: "a word with look-alike swaps (like 0 for o)",
  kind: "edited",
  find(pw) {
    const out = [];
    for (const m of pw.matchAll(/[a-zA-Z@4013$57!]{5,}/g)) {
      const t = m[0];
      if (!/[a-z]/i.test(t) || !/[@4013$57!]/.test(t)) continue;
      const plain = t.toLowerCase().replace(/[@4013$57!]/g, (c) => LEET[c]);
      if (known.has(plain)) out.push({ i: m.index!, j: m.index! + t.length - 1, log: 5 });
    }
    return out;
  },
};
const detectors: Detector[] = [leet, ...patternDetectors({ known: isKnown, hinglish, arabic })];

// One zxcvbn matcher runs every detector.
class DetectorMatching {
  match({ password }: { password: string }) {
    const out: object[] = [];
    for (const d of detectors)
      for (const s of d.find(password))
        out.push({
          pattern: "detector",
          i: s.i,
          j: s.j,
          token: password.slice(s.i, s.j + 1),
          detector: d.id,
          kind: d.kind,
          label: d.label,
          detLog: s.log,
          words: s.words ?? 1,
        });
    return out;
  }
}
const detectorMatcher = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Matching: DetectorMatching as any,
  scoring: (m: object) => Math.max(10 ** (m as { detLog: number }).detLog, 1),
  feedback: () => null,
};

function rebuild() {
  meter = new ZxcvbnFactory(
    {
      dictionary: dictionaries,
      graphs: adjacencyGraphs,
      translations: en.translations,
      maxLength: 256,
    },
    { detector: detectorMatcher },
  );
  known = new Set(Object.values(dictionaries).flatMap((v) => v.map((w) => String(w).toLowerCase())));
  // Letter model trained on the meter's own word lists, never on leaked passwords.
  markov = train(
    Object.entries(dictionaries)
      .filter(([k]) => !/passwords/.test(k))
      .flatMap(([, v]) => v.map(String)),
  );
  listed = new Set(
    Object.entries(dictionaries)
      .filter(([k]) => /passwords|love/.test(k))
      .flatMap(([, v]) => v.map(String)),
  );
  for (const n of [...(dictionaries["firstnames-ar"] ?? []), ...(dictionaries["names-in"] ?? [])]) arabic.add(arabicFold(n));
}
rebuild();

// Merge packs loaded later and rebuild the matcher once.
export function addPacks(packs: Pack[]) {
  for (const p of packs) {
    if (p.dictionary) Object.assign(dictionaries, p.dictionary);
    p.words?.forEach((w, k) => {
      const f = fold(w);
      if (f && !hinglish.has(f)) hinglish.set(f, k);
    });
  }
  if (dictionaries["diceware-eff"]) eff = dictionaries["diceware-eff"];
  rebuild();
}
export const effList = (words: string[]) => addPacks([{ dictionary: { "diceware-eff": words } }]);

// ---------- helpers ----------
const cp = (s: string) => Array.from(s).length;
// Characters an attacker must cover, by class. Non-ASCII letters get a block
// size per script, so "contraseña" still gets a figure.
export function charset(s: string) {
  let n = 0;
  if (/[a-z]/.test(s)) n += 26;
  if (/[A-Z]/.test(s)) n += 26;
  if (/[0-9]/.test(s)) n += 10;
  if (/[ -/:-@[-`{-~]/.test(s)) n += 33;
  if (/[\u00c0-\u024f]/.test(s)) n += 64;
  if (/[\u0370-\u03ff\u0400-\u04ff]/.test(s)) n += 64;
  if (/[\u0590-\u06ff]/.test(s)) n += 64;
  if (/[\u0900-\u0dff]/.test(s)) n += 128;
  if (/[\u3040-\u30ff\uac00-\ud7af]/.test(s)) n += 200;
  if (/\p{Script=Han}/u.test(s)) n += 3500;
  if (/[^\x00-\u024f\u0370-\u04ff\u0590-\u06ff\u0900-\u0dff\u3040-\u30ff\uac00-\ud7af\p{Script=Han}]/u.test(s)) n += 100;
  return n || 1;
}
// Cost of a random-looking token under a per-position mask, or the letter
// model for letter runs, whichever is cheaper.
function maskCost(t: string) {
  let s = 0;
  for (const part of t.match(/[a-zA-Z]+|[^a-zA-Z]+/g) ?? []) {
    let m = 0;
    for (const ch of part) m += Math.log10(charset(ch));
    if (/^[a-zA-Z]{3,}$/.test(part)) m = Math.min(m, markovCost(markov, part) + (/[A-Z]/.test(part) ? 0.5 : 0));
    s += m;
  }
  return s;
}
const wordlike = (t: string) => /^[a-zA-Z]{4,}$/.test(t) && markovCost(markov, t) <= 1.35 * t.length;
const lf = (n: number) => {
  let s = 0;
  for (let k = 2; k <= n; k++) s += Math.log10(k);
  return s;
};
const addLog = (a: number, b: number) => Math.max(a, b) + Math.log10(1 + 10 ** -Math.abs(a - b));

type Kind = "word" | "edited" | "number" | "pattern" | "sep" | "random";
type M = MatchEstimated & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
function kindOf(m: M): Kind {
  const t: string = m.token;
  switch (m.pattern) {
    case "dictionary":
      if (/^\d+$/.test(t)) return "number";
      if (!/\p{L}{2}/u.test(t)) return "number";
      if (m.l33t || m.reversed) return cp(t) >= 4 ? "edited" : "random";
      // a short stray word inside random text is not evidence of a word
      if (cp(t) < 3 && m.dictionaryName !== "passwords-common") return "random";
      return "word";
    case "detector":
      return m.kind;
    case "separator":
      return "sep";
    case "regex":
    case "date":
      return "number";
    case "spatial":
    case "repeat":
    case "sequence":
    case "wordSequence":
      return /^[\d\W_]+$/.test(t) ? "number" : "pattern";
    case "bruteforce":
      if (cp(t) <= 6 && /^[^\p{L}]+$/u.test(t)) return "number";
      if (known.has(t.trim().toLowerCase()) && cp(t.trim()) >= 3) return "word";
      if (wordlike(t)) return "word";
      return "random";
  }
  return "random";
}
const LANG: Record<string, string> = {
  "es-es": "Spanish", ar: "Arabic (in Latin letters)", zh: "Chinese (in pinyin)", fr: "French", "pt-br": "Portuguese",
  de: "German", ru: "Russian", ja: "Japanese (in Latin letters)", id: "Indonesian", tr: "Turkish", it: "Italian",
  pl: "Polish", "nl-be": "Dutch", cs: "Czech", "da-dk": "Danish", fi: "Finnish", hr: "Croatian", ro: "Romanian",
  ko: "Korean", th: "Thai", en: "English",
};
function label(m: M): string {
  const k = kindOf(m);
  if (k === "random") return "characters that don't follow a pattern";
  if (m.pattern === "bruteforce" && k === "word")
    return known.has(m.token.trim().toLowerCase()) ? "a word from a word list" : "letters that read like a name or word";
  if (m.pattern === "dictionary" && k === "number") return /^\d+$/.test(m.token) ? "a common number" : "a short ending";
  if (m.pattern === "dictionary") {
    if (m.reversed) return "a word spelled backwards";
    if (m.l33t) return "a word with look-alike swaps (like 0 for o)";
    const d: string = m.dictionaryName;
    if (labels[d]) return labels[d];
    if (/^passwords/.test(d)) return "a commonly used password";
    if (d.startsWith("diceware")) return "a word from a passphrase list";
    const lang = d.match(/-([a-z]{2}(?:-[a-z]{2})?)$/)?.[1];
    if (/names/i.test(d)) return lang && lang !== "en" && LANG[lang] ? "a name (" + LANG[lang].replace(/ \(.*/, "") + ")" : "a name";
    if (lang && LANG[lang]) {
      // A Hindi word that also turns up in English subtitles is named as Hindi.
      const r = hinglish.get(fold(m.token));
      if (lang === "en" && r !== undefined && r < 3000 && m.rank > 2000) return "a Hindi word written in English letters";
      return (/^[AEIOU]/.test(LANG[lang]) ? "an " : "a ") + LANG[lang] + " word";
    }
    return "a dictionary word";
  }
  if (m.pattern === "detector") return m.label;
  if (m.pattern === "separator") return m.token === " " ? "a space" : m.token === "-" ? "a dash" : "a separator (" + m.token + ")";
  if (m.pattern === "spatial") return "a keyboard pattern";
  if (m.pattern === "repeat") return "a repeat";
  if (m.pattern === "sequence") return "a run like abc or 123";
  if (m.pattern === "wordSequence") return "words in order (like one two three)";
  if (m.pattern === "regex") return "a year";
  if (m.pattern === "date") return "a date";
  return "characters that don't follow a pattern";
}
// Whole-input shape, used only to name what a common password looks like.
function shape(s: string) {
  if (/^(.{1,4}?)\1+$/.test(s)) return "repeat";
  const c = Array.from(s, (ch) => ch.codePointAt(0)!);
  let run = 0;
  for (let k = 1; k < c.length; k++) if (Math.abs(c[k] - c[k - 1]) === 1) run++;
  if (c.length > 3 && run >= 0.8 * (c.length - 1)) return "sequence";
  const g = (adjacencyGraphs as Record<string, Record<string, (string | null)[]>>).qwerty;
  let adj = 0;
  for (let k = 1; k < s.length; k++) if (g[s[k - 1]]?.some((n) => n?.includes(s[k]))) adj++;
  if (s.length > 3 && adj >= 0.7 * (s.length - 1)) return "keyboard";
  return "";
}
// The two xkcd 936 examples, in the spellings people copy.
const FAMILIAR = new Map([
  ["correct horse battery staple", 3],
  ["correcthorsebatterystaple", 3],
  ["correcthorsebattery", 3],
  ["tr0ub4dor&3", 1],
  ["tr0ub4dour&3", 1],
]);

// ---------- audit ----------
export function audit(input: string) {
  // NFC so a composed and a decomposed "ñ" score the same; lengths are code points.
  const value = input.normalize("NFC");
  const length = cp(value);
  const lower = value.toLowerCase();
  const size = charset(value);
  const bits = length * Math.log2(size);
  const basic = { length, listed: listed.has(lower), size, bits };
  if (value.length > 256)
    return {
      ...basic,
      step: -1,
      kind: "unrated",
      pattern: "",
      grade: "Unrated",
      log: null as number | null,
      zlog: null as number | null,
      why: "This is longer than the local model checks. The breach check still uses all of it.",
    };
  const { sequence, guessesLog10: zlog } = meter.check(value);
  const seq = sequence as M[];
  const kinds = seq.map(kindOf);

  // Honest estimate: zxcvbn's segmentation, but random parts cost what a mask
  // or letter-model attack pays instead of a flat 10 per character.
  // In mostly random text a stray short word ("mot", "Boy") is luck, not a
  // word someone chose, so it costs what a mask attack pays for it.
  let randomShare = 0;
  seq.forEach((m, k) => kinds[k] === "random" && (randomShare += cp(m.token)));
  const noisy = randomShare >= 0.4 * length;
  let prod = 0;
  seq.forEach((m, k) => {
    const odd = !/^(\P{Lu}*|\p{Lu}\P{Lu}*|[\p{Lu}\P{L}]*)$/u.test(m.token);
    const stray =
      kinds[k] === "random" ||
      (noisy && (m.pattern === "dictionary" || m.pattern === "detector") && !/^passwords/.test(m.dictionaryName ?? "") && (cp(m.token) <= 5 || m.l33t || odd));
    prod += m.pattern === "bruteforce" ? maskCost(m.token) : stray ? Math.max(m.guessesLog10, maskCost(m.token)) : m.guessesLog10;
  });
  const n = seq.length;
  let log: number = addLog(lf(n) + prod, n > 1 ? 4 * (n - 1) : 0);
  log = Math.min(Math.max(log, zlog), bits * Math.log10(2));

  const digits = value.replace(/[\s().+-]/g, "");
  const numberish = /^\d+$/.test(digits) && /^[\d\s().+-]+$/.test(value);
  const mobile = numberish ? phoneShape(digits) : undefined;
  const parts = mobile ? ["a number shaped like a mobile number"] : seq.map(label).filter((l, k, a) => l !== a[k - 1]);
  // Pinyin names are named, never priced: many English words split into pinyin.
  for (const run of value.match(/[a-zA-Z]{5,}/g) ?? [])
    if (pinyinName(run, isKnown)) parts.push("letters that read like a Chinese name in pinyin");
  let pattern = parts.length ? "Pattern: " + [...new Set(parts)].join(", then ") + "." : "";

  const cover: Record<Kind, number> = { word: 0, edited: 0, number: 0, pattern: 0, sep: 0, random: 0 };
  seq.forEach((m, k) => (cover[kinds[k]] += cp(m.token)));
  const meaningful = length - cover.random;
  const core = seq.map((m, k) => ({ m, k: kinds[k] })).filter((x) => x.k !== "number" && x.k !== "sep");
  const words = core.filter((x) => x.k === "word" || x.k === "edited");

  let step = -1,
    kind = "none",
    why = "I don't see a cheap pattern in it.";
  const whole = n === 1 ? seq[0] : null;
  const isListed = whole?.pattern === "dictionary" && /^passwords/.test(whole.dictionaryName);

  if (FAMILIAR.has(lower)) {
    step = FAMILIAR.get(lower)!;
    kind = "familiar";
    why = "This is a famous example from a comic. Every list has it.";
  } else if (whole && whole.pattern === "dictionary" && !whole.l33t && !whole.reversed && (value === lower || isListed)) {
    step = 0;
    kind = "list";
    const sh = shape(lower);
    why = isListed
      ? "The whole thing is a commonly used password" +
        (sh === "keyboard" ? ", a keyboard pattern" : sh === "repeat" ? ", a repeat" : sh === "sequence" ? ", a run of characters" : "") +
        "."
      : "The whole thing is " + label(whole) + ".";
  } else if (whole && whole.pattern === "detector" && whole.kind === "word" && whole.words > 1) {
    step = 3;
    kind = "phrase";
    why = "A run of " + label(whole).replace(/^an? /, "") + ". How you chose them matters.";
  } else if (whole && whole.pattern === "detector" && whole.kind === "word" && value === lower) {
    step = 0;
    kind = "list";
    why = "The whole thing is " + label(whole) + ".";
  } else if (
    cover.random <= 2 &&
    words.length >= 1 &&
    words.length === core.length &&
    cover.edited + cover.word >= 0.5 * length &&
    words.length <= 2
  ) {
    if (cover.number === 0 && words.length === 1) {
      step = 1;
      kind = "rules";
      why =
        words[0].k === "edited"
          ? words[0].m.reversed
            ? "A familiar word spelled backwards. Guessing tools try that."
            : "A familiar word with letters swapped for look-alike symbols. Guessing tools undo those swaps."
          : "A familiar word with a capital letter or another small change. Guessing tools try those.";
    } else if (cover.number === 0) {
      step = 3;
      kind = "phrase";
      why = "Two words joined together. How you chose them matters.";
    } else {
      step = 2;
      kind = "word+digits";
      why = "A " + (words.length > 1 ? "pair of words" : "word or name") + " with digits or symbols added. The ending adds less than it looks.";
    }
  } else if (cover.random <= 2 && words.length >= 2 && words.length === core.length) {
    step = 3;
    kind = "phrase";
    why = "A run of words. How you chose them matters.";
  } else if (cover.random <= 1 && words.length === 0 && meaningful >= 0.8 * length) {
    step = 4;
    kind = "pattern";
    why = numberish
      ? "Only numbers" + (pattern.includes("date") ? ", shaped like a date" : "") + ". Number shapes are tried early."
      : "It follows a pattern a computer spots quickly, like a keyboard row, a repeat or a date.";
  } else if (cover.random <= 2 && words.length >= 1 && meaningful >= 0.8 * length) {
    step = 2;
    kind = "word+pattern";
    why = "A word joined to a common pattern. Guessing tools combine those early.";
  }
  if (numberish && digits.length <= 12 && kind !== "list") {
    step = 4;
    kind = "digits";
    why = mobile
      ? "Only numbers, shaped like a mobile number. Anyone who knows the number can try it, and number shapes are tried early."
      : "Only numbers, so there are just 10 choices per character. Every number this long can be tried.";
  }
  if (step === -1 && log < 14) {
    step = 4;
    kind = "short";
    why = "There's no word or pattern, but it's short enough to try every combination.";
  }
  if (step === 3 && kind === "phrase" && log >= 14) {
    step = -1;
    kind = "passphrase";
    why = "Several unrelated words. That holds up well if a generator picked them, not you.";
  }
  if (kind === "none" || kind === "short") pattern = "Pattern: characters that don't follow a pattern.";
  if (kind === "digits" && !mobile) pattern = "Pattern: only digits" + (/5201314|1314|520/.test(digits) ? ", including a number that stands for \"I love you\"" : "") + ".";
  if (kind === "familiar") pattern = "Pattern: a famous example password.";
  if (kind === "passphrase" || kind === "phrase") {
    const seps = new Set(seq.filter((m) => m.pattern === "separator").map((m) => m.token));
    const hinted = parts.filter((p) => /Hindi|pinyin|Spanish|Arabic/.test(p));
    pattern =
      "Pattern: " +
      Math.max(words.reduce((a, x) => a + (x.m.words ?? 1), 0), 2) +
      " words" +
      (seps.size ? " separated by " + (seps.has(" ") ? "spaces" : seps.has("-") ? "dashes" : "a separator") : " joined together") +
      (hinted.length ? ", including " + [...new Set(hinted)].join(" and ") : "") +
      ".";
  }
  // Spaced or dashed phrases: score each word on its own, so a space cannot
  // turn into "random characters". An all-EFF phrase gets the generator's entropy.
  // Split on spaces when there are any, so hyphenated words like "t-shirt" stay whole.
  const sp = (/\s/.test(value) ? value.split(/\s+/) : value.split(/[\-._]+/)).filter(Boolean);
  if (sp.length >= 2 && sp.every((w) => /^\p{L}[\p{L}-]*\p{L}$/u.test(w)) && !FAMILIAR.has(lower)) {
    // Each word priced the same honest way as a whole password, so random
    // chunks around a dash or underscore don't count as cheap words.
    let pl = sp.reduce((a, w) => a + (audit(w).log ?? 0), 0) + lf(sp.length);
    if (eff.length && sp.every((w) => eff.includes(w.toLowerCase()))) pl = sp.length * Math.log10(eff.length);
    log = Math.min(log, pl);
    step = log >= 14 ? -1 : 3;
    kind = log >= 14 ? "passphrase" : "phrase";
    why = log >= 14 ? "Several unrelated words. That holds up well if a generator picked them, not you." : "A run of words. How you chose them matters.";
    pattern = "Pattern: " + sp.length + " words separated by " + (/ /.test(value) ? "spaces" : /-/.test(value) ? "dashes" : "a separator") + ".";
  }
  // A recognised shape only counts when it is also cheap to guess.
  if (log >= 14 && step >= 2 && kind !== "familiar" && kind !== "digits") {
    step = -1;
    kind = kind === "phrase" ? "passphrase" : "none";
    if (kind === "none") why = "I see some familiar pieces, but not enough to make it cheap to guess.";
  }
  const weak = [0, 1, 2].includes(step) || kind === "familiar" || kind === "digits" || log < 10;
  const grade = weak ? "Weak" : log < 14 || step >= 0 ? "Predictable" : "Strong";
  return { ...basic, step, kind, why, pattern, log: log as number | null, zlog: zlog as number | null, grade };
}
export type Result = ReturnType<typeof audit>;
