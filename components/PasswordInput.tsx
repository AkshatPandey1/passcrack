"use client";

import { useState } from "react";
import { PasswordAnalysis } from "@/lib/entropy";

interface Props {
  value: string;
  onChange: (v: string) => void;
  analysis: PasswordAnalysis | null;
}

const STRENGTH_COLORS = ["", "#fb2c36", "#f97316", "#edb200", "#00c758", "#00c758"];
const STRENGTH_WIDTHS = ["0%", "20%", "40%", "60%", "80%", "100%"];

export default function PasswordInput({ value, onChange, analysis }: Props) {
  const [show, setShow] = useState(false);

  const score = analysis?.strengthScore ?? 0;
  const barColor = STRENGTH_COLORS[score];
  const barWidth = STRENGTH_WIDTHS[score];

  return (
    <div style={{ width: "100%" }}>
      {/* Input wrapper */}
      <div
        style={{
          position: "relative",
          width: "100%",
          backgroundColor: "var(--card)",
          border: "1px solid var(--card-border)",
          borderRadius: 12,
          transition: "border-color 0.2s, box-shadow 0.2s",
        }}
      >
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="enter a password to audit..."
          aria-label="Password to audit"
          name="audit-password"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="input-glow"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            outline: "none",
            padding: "20px 56px 20px 24px",
            fontSize: "1.25rem",
            fontFamily: "var(--font-geist-mono), monospace",
            color: value ? "var(--gold)" : "var(--fg-muted)",
            letterSpacing: value ? "0.08em" : "0.02em",
          }}
        />

        {/* Show/hide toggle */}
        <button
          type="button"
          aria-label={show ? "Hide password" : "Show password"}
          onClick={() => setShow((s) => !s)}
          style={{
            position: "absolute",
            right: 18,
            top: "50%",
            transform: "translateY(-50%)",
            background: "none",
            border: "none",
            padding: 4,
            color: "var(--fg-muted)",
            fontSize: "0.7rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            transition: "color 0.2s",
          }}
          onMouseEnter={(e) => ((e.target as HTMLElement).style.color = "var(--gold)")}
          onMouseLeave={(e) => ((e.target as HTMLElement).style.color = "var(--fg-muted)")}
        >
          {show ? "hide" : "show"}
        </button>
      </div>

      {/* Strength bar */}
      <div
        style={{
          height: 2,
          backgroundColor: "var(--border)",
          borderRadius: 2,
          marginTop: 8,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: barWidth,
            backgroundColor: barColor,
            borderRadius: 2,
            transition: "width 0.4s cubic-bezier(0.4,0,0.2,1), background-color 0.3s",
            boxShadow: barColor ? `0 0 8px ${barColor}60` : "none",
          }}
        />
      </div>

      {/* Stats row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: 8,
          paddingInline: 2,
        }}
      >
        <span
          style={{
            fontSize: "0.7rem",
            fontFamily: "var(--font-geist-mono)",
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: barColor || "var(--fg-muted)",
            transition: "color 0.3s",
          }}
        >
          {analysis ? analysis.strengthLabel : "—"}
        </span>
        <span
          style={{
            fontSize: "0.7rem",
            fontFamily: "var(--font-geist-mono)",
            color: "var(--fg-muted)",
            letterSpacing: "0.05em",
          }}
        >
          {value.length > 0 ? `${value.length} chars · ${analysis ? analysis.entropy.toFixed(1) : "0"} bits` : ""}
        </span>
      </div>
    </div>
  );
}
