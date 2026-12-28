import test from "node:test";
import assert from "node:assert/strict";
import { audit } from "./full";
import { crackTime, whyText, listLine, sentLine, breachLine, failedStatus } from "../lib/report";
import { duration, rate, hashes, gpus, online } from "../lib/rates";

const clean = { prefix: "5BAA6", total: 800, count: 0 },
  seen = { prefix: "5BAA6", total: 800, count: 12 };

test("a match on the built-in lists never claims a breach", () => {
  const r = audit("password");
  assert.equal(r.listed, true);
  assert.equal(listLine(r, false), "On common password lists attackers try first.");
  for (const [state, b] of [["", undefined], ["checking", undefined], ["failed", undefined], ["offline", undefined], ["done", clean]] as const) {
    const why = whyText(r, state, b, "About 1 second.");
    assert.doesNotMatch(why, /leaked|breach|Seen \d/i, state);
    assert.doesNotMatch(breachLine(state, b), /Seen \d/, state);
  }
});
test("only a finished lookup with a count says it was seen in breaches", () => {
  const r = audit("password");
  assert.equal(listLine(r, true), "", "the breach line takes over");
  assert.equal(breachLine("done", seen), "Seen 12 times in known breaches.");
  assert.match(whyText(r, "done", seen, ""), /leaked from websites.*seen it 12 times/);
  assert.equal(listLine(audit("Jk8#pQ6!zR2@tN9^xB4%"), false), "");
});
test("the prefix is named only after a lookup came back", () => {
  assert.equal(sentLine("done", seen), "Sent 5BAA6. Got back 800 suffixes after removing padding.");
  for (const state of ["", "offline"] as const) assert.equal(sentLine(state, undefined), "Nothing was sent.");
  assert.doesNotMatch(sentLine("failed", undefined), /Sent|5BAA6/);
  assert.doesNotMatch(sentLine("checking", undefined), /Sent/);
  assert.doesNotMatch(sentLine("failed", seen), /5BAA6/, "a stale result is not shown after a failure");
});
test("very long inputs still get a readable time", () => {
  const fast = rate(hashes.findIndex(([h]) => h === "NTLM"), gpus.findIndex((g) => g.name === "eight RTX 5090s"));
  for (const log of [300, 320, 358.6, 500, 1000]) {
    for (const perSec of [online, fast, 1667]) {
      const t = crackTime(log, perSec, false);
      assert.match(t, /^About (\d × )?10[⁰¹²³⁴⁵⁶⁷⁸⁹]+ years\.$/, log + " " + t);
    }
  }
  assert.equal(duration(400, 1), "about 3 × 10³⁹² years");
  assert.equal(duration(31.49, 1), "about 10²⁴ years", "a lead that rounds to 10 moves the exponent");
  assert.equal(crackTime(Infinity, 10, false), "No estimate.");
  assert.equal(crackTime(NaN, 10, false), "No estimate.");
  let s = "";
  for (let i = 0; i < 256; i++) s += String.fromCharCode(33 + ((i * 7919) % 94));
  assert.doesNotMatch(crackTime(audit(s).log, online, false), /NaN|Infinity/);
  const long = audit("a".repeat(300));
  assert.equal(crackTime(long.log, online, false), "No estimate.", "unrated inputs keep their own text");
});

test("a lookup that started is never reported as nothing sent", () => {
  assert.equal(failedStatus(true, false), "failed");
  assert.equal(failedStatus(true, true), "failed");
  assert.equal(failedStatus(false, true), "failed");
  assert.equal(failedStatus(false, false), "offline");
  assert.notEqual(sentLine(failedStatus(true, false), undefined), "Nothing was sent.");
  assert.equal(sentLine(failedStatus(false, false), undefined), "Nothing was sent.");
});
