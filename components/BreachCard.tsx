"use client";

import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { useEffect } from "react";

interface Props {
  breachCount: number | null;
  loading: boolean;
  error: string | null;
  sha1: string;
  bucketSize: number | null;
}

export default function BreachCard({ breachCount, loading, error, sha1, bucketSize }: Props) {
  const count = useMotionValue(0);
  const displayCount = useTransform(count, Math.round);

  useEffect(() => {
    if (breachCount !== null && breachCount > 0) {
      const controls = animate(count, breachCount, {
        duration: 1.2,
        ease: "easeOut",
      });
      return controls.stop;
    } else {
      count.set(0);
    }
  }, [breachCount, count]);

  const severity =
    breachCount === null ? "neutral" :
    breachCount === 0 ? "safe" :
    breachCount < 100 ? "low" :
    breachCount < 10000 ? "medium" : "critical";

  const severityColor =
    severity === "safe" ? "var(--green)" :
    severity === "low" ? "var(--yellow)" :
    severity === "medium" ? "#f97316" :
    severity === "critical" ? "var(--red)" :
    "var(--fg-muted)";

  const severityLabel =
    severity === "safe" ? "Not Breached" :
    severity === "low" ? "Low Exposure" :
    severity === "medium" ? "Moderate Exposure" :
    severity === "critical" ? "Critical Exposure" :
    "Unchecked";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="card-hover"
      style={{
        backgroundColor: "var(--card)",
        border: "1px solid var(--card-border)",
        borderRadius: 12,
        padding: 24,
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <p
        style={{
          fontSize: "0.65rem",
          fontFamily: "var(--font-geist-mono)",
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          color: "var(--gold)",
          marginBottom: 8,
        }}
      >
        Breach Intel
      </p>

      {/* Big count */}
      <div style={{ marginBottom: 4 }}>
        {loading ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              className="pulse-dot"
              style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "var(--yellow)" }}
            />
            <span
              style={{
                fontSize: "0.8rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--yellow)",
                letterSpacing: "0.08em",
              }}
            >
              querying hibp...
            </span>
          </div>
        ) : breachCount !== null ? (
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <motion.span
              style={{
                fontSize: "3rem",
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                fontWeight: 300,
                color: severityColor,
                lineHeight: 1,
              }}
            >
              {breachCount > 0 ? (
                <motion.span>{displayCount}</motion.span>
              ) : (
                "0"
              )}
            </motion.span>
            <span
              style={{
                fontSize: "0.7rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--fg-muted)",
                letterSpacing: "0.06em",
              }}
            >
              {breachCount === 1 ? "exposure" : "exposures"}
            </span>
          </div>
        ) : (
          <span
            style={{
              fontSize: "3rem",
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontWeight: 300,
              color: "var(--fg-muted)",
              lineHeight: 1,
            }}
          >
            —
          </span>
        )}
      </div>

      {/* Severity label */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
        {!loading && breachCount !== null && (
          <>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: severityColor,
              }}
            />
            <span
              style={{
                fontSize: "0.7rem",
                fontFamily: "var(--font-geist-mono)",
                color: severityColor,
                letterSpacing: "0.08em",
              }}
            >
              {severityLabel}
            </span>
          </>
        )}
      </div>

      {/* Hash preview */}
      {sha1 && (
        <div
          style={{
            backgroundColor: "#0a0a0c",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "10px 14px",
            marginBottom: 20,
          }}
        >
          <p
            style={{
              fontSize: "0.6rem",
              fontFamily: "var(--font-geist-mono)",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--fg-muted)",
              marginBottom: 4,
            }}
          >
            SHA-1 (only the highlighted prefix is sent)
          </p>
          <p
            style={{
              fontSize: "0.68rem",
              fontFamily: "var(--font-geist-mono)",
              color: "var(--fg-muted)",
              wordBreak: "break-all",
              lineHeight: 1.5,
            }}
          >
            <span style={{ color: "var(--gold)" }}>{sha1.slice(0, 5).toUpperCase()}</span>
            <span style={{ opacity: 0.4 }}>{sha1.slice(5).toUpperCase()}</span>
          </p>
        </div>
      )}

      {/* k-Anonymity explanation */}
      <div
        style={{
          borderTop: "1px solid var(--border)",
          paddingTop: 16,
          marginTop: "auto",
        }}
      >
        <p
          style={{
            fontSize: "0.65rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "var(--fg-muted)",
            marginBottom: 10,
          }}
        >
          k-Anonymity Model
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[
            { step: "01", text: "SHA-1 hash computed locally in browser" },
            { step: "02", text: bucketSize !== null
                ? `First 5 hex chars sent. HIBP returned ${bucketSize.toLocaleString()} real suffixes plus padding.`
                : "First 5 hex chars sent. HIBP returns every suffix with that prefix, plus padding." },
            { step: "03", text: "Suffix matched locally. The password and full hash never leave the browser." },
          ].map(({ step, text }) => (
            <div key={step} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <span
                style={{
                  fontSize: "0.6rem",
                  fontFamily: "var(--font-geist-mono)",
                  color: "var(--gold)",
                  opacity: 0.6,
                  flexShrink: 0,
                  marginTop: 1,
                }}
              >
                {step}
              </span>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontFamily: "var(--font-geist-mono)",
                  color: "var(--fg-muted)",
                  lineHeight: 1.5,
                }}
              >
                {text}
              </span>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <p
          style={{
            fontSize: "0.65rem",
            fontFamily: "var(--font-geist-mono)",
            color: "var(--red)",
            marginTop: 8,
          }}
        >
          {error}
        </p>
      )}
    </motion.div>
  );
}
