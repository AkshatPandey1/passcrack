import { PasswordAnalysis, SHA256_RATE, calculateCrackTime, formatCrackTime, formatHashRate } from "./entropy";

export interface Wordlist {
  id: string;
  name: string;
  path: string;
  count: string;
  size: string;
  source: string;
}

export interface AttackStep {
  id: string;
  name: string;
  tool: string;
  command: string;
  wordlists: Wordlist[];
  rule?: string;
  detail: string;
  wouldSucceed: boolean;
  successReason: string;
  failReason: string;
}

// ─── Wordlist registry ────────────────────────────────────────────────────────

export const WORDLISTS: Record<string, Wordlist> = {
  rockyou: {
    id: "rockyou",
    name: "rockyou.txt",
    path: "/usr/share/wordlists/rockyou.txt",
    count: "14,344,384",
    size: "133 MB",
    source: "RockYou breach (2009)",
  },
  darkweb: {
    id: "darkweb",
    name: "darkweb2017-top10000.txt",
    path: "/usr/share/seclists/Passwords/darkweb2017-top10000.txt",
    count: "10,000",
    size: "67 KB",
    source: "SecLists: dark web leak compilation",
  },
  worst500: {
    id: "worst500",
    name: "500-worst-passwords.txt",
    path: "/usr/share/seclists/Passwords/500-worst-passwords.txt",
    count: "500",
    size: "3 KB",
    source: "SecLists: SecurityFocus worst passwords",
  },
  top1m: {
    id: "top1m",
    name: "10-million-password-list-top-1000000.txt",
    path: "/usr/share/seclists/Passwords/Common-Credentials/10-million-password-list-top-1000000.txt",
    count: "1,000,000",
    size: "8.5 MB",
    source: "SecLists: 10M password list top 1M",
  },
  kaonashi14m: {
    id: "kaonashi14m",
    name: "Kaonashi14M.txt",
    path: "~/wordlists/Kaonashi14M.txt",
    count: "14,344,391",
    size: "47.7 MB",
    source: "Kaonashi project, RootedCON 2019",
  },
  ignis: {
    id: "ignis",
    name: "ignis-10M.txt",
    path: "~/wordlists/ignis-10M.txt",
    count: "10,000,000",
    size: "89 MB",
    source: "Ignis breach compilation",
  },
  kaonashi: {
    id: "kaonashi",
    name: "Kaonashi.txt",
    path: "~/wordlists/Kaonashi.txt",
    count: "~1,000,000,000+",
    size: "2.35 GB",
    source: "Kaonashi full: statistically derived from real leaks",
  },
  crackstation_human: {
    id: "crackstation_human",
    name: "crackstation-human-only.txt",
    path: "~/wordlists/crackstation-human-only.txt",
    count: "1,493,677,782",
    size: "684 MB",
    source: "CrackStation: human-selected passwords only",
  },
  hashesorg: {
    id: "hashesorg",
    name: "hashesorg2019.txt",
    path: "~/wordlists/hashesorg2019.txt",
    count: "~1,500,000,000",
    size: "6.5 GB",
    source: "hashes.org: leaked plaintext compilation",
  },
  passphrase: {
    id: "passphrase",
    name: "passphrases.txt",
    path: "~/wordlists/passphrases.txt",
    count: "20,000,000",
    size: "248 MB",
    source: "initstring/passphrase-wordlist: common phrases and passphrases",
  },
  rockyou2021: {
    id: "rockyou2021",
    name: "rockyou2021.txt",
    path: "~/wordlists/rockyou2021.txt",
    count: "8,459,060,239",
    size: "92.7 GB",
    source: "RockYou2021: compiled from 4000+ data breaches",
  },
  weakpass3: {
    id: "weakpass3",
    name: "weakpass_3.txt",
    path: "~/wordlists/weakpass_3.txt",
    count: "9,317,766,244",
    size: "55.7 GB",
    source: "Weakpass 3: largest public wordlist compilation",
  },
};

// ─── Pattern detection ────────────────────────────────────────────────────────

const COMMON_PASSWORDS = new Set([
  "password", "123456", "password123", "admin", "letmein", "qwerty",
  "iloveyou", "monkey", "dragon", "master", "welcome", "sunshine",
  "princess", "football", "shadow", "superman", "michael", "baseball",
  "abc123", "111111", "1234567", "12345678", "123456789", "1234567890",
  "696969", "mustang", "access", "batman", "trustno1", "starwars",
  "passw0rd", "hello", "charlie", "donald", "password1", "qwerty123",
  "ninja", "azerty", "solo", "badboy", "thomas", "robert", "jessica",
  "ashley", "summer", "winter", "spring", "autumn", "1q2w3e",
]);

export function isInDictionary(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}

export function isRuleBasedCrackable(password: string): boolean {
  if (/^[a-zA-Z]{3,}[0-9!@#$%]{1,4}$/.test(password)) return true;
  if (/^[A-Z][a-z]{2,}[0-9!@#$%]{0,4}$/.test(password)) return true;
  if (/^[0-9]{1,3}[a-zA-Z]{3,}[0-9]{0,3}$/.test(password)) return true;
  const deleeted = password
    .toLowerCase()
    .replace(/@/g, "a").replace(/0/g, "o").replace(/1/g, "i")
    .replace(/3/g, "e").replace(/\$/g, "s").replace(/5/g, "s")
    .replace(/7/g, "t").replace(/4/g, "a");
  if (COMMON_PASSWORDS.has(deleeted)) return true;
  return false;
}

export function isPassphraseCrackable(password: string): boolean {
  // Spaces, common phrase patterns
  if (password.includes(" ") && password.split(" ").length >= 2) return true;
  // Long lowercase word sequences
  if (/^[a-z]{4,}[a-z]{4,}$/.test(password) && password.length <= 14) return true;
  return false;
}

/**
 * Build a hashcat mask that covers the detected charset at the password's
 * exact length. Returns the arguments to place after the hash file, with the
 * mask quoted so the shell does not glob-expand "?".
 */
export function getMaskArgs(analysis: PasswordAnalysis): string {
  const classes: string[] = [];
  if (analysis.hasLowercase) classes.push("?l");
  if (analysis.hasUppercase) classes.push("?u");
  if (analysis.hasDigits) classes.push("?d");
  if (analysis.hasSymbols) classes.push("?s");
  const len = Math.max(analysis.length, 1);

  if (classes.length === 0) return `'${"?a".repeat(len)}'`;
  if (classes.length === 1) return `'${classes[0].repeat(len)}'`;
  if (classes.length === 4) return `'${"?a".repeat(len)}'`;
  return `-1 '${classes.join("")}' '${"?1".repeat(len)}'`;
}

/** Average brute-force time against unsalted SHA-256 on the reference GPU. */
export function bruteForceSeconds(analysis: PasswordAnalysis): number {
  return calculateCrackTime(analysis.entropy, SHA256_RATE);
}

const ONE_WEEK = 7 * 86400;

export interface Classification {
  dictHit: boolean;
  ruleHit: boolean;
  phraseHit: boolean;
  extHit: boolean;
  massHit: boolean;
  bruteHit: boolean;
  cracked: boolean;
}

/**
 * Heuristic guess at which attack phase would recover the password first.
 * Shared by the playbook and the terminal so they always agree.
 */
export function classifyPassword(
  password: string,
  analysis: PasswordAnalysis,
  breachCount: number | null
): Classification {
  const dictHit = isInDictionary(password) || (breachCount !== null && breachCount > 0);
  const ruleHit = !dictHit && isRuleBasedCrackable(password);
  const phraseHit = !dictHit && !ruleHit && isPassphraseCrackable(password);
  const prior = dictHit || ruleHit || phraseHit;
  // Wordlist phases only make sense for passwords built around a word.
  // Short random strings are recovered by the mask attack instead.
  const wordLike = /[a-zA-Z]{4,}/.test(password);
  const extHit = !prior && wordLike && analysis.entropy < 38;
  const massHit = !prior && !extHit && wordLike && analysis.entropy < 50;
  const bruteHit = !prior && !extHit && !massHit && bruteForceSeconds(analysis) < ONE_WEEK;
  return {
    dictHit,
    ruleHit,
    phraseHit,
    extHit,
    massHit,
    bruteHit,
    cracked: dictHit || ruleHit || phraseHit || extHit || massHit || bruteHit,
  };
}

// ─── Attack plan ──────────────────────────────────────────────────────────────

export function generateAttackPlan(
  password: string,
  analysis: PasswordAnalysis,
  breachCount: number | null
): AttackStep[] {
  const { dictHit, ruleHit, phraseHit, extHit, massHit, bruteHit } =
    classifyPassword(password, analysis, breachCount);
  const rate = formatHashRate(SHA256_RATE);

  return [
    // ── Step 1: Quick hits ──────────────────────────────────────────────────
    {
      id: "quick-dict",
      name: "Quick Dictionary: Known Leaks",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt \\
  rockyou.txt \\
  darkweb2017-top10000.txt \\
  500-worst-passwords.txt \\
  10-million-password-list-top-1000000.txt`,
      wordlists: [
        WORDLISTS.rockyou,
        WORDLISTS.darkweb,
        WORDLISTS.worst500,
        WORDLISTS.top1m,
      ],
      detail: breachCount && breachCount > 0
        ? `HIBP: ${breachCount.toLocaleString()} occurrences · rockyou (14.3M) · darkweb2017 (10K) · worst-500 · top-1M`
        : "rockyou (14.3M) · darkweb2017 (10K) · 500-worst · top-1M SecLists",
      wouldSucceed: dictHit,
      successReason: breachCount && breachCount > 0
        ? `Seen ${breachCount.toLocaleString()} times in breach corpora. Known plaintexts are tried first.`
        : "Matches a common password from the built-in list. Cracked in milliseconds.",
      failReason: "Not found in any standard or leaked wordlist at this tier",
    },

    // ── Step 2: Extended dictionary ─────────────────────────────────────────
    {
      id: "extended-dict",
      name: "Extended Dictionary: Breach Compilations",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt \\
  Kaonashi14M.txt \\
  ignis-10M.txt \\
  Kaonashi.txt \\
  crackstation-human-only.txt \\
  hashesorg2019.txt`,
      wordlists: [
        WORDLISTS.kaonashi14m,
        WORDLISTS.ignis,
        WORDLISTS.kaonashi,
        WORDLISTS.crackstation_human,
        WORDLISTS.hashesorg,
      ],
      detail: "Kaonashi14M (14.3M) · ignis-10M · Kaonashi full · CrackStation human (1.5B) · hashes.org (1.5B)",
      wouldSucceed: extHit,
      successReason: `Word-based and low entropy (${analysis.entropy.toFixed(1)} bits). Likely present in a large breach compilation.`,
      failReason: "Unlikely to appear in roughly 4B combined breach entries",
    },

    // ── Step 3: Rule mutations, fast rule sets ──────────────────────────────────
    {
      id: "rule-fast",
      name: "Rule-Based Mutations: best64, then d3ad0ne",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt rockyou.txt Kaonashi14M.txt \\
  -r /usr/share/hashcat/rules/best64.rule
hashcat -a 0 -m 1400 hash.txt rockyou.txt Kaonashi14M.txt \\
  -r /usr/share/hashcat/rules/d3ad0ne.rule`,
      wordlists: [WORDLISTS.rockyou, WORDLISTS.kaonashi14m],
      rule: "best64.rule (~77 rules), then d3ad0ne.rule (~34K rules), run as separate passes",
      detail: `best64: ~2B candidates · d3ad0ne: ~980B candidates over 28.7M base words · ${rate}`,
      wouldSucceed: ruleHit,
      successReason: "Matches a common mutation (word plus digits, leet speak, prefix or suffix) covered by best64",
      failReason: "No common word base detected under best64 or d3ad0ne transforms",
    },

    // ── Step 4: Rule mutations, large rule sets ──────────────────────────────
    {
      id: "rule-nuclear",
      name: "Rule-Based Mutations: Large Rule Sets",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt rockyou.txt -r OneRuleToRuleThemAll.rule
hashcat -a 0 -m 1400 hash.txt rockyou.txt -r OneRuleToRuleThemStill.rule
hashcat -a 0 -m 1400 hash.txt rockyou.txt -r clem9669_medium.rule`,
      wordlists: [WORDLISTS.rockyou, WORDLISTS.kaonashi],
      rule: "OneRuleToRuleThemAll · OneRuleToRuleThemStill · clem9669_medium, one pass each",
      detail: "Each rule set runs as its own pass. Stacking several -r files multiplies the rule counts and is rarely practical.",
      wouldSucceed: false,
      successReason: "Complex mutation matched by OneRuleToRuleThemAll ruleset",
      failReason: "Password structure does not derive from any known word under comprehensive rule sets",
    },

    // ── Step 5: Passphrase attack ────────────────────────────────────────────
    {
      id: "passphrase",
      name: "Passphrase Attack",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt passphrases.txt -r passphrase-rule1.rule
hashcat -a 0 -m 1400 hash.txt passphrases.txt -r passphrase-rule2.rule`,
      wordlists: [WORDLISTS.passphrase],
      rule: "passphrase-rule1.rule · passphrase-rule2.rule (initstring/passphrase-wordlist)",
      detail: "passphrases.txt (~20M phrases) with spacing, case and suffix rules",
      wouldSucceed: phraseHit,
      successReason: "Matches a common passphrase pattern: spaces or a short run of lowercase words",
      failReason: "Not a recognizable passphrase pattern",
    },

    // ── Step 6: Nuclear lists ────────────────────────────────────────────────
    {
      id: "nuclear-lists",
      name: "Huge Lists: rockyou2021 + Weakpass 3",
      tool: "hashcat",
      command: `hashcat -a 0 -m 1400 hash.txt \\
  rockyou2021.txt \\
  weakpass_3.txt \\
  -r best64.rule`,
      wordlists: [WORDLISTS.rockyou2021, WORDLISTS.weakpass3],
      detail: "rockyou2021 (8.5B) + Weakpass 3 (9.3B) = ~17.8B base words, ~1.4T candidates with best64",
      wouldSucceed: massHit,
      successReason: `Word-based and ${analysis.entropy.toFixed(1)} bits. Likely covered by 17B+ entry lists with mutations.`,
      failReason: "Password not found even across 17B+ combined entries with mutations",
    },

    // ── Step 7: Hybrid (word + mask) ─────────────────────────────────────────
    {
      id: "hybrid",
      name: "Hybrid Attack: Wordlist + Mask",
      tool: "hashcat",
      command: `hashcat -a 6 -m 1400 --increment hash.txt rockyou.txt '?d?d?d?d'
hashcat -a 7 -m 1400 --increment hash.txt '?d?d?d?d' rockyou.txt`,
      wordlists: [WORDLISTS.rockyou],
      detail: "Appends, then prepends, 1 to 4 digits to every rockyou entry (--increment)",
      wouldSucceed: false,
      successReason: "Word + digit combination caught by hybrid attack",
      failReason: "Pattern too complex for hybrid word+mask combination",
    },

    // ── Step 8: Brute force ──────────────────────────────────────────────────
    {
      id: "brute-force",
      name: "Mask / Brute-Force Attack",
      tool: "hashcat",
      command: `hashcat -a 3 -m 1400 hash.txt ${getMaskArgs(analysis)}`,
      wordlists: [],
      detail: `Charset: ${analysis.charsetSize} · Length: ${analysis.length} · Keyspace: 2^${analysis.entropy.toFixed(0)} ≈ ${formatKeyspace(analysis.entropy)}`,
      wouldSucceed: bruteHit,
      successReason: `${analysis.entropy.toFixed(1)} bits. Average time ${formatCrackTime(bruteForceSeconds(analysis))} at ${rate}.`,
      failReason: `${analysis.entropy.toFixed(1)} bits. Average time ${formatCrackTime(bruteForceSeconds(analysis))} at ${rate} (one RTX 4090, SHA-256).`,
    },
  ];
}

function formatKeyspace(entropy: number): string {
  const n = Math.pow(2, entropy);
  if (n > 1e18) return `${(n / 1e18).toFixed(1)} quintillion`;
  if (n > 1e15) return `${(n / 1e15).toFixed(1)} quadrillion`;
  if (n > 1e12) return `${(n / 1e12).toFixed(1)} trillion`;
  if (n > 1e9) return `${(n / 1e9).toFixed(1)} billion`;
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} million`;
  return n.toFixed(0);
}
