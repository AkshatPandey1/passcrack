// The meter with every lazy pack loaded, as the worker ends up.
import test from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { audit } from "./full";

const cs = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?";
const rnd = (n: number) => Array.from({ length: n }, () => cs[randomInt(cs.length)]).join("");
const eff = readFileSync(new URL("../public/eff.txt", import.meta.url), "utf8").trim().split(/\r?\n/);
// Distinct words: a phrase that repeats a word ("jaws jaws") is rightly weaker.
const phrase = (k: number, sep: string) => {
  const w = new Set<string>();
  while (w.size < k) w.add(eff[randomInt(eff.length)]);
  return [...w].join(sep);
};

// Controls: random text and generated passphrases must not raise false alarms.
test("random 16 to 23 characters are Strong", () => {
  for (let k = 0; k < 300; k++) {
    const v = rnd(16 + randomInt(8));
    assert.equal(audit(v).grade, "Strong", v);
  }
});
test("random 12 characters: at most 2% below Strong", () => {
  let below = 0;
  for (let k = 0; k < 500; k++) if (audit(rnd(12)).grade !== "Strong") below++;
  assert.ok(below <= 10, below + " of 500");
});
test("EFF phrases of 5 or 6 words are Strong passphrases with no step", () => {
  for (let k = 0; k < 150; k++) {
    const v = phrase(5 + (k % 2), [" ", "-", " "][k % 3]);
    const r = audit(v);
    assert.equal(r.grade, "Strong", v);
    assert.equal(r.step, -1, v);
    assert.equal(r.kind, "passphrase", v);
  }
});
// Four EFF words top out at 10^15.6 guesses, so a draw of very common words can
// price just under 10^14 for an attacker who guesses common words first. EFF
// recommends six words (https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases).
test("EFF phrases of 4 words are never Weak and almost always Strong", () => {
  let below = 0;
  for (let k = 0; k < 150; k++) {
    const v = phrase(4, [" ", "-", " "][k % 3]);
    const r = audit(v);
    assert.notEqual(r.grade, "Weak", v);
    if (r.grade !== "Strong") below++;
    else assert.equal(r.kind, "passphrase", v);
  }
  assert.ok(below <= 3, below + " of 150");
});

// Prototype cases (step, all Weak).
const weak: [string, number][] = [
  ["nommoc", 1],
  ["Qwerty!23", 2],
  ["GrandmaRose1942", 2],
  ["1qaz2wsx", 0],
  ["woaini1314", 0],
  ["sairam123", 2],
  ["Password1!", 0],
  ["P@ssw0rd2023", 2],
  ["Tr0ub4dour&3", 1],
];
for (const [v, s] of weak)
  test(v, () => {
    const r = audit(v);
    assert.equal(r.step, s, r.why);
    assert.equal(r.grade, "Weak");
  });
test("1qaz2wsx is named as a keyboard pattern", () => assert.match(audit("1qaz2wsx").why, /keyboard/));
test("NFC: composed and decomposed spellings score the same", () => {
  const a = audit("contrase\u00f1a"),
    b = audit("contrasen\u0303a");
  assert.equal(a.length, 10);
  assert.deepEqual([a.grade, a.step, a.log], [b.grade, b.step, b.log]);
});

// Top 5 languages.
const cases: [string, RegExp, string?][] = [
  // Hindi and India
  ["9823456781", /mobile number/, "Weak"],
  ["+91 98234 56781", /mobile number/, "Weak"],
  ["Rahul@123", /name.*@123/, "Weak"],
  ["Krishna@123", /devotional.*@123/, "Weak"],
  ["Priya@1995", /name/, "Weak"],
  ["rahul95", /two-digit year/, "Weak"],
  ["amit1990", /name/, "Weak"],
  ["mainpyarkartahoon", /Hindi/, "Weak"],
  ["meripyari", /Hindi/, "Weak"],
  ["teriyaadmein", /Hindi/],
  ["mainteremuhkhoon", /Hindi/],
  ["zindagi123", /Hindi/, "Weak"],
  ["jaishreeram", /devotional/, "Weak"],
  ["omnamahshivaya", /devotional/, "Weak"],
  ["jaanu@143", /family|love/, "Weak"],
  ["bismillah786", /devotional/, "Weak"],
  // Mandarin
  ["18603451287", /mobile number/, "Weak"],
  ["13987462051", /mobile number/, "Weak"],
  ["5201314", /I love you/, "Weak"],
  ["woaini520", /love/, "Weak"],
  ["zhangxiaoming", /pinyin/],
  ["liuxiaoming88", /pinyin/, "Weak"],
  // Spanish
  ["teamo", /Spanish love/, "Weak"],
  ["tequiero123", /Spanish love/, "Weak"],
  ["miamor2024", /Spanish love/, "Weak"],
  ["contraseña", /./, "Weak"],
  // Arabic
  ["7amoudi2024", /Arabizi/, "Weak"],
  ["5alid99", /Arabizi/, "Weak"],
  ["mo7amed1", /Arabizi/, "Weak"],
  ["habibi123", /Arabic love/, "Weak"],
  // English
  ["iloveyou2", /love|common/, "Weak"],
  ["Summer2024!", /./, "Weak"],
];
for (const [v, label, grade] of cases)
  test(v, () => {
    const r = audit(v);
    assert.match(r.pattern + " " + r.why, label);
    if (grade) assert.equal(r.grade, grade);
    else assert.notEqual(r.grade, "Strong");
  });

test("digit-only strings of 12 or fewer are Weak", () => {
  for (let k = 0; k < 200; k++) {
    const v = String(randomInt(10 ** 6, 10 ** 12));
    assert.equal(audit(v).grade, "Weak", v);
  }
});
test("pinyin alone never lowers the estimate", () => {
  // English words that split into pinyin syllables keep their grade and are not labelled.
  for (const v of ["machine", "banana", "sunshine", "change", "tiger"]) assert.doesNotMatch(audit(v).pattern, /pinyin/, v);
});
test("labels describe the password, never the person", () => {
  for (const v of ["Rahul@123", "9823456781", "7amoudi2024", "zhangxiaoming", "mainpyarkartahoon"]) {
    const r = audit(v);
    assert.doesNotMatch(r.pattern + r.why, /\byou are\b|\byour (country|religion|nationality)\b|Indian user|Chinese user/i, v);
  }
});
