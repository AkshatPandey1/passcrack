# PassCrack

PassCrack is a browser-based password audit tool. You type a password and it estimates its entropy, checks it against the Have I Been Pwned (HIBP) Pwned Passwords corpus without sending the password, estimates brute-force time on a single high-end GPU for several hash algorithms, and shows the hashcat attack phases an attacker would likely run against it, in order, with the phase that would probably succeed highlighted.

All analysis runs in the browser. The only network request the page makes with password-derived data is the HIBP range query described below.

## What it does

- **Entropy estimate.** Detects which character classes are present (lowercase, uppercase, digits, symbols), sums their sizes into a charset size `N`, and computes `length * log2(N)` bits.
- **Breach check.** Queries the HIBP range API using k-anonymity and reports how many times the password appears in known breaches.
- **Crack-time table.** Average brute-force time for NTLM, MD5, SHA-1, SHA-256, bcrypt and Argon2id at assumed single-GPU hash rates.
- **Attack playbook.** Eight hashcat phases (dictionary, extended dictionary, rules, large rule sets, passphrases, very large lists, hybrid, mask), each with a runnable command, plus a simulated terminal that walks through them.

## How the breach check preserves privacy

1. The browser computes the SHA-1 hash of the password with the Web Crypto API.
2. Only the first 5 hex characters of that hash are sent to `https://api.pwnedpasswords.com/range/{prefix}`.
3. HIBP returns every hash suffix in its corpus that starts with that prefix, usually several hundred to a couple of thousand, each with an occurrence count.
4. The browser looks for the password's own suffix in that list. The full hash and the password never leave the page.

A 5-character prefix has about one million possible values, so each prefix is shared by a large set of unrelated passwords. HIBP cannot tell which of them, if any, you typed. That is the k-anonymity property.

The request also sends `Add-Padding: true`. Without padding, the size of the response varies by prefix and someone watching encrypted traffic could narrow down which prefix was requested. With padding, HIBP adds fake entries with a count of 0 so every response falls in the same size range. Padding entries are ignored when matching and when counting the bucket size shown in the UI.

Other measures:

- The request is made with `credentials: "omit"`, `referrerPolicy: "no-referrer"` and `cache: "no-store"`.
- The lookup is debounced (700 ms) and earlier in-flight requests are aborted, so a slow response for an old value cannot overwrite the result for the current one.
- The password is not logged, not written to `localStorage`, `sessionStorage` or cookies, and there is no analytics. The input has `autocomplete="off"` and `spellcheck={false}`.
- The simulated terminal shows the password as bullets, never as plaintext.
- A Content-Security-Policy limits `connect-src` to the page's own origin and `https://api.pwnedpasswords.com`, so the page cannot send data anywhere else.

## How crack-time estimates are computed

The keyspace for a password of length `L` drawn from a charset of size `N` is `N^L = 2^entropy`. On average a brute-force search finds the password after trying half the keyspace, so:

```
average time = 2^entropy / (2 * hashRate)
```

Hash rates are assumptions for one NVIDIA RTX 4090 at stock clocks. They come from a public hashcat v6.2.6 benchmark of that card ([Chick3nman, gist](https://gist.github.com/Chick3nman/32e662a5bb63bc4f51b847bb422222fd)):

| Algorithm | hashcat mode | Rate used | Source |
| --- | --- | --- | --- |
| NTLM | 1000 | 288.5 GH/s | benchmark |
| MD5 | 0 | 164.1 GH/s | benchmark |
| SHA-1 | 100 | 50.6 GH/s | benchmark |
| SHA-256 (unsalted) | 1400 | 22.0 GH/s | benchmark |
| bcrypt, cost 10 | 3200 | 5.75 kH/s | benchmark is 184.0 kH/s at cost 5, divided by 32 |
| Argon2id | 34000 | 800 H/s | rough estimate for m=64 MiB, t=3, p=1; not benchmarked |

The attack playbook and simulated terminal assume the target is an unsalted SHA-256 hash (`-m 1400`) at the 22.0 GH/s rate. The mask phase is marked as succeeding when the average brute-force time is under one week.

Assumptions worth stating plainly:

- One GPU. A rig of eight cards is roughly eight times faster. Cloud rental makes that cheap.
- The attacker brute-forces exactly the detected charset at exactly the right length. In practice they start with wordlists and rules, which recover most human-chosen passwords far faster than brute force.
- Hashes are unsalted. Salting does not slow a single-hash attack but prevents attacking many hashes at once.
- Benchmarks change with hashcat version, drivers and clocks. Treat the numbers as order-of-magnitude.

## The attack playbook

The playbook lists real hashcat commands with publicly available wordlists and rule files (rockyou, SecLists, Kaonashi, CrackStation, Weakpass, OneRuleToRuleThemAll, initstring's passphrase rules). Wordlist file paths are illustrative and depend on where you keep them. Masks are quoted so the shell does not expand `?`.

It is meant for auditing your own passwords, or hashes you are authorised to test, and for understanding why a password is weak. Which phase is marked "cracked" is a heuristic based on a small built-in common-password list, simple regex patterns for word-plus-suffix and passphrase shapes, the HIBP result and entropy thresholds. Nothing is actually cracked.

## Running it

Requires Node.js 20.9 or later.

```
npm install
npm run dev        # http://localhost:3000
```

Production build:

```
npm run build
npm start
```

The production build renders the page per request so that Next.js can attach a fresh CSP nonce to its scripts (see `proxy.ts`). Static security headers are set in `next.config.ts`.

## Limitations

- The entropy estimate is crude. It assumes every character was chosen uniformly at random from the detected charset, which is an upper bound. `Password1!` scores about 66 bits here but is one of the first guesses any cracker makes. A pattern-aware estimator such as [zxcvbn](https://github.com/dropbox/zxcvbn) models dictionary words, keyboard walks, dates, repeats and leet substitutions and gives much more realistic numbers.
- Non-ASCII characters are counted as symbols, which understates their contribution.
- The common-password list and the rule and passphrase detectors are small heuristics, not a real wordlist search.
- The Argon2id rate is an estimate, and bcrypt and Argon2 rates depend heavily on their cost parameters.
- If HIBP is unreachable the breach check is skipped and the playbook falls back to the other heuristics.

## Intended use

Use this to check passwords you own or are authorised to assess, and to learn how password cracking works. Do not type a password you are currently using on a shared or untrusted machine. If you host it, the HIBP lookup is the only external request; keep the CSP in place.

## License

MIT. See [LICENSE](LICENSE).
