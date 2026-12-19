"use client";

import { motion } from "framer-motion";
import {
  HASH_ALGOS,
  PasswordAnalysis,
  calculateCrackTime,
  formatCrackTime,
  formatHashRate,
  BENCHMARK_SOURCE,
} from "@/lib/entropy";

interface Props {
  analysis: PasswordAnalysis | null;
}

export default function HashComparison({ analysis }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.4 }}
      className="card-hover"
      style={{
        backgroundColor: "var(--card)",
        border: "1px solid var(--card-border)",
        borderRadius: 12,
        padding: 24,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 20,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <p
          style={{
            fontSize: "0.65rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.2em",
            textTransform: "uppercase",
            color: "var(--gold)",
          }}
        >
          Hash Algorithm Comparison
        </p>
        <p
          style={{
            fontSize: "0.65rem",
            fontFamily: "var(--font-geist-mono)",
            color: "var(--fg-muted)",
            letterSpacing: "0.08em",
          }}
        >
          {BENCHMARK_SOURCE}
        </p>
      </div>

      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["Algorithm", "Mode", "Speed", "Avg. Time", "Safety", "Note"].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "8px 12px",
                    textAlign: "left",
                    fontSize: "0.62rem",
                    fontFamily: "var(--font-geist-mono)",
                    letterSpacing: "0.12em",
                    textTransform: "uppercase",
                    color: "var(--fg-muted)",
                    borderBottom: "1px solid var(--border)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {HASH_ALGOS.map((algo, i) => {
              const t = analysis ? calculateCrackTime(analysis.entropy, algo.ratePerSec) : 0;
              const timeStr = analysis ? formatCrackTime(t) : "—";
              const isInstant = analysis && t < 60;
              const isVeryLong = analysis && t > 86400 * 365 * 100;

              return (
                <motion.tr
                  key={algo.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.05 * i }}
                  style={{
                    borderBottom: "1px solid var(--border)",
                    backgroundColor:
                      algo.safe ? "var(--green-dim)" : "transparent",
                    transition: "background-color 0.2s",
                  }}
                >
                  <td
                    style={{
                      padding: "12px 12px",
                      fontSize: "0.8rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--fg)",
                      fontWeight: 500,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {algo.label}
                  </td>
                  <td
                    style={{
                      padding: "12px 12px",
                      fontSize: "0.7rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--gold)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {algo.mode}
                  </td>
                  <td
                    style={{
                      padding: "12px 12px",
                      fontSize: "0.72rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: algo.safe ? "var(--green)" : "var(--fg-muted)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {formatHashRate(algo.ratePerSec)}
                  </td>
                  <td
                    style={{
                      padding: "12px 12px",
                      fontSize: "0.75rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: isInstant
                        ? "var(--red)"
                        : isVeryLong
                        ? "var(--green)"
                        : "var(--fg)",
                      fontWeight: (isInstant || isVeryLong) ? 500 : 400,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {timeStr}
                  </td>
                  <td style={{ padding: "12px 12px" }}>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "2px 8px",
                        borderRadius: 4,
                        border: `1px solid ${algo.safe ? "var(--green)" : "var(--red)"}`,
                        backgroundColor: algo.safe ? "var(--green-dim)" : "var(--red-dim)",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.6rem",
                          fontFamily: "var(--font-geist-mono)",
                          letterSpacing: "0.1em",
                          textTransform: "uppercase",
                          color: algo.safe ? "var(--green)" : "var(--red)",
                        }}
                      >
                        {algo.safe ? "safe" : "unsafe"}
                      </span>
                    </div>
                  </td>
                  <td
                    style={{
                      padding: "12px 12px",
                      fontSize: "0.68rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--fg-muted)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {algo.note}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer note */}
      <p
        style={{
          fontSize: "0.65rem",
          fontFamily: "var(--font-geist-mono)",
          color: "var(--fg-muted)",
          marginTop: 16,
          lineHeight: 1.6,
          opacity: 0.6,
        }}
      >
        Speeds are assumptions for a single stock RTX 4090, taken from a public hashcat v6.2.6
        benchmark. bcrypt is scaled from the cost 5 benchmark to cost 10. The Argon2id rate is a rough
        estimate because hashcat 6.2.6 did not support Argon2 and the real rate depends on memory and
        time parameters. Times assume a brute force of the detected charset at this exact length and
        that the hash is unsalted. Real attackers use wordlists and rules first, so human-chosen
        passwords usually fall much faster than these numbers suggest.
      </p>
    </motion.div>
  );
}
