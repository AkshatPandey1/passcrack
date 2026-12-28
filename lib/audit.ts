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
  // Common phrases with spaces stripped ("isthequestion"), unranked
  phrases?: string[];
  // Famous lines, lowercased, letters only
  quotes?: string[];
  // Proverbial phrases and hand-picked sayings, as written
  proverbs?: string[];
  sayings?: string[];
  // Emoji, most used first
  emoji?: string[];
};

// Hook for a word-sequence language model. Another module can set
// phraseModel.log10 to price a run of lowercase words in log10 guesses, or
// return null when it has no opinion. Unset, nothing changes.
export const phraseModel: { log10?: (words: string[]) => number | null } = {};

const dictionaries: Record<string, string[]> = { ...common, ...en.dictionary, ...lists };
const labels: Record<string, string> = { ...listLabels };
const hinglish = new Map<string, number>();
const arabic = new Set<string>(arabicNicknames.map(arabicFold));
let listed = new Set<string>();
let known = new Set<string>();
let eff = new Set<string>();
const phrases = new Set<string>();
let phraseList: string[] = [];
const quotes = new Set<string>();
const proverbs = new Set<string>();
const sayings = new Set<string>();
// English words for splitting run-together text, with their frequency rank
let breakRank = new Map<string, number>();
const emojiRank = new Map<string, number>();
const wordMemo = new Map<string, number>();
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
  wordMemo.clear();
  // Ranked by English subtitle frequency (zxcvbn's commonWords-en), then the
  // English Wikipedia list and the EFF words. Words of one or two letters only
  // count when they are among the 300 most common, so random pairs of letters
  // don't split into "words".
  // "a" and "i" are missing from the lists; rank 10 for both is my estimate.
  breakRank = new Map([
    ["a", 10],
    ["i", 10],
  ]);
  let r = 0;
  for (const list of [dictionaries["commonWords-en"], dictionaries["wikipedia-en"], dictionaries["diceware-eff"]])
    for (const w of list ?? []) {
      r++;
      const t = String(w).toLowerCase();
      if (!/^[a-z]+$/.test(t) || breakRank.has(t)) continue;
      if (t.length <= 2 && r > 300 && t !== "a" && t !== "i") continue;
      breakRank.set(t, r);
    }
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
    p.phrases?.forEach((w) => phrases.add(w));
    p.quotes?.forEach((w) => quotes.add(w));
    p.proverbs?.forEach((w) => proverbs.add(key(w)));
    p.sayings?.forEach((w) => sayings.add(key(w)));
    p.emoji?.forEach((e, k) => {
      const b = emojiBase(e);
      if (!emojiRank.has(b)) emojiRank.set(b, k + 1);
    });
  }
  phraseList = [...phrases].sort();
  if (dictionaries["diceware-eff"]) eff = new Set(dictionaries["diceware-eff"].map((w) => String(w).toLowerCase()));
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
// Emoji are priced per grapheme by how often people use them, not per code
// point. Rank is the guess estimate, as zxcvbn does for dictionary tokens
// (Wheeler, USENIX Security 2016,
// https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/wheeler).
// The keyspace is a bad predictor of how guessable user-chosen emoji are
// (Golla, Detering and Durmuth, "EmojiAuth", NDSS USEC 2017, a 20-emoji grid
// and 4-emoji codes,
// https://www.ndss-symposium.org/wp-content/uploads/2017/09/usec2017_01_2_Golla_paper.pdf).
// Ranking them by how often they appear in tweets is my own assumption, and
// emoji newer than 2015 count as rare.
// The order comes from the Emoji Sentiment Ranking 1.0 data file, 969 emoji counted in
// tweets (Kralj Novak et al., PLOS ONE 2015, https://doi.org/10.1371/journal.pone.0144296,
// data CC BY-SA 4.0 at https://www.clarin.si/repository/xmlui/handle/11356/1048).
// An emoji missing from it is rarer than all of them, so it costs at least the
// list size; 969 is that file's length and is used until it loads.
// Skin tones add the five Fitzpatrick modifiers or none (Unicode TR51,
// https://www.unicode.org/reports/tr51/#Diversity).
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const TONE = /[\u{1F3FB}-\u{1F3FF}]/u;
function emojiBase(g: string) {
  return g.replace(/[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, "");
}
function emojiCost(g: string) {
  const r = emojiRank.get(emojiBase(g)) ?? Math.max(emojiRank.size, 969) + 1;
  return Math.log10(r + 1) + (TONE.test(g) ? Math.log10(6) : 0);
}
const isEmojiOnly = (s: string) => {
  const gs = Array.from(graphemes.segment(s), (x) => x.segment);
  return gs.length > 0 && gs.every((g) => EMOJI.test(g));
};
// Cost of a random-looking token under a per-position mask, or the letter
// model for letter runs, whichever is cheaper.
function maskCost(t: string) {
  let s = 0;
  for (const part of t.match(/[a-zA-Z]+|[^a-zA-Z]+/g) ?? []) {
    let m = 0;
    if (EMOJI.test(part))
      for (const { segment: g } of graphemes.segment(part)) m += EMOJI.test(g) ? emojiCost(g) : Array.from(g).reduce((a, ch) => a + Math.log10(charset(ch)), 0);
    else for (const ch of part) m += Math.log10(charset(ch));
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
const FAMOUS = new Set(["correcthorsebatterystaple", "correcthorsebattery"]);

// ---------- phrases ----------
// Rule costs for a phrase. Each change below is a single rule in hashcat's
// rule language: c capitalizes the first letter, u uppercases all, E title-cases
// every word, $X appends and ^X prepends a character, @X purges a character,
// sXY swaps one character for another
// (hashcat wiki, rule-based attack, https://hashcat.net/wiki/doku.php?id=rule_based_attack),
// and u, T0, the digit appends and the so0, si1, se3 swaps are in its stock
// best66.rule (https://github.com/hashcat/hashcat/blob/master/rules/best66.rule).
// Kuo, Romanosky and Cranor (SOUPS 2006,
// https://cups.cs.cmu.edu/soups/2006/proceedings/p67_kuo.pdf) found that the
// changes people made to mnemonic passwords were "simple permutations that
// already appear in John the Ripper's permutation rules".
// zxcvbn charges a factor of 2 for an obvious capital (first letter or all
// caps), and I use the same factor for title case and for each rule
// (Wheeler, USENIX Security 2016, https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/wheeler).
const RULE = Math.log10(2);
function caseRule(ws: string[]) {
  const low = ws.map((w) => w.toLowerCase());
  if (ws.every((w, k) => w === low[k])) return { words: low, cost: 0 };
  const title = (w: string) => w === w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const upper = ws.every((w) => w === w.toUpperCase());
  if (upper || ws.every(title) || (title(ws[0]) && ws.slice(1).every((w, k) => w === low[k + 1]))) return { words: low, cost: RULE };
  // Any other mix: each word keeps its case and pays for it on its own.
  return { words: ws, cost: 0 };
}
// Capitals anywhere, for the floor that keeps a capital from ever making a
// password cheaper: one rule for an obvious pattern (first letter, last
// letter, all caps or title case), otherwise zxcvbn's count of the ways to
// place that many capitals, half of sum over i <= min(U, L) of C(U + L, i)
// (Wheeler 2016, equation 2), per run of letters.
function capCost(s: string) {
  const runs = (s.match(/\p{L}+/gu) ?? []).flatMap((r) => r.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u));
  const up = (w: string) => w !== w.toLowerCase();
  if (!runs.some(up)) return 0;
  const obvious = (w: string) =>
    !up(w) || w === w.toUpperCase() || w === w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() || w === w.slice(0, -1).toLowerCase() + w.slice(-1).toUpperCase();
  if (runs.every(obvious)) return RULE;
  let c = 0;
  for (const w of runs) {
    if (obvious(w)) {
      if (up(w)) c += RULE;
      continue;
    }
    const U = Array.from(w).filter((ch) => ch !== ch.toLowerCase()).length,
      n = cp(w);
    let sum = 0,
      comb = 1;
    for (let i = 1; i <= Math.min(U, n - U); i++) sum += comb = (comb * (n - i + 1)) / i;
    c += Math.log10(Math.max(sum / 2, 2));
  }
  return c;
}
// A number. A year from 1950 to 2050 is one of 101, the range of hashcat's
// stock year rules (rules/T0XlC-insert_00-99_1950-2050_toprules_0_F.rule,
// https://github.com/hashcat/hashcat/tree/master/rules). Other digits cost 10
// each, a ?d mask.
// zxcvbn's own price wins when lower, so "123" is a sequence, not 10^3.
const numberCost = (d: string) => Math.min(/^(19[5-9]\d|20[0-4]\d|2050)$/.test(d) ? Math.log10(101) : d.length, d.length > 1 ? meter.check(d).guessesLog10 : 1);
// Each symbol costs 33, the printable ASCII symbols the 2012 zxcvbn counted
// (Wheeler 2016).
const SYMBOL = Math.log10(33);
// One spelling for every list: lowercase, accents and Arabic vowel marks
// dropped, the Arabic alef forms, taa marbuta and alef maqsura folded, and
// anything that isn't a letter removed.
function key(s: string) {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}]/gu, "");
}
// One word, priced like a whole password. A short word that is in a word list
// keeps zxcvbn's rank price here: the mask price for short words is meant for
// stray letters inside random text, not for a word standing between spaces.
// A word on the EFF list costs at most what the generator pays for it, log10
// of the list size: that is a ceiling, never a floor, so a common word stays
// cheap (EFF, https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases).
// A Hindi word in English letters costs at most its rank in the Hindi list.
function wordCost(w: string) {
  let c = wordMemo.get(w);
  if (c === undefined) {
    const r = audit(w);
    const low = w.toLowerCase();
    c = r.log ?? 0;
    if (known.has(low) && r.zlog !== null) c = Math.min(c, r.zlog);
    if (eff.has(low)) c = Math.min(c, Math.log10(eff.size));
    const h = hinglish.get(fold(low));
    if (h !== undefined) c = Math.min(c, Math.log10(h + 2) + capCost(w));
    // A word is a part of the phrase, so it gets zxcvbn's floor for a part of
    // a longer password: 10 guesses for one character, 50 for more
    // (MIN_SUBMATCH_GUESSES_*, https://github.com/dropbox/zxcvbn/blob/master/src/scoring.coffee).
    c = Math.max(c, Math.log10(cp(w) === 1 ? 10 : 50));
    wordMemo.set(w, c);
  }
  return c;
}
const isWord = (w: string) => {
  const t = w.toLowerCase();
  return breakRank.has(t) || (cp(t) >= 3 && known.has(t)) || hinglish.has(fold(t)) || (/[^\x00-\x7f]/.test(t) && known.has(t));
};
// Run-together words ("keepcalmandcarryon"): the split with the lowest total
// rank price over English words, by dynamic programming over the letters, as
// in Norvig's word segmentation (Beautiful Data, O'Reilly 2009, ch. 14,
// https://norvig.com/ngrams/). Only used when the whole run splits into
// words; the split is then priced like any other run of words.
export function wordBreak(t: string): string[] | null {
  const n = t.length;
  if (n < 6 || n > 64) return null;
  const best: { c: number; from: number }[] = [{ c: 0, from: -1 }];
  for (let i = 1; i <= n; i++) {
    best[i] = { c: Infinity, from: -1 };
    for (let j = Math.max(0, i - 20); j < i; j++) {
      const r = best[j].c < Infinity ? breakRank.get(t.slice(j, i)) : undefined;
      // one extra point per word so fewer, longer words win ties
      if (r !== undefined && best[j].c + Math.log10(r + 1) + 1 < best[i].c) best[i] = { c: best[j].c + Math.log10(r + 1) + 1, from: j };
    }
  }
  if (best[n].c === Infinity) return null;
  const out: string[] = [];
  for (let i = n; i > 0; i = best[i].from) out.unshift(t.slice(best[i].from, i));
  return out.length >= 2 ? out : null;
}
// True when some list phrase starts with these two words, so the pair is an
// order people write in.
function attested(a: string, b: string) {
  const k = key(a + b);
  let lo = 0,
    hi = phraseList.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (phraseList[mid] < k) lo = mid + 1;
    else hi = mid;
  }
  return lo < phraseList.length && phraseList[lo].startsWith(k);
}
// The cheapest way to build a run of words, left to right. Each step adds one
// piece:
// - a single word (wordCost);
// - two or three words that form a common phrase, priced as one pick from the
//   phrase list. Grammar and common phrasing shrink the space of long
//   passphrases (Rao, Jha and Kini, CODASPY 2013,
//   https://www.cs.cmu.edu/~agrao/paper/Effect_of_Grammar_on_Security_of_Long_Passwords.pdf),
//   and Kuo et al. (SOUPS 2006) found 65% of the phrases people based
//   mnemonic passwords on with a web search. The list is the CMU meter's
//   Wikipedia phrases (Ur et al., CHI 2017, https://github.com/cupslab/password_meter);
// - a run of words that is a famous line, a proverbial phrase or a saying,
//   priced as one pick from its list (see the lists in scripts/dicts.mjs),
//   or one of the famous example passwords (FAMILIAR), one pick of five;
// - a copy of an earlier block of words, priced once. Combinator and PRINCE
//   attacks chain words from one list, so the same word can come back
//   (https://hashcat.net/wiki/doku.php?id=combinator_attack,
//   https://github.com/hashcat/princeprocessor), hashcat has rules to
//   duplicate a word (d, pN), and zxcvbn prices a repeat as base times count.
//   The copy's cost, log10(2 x start x length choices), is my own estimate.
// Ordering adds log10(k!), zxcvbn's term for a guesser who knows how many
// pieces there are but not their order (Wheeler 2016). A heuristic of mine on
// top: words that follow each other in a list phrase are in an order people
// write, so they count as one segment, and k is the number of segments when
// that is fewer than the pieces. Rao, Jha and Kini (2013) price a grammatical
// passphrase as a plain product along the sentence, with no order term.
function runCost(ws: string[]) {
  const n = ws.length;
  const best = [{ log: 0, pieces: 0, phrases: 0, repeats: 0, top: 0 }];
  const keys = ws.map(key);
  const lists: [Set<string>, number][] = [
    [phrases, Math.log10(Math.max(phrases.size, 1))],
    [quotes, Math.log10(Math.max(quotes.size, 1))],
    [proverbs, Math.log10(Math.max(proverbs.size, 1))],
    [sayings, Math.log10(Math.max(sayings.size, 1))],
    [FAMOUS, Math.log10(FAMILIAR.size)],
  ];
  for (let i = 1; i <= n; i++) {
    const p = best[i - 1];
    const wc = wordCost(ws[i - 1]);
    let b = { log: p.log + wc, pieces: p.pieces + 1, phrases: p.phrases, repeats: p.repeats, top: Math.max(p.top, wc) };
    for (let L = 2; L <= Math.min(i, 16); L++) {
      const span = keys.slice(i - L, i).join("");
      for (const [set, c] of lists)
        if ((set !== phrases || L <= 3) && set.has(span)) {
          const q = best[i - L];
          if (q.log + c < b.log) b = { log: q.log + c, pieces: q.pieces + 1, phrases: q.phrases + 1, repeats: q.repeats, top: Math.max(q.top, c) };
        }
    }
    for (let L = 1; 2 * L <= i; L++) {
      const block = keys.slice(i - L, i).join(" ");
      for (let j = 0; j + L <= i - L; j++)
        if (keys.slice(j, j + L).join(" ") === block) {
          const q = best[i - L];
          const c = q.log + Math.log10(2 * (i - 2 * L + 1) * L);
          if (c < b.log) b = { log: c, pieces: q.pieces + 1, phrases: q.phrases, repeats: q.repeats + 1, top: Math.max(q.top, c - q.log) };
          break;
        }
    }
    best.push(b);
  }
  const r = best[n];
  let segments = 1;
  for (let i = 1; i < n; i++) if (!attested(ws[i - 1], ws[i])) segments++;
  const k = Math.min(r.pieces, segments);
  return { log: Math.max(r.log + lf(k), Math.min(tuples(r.log, k), k * r.top)), phrases: r.phrases, repeats: r.repeats };
}
// Tuple count, my own derivation: a guesser who tries k-piece runs in order
// of the product of the piece ranks has to get through every run whose
// product is at most the target's, P. Counting those as the volume of
// {x1..xk >= 1 : x1 * ... * xk <= P} gives the integral below, about
// P (ln P)^(k-1) / (k-1)!. It is capped at R^k, R the largest piece rank: a
// guesser who tries every run of pieces from the top R needs no more, so the
// count never assumes words rarer than the ones typed.
function tuples(sum: number, k: number) {
  const L = sum * Math.LN10;
  if (k <= 1 || L <= 0) return sum;
  // log of s^(k-1) e^s / (k-1)!, integrated by Simpson's rule in log space
  const lg = (x: number) => (x <= 0 ? -Infinity : (k - 1) * Math.log(x) + x - lf(k - 1) * Math.LN10);
  const n = 200,
    h = L / n;
  let top = -Infinity;
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const y = lg(i * h);
    ys.push(y);
    if (y > top) top = y;
  }
  let acc = 0;
  ys.forEach((y, i) => (acc += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp(y - top)));
  return (top + Math.log((acc * h) / 3)) / Math.LN10;
}
// Separators between words. The ASCII punctuation people put between words
// counts, so "today, is a good day." reads as words; at either end it is
// priced as a symbol.
const SEP = /^[\s,;:!?"'.\-_/()\u2018\u2019\u201C\u201D]$/u;
// Swaps undone per word, and the one hashcat rule each needs (sXY).
const SWAP: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "3": "e", $: "s", "5": "s", "7": "t", "|": "l" };
type Read = { words: string[]; extra: number; swaps: Set<string>; known: number; letters: number; knownLetters: number; inserts: number; singles: number; strays: number };
// Reads a password as words with things around and between them: numbers,
// years, symbols, emoji and stray characters, each priced on its own. Words
// can be run together, in CamelCase or use look-alike swaps.
export function readPhrase(value: string): Read {
  const gs = Array.from(graphemes.segment(value.replace(/(\p{L})['\u2019](\p{L})/gu, "$1$2")), (x) => x.segment);
  const chunks: { t: string; sep: boolean; emoji: boolean }[] = [];
  for (const g of gs) {
    const sep = SEP.test(g),
      emoji = !sep && EMOJI.test(g);
    const last = chunks[chunks.length - 1];
    if (last && !emoji && !last.emoji && last.sep === sep) last.t += g;
    else chunks.push({ t: g, sep, emoji });
  }
  const out: Read = { words: [], extra: 0, swaps: new Set(), known: 0, letters: 0, knownLetters: 0, inserts: 0, singles: 0, strays: 0 };
  const items: ({ w: string } | { c: number })[] = [];
  const addWord = (w: string) => {
    // CamelCase first, then run-together letters, then the word as it is
    const parts = w.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u);
    for (const part of parts) {
      const split = wordBreak(part.toLowerCase());
      let at = 0;
      for (const s of split ?? [part.toLowerCase()]) {
        const typed = part.slice(at, at + s.length);
        at += s.length;
        items.push({ w: typed });
        out.letters += cp(typed);
        if (cp(typed) === 1) out.singles++;
        else if (split || isWord(typed)) {
          out.known++;
          out.knownLetters += cp(typed);
        }
      }
    }
  };
  chunks.forEach((ch, k) => {
    const t = ch.t;
    if (ch.emoji) return items.push({ c: emojiCost(t) });
    if (ch.sep) {
      // free between words; at the ends, symbols cost what symbols cost, and
      // the closing half of a matching pair ("...", (...)) comes free
      const edge = k === 0 || k === chunks.length - 1;
      const open = chunks[0].sep ? chunks[0].t.trim() : "";
      const pair = k > 0 && k === chunks.length - 1 && open && t.trim() === ({ "(": ")", "\u201C": "\u201D", "\u2018": "\u2019" }[open] ?? open);
      return edge && !pair && items.push({ c: Array.from(t.replace(/\s/g, "")).length * SYMBOL });
    }
    // a famous example password as one token: one pick of five
    if (FAMILIAR.has(t.toLowerCase())) {
      out.known++;
      out.knownLetters += cp(t);
      out.letters += cp(t);
      return items.push({ c: Math.log10(FAMILIAR.size) });
    }
    if (/^\d+$/.test(t)) return items.push({ c: numberCost(t) });
    if (!/\p{L}/u.test(t)) return items.push({ c: cp(t) * SYMBOL });
    if (/^[\p{L}\p{M}]+$/u.test(t)) return addWord(t);
    // a word with a number or symbols stuck to either end ("staple1")
    const m = t.match(/^([^\p{L}]*)([\p{L}\p{M}]+)([^\p{L}]*)$/u);
    const affix = () => {
      for (const a of [m![1], m![3]])
        if (a) {
          const c = Array.from(a.matchAll(/\d+|\D/g), (x) => (/\d/.test(x[0]) ? numberCost(x[0]) : SYMBOL)).reduce((x, y) => x + y, 0);
          // zxcvbn's price for the whole ending when lower ("1!", "123!")
          items.push({ c: Math.min(c, meter.check(a).guessesLog10) });
        }
      return addWord(m![2]);
    };
    const wordish = (w: string) => isWord(w) || !!wordBreak(w.toLowerCase());
    if (m && wordish(m[2])) return affix();
    // look-alike swaps: undone when the result is a word
    const plain = Array.from(t, (c) => SWAP[c] ?? c).join("");
    if (/^\p{L}+$/u.test(plain) && wordish(plain)) {
      for (const c of t) if (SWAP[c]) out.swaps.add(c);
      return addWord(plain);
    }
    if (m) return affix();
    // anything else is priced as a stray token
    out.letters += cp(t);
    out.strays++;
    items.push({ c: t === value ? maskCost(t) : (audit(t).log ?? 0) });
  });
  const firstW = items.findIndex((x) => "w" in x),
    lastW = items.length - 1 - [...items].reverse().findIndex((x) => "w" in x);
  items.forEach((x, k) => {
    if ("w" in x) return out.words.push(x.w);
    out.inserts++;
    // Something between words also has to be placed: one of the gaps, my estimate.
    out.extra += x.c + (k > firstW && k < lastW ? Math.log10(Math.max(out.words.length, 1) + 1) : 0);
  });
  out.extra += out.swaps.size * RULE;
  return out;
}
// Lowercase, no accents, no apostrophes: the n-gram model's tokens.
const lmWord = (w: string) => w.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Joined up, the words can hit a dictionary entry that spans two or more of
// them, like "woaini" in "wo ai ni". Each such entry is phrase evidence from
// the same lists zxcvbn uses, so then the joined price counts.
function joinedSpans(ws: string[]) {
  const joined = ws.join("").toLowerCase();
  const ends = new Set<number>();
  let at = 0;
  for (const w of ws) ends.add((at += w.length));
  const starts = new Set([0, ...ends]);
  const seq = meter.check(joined).sequence as M[];
  return seq.some((m) => (m.pattern === "dictionary" || m.pattern === "detector") && starts.has(m.i) && ends.has(m.j + 1) && ![...ends].every((e) => e <= m.i || e > m.j));
}

// Before scoring: invisible format characters (zero-width spaces, joiners,
// direction marks) and variation selectors come out, a keycap emoji (1️⃣)
// becomes its digit, and spaces at the ends are trimmed. Taking each kind out
// is one hashcat rule (@X purge, $X/^X for a space), charged once per kind.
function clean(s: string) {
  let extra = 0,
    hidden = false;
  let t = "";
  for (const { segment: g } of graphemes.segment(s)) {
    if (EMOJI.test(g)) t += g;
    else {
      const c = g.replace(/[\p{Cf}\uFE00-\uFE0F]/gu, "");
      if (/\p{Cf}/u.test(g)) hidden = true;
      t += c;
    }
  }
  if (hidden) extra += RULE;
  if (/[0-9#*]\u20E3/.test(t)) {
    extra += RULE;
    t = t.replace(/([0-9#*])\u20E3/g, "$1");
  }
  if (t.trim() !== t && t.trim()) {
    extra += RULE;
    t = t.trim();
  }
  return { t, extra };
}
let depth = 0;
// ---------- audit ----------
export function audit(input: string) {
  depth++;
  try {
    return score(input);
  } finally {
    depth--;
  }
}
function score(input: string) {
  // NFC so a composed and a decomposed "ñ" score the same; lengths are code points.
  const raw = input.normalize("NFC");
  const length = cp(raw);
  const size = charset(raw);
  const bits = length * Math.log2(size);
  const basic = { length, listed: listed.has(raw.toLowerCase()), size, bits };
  const { t: value, extra: cleanCost } = clean(raw);
  const lower = value.toLowerCase();
  if (raw.length > 256)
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
  // Spaces and other separators are not pieces a guesser has to order or
  // count, so they stay out of zxcvbn's l! and D^(l-1) terms.
  const ns = seq.filter((m) => m.pattern !== "separator").length;
  let log: number = addLog(lf(ns) + prod, ns > 1 ? 4 * (ns - 1) : 0);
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
  if (step === -1 && log < 14 && isEmojiOnly(value)) {
    step = 4;
    kind = "emoji";
    why = "Only emoji, and popular ones get tried first. A handful adds less than it looks.";
  }
  if (step === -1 && log < 14) {
    step = 4;
    kind = "short";
    why = "There's no word or pattern, but it's short enough to try every combination.";
  }
  if (step === 3 && kind === "phrase" && log >= 14) {
    step = -1;
    kind = "passphrase";
    why = "Several unrelated words. Strong only if a generator picked the words.";
  }
  if (kind === "none" || kind === "short") pattern = "Pattern: characters that don't follow a pattern.";
  if (kind === "digits" && !mobile) pattern = "Pattern: only digits" + (/5201314|1314|520/.test(digits) ? ", including a number that stands for \"I love you\"" : "") + ".";
  if (kind === "familiar") pattern = "Pattern: a famous example password.";
  if (kind === "emoji") pattern = "Pattern: emoji.";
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
  // Phrases: price the words, not the letters, so a space or a comma cannot
  // turn into "random characters". Numbers, years, symbols and emoji around
  // or between the words, capitals and look-alike swaps are charged as rules
  // (see readPhrase). Only when at least two pieces are words and words make
  // up at least half of the letters, so random text keeps its price.
  const rd = readPhrase(value);
  // Single letters ("a b c d") count only when nothing else is there.
  const wordy = (rd.known >= 2 && rd.knownLetters >= 0.5 * rd.letters) || (rd.singles >= 4 && rd.known === 0 && rd.strays === 0);
  const separated = /[\s,;:!?"'.\-_/]/.test(value);
  if (wordy && rd.words.length >= 1 && !FAMILIAR.has(lower)) {
    const cased = caseRule(rd.words);
    const run = rd.words.length ? runCost(cased.words) : { log: 0, phrases: 0, repeats: 0 };
    let pl = run.log + cased.cost;
    // A dictionary entry spanning several of the words ("woaini"): zxcvbn's
    // price for them joined up, with the separator taken out (@X, purge).
    if (depth === 1 && rd.words.length >= 2 && joinedSpans(cased.words)) {
      const j = audit(cased.words.join(""));
      if (j.log !== null) pl = Math.min(pl, j.log + cased.cost);
    }
    // Joined up, the words can also form one whole pattern, like "a b c d".
    const joined = depth === 1 && rd.words.length >= 2 ? audit(cased.words.join("")) : null;
    if (joined?.log != null && (joined.step === 0 || joined.kind === "pattern" || joined.kind === "familiar")) pl = Math.min(pl, joined.log + cased.cost);
    // Word-sequence model, when one is set. Its price already covers the
    // usual case and separator styles, so no case rule is added on top.
    const lm = rd.words.length >= 2 ? phraseModel.log10?.(rd.words.map(lmWord)) : null;
    if (lm != null && Number.isFinite(lm)) pl = Math.min(pl, lm);
    pl += rd.extra;
  // Joined-up text only takes this path when it is cheaper than what zxcvbn
  // found, so a name or a word with digits keeps its own label.
  // Joined-up text that already got a weak rule-based verdict keeps it and
  // only takes the lower price.
  if (!separated && [0, 1, 2].includes(step)) log = Math.min(log, pl);
  else if (pl < log || (separated && ![0, 1, 2].includes(step) && kind !== "familiar")) {
    log = Math.min(log, pl);
    // A self-chosen phrase is Strong only when no cheaper model gets it under 10^14.
    step = log >= 14 ? -1 : 3;
    kind = log >= 14 ? "passphrase" : "phrase";
    why =
      log >= 14
        ? "Several unrelated words. Strong only if a generator picked the words."
        : run.phrases
          ? "A run of words that people often write together. Phrase lists cover those."
          : cased.cost || rd.extra
            ? "A run of words with small changes, like a capital, a swap or something added. Guessing tools add those with rules."
            : "A run of words. How you chose them matters.";
    const hinted = parts.filter((p) => /Hindi|pinyin|Spanish|Arabic/.test(p));
    const seps = /\s/.test(value) ? "spaces" : /-/.test(value) ? "dashes" : /[._,]/.test(value) ? "a separator" : "";
    pattern =
      "Pattern: " +
      Math.max(rd.words.length, 2) +
      " words" +
      (seps ? " separated by " + seps : " joined together") +
      (run.repeats ? ", with a repeat" : "") +
      (run.phrases ? ", including a common phrase" : "") +
      (rd.swaps.size ? ", with look-alike swaps" : "") +
      (rd.inserts ? ", with something added" : "") +
      (hinted.length ? ", including " + [...new Set(hinted)].join(" and ") : "") +
      ".";
  }
  }
  // A famous line, proverb or saying, typed with or without its spaces and
  // punctuation, is one pick from its list plus a capital rule and whatever
  // was added around it. Kuo, Romanosky and Cranor (SOUPS 2006,
  // https://cups.cs.cmu.edu/soups/2006/proceedings/p67_kuo.pdf) found that
  // people base mnemonic passwords on famous quotations and lyrics. Lists:
  // Shakespeare from Bartlett's Familiar Quotations (1905, public domain,
  // https://www.gutenberg.org/ebooks/27889); Wikipedia's List of proverbial
  // phrases (CC BY-SA 4.0); a few sayings whose wide use is documented
  // (data/sayings.txt).
  for (const [k, extra] of [
    [/[\p{N}\p{Extended_Pictographic}]/u.test(value) ? "" : key(value), 0],
    [key(rd.words.join("")), rd.extra],
  ] as [string, number][]) {
    if (k.length < 6) continue;
    for (const [set, what] of [
      [quotes, "a famous quotation"],
      [proverbs, "a proverbial phrase"],
      [sayings, "a common saying"],
    ] as [Set<string>, string][])
      if (set.has(k)) {
        const q = Math.log10(set.size) + (value === lower ? 0 : RULE) + extra;
        if (q < log) {
          log = q;
          step = 3;
          kind = "phrase";
          why = "A line from " + what + ". Lists of those are easy to get.";
          pattern = "Pattern: " + what + ".";
        }
      }
  }
  // Letters split by separators that join into one pattern ("abcd efgh").
  if (depth === 1 && /^[\p{L}\s.,_-]+$/u.test(value) && /[\s.,_-]/.test(value)) {
    const j = audit(value.replace(/[\s.,_-]+/g, ""));
    if (j.log !== null && (j.step === 0 || j.kind === "pattern") && j.log + RULE < log) {
      log = j.log + RULE;
      step = 4;
      kind = "pattern";
      why = "It follows a pattern a computer spots quickly, like a keyboard row, a repeat or a date.";
    }
  }
  // A recognised shape only counts when it is also cheap to guess.
  if (log >= 14 && step >= 2 && kind !== "familiar" && kind !== "digits") {
    step = -1;
    kind = kind === "phrase" ? "passphrase" : "none";
    if (kind === "none") why = "I see some familiar pieces, but not enough to make it cheap to guess.";
  }
  log += cleanCost;
  // A capital never makes a password cheaper: at least the all-lowercase
  // price plus what the capitals cost (capCost).
  if (value !== lower) {
    const lo = audit(lower).log;
    if (lo !== null) log = Math.max(log, Math.min(lo + cleanCost + capCost(value), bits * Math.log10(2)));
  }
  const weak = [0, 1, 2].includes(step) || kind === "familiar" || kind === "digits" || log < 10;
  const grade = weak ? "Weak" : log < 14 || step >= 0 ? "Predictable" : "Strong";
  return { ...basic, step, kind, why, pattern, log: log as number | null, zlog: zlog as number | null, grade };
}
export type Result = ReturnType<typeof audit>;
