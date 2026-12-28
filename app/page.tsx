"use client";
import { useRef, useEffect, useState, Fragment } from "react";
import type { Result } from "../lib/audit";
import { check, type Breach } from "../lib/hibp";
import { hashes, gpus, rate, argon, online, limit, duration, perSecond } from "../lib/rates";
import { advice, sources, passkeys, reused, twoStep, type Advice, type Tip } from "../lib/advice";

const steps = [
  ["Common passwords", "The whole entry against lists of leaked and common passwords."],
  ["Rules", "Common edits to a word: capitals, look-alike swaps, reversal."],
  ["Word plus digits", "A familiar word or name with a number or symbol ending."],
  ["Passphrases", "Groups of dictionary words and familiar phrases."],
  ["Short or predictable text", "Every short combination, keyboard walks, repeats and number shapes."],
];
// Standard hashcat command for each step, with the selected hash mode. These
// are generic and the same for every password; the meter never builds a
// wordlist or rule for the one you typed.
const commands = [
  (m: number) => `hashcat -m ${m} -a 0 hash.txt rockyou.txt`,
  (m: number) => `hashcat -m ${m} -a 0 hash.txt rockyou.txt -r rules/best66.rule`,
  (m: number) => `hashcat -m ${m} -a 6 hash.txt rockyou.txt ?d?d?d?d -i`,
  (m: number) => `hashcat -m ${m} -a 1 hash.txt words.txt words.txt`,
  (m: number) => `hashcat -m ${m} -a 3 hash.txt masks/rockyou-1-60.hcmask`,
];
// Plain reasons, one per step, for people who don't work in security.
const plain = [
  "Millions of passwords have leaked from websites, and attackers keep them in lists. The first thing anyone tries is every password on those lists, because it costs almost nothing. This one is on them.",
  "People often start with a real word and change it a little: a capital at the start, a 0 for an o, an @ for an a. Attackers try every common change on every word in their lists. The changes feel clever, but they are some of the first ones tried.",
  "A word or name followed by a number, like a year or a birthday, is one of the most common shapes a password can have. Attackers try every word in their lists followed by every short number, often with a ! or @ added. The ending makes it longer, not much harder to guess.",
  "Joining words is a good idea, but only when the words are picked at random. Phrases people say, song lines and words that go together are in attackers' lists too. Four or more words picked by a generator are much harder.",
  "This is short or follows a shape a computer spots quickly, like a row of keys, a repeat, a date or a phone number. Attackers try shapes like these long before anything random.",
];
const strongWhy =
  "I couldn't find a word, a pattern or a leak in it. To guess it, someone would have to try combinations one at a time, and at this length that takes longer than anyone can test.";
const phraseWhy =
  "It is made of several words, and as far as I can tell they don't form a phrase people use. That holds up well if a generator picked them. If you picked them yourself, a song line or a saying would fall much sooner.";

const n = (x: number) => x.toLocaleString("en-US");
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
function which(r: Result, hit: boolean): Advice {
  if (hit) return "breached";
  if (r.grade === "Strong") return r.kind === "passphrase" ? "phrase" : "strong";
  if (r.kind === "list") return "common";
  if (r.kind === "rules" && /swaps/.test(r.why)) return "swaps";
  if (r.kind.startsWith("word+")) return "wordNumber";
  return "pattern";
}
function Cite({ tip }: { tip: Tip }) {
  return (
    <>
      {tip[0]}
      {tip[1].length > 0 && (
        <span className="cite">
          {" "}
          {tip[1].map((s, k) => (
            <Fragment key={s}>
              {k ? ", " : ""}
              <a href={sources[s]}>{s}</a>
            </Fragment>
          ))}
        </span>
      )}
    </>
  );
}

export default function Page() {
  const input = useRef<HTMLInputElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    tech = useRef<HTMLDetailsElement>(null),
    worker = useRef<Worker | null>(null),
    id = useRef(0),
    cancel = useRef(() => {});
  const [screen, go] = useState<"ask" | "result">("ask");
  const [show, reveal] = useState(false),
    [target, pick] = useState(3),
    [gpu, rig] = useState(0);
  const [r, result] = useState<Result>(),
    [b, breach] = useState<Breach>(),
    [prefix, sent] = useState(""),
    [state, status] = useState<"" | "checking" | "done" | "offline" | "failed">(""),
    [copy, copied] = useState(""),
    [failed, fail] = useState(false),
    [announce, say] = useState("");

  useEffect(() => {
    const w = new Worker(new URL("../lib/meter.worker.ts", import.meta.url));
    worker.current = w;
    w.onmessage = (e) => {
      if (e.data.id === id.current) result(e.data.result);
    };
    w.onerror = () => fail(true);
    // A reload or a deep link never shows an old result: there is none to show.
    if (history.state?.passcrack) history.replaceState(null, "");
    const back = () => {
      cancel.current();
      id.current++;
      result(undefined);
      breach(undefined);
      sent("");
      status("");
      copied("");
      say("");
      go("ask");
      document.title = "PassCrack: how fast would a password fall?";
      // The field is a fresh element on screen 1, so it is already empty.
      requestAnimationFrame(() => input.current?.focus());
    };
    addEventListener("popstate", back);
    return () => {
      removeEventListener("popstate", back);
      cancel.current();
      w.terminate();
    };
  }, []);

  // Typing scores locally in the worker. Nothing is sent anywhere.
  function update(value: string) {
    id.current++;
    result(undefined);
    if (value) worker.current?.postMessage({ id: id.current, value });
  }
  // One breach lookup per press, for the value in the field right now.
  async function submit() {
    const value = input.current?.value ?? "";
    if (!value) return input.current?.focus();
    cancel.current();
    breach(undefined);
    sent("");
    copied("");
    const ac = new AbortController(),
      version = id.current;
    cancel.current = () => ac.abort();
    // Empty the field before it leaves the page so browsers have nothing to offer to save.
    if (input.current) input.current.value = "";
    history.pushState({ passcrack: "result" }, "");
    document.title = "Result | PassCrack";
    go("result");
    requestAnimationFrame(() => heading.current?.focus());
    if (!navigator.onLine) return status("offline");
    status("checking");
    try {
      const data = await check(value, ac.signal, sent);
      if (id.current === version) {
        breach(data);
        status("done");
      }
    } catch {
      if (id.current === version && !ac.signal.aborted) status(navigator.onLine ? "failed" : "offline");
    }
  }

  const hit = !!b?.count,
    step = hit ? 0 : (r?.step ?? -1),
    grade = hit ? "Weak" : r?.grade;
  useEffect(() => {
    if (screen === "result" && grade) say(grade + ".");
  }, [screen, grade]);
  const speed = rate(target, gpu),
    argonOn = hashes[target][1] === 34000;
  const breachLine =
    state === "checking"
      ? "Checking known breaches."
      : state === "offline"
        ? "You're offline, so I couldn't check known breaches."
        : state === "failed"
          ? "I couldn't reach the breach list, so this is from patterns only."
          : b
            ? b.count
              ? "Seen " + n(b.count) + (b.count === 1 ? " time" : " times") + " in known breaches."
              : "Not in known breaches. That doesn't make it strong."
            : "";
  const reason = !r ? "" : hit ? "It is on lists of leaked passwords, so it would be one of the first guesses." : r.why;
  const kind = r ? which(r, hit) : "pattern";
  const log = r?.log ?? null;
  const time = (perSec: number) =>
    log === null
      ? "No estimate."
      : hit
        ? "Almost at once. It is on the lists tried first."
        : log >= limit
          ? "Longer than anyone can test."
          : cap(duration(log, perSec)) + ".";

  if (screen === "ask")
    return (
      <>
        <h1>How fast would a password fall?</h1>
        <p className="intro">Type a password.</p>
        <div className="entry">
          <input
            aria-label="Password"
            ref={input}
            type={show ? "text" : "password"}
            name="passcrack-sample"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            data-bwignore=""
            data-form-type="other"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            onChange={(e) => update(e.target.value)}
          />
          <button type="button" aria-pressed={show} onClick={() => reveal(!show)}>
            {show ? "Hide" : "Show"} password
          </button>
        </div>
        <button className="go" onClick={submit}>
          Check it
        </button>
        <p className="note">
          Nothing you type is saved or sent to me. When you press Check it, only the first 5 characters of a code made from
          it go to Have I Been Pwned, and the rest is matched here. Want proof? Turn off Wi-Fi: everything except the breach
          check still works.
        </p>
        {failed && <p>Local analysis is unavailable in this browser.</p>}
      </>
    );

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>
      <h1 className="verdict" ref={heading} tabIndex={-1}>
        {grade ? grade + "." : "Checking."}
      </h1>
      {r && (
        <>
          <p className="lead">{reason}</p>
          <p>{breachLine}</p>
          <p>First, {advice[kind][0][0].replace(/^./, (c) => c.toLowerCase())}</p>
          <dl className="times">
            <div>
              <dt>If someone tries at the login page</dt>
              <dd>
                {time(online)}{" "}
                <span className="note">
                  At {online} guesses a second on a site that never locks the account. Sites that follow NIST allow at most 100
                  wrong tries.
                </span>
              </dd>
            </div>
            <div>
              <dt>If the site&rsquo;s password list is stolen</dt>
              <dd>
                {time(speed)}{" "}
                <span className="note">
                  If it was stored as {hashes[target][0]} and guessed on {argonOn ? argon.gpu : gpus[gpu].name}
                  {argonOn ? " at " + argon.params : ""}: {perSecond(speed)} guesses a second.
                </span>
              </dd>
            </div>
          </dl>
          <p className="actions">
            <button
              onClick={() => {
                const d = tech.current!;
                d.open = true;
                d.querySelector("summary")?.focus();
                d.scrollIntoView({ block: "start" });
              }}
            >
              See everything
            </button>
            <button onClick={() => history.back()}>Check another</button>
          </p>

          <details name="more">
            <summary>Why?</summary>
            <p>{step >= 0 ? plain[step] : r.kind === "passphrase" ? phraseWhy : strongWhy}</p>
            {hit && r.step > 0 && <p>Even without the leak: {plain[r.step].replace(/^./, (c) => c.toLowerCase())}</p>}
            <p className="note">{r.pattern}</p>
          </details>

          <details name="more">
            <summary>What should I do?</summary>
            <ul className="advice">
              {advice[kind].map((t) => (
                <li key={t[0]}>
                  <Cite tip={t} />
                </li>
              ))}
              <li>
                <Cite tip={twoStep} />
              </li>
            </ul>
            <h2>Passkeys</h2>
            <p>
              <Cite tip={passkeys} />
            </p>
            <h2>If you reused it</h2>
            <p>
              <Cite tip={reused} />
            </p>
            <p>
              <a href="/passphrase/">Make a passphrase</a>
            </p>
          </details>

          <details name="more" ref={tech}>
            <summary>For the technical</summary>
            <p>
              Stored as{" "}
              <select aria-label="Hash" value={target} onChange={(e) => (pick(+e.target.value), copied(""))}>
                {hashes.map(([name], i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>{" "}
              and guessed on{" "}
              <select aria-label="GPU" value={gpu} onChange={(e) => rig(+e.target.value)} disabled={argonOn}>
                {gpus.map((g, i) => (
                  <option key={g.name} value={i}>
                    {g.name}
                  </option>
                ))}
              </select>
              : {time(speed)}
            </p>
            <p className="note">
              {argonOn ? (
                <>
                  Argon2id has no single rate. hashcat added it as mode 34000 in <a href={argon.release}>v7.0.0</a> (August
                  2025), and its speed depends on the memory, passes and lanes the site chose. The one public GPU figure is from{" "}
                  <a href={argon.source}>pull request #4284</a>: {argon.gpu} at about {n(argon.rate)} guesses a second at{" "}
                  {argon.params}.
                </>
              ) : (
                <>
                  {perSecond(speed)} guesses a second, from a{" "}
                  <a href={gpus[gpu].source}>hashcat {gpus[gpu].hashcat} benchmark</a>
                  {hashes[target][1] === 3200 ? ". I divide the cost 5 rate by 32 for cost 10" : ""}.
                </>
              )}
            </p>

            <h2>Check order</h2>
            <ol>
              {steps.map(([name, desc], i) => (
                <li key={name} className={step === i ? "chosen" : ""}>
                  <strong>{name}</strong>{" "}
                  <span>{step === i ? "Caught here" : step >= 0 && i > step ? "Not reached" : "No match"}</span>
                  <p>{desc}</p>
                  <pre className="cmd">{commands[i](hashes[target][1])}</pre>
                  {step === i && (
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(commands[i](hashes[target][1]));
                          copied("Copied");
                        } catch {
                          copied("Copy unavailable");
                        }
                      }}
                    >
                      {copy || "Copy command"}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <p className="note">These are generic commands for each step. I can&rsquo;t tell which list a particular attacker has.</p>

            <h2>Breach check</h2>
            <p>
              The password was turned into a SHA-1 code. Only its first 5 characters were sent. Hundreds of other passwords share
              them, so Have I Been Pwned can&rsquo;t tell which one you typed.
            </p>
            <p className="note">
              {prefix ? (
                <>
                  Sent <code>{prefix}</code>.{" "}
                </>
              ) : (
                "Nothing sent. "
              )}
              {b && (
                <>
                  Got back <code>{n(b.total)}</code> suffixes after removing padding.{" "}
                </>
              )}
              {breachLine}
            </p>

            <h2>Guesses</h2>
            <p>
              {log === null ? (
                "No estimate."
              ) : (
                <>
                  About 10<sup>{log.toFixed(1)}</sup> guesses
                  {r.zlog !== null && (
                    <>
                      {" "}
                      (zxcvbn alone: 10<sup>{r.zlog.toFixed(1)}</sup>)
                    </>
                  )}
                  . Above 10<sup>{limit}</sup> I stop putting a time on it.
                </>
              )}
            </p>
            <p className="note">
              Uniform upper bound: {r.length} × log₂({r.size}) = {r.bits.toFixed(1)} bits.
            </p>

            <h2>NIST SP 800-63B-4</h2>
            <p>
              {r.length} characters. At least 15 when the password is the only thing you log in with (
              {r.length >= 15 ? "passes" : "fails"}), at least 8 with a second factor ({r.length >= 8 ? "passes" : "fails"}).
              Blocklist: local lists {r.listed ? "fail" : "pass"}, breach data {b ? (hit ? "fails" : "passes") : "not checked"}.
            </p>

            <h2>Cost per guess</h2>
            <table>
              <thead>
                <tr>
                  <th>Hash</th>
                  <th>Mode</th>
                  <th>Guesses/s</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {hashes.map(([name, mode], i) => (
                  <tr key={name} className={i === target ? "chosen" : ""}>
                    <th scope="row">{name}</th>
                    <td data-label="Mode">{mode}</td>
                    <td data-label="Guesses/s">{perSecond(rate(i, gpu))}</td>
                    <td data-label="Time">{time(rate(i, gpu))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">
              Rates for {gpus[gpu].name}; the Argon2id row is the pull request figure on {argon.gpu}. Fast hashes assume no salt
              and one target. <a href="/how-it-works/">How I get these numbers</a>.
            </p>
          </details>
        </>
      )}
      {!r && !failed && <p className="lead">Scoring it here in your browser.</p>}
      {failed && <p>Local analysis is unavailable in this browser.</p>}
    </>
  );
}
