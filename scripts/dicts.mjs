// Builds the dictionaries the worker loads after the first keystroke into
// public/dicts/<name>.<hash>.json and writes lib/dicts.json, the list it fetches.
// Every file is same-origin, so the CSP needs no change, and the service worker
// precaches them (scripts/offline.mjs).
//
// Language packs (zxcvbn-ts, MIT code, ODC-BY data) are trimmed: common words
// and first names are kept up to a cap, surnames and Wikipedia lists are dropped
// (most of the bytes, least of the password signal), and so are the small
// thematic lists, whose short foreign words split random text into junk.
// Chinese is the exception: its lists are pinyin with tone marks and spaces
// ("wǒ men"), which typed passwords never contain, so they are stripped here
// and the Wikipedia list is kept because it holds most of the pinyin words.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const packs = ["es-es", "ar", "zh", "fr", "pt-br", "de", "ru", "ja", "id", "tr", "it", "pl", "nl-be", "cs", "da-dk", "fi", "hr", "ro", "ko", "th"];
const CAP = { words: 8000, names: 2000, zh: 20000 };
const keep = /^commonWords|firstnames|^names-|Firstnames/i;
const thematic = /Numbers|daysOfWeek|months|seasons|timePeriods|rainbowColors|irections|sizeProgression|militaryAlphabet|planets|zodiac/i;
const strip = (w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
// Lowercase, NFC, 3 to 32 code points, at least one letter, no duplicates.
const clean = (list, f = (w) => w) => [
  ...new Set(
    list
      .map((w) => f(String(w).toLowerCase().trim()).normalize("NFC"))
      .filter((w) => /\p{L}/u.test(w) && Array.from(w).length >= 3 && Array.from(w).length <= 32),
  ),
];
const lines = (file) => readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

rmSync("public/dicts", { recursive: true, force: true });
mkdirSync("public/dicts");
const files = [];
let total = 0;
function emit(name, body) {
  const text = JSON.stringify(body);
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 10);
  const file = `/dicts/${name}.${hash}.json`;
  writeFileSync("public" + file, text);
  const gz = gzipSync(text, { level: 9 }).length;
  total += gz;
  files.push(file);
  const n = Object.values(body.dictionary ?? {}).flat().length || (body.phrases ?? body.quotes ?? body.proverbs ?? body.sayings ?? body.emoji ?? body.words ?? []).length;
  console.log(name.padEnd(10), String(n).padStart(7), "entries", (gz / 1024).toFixed(0).padStart(5), "KB gz");
}

for (const id of packs) {
  const { dictionary } = await import(`@zxcvbn-ts/language-${id}`);
  const out = {};
  for (const [key, list] of Object.entries(dictionary)) {
    if (thematic.test(key)) continue;
    if (id === "zh") {
      if (/commonWords|wikipedia|lastnames/.test(key)) out[key] = clean(list, strip).slice(0, CAP.zh);
      continue;
    }
    if (!keep.test(key)) continue;
    out[key] = clean(list).slice(0, /names/i.test(key) ? CAP.names : CAP.words);
  }
  emit(id, { dictionary: out });
}

// Ranked common-password lists from SecLists (MIT), one per region, see
// scripts/fetch-lists.mjs. Each keeps its own rank order.
const lists = {};
for (const f of readdirSync("data/lists").sort())
  lists["passwords-" + f.replace(/\.txt$/, "")] = [...new Set(lines("data/lists/" + f).map((w) => w.toLowerCase()))];
emit("lists", { dictionary: lists });

// Indian first names: Wikidata given names of people with Indian citizenship (CC0).
emit("names-in", { dictionary: { "names-in": clean(lines("data/names-in.txt")) } });

// Hindi words in Latin letters, spelling-folded, ranked by Hindi Wikipedia
// frequency. Derived from Dakshina (CC BY-SA 4.0) and Aksharantar (CC BY 4.0),
// so this file stays CC BY-SA 4.0 and ships on its own.
emit("hinglish", {
  license: "CC BY-SA 4.0. Derived from the Dakshina dataset (Google Research, CC BY-SA 4.0) and Aksharantar (AI4Bharat, CC BY 4.0). See /how-it-works/.",
  words: lines("data/hinglish.txt"),
});

// Common English phrases: the 3-word Wikipedia phrases from the CMU data-driven
// password meter (Ur et al., CHI 2017), spaces stripped. Apache-2.0, see
// data/README.md. One sorted list, so gzip packs it well.
emit("phrases", {
  license:
    "Apache-2.0, full text at /licenses/Apache-2.0.txt. From example/dictionary-phrases-compressed.txt in github.com/cupslab/password_meter, decompressed, no other change. Copyright 2017-2021 by Felicia Alfieri, Maung Aung, Lujo Bauer, Nicolas Christin, Jessica Colnago, Lorrie Faith Cranor, Henry Dixon, Pardis Emami Naeini, Hana Habib, Noah Johnson, William Melicher, Michael Stroucken, Josh Tan, and Blase Ur.",
  phrases: lines("data/phrases.txt"),
});

// Emoji ranked by how often they appear in tweets, from the Emoji Sentiment
// Ranking 1.0 (Kralj Novak et al., PLOS ONE 2015), CC BY-SA 4.0, so this file
// ships on its own like the Hindi list.
emit("emoji", {
  license:
    "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). From the Emoji Sentiment Ranking 1.0 by Petra Kralj Novak, Jasmina Smailovic, Borut Sluban and Igor Mozetic (PLOS ONE 2015), http://hdl.handle.net/11356/1048. Modified: emoji column only, in file order (by Occurrences).",
  emoji: lines("data/emoji.txt"),
});

// Shakespeare lines from Bartlett's Familiar Quotations, 9th edition, 1905
// (public domain, Project Gutenberg #27889), see scripts/fetch-quotes.mjs.
emit("quotes", {
  license: "Public domain. Shakespeare lines from John Bartlett, Familiar Quotations, 9th edition, 1905. See /how-it-works/.",
  quotes: lines("data/quotes.txt"),
});

// Proverbial phrases from Wikipedia's "List of proverbial phrases",
// revision 1392169211, CC BY-SA 4.0, so this file ships on its own.
emit("proverbs", {
  license:
    "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). From the Wikipedia article List of proverbial phrases, revision 1392169211, by Wikipedia contributors. Modified: phrase text only, origins and notes removed.",
  proverbs: lines("data/proverbs.txt"),
});

// A few hand-picked phrases whose wide use is documented, see data/sayings.txt.
// (a|b) is a choice and [x] optional; each line expands to every variant.
const expand = (t) => {
  const m = t.match(/\(([^()]*)\)|\[([^\[\]]*)\]/);
  if (!m) return [t.replace(/\s+/g, " ").trim()];
  const opts = m[1] !== undefined ? m[1].split("|") : [m[2], ""];
  return opts.flatMap((o) => expand(t.slice(0, m.index) + o + t.slice(m.index + m[0].length)));
};
emit("sayings", {
  sayings: [...new Set(lines("data/sayings.txt").filter((l) => !l.startsWith("#")).flatMap(expand))],
});

writeFileSync("lib/dicts.json", JSON.stringify(files) + "\n");
console.log("total".padEnd(26), (total / 1024).toFixed(0).padStart(5), "KB gz");
