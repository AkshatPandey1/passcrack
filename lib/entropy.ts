export interface PasswordAnalysis {
  length: number;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasDigits: boolean;
  hasSymbols: boolean;
  charsetSize: number;
  entropy: number;
  strength: "very-weak" | "weak" | "moderate" | "strong" | "very-strong";
  strengthLabel: string;
  strengthScore: number; // 0-5
}

export function analyzePassword(password: string): PasswordAnalysis {
  const hasLowercase = /[a-z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasDigits = /[0-9]/.test(password);
  const hasSymbols = /[^a-zA-Z0-9]/.test(password);
  // Count code points, not UTF-16 code units, so emoji and other astral
  // characters are not double counted.
  const length = Array.from(password).length;

  let charsetSize = 0;
  if (hasLowercase) charsetSize += 26;
  if (hasUppercase) charsetSize += 26;
  if (hasDigits) charsetSize += 10;
  // 33 printable ASCII symbols including space (95 printable - 62 alphanumerics).
  // Non-ASCII characters are lumped in here too, which undercounts them.
  if (hasSymbols) charsetSize += 33;
  if (charsetSize === 0) charsetSize = 1;

  // Upper bound: assumes every character was picked uniformly at random from
  // the detected charset. Human-chosen passwords have far less entropy than this.
  const entropy = length * Math.log2(charsetSize);

  let strength: PasswordAnalysis["strength"];
  let strengthLabel: string;
  let strengthScore: number;

  if (entropy < 28) {
    strength = "very-weak";
    strengthLabel = "Very Weak";
    strengthScore = 1;
  } else if (entropy < 40) {
    strength = "weak";
    strengthLabel = "Weak";
    strengthScore = 2;
  } else if (entropy < 60) {
    strength = "moderate";
    strengthLabel = "Moderate";
    strengthScore = 3;
  } else if (entropy < 80) {
    strength = "strong";
    strengthLabel = "Strong";
    strengthScore = 4;
  } else {
    strength = "very-strong";
    strengthLabel = "Very Strong";
    strengthScore = 5;
  }

  return {
    length,
    hasLowercase,
    hasUppercase,
    hasDigits,
    hasSymbols,
    charsetSize,
    entropy,
    strength,
    strengthLabel,
    strengthScore,
  };
}

export function formatCrackTime(seconds: number): string {
  if (seconds < 0.001) return "instantly";
  if (seconds < 1) return `${(seconds * 1000).toFixed(0)}ms`;
  if (seconds < 60) return `${seconds.toFixed(1)} sec`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} hrs`;
  if (seconds < 86400 * 30) return `${(seconds / 86400).toFixed(0)} days`;
  if (seconds < 86400 * 365) return `${(seconds / (86400 * 30)).toFixed(0)} months`;
  if (seconds < 86400 * 365 * 1_000) return `${(seconds / (86400 * 365)).toFixed(0)} years`;
  if (seconds < 86400 * 365 * 1_000_000) return `${(seconds / (86400 * 365 * 1_000)).toFixed(0)}K years`;
  if (seconds < 86400 * 365 * 1_000_000_000) return `${(seconds / (86400 * 365 * 1_000_000)).toFixed(0)}M years`;
  return "> 1B years";
}

/**
 * Average time to brute-force the full keyspace at a fixed hash rate.
 * On average the right candidate is found after searching half the keyspace,
 * so the expected time is 2^entropy / (2 * hashRate).
 */
export function calculateCrackTime(entropy: number, hashRate: number): number {
  const combinations = Math.pow(2, entropy);
  return combinations / (2 * hashRate);
}

export interface HashAlgo {
  id: string;
  label: string;
  mode: string;
  ratePerSec: number;
  safe: boolean;
  note: string;
}

/**
 * Hash rates for a single NVIDIA RTX 4090 at stock clocks.
 *
 * Source: hashcat v6.2.6 benchmark of an RTX 4090 published by Chick3nman,
 * https://gist.github.com/Chick3nman/32e662a5bb63bc4f51b847bb422222fd
 *
 * These are assumptions for an order-of-magnitude estimate, not measurements
 * of any real attacker. Multi-GPU rigs scale roughly linearly.
 */
export const BENCHMARK_SOURCE =
  "RTX 4090, hashcat v6.2.6 benchmark (Chick3nman)";

export const HASH_ALGOS: HashAlgo[] = [
  {
    id: "ntlm",
    label: "NTLM",
    mode: "-m 1000",
    ratePerSec: 288_500_000_000, // 288.5 GH/s benchmark
    safe: false,
    note: "Windows legacy",
  },
  {
    id: "md5",
    label: "MD5",
    mode: "-m 0",
    ratePerSec: 164_100_000_000, // 164.1 GH/s benchmark
    safe: false,
    note: "Obsolete",
  },
  {
    id: "sha1",
    label: "SHA-1",
    mode: "-m 100",
    ratePerSec: 50_638_700_000, // 50,638.7 MH/s benchmark
    safe: false,
    note: "Deprecated",
  },
  {
    id: "sha256",
    label: "SHA-256",
    mode: "-m 1400",
    ratePerSec: 21_975_500_000, // 21,975.5 MH/s benchmark
    safe: false,
    note: "Unsalted",
  },
  {
    id: "bcrypt",
    label: "bcrypt (cost 10)",
    mode: "-m 3200",
    // Benchmark is 184.0 kH/s at cost 5 (32 iterations). Each cost step
    // doubles the work, so cost 10 is 32 times slower.
    ratePerSec: 5_750,
    safe: true,
    note: "Recommended",
  },
  {
    id: "argon2",
    label: "Argon2id",
    mode: "-m 34000",
    // Not in the v6.2.6 benchmark (hashcat added Argon2 in v7.0.0). Rough
    // estimate for m=64 MiB, t=3, p=1; the real rate depends on parameters.
    ratePerSec: 800,
    safe: true,
    note: "Best practice (rate estimated)",
  },
];

/** Rate used by the attack playbook and terminal, which target SHA-256 (-m 1400). */
export const SHA256_RATE =
  HASH_ALGOS.find((a) => a.id === "sha256")!.ratePerSec;

export function formatHashRate(rate: number): string {
  if (rate >= 1_000_000_000) return `${(rate / 1_000_000_000).toFixed(1)} GH/s`;
  if (rate >= 1_000_000) return `${(rate / 1_000_000).toFixed(1)} MH/s`;
  if (rate >= 1_000) return `${(rate / 1_000).toFixed(1)} kH/s`;
  return `${rate} H/s`;
}
