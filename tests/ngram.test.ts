import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadNgram, ngramLog10 } from "../lib/ngram";

const t0 = performance.now();
const heap0 = process.memoryUsage().heapUsed;
loadNgram(readFileSync("public/ngram.bin"));
console.log(`# load ${(performance.now() - t0).toFixed(0)} ms, heap +${((process.memoryUsage().heapUsed - heap0) / 1e6).toFixed(1)} MB, arrays ${(process.memoryUsage().arrayBuffers / 1e6).toFixed(1)} MB`);

for (const s of ["today is a good day", "i love you so very much", "the cat sat on the mat", "my dog is called rex"])
  test(s, () => {
    const g = ngramLog10(s.split(" "));
    console.log(`# ${s}: ${g?.toFixed(2)}`);
    assert.ok(g !== null && g < 14, String(g));
  });

test("single word and unknown words give null", () => {
  assert.equal(ngramLog10(["hello"]), null);
  assert.equal(ngramLog10(["xqzvbk", "plorthw", "the"]), null);
});

test("random EFF phrases are not made cheap", () => {
  const eff = readFileSync("public/eff.txt", "utf8").split("\n").filter(Boolean);
  let seed = 7;
  const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const per = 6 * Math.log10(eff.length);
  const got: number[] = [];
  let nulls = 0,
    below = 0;
  for (let i = 0; i < 50; i++) {
    const words = Array.from({ length: 6 }, () => eff[Math.floor(rand() * eff.length)]);
    const g = ngramLog10(words);
    if (g === null) {
      nulls++;
      continue;
    }
    got.push(g);
    if (g < per) below++;
  }
  const mean = got.reduce((a, b) => a + b, 0) / got.length;
  console.log(`# eff x6: mean ${mean.toFixed(1)}, min ${Math.min(...got).toFixed(1)}, below ${per.toFixed(1)}: ${below}/50, null ${nulls}`);
  assert.ok(mean >= 20, String(mean));
});
