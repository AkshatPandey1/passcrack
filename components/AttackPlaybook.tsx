"use client";

import { motion } from "framer-motion";
import { AttackStep } from "@/lib/attack";

interface Props {
  steps: AttackStep[];
}

export default function AttackPlaybook({ steps }: Props) {
  const firstSuccess = steps.findIndex((s) => s.wouldSucceed);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.3 }}
      className="card-hover"
      style={{
        backgroundColor: "var(--card)",
        border: "1px solid var(--card-border)",
        borderRadius: 12,
        padding: 24,
      }}
    >
      <p
        style={{
          fontSize: "0.65rem",
          fontFamily: "var(--font-geist-mono)",
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          color: "var(--gold)",
          marginBottom: 20,
        }}
      >
        Attack Playbook
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {steps.map((step, i) => {
          const isActive = step.wouldSucceed;
          const isSkipped = firstSuccess !== -1 && i > firstSuccess;

          return (
            <motion.div
              key={step.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: isSkipped ? 0.35 : 1, x: 0 }}
              transition={{ duration: 0.3, delay: 0.1 * i }}
              style={{
                border: `1px solid ${isActive ? "var(--green)" : "var(--border)"}`,
                borderRadius: 10,
                padding: "16px 18px",
                backgroundColor: isActive ? "var(--green-dim)" : "transparent",
                transition: "all 0.3s",
              }}
            >
              {/* Step header */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontSize: "0.6rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: "var(--fg-muted)",
                      opacity: 0.6,
                      letterSpacing: "0.1em",
                    }}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span
                    style={{
                      fontSize: "0.85rem",
                      fontFamily: "var(--font-geist-mono)",
                      color: isActive ? "var(--green)" : "var(--fg)",
                      fontWeight: 500,
                      letterSpacing: "0.02em",
                    }}
                  >
                    {step.name}
                  </span>
                </div>

                {/* Status badge */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "3px 10px",
                    borderRadius: 4,
                    border: `1px solid ${isActive ? "var(--green)" : isSkipped ? "var(--border)" : "var(--border)"}`,
                    backgroundColor: isActive ? "var(--green-dim)" : "transparent",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.6rem",
                      fontFamily: "var(--font-geist-mono)",
                      letterSpacing: "0.12em",
                      textTransform: "uppercase",
                      color: isActive ? "var(--green)" : isSkipped ? "var(--fg-muted)" : "var(--fg-muted)",
                    }}
                  >
                    {isActive ? "cracked" : isSkipped ? "skipped" : "fails"}
                  </span>
                </div>
              </div>

              {/* Command block */}
              <div
                style={{
                  backgroundColor: "#0a0a0c",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: "10px 14px",
                  marginBottom: 10,
                  overflowX: "auto",
                }}
              >
                <pre
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-geist-mono)",
                    fontSize: "0.72rem",
                    color: "var(--gold)",
                    lineHeight: 1.6,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                  }}
                >
                  {step.command}
                </pre>
              </div>

              {/* Wordlist detail */}
              <p
                style={{
                  fontSize: "0.68rem",
                  fontFamily: "var(--font-geist-mono)",
                  color: "var(--fg-muted)",
                  marginBottom: 8,
                  lineHeight: 1.4,
                }}
              >
                {step.detail}
              </p>

              {/* Reason */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <span
                  style={{
                    fontSize: "0.65rem",
                    color: isActive ? "var(--green)" : "var(--fg-muted)",
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  {isActive ? "→" : "↳"}
                </span>
                <p
                  style={{
                    fontSize: "0.7rem",
                    fontFamily: "var(--font-geist-mono)",
                    color: isActive ? "var(--green)" : "var(--fg-muted)",
                    lineHeight: 1.5,
                  }}
                >
                  {isActive ? step.successReason : step.failReason}
                </p>
              </div>
            </motion.div>
          );
        })}

        {steps.length === 0 && (
          <p
            style={{
              fontSize: "0.75rem",
              fontFamily: "var(--font-geist-mono)",
              color: "var(--fg-muted)",
              textAlign: "center",
              padding: "24px 0",
            }}
          >
            Enter a password to generate an attack plan
          </p>
        )}
      </div>
    </motion.div>
  );
}
