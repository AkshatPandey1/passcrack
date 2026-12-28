"use client";
import { useRef, useEffect, useState, Fragment } from "react";
import type { Result } from "../lib/audit";
import { check, type Breach } from "../lib/hibp";
import { hashes, gpus, rate, argon, online, perSecond } from "../lib/rates";
import { take } from "../lib/handoff";
import { crackTime, breachLine as lineFor, strongNote, whyText, plain, listLine, sentLine, failedStatus, type Status } from "../lib/report";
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
const n = (x: number) => x.toLocaleString("en-US");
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
    [state, status] = useState<Status>(""),
    [ready, settle] = useState<"" | "full" | "limited">(""),
    [copy, copied] = useState(""),
    [failed, fail] = useState(false);

  useEffect(() => {
    // The worker fires "error" when something goes wrong inside it
    // (https://developer.mozilla.org/en-US/docs/Web/API/Worker/error_event). Treat that as fatal:
    // stop it, say so on either screen, and start a new one on the next Check another.
    const spawn = () => {
      const w = new Worker(new URL("../lib/meter.worker.ts", import.meta.url));
      worker.current = w;
      w.onmessage = (e) => {
        if (e.data.id !== id.current) return;
        result(e.data.result);
        settle(e.data.full ? "full" : e.data.limited ? "limited" : "");
      };
      w.onerror = () => {
        w.terminate();
        if (worker.current !== w) return;
        worker.current = null;
        fail(true);
      };
    };
    spawn();
    // A reload or a deep link never shows an old result: there is none to show.
    if (history.state?.passcrack) history.replaceState(null, "");
    const back = () => {
      cancel.current();
      id.current++;
      // Drop the last value the worker holds and hide the field again.
      if (worker.current) worker.current.postMessage({ id: id.current, value: "" });
      else {
        spawn();
        fail(false);
      }
      result(undefined);
      settle("");
      reveal(false);
      breach(undefined);
      status("");
      copied("");
      go("ask");
      document.title = "PassCrack: how safe is this password?";
      // The field is a fresh element on screen 1, so it is already empty.
      requestAnimationFrame(() => input.current?.focus());
    };
    addEventListener("popstate", back);
    // A phrase handed over from the generator fills the field. Nothing is sent until Check it.
    const handed = take();
    if (handed && input.current) {
      input.current.value = handed;
      update(handed);
      input.current.focus();
    }
    return () => {
      removeEventListener("popstate", back);
      cancel.current();
      worker.current?.terminate();
      worker.current = null;
    };
  }, []);

  // Typing scores locally in the worker. Nothing is sent anywhere.
  function update(value: string) {
    id.current++;
    result(undefined);
    settle("");
    worker.current?.postMessage({ id: id.current, value });
  }
  // One breach lookup per press, for the value in the field right now.
  async function submit() {
    const value = input.current?.value ?? "";
    if (!value) return input.current?.focus();
    // Score the exact value being checked. A password manager or script can set the field
    // without an input event (https://developer.mozilla.org/en-US/docs/Web/API/Element/input_event),
    // so the last onChange score may belong to another value, or there may be none.
    update(value);
    cancel.current();
    breach(undefined);
    copied("");
    const ac = new AbortController(),
      version = id.current;
    // A stalled connection gives up after 10 seconds and shows as a failed check.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, 10_000);
    cancel.current = () => {
      clearTimeout(timer);
      ac.abort();
    };
    // Empty the field before it leaves the page so browsers have nothing to offer to save.
    if (input.current) input.current.value = "";
    history.pushState({ passcrack: "result" }, "");
    document.title = "Result | PassCrack";
    go("result");
    requestAnimationFrame(() => heading.current?.focus());
    if (!navigator.onLine) {
      clearTimeout(timer);
      return status("offline");
    }
    status("checking");
    let started = false;
    try {
      const data = await check(value, ac.signal, () => {
        started = true;
      });
      if (id.current === version) {
        breach(data);
        status("done");
      }
    } catch {
      if (id.current === version && (timedOut || !ac.signal.aborted)) status(failedStatus(started, navigator.onLine));
    } finally {
      clearTimeout(timer);
    }
  }

  // The verdict waits for the other languages, or for word that they can't load.
  const final = r && ready ? r : undefined;
  const hit = !!b?.count,
    step = hit ? 0 : (final?.step ?? -1),
    grade = final && (hit ? "Weak" : final.grade);
  const speed = rate(target, gpu),
    argonOn = hashes[target][1] === 34000;
  const breachLine = lineFor(state, b, grade === "Strong");
  // Read out by the polite live region: the verdict, then how the breach check ended. Never the password.
  const stopped = failed && !final;
  const announce =
    screen !== "result"
      ? ""
      : [stopped ? "Not scored." : grade ? grade + "." : "", state && state !== "checking" ? breachLine : ""].filter(Boolean).join(" ");
  const reason = !final ? "" : hit ? "It is on lists of leaked passwords, so it would be one of the first guesses." : final.why;
  const kind = final ? which(final, hit) : "pattern";
  const log = final?.log ?? null;
  const time = (perSec: number | undefined) => crackTime(log, perSec, hit);
  // A pass on the local lists counts only once every dictionary has loaded.
  const blocklist = !final
    ? ""
    : final.listed
      ? "local lists fail"
      : ready === "full"
        ? "local lists pass"
        : ready === "limited"
          ? "local lists pass, checked against English and the built-in lists only"
          : "still checking the local lists";

  if (screen === "ask")
    return (
      <>
        <h1>How safe is this password?</h1>
        <p className="intro">Type a password.</p>
        <div className="entry">
          <input
            aria-label="Password"
            aria-describedby="sample-note"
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
        <p className="note" id="sample-note">
          Use an example, not a password you use. Nothing you type is saved or sent to me. When you press Check it, only the first 5 characters of a code made from
          it go to Have I Been Pwned, and the rest is matched here. Want proof? After your first visit, turn off Wi-Fi and
          reload: everything except the breach check still works.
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
        {grade ? grade + "." : stopped ? "Not scored." : "Checking."}
      </h1>
      {r && !final && !failed && <p className="lead">Checking more languages…</p>}
      {final && (
        <>
          <p className="lead">{reason}</p>
          {grade === "Strong" && <p className="note">{strongNote}</p>}
          {ready === "limited" && (
            <p className="note">
              I couldn&rsquo;t load the word lists for other languages, so this only checks English and the built-in lists.
            </p>
          )}
          {listLine(final, hit) && <p>{listLine(final, hit)}</p>}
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
            <p>{whyText(final, state, b, time(speed))}</p>
            {hit && final.step > 0 && <p>Even without the leak: {plain[final.step].replace(/^./, (c) => c.toLowerCase())}</p>}
            <p className="note">{final.pattern}</p>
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
            {state === "done" && b && (
              <p>
                The password was turned into a SHA-1 code. Only its first 5 characters were sent. Hundreds of other passwords
                share them, so the prefix alone doesn&rsquo;t show which one you typed. Have I Been Pwned still sees your IP
                address, as any website would.
              </p>
            )}
            <p className="note">
              {sentLine(state, b)} {state === "checking" ? "" : breachLine}
            </p>

            <h2>Guesses</h2>
            <p>
              {log === null ? (
                "No estimate."
              ) : (
                <>
                  About 10<sup>{log.toFixed(1)}</sup> guesses
                  {final.zlog !== null && (
                    <>
                      {" "}
                      (zxcvbn alone: 10<sup>{final.zlog.toFixed(1)}</sup>)
                    </>
                  )}
                  .
                </>
              )}
            </p>
            <p className="note">
              Uniform upper bound: {final.length} × log₂({final.size}) = {final.bits.toFixed(1)} bits.
            </p>

            <h2>NIST SP 800-63B-4</h2>
            <p>
              {final.length} characters. At least 15 when the password is the only thing you log in with (
              {final.length >= 15 ? "passes" : "fails"}), at least 8 with a second factor ({final.length >= 8 ? "passes" : "fails"}).
              Blocklist: {blocklist}, breach data {state === "done" && b ? (hit ? "fails" : "passes") : "not checked"}.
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
      {stopped && (
        <>
          <p className="lead">Local analysis stopped in this browser before it finished, so I can&rsquo;t score this one.</p>
          {state && state !== "checking" && <p>{breachLine}</p>}
          <p className="actions">
            <button onClick={() => history.back()}>Check another</button>
          </p>
        </>
      )}
    </>
  );
}
