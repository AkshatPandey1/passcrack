"use client";

import { motion } from "framer-motion";
import {
  PasswordAnalysis,
  HASH_ALGOS,
  calculateCrackTime,
  formatCrackTime,
} from "@/lib/entropy";

interface Props {
  analysis: PasswordAnalysis | null;
}

const CHARSET_PILLS = [
  { key: "hasLowercase", label: "a–z", size: 26 },
  { key: "hasUppercase", label: "A–Z", size: 26 },
  { key: "hasDigits", label: "0–9", size: 10 },
  { key: "hasSymbols", label: "!@#", size: 33 },
] as const;

export default function EntropyCard({ analysis }: Props) {
  const entropy = analysis?.entropy ?? 0;
  const maxEntropy = 100;
  const barPct = Math.min((entropy / maxEntropy) * 100, 100);

  const strengthColor =
    !analysis ? "var(--fg-muted)" :
    entropy < 28 ? "var(--red)" :
    entropy < 40 ? "#f97316" :
    entropy < 60 ? "var(--yellow)" :
    "var(--green)";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className="card-hover"
      style={{
        backgroundColor: "var(--card)",
        border: "1px solid var(--card-border)",
        borderRadius: 12,
        padding: 24,
        height: "100%",
      }}
    >
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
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
          Entropy Analysis
        </p>

        {/* Big entropy number */}
        <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
          <span
            style={{
              fontSize: "3rem",
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontWeight: 300,
              color: strengthColor,
              lineHeight: 1,
              transition: "color 0.3s",
            }}
          >
            {entropy > 0 ? entropy.toFixed(1) : "—"}
          </span>
          {entropy > 0 && (
            <span
              style={{
                fontSize: "0.75rem",
                fontFamily: "var(--font-geist-mono)",
                color: "var(--fg-muted)",
                letterSpacing: "0.08em",
              }}
            >
              bits
            </span>
          )}
        </div>

        {/* Entropy bar */}
        <div
          style={{
            height: 3,
            backgroundColor: "var(--border)",
            borderRadius: 2,
            marginTop: 10,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${barPct}%`,
              backgroundColor: strengthColor,
              borderRadius: 2,
              transition: "width 0.5s cubic-bezier(0.4,0,0.2,1), background-color 0.3s",
              boxShadow: entropy > 0 ? `0 0 8px ${strengthColor}50` : "none",
            }}
          />
        </div>
      </div>

      {/* Charset pills */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
        {CHARSET_PILLS.map(({ key, label, size }) => {
          const active = analysis?.[key] ?? false;
          return (
            <div
              key={key}
              style={{
                padding: "3px 10px",
                borderRadius: 4,
                border: `1px solid ${active ? "var(--gold-border)" : "var(--border)"}`,
                backgroundColor: active ? "var(--gold-dim)" : "transparent",
                fontSize: "0.68rem",
                fontFamily: "var(--font-geist-mono)",
                color: active ? "var(--gold)" : "var(--fg-muted)",
                transition: "all 0.25s",
                opacity: active ? 1 : 0.4,
              }}
            >
              {label}
              <span style={{ marginLeft: 4, opacity: 0.6 }}>+{size}</span>
            </div>
          );
        })}
      </div>

      {/* Charset size */}
      {analysis && (
        <p
          style={{
            fontSize: "0.7rem",
            fontFamily: "var(--font-geist-mono)",
            color: "var(--fg-muted)",
            marginBottom: 20,
          }}
        >
          Charset:{" "}
          <span style={{ color: "var(--fg)" }}>{analysis.charsetSize}</span>{" "}
          · Length:{" "}
          <span style={{ color: "var(--fg)" }}>{analysis.length}</span>{" "}
          · Combos:{" "}
          <span style={{ color: "var(--fg)" }}>
            2<sup>{entropy.toFixed(0)}</sup>
          </span>
        </p>
      )}

      {/* Crack times per algorithm */}
      <div
        style={{
          borderTop: "1px solid var(--border)",
          paddingTop: 16,
        }}
      >
        <p
          style={{
            fontSize: "0.65rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color: "var(--fg-muted)",
            marginBottom: 12,
          }}
        >
          Avg. Brute-Force Time (1x RTX 4090, assumed)
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {HASH_ALGOS.map((algo) => {
            const t = analysis ? calculateCrackTime(analysis.entropy, algo.ratePerSec) : 0;
            const timeStr = analysis ? formatCrackTime(t) : "—";
            const isInstant = t < 60 && analysis;
            return (
              <div
                key={algo.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      backgroundColor: algo.safe ? "var(--green)" : "var(--red)",
                      display: "inline-block",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--fg)",
                    }}
                  >
                    {algo.label}
                  </span>
                  <span
                    style={{
                      fontSize: "0.65rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--fg-muted)",
                    }}
                  >
                    {algo.mode}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontFamily: "var(--font-geist-mono)",
                    color: isInstant ? "var(--red)" : algo.safe ? "var(--green)" : "var(--fg)",
                    fontWeight: isInstant ? 500 : 400,
                  }}
                >
                  {timeStr}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
