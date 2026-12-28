import test from "node:test";
import assert from "node:assert/strict";
import { audit } from "../lib/audit";
for (const value of [
  "Summer2024!",
  "Password1!",
  "P@ssw0rd2023",
  "Liverpool1992!!",
  "qwerty123!",
])
  test(value, () => {
    const r = audit(value);
    assert.equal(r.grade, "Weak");
    assert.ok([0, 1, 2].includes(r.step), String(r.step));
  });
test("known phrase", () => {
  const r = audit("correct horse battery staple");
  assert.equal(r.step, 3);
  assert.equal(r.grade, "Weak");
});
test("random sample", () =>
  assert.equal(audit("Jk8#pQ6!zR2@tN9^xB4%").grade, "Strong"));
test("look-alike swaps fall to rules", () => {
  for (const value of ["Tr0ub4dour&3", "p@ssw0rd", "dr4g0n"]) {
    const r = audit(value);
    // p@ssw0rd is common enough to sit in the list itself (step 0).
    assert.ok([0, 1].includes(r.step), value);
    assert.equal(r.grade, "Weak", value);
  }
});
test("joined words fall to the passphrase step", () => {
  for (const value of ["ilovetwice", "sunshinedragon", "correcthorsebattery"]) {
    const r = audit(value);
    assert.equal(r.step, 3, value);
    assert.notEqual(r.grade, "Strong", value);
  }
});
