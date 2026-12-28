// Regression cases for phrases, repeats, endings and emoji, with every lazy
// pack loaded. Strong is log10 guesses >= 14, Weak is below 10 or a cheap rule.
import test from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { audit } from "./full";

const eff = readFileSync(new URL("../public/eff.txt", import.meta.url), "utf8").trim().split(/\r?\n/);
const grade = (v: string) => audit(v).grade;

const expect: [string, string[]][] = [
  ["apple banana apple banana", ["Weak"]],
  ["today is a good day", ["Predictable", "Weak"]],
  ["I love you so very much", ["Predictable", "Weak"]],
  ["😀😂❤️😍🙏👍😭", ["Predictable", "Weak"]],
  ["😂❤️😍🤣😊🙏💕", ["Predictable", "Weak"]],
  ["😀😀😀😀😀😀😀", ["Weak"]],
  ["q8#Vt2!mZr9@Lp4xK7", ["Strong"]],
  ["tundra-plaza-jigsaw-unrest-gravy-ozone", ["Strong"]],
  ["the cat sat on the mat", ["Predictable", "Weak"]],
  ["Today Is A Good Day!", ["Predictable", "Weak"]],
  ["today is a good day 2024", ["Predictable", "Weak"]],
  ["to be or not to be that is the question", ["Weak"]],
  ["To be, or not to be: that is the question", ["Weak"]],
  ["let it be let it be", ["Weak"]],
  ["correct horse battery staple", ["Weak"]],
  ["i am the best", ["Weak"]],
  ["a b c d e f g h", ["Weak"]],
  ["Xk9#mP2$vL", ["Predictable"]],
  ["x7Qp mZ2r kL9v", ["Strong"]],
  ["zygote quarry nimbus pewter lacquer fjord", ["Strong"]],
  // Eight distinct emoji from Emoji 14 and 15, newer than the frequency list.
  ["🫠🪿🫎🪼🫨🪇🫚🪭", ["Strong"]],
];
for (const [v, ok] of expect)
  test(v, () => {
    const r = audit(v);
    assert.ok(ok.includes(r.grade), `${v}: ${r.grade} at ${r.log?.toFixed(1)}`);
  });

test("a phrase that would be Strong says a generator has to pick the words", () => {
  const r = audit("zygote quarry nimbus pewter lacquer fjord");
  assert.equal(r.kind, "passphrase");
  assert.match(r.why, /Strong only if a generator picked the words\./);
});
test("one-letter words go through the phrase branch", () => {
  assert.equal(audit("today is a good day").kind, "phrase");
  assert.equal(audit("I love you so very much").kind, "phrase");
});
test("a repeated block is priced once", () => {
  const once = audit("apple banana").log!,
    twice = audit("apple banana apple banana").log!;
  assert.ok(twice - once < 1.5, `${once} then ${twice}`);
});
test("an ending or a capital costs a little, not a whole word", () => {
  const base = audit("today is a good day").log!;
  for (const v of ["Today Is A Good Day", "TODAY IS A GOOD DAY", "today is a good day 2024", "today is a good day!"]) {
    const d = audit(v).log! - base;
    assert.ok(d >= 0 && d <= 2.5, `${v}: +${d.toFixed(2)}`);
  }
});
test("six random EFF words with any separator are Strong", () => {
  for (let k = 0; k < 50; k++) {
    const v = Array.from({ length: 6 }, () => eff[randomInt(eff.length)]).join([" ", "-", ".", "_"][k % 4]);
    assert.equal(grade(v), "Strong", v);
  }
});
test("random 16 printable characters are Strong", () => {
  for (let k = 0; k < 50; k++) {
    const v = Array.from({ length: 16 }, () => String.fromCharCode(32 + randomInt(95))).join("");
    assert.equal(grade(v), "Strong", JSON.stringify(v));
  }
});
