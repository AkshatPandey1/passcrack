// The words on the result screen that depend on the score, the breach check
// and the selected hash and hardware. Kept out of the page so they can be tested.
import { duration } from "./rates";
import type { Breach } from "./hibp";
import type { Result } from "./audit";

export type Status = "" | "checking" | "done" | "offline" | "failed";

// After a lookup throws: "offline" means nothing was sent, so it only applies
// when the request never started. Once the prefix may be out, it's a failure.
export function failedStatus(started: boolean, online: boolean): Status {
  return started || online ? "failed" : "offline";
}

// Plain reasons, one per step, for people who don't work in security.
export const plain = [
  "Attackers keep lists of the passwords and words people use most. The first thing anyone tries is every entry on those lists, because it costs almost nothing. This one is on them.",
  "People often start with a real word and change it a little: a capital at the start, a 0 for an o, an @ for an a. Attackers try every common change on every word in their lists. The changes feel clever, but they are some of the first ones tried.",
  "A word or name followed by a number, like a year or a birthday, is one of the most common shapes a password can have. Attackers try every word in their lists followed by every short number, often with a ! or @ added. The ending makes it longer, not much harder to guess.",
  "Joining words is a good idea, but only when the words are picked at random. Phrases people say, song lines and words that go together are in attackers' lists too. Four or more words picked by a generator are much harder.",
  "This is short or follows a shape a computer spots quickly, like a row of keys, a repeat, a date or a phone number. Attackers try shapes like these long before anything random.",
];
// For a password Have I Been Pwned has actually seen. Only a finished lookup
// with a count above zero uses it; a match on the built-in lists never does.
const breachedWhy =
  "Millions of passwords have leaked from websites, and attackers keep them in lists. The first thing anyone tries is every password on those lists, because it costs almost nothing.";
const phraseWhy =
  "It is made of several words, and as far as I can tell they don't form a phrase people use. That holds up well if a generator picked them. If you picked them yourself, a song line or a saying would fall much sooner.";
const unratedWhy =
  "It is longer than the 256 characters the local model checks, so I didn't look for words or patterns in it and can't put a time on it. Length alone doesn't make it strong.";

const n = (x: number) => x.toLocaleString("en-US");
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

// Time to try 10^log guesses at perSec, for one row of the report.
export function crackTime(log: number | null, perSec: number | undefined, hit: boolean) {
  const ok = log !== null && Number.isFinite(log) && !!perSec && Number.isFinite(perSec);
  // A leak says it gets tried early, not exactly when. The model's figure stays separate.
  if (hit) return "Tried early, because it has leaked." + (ok ? " On patterns alone: " + duration(log, perSec) + "." : "");
  if (log === null || !Number.isFinite(log)) return "No estimate.";
  if (!perSec || !Number.isFinite(perSec)) return "No benchmark.";
  return cap(duration(log, perSec)) + ".";
}

// Shown right under a Strong verdict.
export const strongNote = "Strong is an estimate from patterns and word lists, not a guarantee.";

export function breachLine(state: Status, b: Breach | undefined, strong = false) {
  if (state === "checking") return "Checking known breaches.";
  if (state === "offline") return "You're offline, so I couldn't check known breaches.";
  if (state === "failed") return "I couldn't reach the breach list, so this is from patterns only.";
  if (state === "done" && b)
    return b.count ? "Seen " + n(b.count) + (b.count === 1 ? " time" : " times") + " in known breaches." : strong ? "Not in known breaches." : "Not in known breaches. That doesn't make it strong.";
  return "";
}

// A match on the built-in common-password lists. It says nothing about
// breaches: only a finished Have I Been Pwned lookup can say that.
export function listLine(r: Result | undefined, hit: boolean) {
  return r?.listed && !hit ? "On common password lists attackers try first." : "";
}

// The technical panel's line about what went to Have I Been Pwned. The prefix
// is named only after a lookup that came back.
export function sentLine(state: Status, b: Breach | undefined) {
  if (state === "done" && b) return "Sent " + b.prefix + ". Got back " + n(b.total) + " suffixes after removing padding.";
  if (state === "checking") return "Checking known breaches.";
  if (state === "failed") return "The breach check didn't finish, so there is no result.";
  return "Nothing was sent.";
}

// What the Why text may say about leaks. Only a finished lookup with zero
// matches counts as "not found".
export function leakNote(state: Status, b: Breach | undefined, strong = false) {
  if (state === "done" && b)
    return b.count
      ? "Have I Been Pwned has seen it " + n(b.count) + (b.count === 1 ? " time" : " times") + " in breaches."
      : strong
        ? "It isn't in Have I Been Pwned's breach data."
        : "It isn't in Have I Been Pwned's breach data, though that alone doesn't make it strong.";
  if (state === "offline") return "You're offline, so I couldn't check whether it has leaked.";
  if (state === "failed") return "I couldn't reach the breach list, so I don't know whether it has leaked.";
  return "The breach check is still running.";
}

// The Why paragraph. `time` is the stolen-list time for the selected hash and hardware.
export function whyText(r: Result, state: Status, b: Breach | undefined, time: string) {
  const leak = leakNote(state, b, r.grade === "Strong");
  if (state === "done" && b?.count) return breachedWhy + " " + leak;
  if (r.kind === "unrated") return unratedWhy + " " + leak;
  if (r.step >= 0) return plain[r.step];
  if (r.kind === "passphrase") return phraseWhy + " " + leak;
  const guess = /^No /.test(time)
    ? ""
    : " If the site's password list is stolen, I estimate that takes " + time.replace(/^./, (c) => c.toLowerCase()) + " with the hash and hardware below.";
  return (
    "I couldn't find a word or a pattern in it. " +
    leak +
    " To guess it, someone would most likely have to try combinations one at a time." +
    guess
  );
}
