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
  const n = Object.values(body.dictionary ?? {}).flat().length;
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

writeFileSync("lib/dicts.json", JSON.stringify(files) + "\n");
console.log("total".padEnd(26), (total / 1024).toFixed(0).padStart(5), "KB gz");
