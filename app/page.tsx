"use client";

import { useState, useEffect, useMemo } from "react";
import { analyzePassword, PasswordAnalysis } from "@/lib/entropy";
import { checkHIBP, computeSHA256, sha1Hex } from "@/lib/hibp";
import { generateAttackPlan, AttackStep } from "@/lib/attack";

import CustomCursor from "@/components/CustomCursor";
import PasswordInput from "@/components/PasswordInput";
import Terminal from "@/components/Terminal";
import EntropyCard from "@/components/EntropyCard";
import BreachCard from "@/components/BreachCard";
import AttackPlaybook from "@/components/AttackPlaybook";
import HashComparison from "@/components/HashComparison";

interface BreachData {
  count: number | null;
  bucketSize: number | null;
  loading: boolean;
  error: string | null;
}

const EMPTY_BREACH: BreachData = { count: null, bucketSize: null, loading: false, error: null };

export default function Page() {
  const [password, setPassword] = useState("");
  const [hash, setHash] = useState("");
  const [sha1, setSha1] = useState("");
  const [breach, setBreach] = useState<BreachData>(EMPTY_BREACH);
  const [terminalKey, setTerminalKey] = useState(0);

  // Pure and cheap, so derive it during render instead of syncing state.
  const analysis = useMemo<PasswordAnalysis | null>(
    () => (password ? analyzePassword(password) : null),
    [password]
  );

  const attackPlan = useMemo<AttackStep[]>(
    () => (password && analysis ? generateAttackPlan(password, analysis, breach.count) : []),
    [password, analysis, breach.count]
  );

  // Local hashes for display. Guard against out-of-order resolution.
  useEffect(() => {
    if (!password) {
      setHash("");
      setSha1("");
      return;
    }
    let cancelled = false;
    Promise.all([computeSHA256(password), sha1Hex(password)]).then(([h256, h1]) => {
      if (cancelled) return;
      setHash(h256);
      setSha1(h1);
    });
    return () => {
      cancelled = true;
    };
  }, [password]);

  // Debounced HIBP range query. Earlier requests are aborted so a slow
  // response for an old value can never overwrite the result for the current one.
  useEffect(() => {
    setBreach(EMPTY_BREACH);
    if (!password) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setBreach({ ...EMPTY_BREACH, loading: true });
      try {
        const { count, bucketSize } = await checkHIBP(password, controller.signal);
        if (controller.signal.aborted) return;
        setBreach({ count, bucketSize, loading: false, error: null });
      } catch {
        if (controller.signal.aborted) return;
        setBreach({ ...EMPTY_BREACH, error: "HIBP API unavailable" });
      }
      setTerminalKey((k) => k + 1);
    }, 700);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [password]);

  return (
    <>
      <CustomCursor />

      <main
        style={{
          minHeight: "100vh",
          backgroundColor: "var(--bg)",
          color: "var(--fg)",
        }}
      >
        {/* Header */}
        <header
          style={{
            borderBottom: "1px solid var(--border)",
            padding: "20px 0",
          }}
        >
          <div
            style={{
              maxWidth: 960,
              margin: "0 auto",
              paddingInline: 24,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontStyle: "italic",
                  fontWeight: 300,
                  fontSize: "1.5rem",
                  color: "var(--gold)",
                  letterSpacing: "-0.01em",
                }}
              >
                PassCrack
              </span>
              <span
                style={{
                  fontSize: "0.6rem",
                  fontFamily: "var(--font-geist-mono)",
                  letterSpacing: "0.2em",
                  textTransform: "uppercase",
                  color: "var(--fg-muted)",
                }}
              >
                v1.0
              </span>
            </div>
            <a
              href="https://akshatpandey.com"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: "0.65rem",
                fontFamily: "var(--font-geist-mono)",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "var(--fg-muted)",
                textDecoration: "none",
                transition: "color 0.2s",
              }}
              onMouseEnter={(e) => ((e.target as HTMLElement).style.color = "var(--gold)")}
              onMouseLeave={(e) => ((e.target as HTMLElement).style.color = "var(--fg-muted)")}
            >
              akshatpandey.com ↗
            </a>
          </div>
        </header>

        {/* Hero */}
        <section
          style={{
            maxWidth: 960,
            margin: "0 auto",
            paddingInline: 24,
            paddingTop: 72,
            paddingBottom: 56,
            textAlign: "center",
          }}
        >
          <p
            style={{
              fontSize: "0.65rem",
              fontFamily: "var(--font-geist-mono)",
              letterSpacing: "0.3em",
              textTransform: "uppercase",
              color: "var(--gold)",
              marginBottom: 20,
            }}
          >
            Password Audit Tool
          </p>

          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontWeight: 300,
              fontSize: "clamp(2.8rem, 7vw, 5rem)",
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: "var(--fg)",
              marginBottom: 20,
            }}
          >
            See how attackers
            <br />
            <span style={{ color: "var(--gold)" }}>would crack your password</span>
          </h1>

          <p
            style={{
              fontSize: "0.88rem",
              color: "var(--fg-muted)",
              maxWidth: 480,
              margin: "0 auto 48px",
              lineHeight: 1.7,
              fontFamily: "var(--font-geist-sans)",
            }}
          >
            Audit your own passwords against real hashcat attack phases and the
            Have I Been Pwned breach corpus. Analysis runs in your browser. Only the
            first 5 characters of the password&apos;s SHA-1 hash are sent to Have I Been Pwned.
          </p>

          {/* Input */}
          <div style={{ maxWidth: 600, margin: "0 auto" }}>
            <PasswordInput
              value={password}
              onChange={setPassword}
              analysis={analysis}
            />
          </div>
        </section>

        {/* Content, only shown when a password is entered */}
        {password && (
          <section
            style={{
              maxWidth: 960,
              margin: "0 auto",
              paddingInline: 24,
              paddingBottom: 80,
              display: "flex",
              flexDirection: "column",
              gap: 24,
            }}
          >
            {/* Terminal */}
            <Terminal
              password={password}
              hash={hash}
              sha1={sha1}
              analysis={analysis}
              breachCount={breach.count}
              breachLoading={breach.loading}
              triggerKey={terminalKey}
            />

            {/* Entropy + Breach grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                gap: 24,
              }}
            >
              <EntropyCard analysis={analysis} />
              <BreachCard
                breachCount={breach.count}
                loading={breach.loading}
                error={breach.error}
                sha1={sha1}
                bucketSize={breach.bucketSize}
              />
            </div>

            {/* Attack playbook */}
            <AttackPlaybook steps={attackPlan} />

            {/* Hash comparison */}
            <HashComparison analysis={analysis} />
          </section>
        )}

        {/* Footer */}
        <footer
          style={{
            borderTop: "1px solid var(--border)",
            padding: "24px 0",
          }}
        >
          <div
            style={{
              maxWidth: 960,
              margin: "0 auto",
              paddingInline: 24,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: "0.65rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--fg-muted)",
                letterSpacing: "0.08em",
              }}
            >
              Built by{" "}
              <a
                href="https://akshatpandey.com"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", textDecoration: "none" }}
              >
                Akshat Pandey
              </a>{" "}
              · For auditing your own passwords
            </span>
            <span
              style={{
                fontSize: "0.65rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--fg-muted)",
                letterSpacing: "0.08em",
              }}
            >
              Breach data via{" "}
              <a
                href="https://haveibeenpwned.com"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", textDecoration: "none" }}
              >
                HaveIBeenPwned
              </a>
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}
