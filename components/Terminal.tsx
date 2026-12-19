"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { PasswordAnalysis, SHA256_RATE, formatCrackTime, formatHashRate } from "@/lib/entropy";
import { classifyPassword, getMaskArgs, bruteForceSeconds } from "@/lib/attack";

interface TerminalLine {
  text: string;
  color: "default" | "gold" | "green" | "red" | "yellow" | "muted";
  delay: number;
}

interface Props {
  password: string;
  hash: string;
  sha1: string;
  analysis: PasswordAnalysis | null;
  breachCount: number | null;
  breachLoading: boolean;
  triggerKey: number;
}

// ─── Line builder ─────────────────────────────────────────────────────────────

function buildLines(
  password: string,
  hash: string,
  sha1: string,
  analysis: PasswordAnalysis,
  breachCount: number | null,
  breachLoading: boolean
): TerminalLine[] {
  const lines: TerminalLine[] = [];
  let delay = 0;

  function add(text: string, color: TerminalLine["color"] = "default", gap = 55) {
    lines.push({ text, color, delay });
    delay += gap;
  }
  function blank(gap = 80) { add("", "default", gap); }
  function prompt(cmd: string, gap = 110) {
    add(`┌──(user㉿kali)-[~]`, "muted", 35);
    add(`└─$ ${cmd}`, "gold", gap);
  }
  function section(label: string) {
    blank(60);
    add(`# ── ${label} ${"─".repeat(Math.max(0, 48 - label.length))}`, "muted", 50);
  }

  const shortHash = hash.slice(0, 32) + "...";
  // Never echo the plaintext into the simulated terminal. It is easy to
  // screenshot or screen-share, and the input field may be in hidden mode.
  const masked = "•".repeat(Math.min(analysis.length, 28));
  const speed = formatHashRate(SHA256_RATE);
  const bruteTime = formatCrackTime(bruteForceSeconds(analysis));

  const { dictHit, ruleHit, phraseHit, extHit, massHit, bruteHit, cracked } =
    classifyPassword(password, analysis, breachCount);

  // ── Device banner ─────────────────────────────────────────────────────────
  add(`hashcat (v6.2.6) starting: PassCrack simulation`, "muted", 50);
  add(``, "default", 40);
  add(`CUDA API (CUDA 12.0): Platform #1`, "muted", 45);
  add(`* Device #1: NVIDIA GeForce RTX 4090, 23868/24217 MB (128 MCU)`, "muted", 45);
  add(`* Device #2: [CPU] Intel Core i9-13900K (32 MCU)  [disabled]`, "muted", 45);
  blank(60);

  // ── Hash generation ───────────────────────────────────────────────────────
  section("PHASE 1: Hash Target");
  prompt(`echo -n "${masked}" | sha256sum`, 160);
  add(`${hash}  -`, "gold", 200);
  blank(60);
  add(`[*] Target hash: ${shortHash}`, "muted", 50);
  add(`[*] Hash type: SHA2-256 (-m 1400)`, "muted", 50);

  // ── HIBP check ────────────────────────────────────────────────────────────
  section("PHASE 2: Breach Database Query");
  prompt(`curl -s -H "Add-Padding: true" https://api.pwnedpasswords.com/range/${sha1.slice(0, 5).toUpperCase()}`, 350);
  add(`[*] Sent the 5-char SHA-1 prefix only. Suffix matched locally.`, "muted", 50);

  if (breachLoading) {
    add(`[~] Awaiting HaveIBeenPwned response...`, "yellow", 300);
  } else if (breachCount === null) {
    add(`[?] HIBP API unavailable, skipping breach check`, "muted", 200);
  } else if (breachCount > 0) {
    add(`[!] EXPOSED: seen ${breachCount.toLocaleString()} times in breach corpora`, "red", 200);
    add(`[!] Known plaintext. Any wordlist built from breaches will contain it.`, "red", 50);
  } else {
    add(`[✓] Not found in the Pwned Passwords corpus`, "green", 200);
  }

  // ── Phase 1: Quick dictionary ─────────────────────────────────────────────
  section("PHASE 3: Quick Dictionary (known leaks)");
  prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        rockyou.txt darkweb2017-top10000.txt \\
        500-worst-passwords.txt top-1M.txt`, 250);
  add(`Dictionary cache loaded:`, "muted", 45);
  add(`  rockyou.txt              14,344,384 entries   (133 MB)`, "muted", 40);
  add(`  darkweb2017-top10000.txt     10,000 entries   (67 KB)`, "muted", 40);
  add(`  500-worst-passwords.txt         500 entries   (3 KB)`, "muted", 40);
  add(`  top-1M.txt               1,000,000 entries   (8.5 MB)`, "muted", 40);
  blank(60);

  if (dictHit) {
    add(`${hash.slice(0, 40)}...`, "green", 60);
    add(`  └─ plaintext: ${masked}`, "green", 80);
    blank(50);
    add(`Session..........: hashcat`, "muted", 40);
    add(`Status...........: Cracked`, "green", 40);
    add(`Guess.Base.......: ${breachCount && breachCount > 0 ? "rockyou.txt (breach confirmed)" : "rockyou.txt"}`, "muted", 40);
    add(`Speed.#1.........: ${speed}`, "muted", 40);
    add(`Recovered........: 1/1 (100.00%) Digests`, "green", 40);
    add(`Time.Elapsed.....: 0 secs`, "green", 50);
    blank(60);
    add(`[✓] Cracked in Phase 3: password is extremely weak`, "green", 50);
  } else {
    add(`Status...........: Exhausted`, "red", 40);
    add(`Recovered........: 0/1 (0.00%) Digests`, "red", 40);
    add(`Candidates tested: 15,354,884`, "muted", 40);
    add(`Speed.#1.........: ${speed}`, "muted", 50);

    // ── Phase 2: Extended dictionary ──────────────────────────────────────
    section("PHASE 4: Extended Dictionary (breach compilations)");
    prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        Kaonashi14M.txt ignis-10M.txt Kaonashi.txt \\
        crackstation-human-only.txt hashesorg2019.txt`, 300);
    add(`Dictionary cache loaded:`, "muted", 45);
    add(`  Kaonashi14M.txt           14,344,391 entries  (47.7 MB)`, "muted", 40);
    add(`  ignis-10M.txt             10,000,000 entries  (89 MB)`, "muted", 40);
    add(`  Kaonashi.txt           ~1,000,000,000 entries  (2.35 GB)`, "muted", 40);
    add(`  crackstation-human-only  1,493,677,782 entries  (684 MB)`, "muted", 40);
    add(`  hashesorg2019.txt      ~1,500,000,000 entries  (6.5 GB)`, "muted", 40);
    blank(60);

    if (extHit) {
      add(`${hash.slice(0, 40)}...`, "green", 60);
      add(`  └─ plaintext: ${masked}`, "green", 80);
      blank(50);
      add(`Status...........: Cracked`, "green", 40);
      add(`Guess.Base.......: Kaonashi.txt / CrackStation human-only`, "muted", 40);
      add(`Recovered........: 1/1 (100.00%) Digests`, "green", 50);
      add(`[✓] Cracked in Phase 4: likely in an extended breach compilation`, "green", 50);
    } else {
      add(`Status...........: Exhausted`, "red", 40);
      add(`Recovered........: 0/1 (0.00%) Digests`, "red", 40);
      add(`Candidates tested: 4,018,022,173`, "muted", 50);

      // ── Phase 3: Rule mutations ──────────────────────────────────────────
      section("PHASE 5: Rule-Based Mutations (best64, d3ad0ne)");
      prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        rockyou.txt Kaonashi14M.txt \\
        -r best64.rule   # then again with -r d3ad0ne.rule`, 300);
      add(`Rules loaded: best64.rule (~77), then d3ad0ne.rule (~34K)`, "muted", 45);
      add(`Candidates...: ~2B (best64) + ~980B (d3ad0ne) over 28.7M base words`, "muted", 45);
      blank(60);

      if (ruleHit) {
        add(`${hash.slice(0, 40)}...`, "green", 60);
        add(`  └─ plaintext: ${masked}`, "green", 80);
        blank(50);
        add(`Status...........: Cracked`, "green", 40);
        add(`Guess.Base.......: rockyou.txt`, "muted", 40);
        add(`Guess.Mod........: Rules (best64)`, "muted", 40);
        add(`Recovered........: 1/1 (100.00%) Digests`, "green", 50);
        add(`[✓] Cracked in Phase 5: common word plus mutation`, "green", 50);
      } else {
        add(`Status...........: Exhausted`, "red", 40);
        add(`Recovered........: 0/1 (0.00%) Digests`, "red", 40);
        add(`Candidates tested: ~982,000,000,000`, "muted", 50);

        // ── Phase 4: Nuclear rules ──────────────────────────────────────────
        section("PHASE 6: Large Rule Sets (OneRuleToRuleThemAll, clem9669)");
        prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        rockyou.txt -r OneRuleToRuleThemAll.rule`, 300);
        add(`Rules loaded: OneRuleToRuleThemAll (~52K), one pass per rule set`, "muted", 45);
        add(`Candidates...: ~750B per rule set over rockyou.txt`, "muted", 45);
        blank(60);
        add(`Status...........: Exhausted`, "red", 40);
        add(`Recovered........: 0/1 (0.00%) Digests`, "red", 40);
        add(`Candidates tested: ~750,000,000,000`, "muted", 50);

        // ── Phase 5: Passphrase ─────────────────────────────────────────────
        section("PHASE 7: Passphrase Attack");
        prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        passphrases.txt -r passphrase-rule1.rule`, 300);
        add(`Wordlist.: passphrases.txt (~20,000,000 phrases)`, "muted", 45);
        add(`Rules....: passphrase-rule1.rule, then passphrase-rule2.rule`, "muted", 45);
        blank(60);

        if (phraseHit) {
          add(`${hash.slice(0, 40)}...`, "green", 60);
          add(`  └─ plaintext: ${masked}`, "green", 80);
          blank(50);
          add(`Status...........: Cracked`, "green", 40);
          add(`Guess.Base.......: passphrases.txt`, "muted", 40);
          add(`Recovered........: 1/1 (100.00%) Digests`, "green", 50);
          add(`[✓] Cracked in Phase 7: common passphrase pattern`, "green", 50);
        } else {
          add(`Status...........: Exhausted`, "red", 40);
          add(`Recovered........: 0/1 (0.00%) Digests`, "red", 50);

          // ── Phase 6: Nuclear lists ────────────────────────────────────────
          section("PHASE 8: Huge Lists (rockyou2021 + Weakpass 3)");
          prompt(`hashcat -a 0 -m 1400 ${hash.slice(0, 8)}... \\
        rockyou2021.txt weakpass_3.txt \\
        -r best64.rule -O`, 300);
          add(`Wordlist.: rockyou2021.txt (8,459,060,239 entries, 92.7 GB)`, "muted", 45);
          add(`Wordlist.: weakpass_3.txt  (9,317,766,244 entries, 55.7 GB)`, "muted", 45);
          add(`Total candidates with best64: ~1,400,000,000,000`, "muted", 45);
          blank(60);

          if (massHit) {
            add(`${hash.slice(0, 40)}...`, "green", 60);
            add(`  └─ plaintext: ${masked}`, "green", 80);
            blank(50);
            add(`Status...........: Cracked`, "green", 40);
            add(`Guess.Base.......: rockyou2021.txt / weakpass_3.txt`, "muted", 40);
            add(`Recovered........: 1/1 (100.00%) Digests`, "green", 50);
            add(`[✓] Cracked in Phase 8: caught by 17B+ entry compilation`, "green", 50);
          } else {
            add(`Status...........: Exhausted`, "red", 40);
            add(`Recovered........: 0/1 (0.00%) Digests`, "red", 50);

            // ── Phase 7: Hybrid ───────────────────────────────────────────
            section("PHASE 9: Hybrid Attack (word + mask)");
            prompt(`hashcat -a 6 -m 1400 -i ${hash.slice(0, 8)}... rockyou.txt '?d?d?d?d'
        hashcat -a 7 -m 1400 -i ${hash.slice(0, 8)}... '?d?d?d?d' rockyou.txt`, 300);
            add(`Mode -a 6: appending 1 to 4 digits to all rockyou entries`, "muted", 45);
            add(`Mode -a 7: prepending digit patterns to all rockyou entries`, "muted", 45);
            blank(60);
            add(`Status...........: Exhausted`, "red", 40);
            add(`Recovered........: 0/1 (0.00%) Digests`, "red", 50);

            // ── Phase 8: Brute force ──────────────────────────────────────
            section("PHASE 10: Mask / Brute-Force Attack");
            prompt(`hashcat -a 3 -m 1400 ${hash.slice(0, 8)}... ${getMaskArgs(analysis)}`, 300);
            add(`Charset size : ${analysis.charsetSize} characters`, "muted", 45);
            add(`Password len : ${analysis.length} characters`, "muted", 45);
            add(`Keyspace     : ${analysis.charsetSize}^${analysis.length} ≈ 2^${analysis.entropy.toFixed(0)} combinations`, "muted", 45);
            add(`Speed.#1.....: ${speed} (assumed, one RTX 4090)`, "muted", 45);
            blank(60);

            if (bruteHit) {
              add(`${hash.slice(0, 40)}...`, "green", 60);
              add(`  └─ plaintext: ${masked}`, "green", 80);
              blank(50);
              add(`Status...........: Cracked`, "green", 40);
              add(`Attack.Mode......: Brute-force (Mask)`, "muted", 40);
              add(`Recovered........: 1/1 (100.00%) Digests`, "green", 50);
              add(`[✓] Cracked in Phase 10: average time ${bruteTime}`, "green", 50);
            } else {
              add(`Status...........: Running... (average time: ${bruteTime})`, "yellow", 40);
              blank(60);
              add(`[!] All automated attack phases exhausted`, "yellow", 50);
              add(`[✓] Password resists the complete 10-phase attack chain`, "green", 50);
              add(`[✓] Entropy ${analysis.entropy.toFixed(1)} bits, average brute-force time: ${bruteTime}`, "green", 50);
            }
          }
        }
      }
    }
  }

  // ── Final summary ─────────────────────────────────────────────────────────
  blank(80);
  add(`═══════════════════════════════════════════════════════`, "muted", 50);
  if (cracked) {
    add(`  VERDICT: PASSWORD CRACKED`, "red", 50);
    add(`  This password would not survive a real-world attack.`, "red", 50);
  } else {
    add(`  VERDICT: NOT CRACKED`, "green", 50);
    add(`  Password survived all 10 attack phases.`, "green", 50);
  }
  add(`═══════════════════════════════════════════════════════`, "muted", 50);
  blank(60);
  add(`┌──(user㉿kali)-[~]`, "muted", 35);
  add(`└─$ `, "gold", 0);

  return lines;
}

const COLOR_MAP: Record<string, string> = {
  gold: "var(--gold)",
  green: "var(--green)",
  red: "var(--red)",
  yellow: "var(--yellow)",
  muted: "var(--fg-muted)",
  default: "var(--fg)",
};

// ─── Terminal component ───────────────────────────────────────────────────────

export default function Terminal({
  password,
  hash,
  sha1,
  analysis,
  breachCount,
  breachLoading,
  triggerKey,
}: Props) {
  const [visibleCount, setVisibleCount] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [currentPhase, setCurrentPhase] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const allLines = useMemo(() => {
    if (!password || !hash || !analysis) return [];
    return buildLines(password, hash, sha1, analysis, breachCount, breachLoading);
    // Rebuild only when the debounced lookup finishes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerKey]);

  // Detect current phase from visible lines for the status bar
  useEffect(() => {
    const visible = allLines.slice(0, visibleCount);
    const phases = visible.filter((l) => l.text.startsWith("# ── PHASE"));
    if (phases.length > 0) {
      const last = phases[phases.length - 1].text;
      setCurrentPhase(last.replace("# ── ", "").replace(/ ─+$/, "").trim());
    }
  }, [visibleCount, allLines]);

  useEffect(() => {
    if (allLines.length === 0) {
      setVisibleCount(0);
      setIsRunning(false);
      setCurrentPhase("");
      return;
    }

    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setVisibleCount(0);
    setIsRunning(true);
    setCurrentPhase("");

    allLines.forEach((line, i) => {
      const t = setTimeout(() => setVisibleCount(i + 1), line.delay);
      timersRef.current.push(t);
    });

    const doneDelay = (allLines[allLines.length - 1]?.delay ?? 0) + 600;
    const done = setTimeout(() => {
      setIsRunning(false);
      setCurrentPhase("");
    }, doneDelay);
    timersRef.current.push(done);

    return () => timersRef.current.forEach(clearTimeout);
  }, [allLines]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [visibleCount]);

  const isEmpty = !password || !hash;

  return (
    <div
      className="terminal-scanlines"
      style={{
        backgroundColor: "#0a0a0c",
        border: "1px solid var(--card-border)",
        borderRadius: 12,
        overflow: "hidden",
        width: "100%",
      }}
    >
      {/* Title bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "12px 16px",
          borderBottom: "1px solid var(--border)",
          backgroundColor: "#0d0d0f",
        }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#ff5f57" }} />
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#febc2e" }} />
          <div style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#28c840" }} />
        </div>

        <span
          style={{
            flex: 1,
            textAlign: "center",
            fontSize: "0.68rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "var(--fg-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {isRunning && currentPhase ? currentPhase : "hashcat: 10-phase attack simulation"}
        </span>

        {isRunning && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <div
              className="pulse-dot"
              style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "var(--green)" }}
            />
            <span
              style={{
                fontSize: "0.62rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--green)",
                letterSpacing: "0.08em",
              }}
            >
              running
            </span>
          </div>
        )}
      </div>

      {/* Terminal body */}
      <div
        ref={scrollRef}
        style={{
          padding: "20px 24px",
          minHeight: 380,
          maxHeight: 520,
          overflowY: "auto",
          fontFamily: "var(--font-geist-mono), monospace",
          fontSize: "0.76rem",
          lineHeight: 1.75,
        }}
      >
        {isEmpty ? (
          <div>
            <span style={{ color: "var(--gold)" }}>┌──(user㉿kali)-[~]</span>
            <br />
            <span style={{ color: "var(--gold)" }}>└─$ </span>
            <span className="cursor-blink" style={{ color: "var(--gold)" }}>▋</span>
            <br />
            <br />
            <span style={{ color: "var(--fg-muted)", opacity: 0.4, fontSize: "0.72rem" }}>
              # enter a password above to begin the 10-phase attack simulation
            </span>
            <br />
            <span style={{ color: "var(--fg-muted)", opacity: 0.3, fontSize: "0.72rem" }}>
              # phases: quick-dict → extended-dict → rule-mutations → nuclear-rules →
            </span>
            <br />
            <span style={{ color: "var(--fg-muted)", opacity: 0.3, fontSize: "0.72rem" }}>
              #         passphrase → nuclear-lists → hybrid → brute-force
            </span>
          </div>
        ) : (
          <>
            {allLines.slice(0, visibleCount).map((line, i) => (
              <div key={i}>
                {line.text === "" ? (
                  <br />
                ) : (
                  <span style={{ color: COLOR_MAP[line.color] }}>{line.text}</span>
                )}
              </div>
            ))}
            {isRunning && (
              <span className="cursor-blink" style={{ color: "var(--gold)" }}>▋</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
