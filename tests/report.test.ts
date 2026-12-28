import test from "node:test";
import assert from "node:assert/strict";
import { crackTime, whyText, leakNote, breachLine, strongNote } from "../lib/report";
import { rate, hashes, gpus, online } from "../lib/rates";
import { audit } from "../lib/audit";
import { meter, type Reply } from "../lib/meter";

const ntlm = hashes.findIndex(([h]) => h === "NTLM"),
  bcrypt = hashes.findIndex(([h]) => h.startsWith("bcrypt")),
  eight = gpus.findIndex((g) => g.name === "eight RTX 5090s");

test("stolen-list time follows the selected hash and GPU above 10^14", () => {
  // 10^14 / 2.6266e12 is about 38 seconds.
  assert.equal(crackTime(14, rate(ntlm, eight), false), "About 38 seconds.");
  assert.equal(crackTime(14, rate(bcrypt, eight), false), "About 44 years.");
  assert.match(crackTime(16, rate(bcrypt, eight), false), /^About .*years\.$/);
  assert.equal(crackTime(16, rate(ntlm, eight), false), "About 1 hour.");
  assert.match(crackTime(30, rate(ntlm, eight), false), /^About [0-9.,]+ billion years\.$/);
});
test("login-page row uses the same rule", () => {
  assert.match(crackTime(14, online, false), /^About [0-9.,]+ thousand years\.$/);
  assert.equal(crackTime(9, online, false), "About 3 years.");
  assert.equal(crackTime(2, online, false), "About 10 seconds.");
});
test("missing rates, unrated inputs and breaches", () => {
  assert.equal(crackTime(14, undefined, false), "No benchmark.");
  assert.equal(crackTime(14, NaN, false), "No benchmark.");
  assert.equal(crackTime(null, 10, false), "No estimate.");
  assert.match(crackTime(20, 10, true), /^Tried early, because it has leaked\. On patterns alone: about [^.]+\.$/);
  assert.equal(crackTime(null, 10, true), "Tried early, because it has leaked.");
});

const strong = audit("Jk8#pQ6!zR2@tN9^xB4%");
const noLeak = /isn't in|not in known|no leak|no record/i;
test("Why only says no leak after a lookup that found none", () => {
  assert.equal(strong.grade, "Strong");
  const t = "About 38 seconds.";
  for (const state of ["", "checking", "failed", "offline"] as const) {
    const why = whyText(strong, state, undefined, t);
    assert.doesNotMatch(why, noLeak, state);
    assert.doesNotMatch(why, /a leak in it/, state);
  }
  assert.match(whyText(strong, "checking", undefined, t), /still running/);
  assert.match(whyText(strong, "failed", undefined, t), /couldn't reach/);
  assert.match(whyText(strong, "offline", undefined, t), /offline/);
  const clean = whyText(strong, "done", { prefix: "ABCDE", total: 800, count: 0 }, t);
  assert.match(clean, /isn't in Have I Been Pwned/);
  assert.match(clean, /takes about 38 seconds/);
  assert.doesNotMatch(clean, /doesn't make it strong/);
  assert.match(strongNote, /estimate .*not a guarantee/);
  assert.equal(breachLine("done", { prefix: "ABCDE", total: 800, count: 0 }, true), "Not in known breaches.");
  assert.doesNotMatch(clean, /longer than anyone can test/);
  assert.match(whyText(strong, "done", { prefix: "ABCDE", total: 800, count: 12 }, t), /seen it 12 times/);
  assert.equal(breachLine("checking", { prefix: "ABCDE", total: 1, count: 0 }), "Checking known breaches.");
  assert.equal(leakNote("done", undefined), "The breach check is still running.");
});
test("unrated inputs get their own explanation", () => {
  const long = audit("a".repeat(300));
  assert.equal(long.grade, "Unrated");
  const why = whyText(long, "failed", undefined, "No estimate.");
  assert.match(why, /longer than the 256 characters/);
  assert.match(why, /couldn't reach/);
  assert.doesNotMatch(why, /couldn't find a word/);
});

test("the worker loop keeps a value only while dictionaries load", async () => {
  const replies: Reply[] = [];
  let finish!: (v: never[]) => void;
  const m = meter((r) => replies.push(r), () => new Promise((res) => (finish = res)));
  m.message({ id: 1, value: "Summer2024!" });
  assert.equal(replies[0].full, false);
  assert.equal(m.held(), "Summer2024!");
  m.message({ id: 2, value: "" });
  assert.equal(m.held(), undefined, "clearing the field drops it");
  m.message({ id: 3, value: "hunter2" });
  finish([]);
  await m.done();
  assert.equal(replies.at(-1)!.id, 3);
  assert.equal(replies.at(-1)!.full, true);
  assert.equal(m.held(), undefined, "dropped once scored with every list");
  m.message({ id: 4, value: "again" });
  assert.equal(m.held(), undefined);
  assert.equal(replies.at(-1)!.full, true);
});
test("a failed dictionary load marks the result limited", async () => {
  const replies: Reply[] = [];
  const m = meter((r) => replies.push(r), () => Promise.reject(Error("offline")));
  m.message({ id: 1, value: "Summer2024!" });
  await m.done()?.catch(() => {});
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(
    replies.map((r) => [r.id, r.full, r.limited]),
    [
      [1, false, false],
      [1, false, true],
    ],
  );
  assert.equal(m.held(), undefined);
});
