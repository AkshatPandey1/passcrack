# PassCrack

[PassCrack](https://passcrack.akshatpandey.com) checks password strength in the browser. I use it to explain why a long password can still be predictable. Only test passwords you own. Avoid entering real credentials on a shared or untrusted machine.

## Build and test

Use Node 22.13.1 or a compatible newer release.

```sh
npm ci
npm test
npx tsc --noEmit
npm run build
npx playwright install chromium
node tests/browser.mjs
npm audit
npm start
```

For development run `npm run dev`. For Cloudflare Pages use `npm run build` and publish `out`. The build runs Next's static export and then writes the hashed asset list into the exported service worker. Running Next alone skips that last step. Use HTTPS or localhost. The first visit needs a connection to install the offline files.

Cloudflare reads `public/_headers` from the export. The local preview server doesn't apply these headers. The Chromium test serves the export with its CSP, substitutes synthetic breach data, checks three viewport sizes and writes screenshots to `../screens`. Set CHROME_PATH to use an existing Chromium executable.

## What the report means

A worker runs zxcvbn-ts with its common and English dictionaries and keyboard graphs. I combine the estimate with local checks for common entries, edited words, numeric endings, passphrases and other predictable text. A positive breach result takes precedence. The report copies a plain explanation. It doesn't run hashcat or produce commands. The step is a classification, not evidence that a particular rule file contains a match.

I flag familiar words and edits, the well-known horse and battery phrase and estimates below 10¹⁰ guesses as weak. I flag the remaining estimates below 10¹⁴ as predictable. Those thresholds are choices in this meter. A strong result can miss personal details and patterns in other languages. The model skips inputs longer than 256 UTF-16 units. The length check counts Unicode code points and the breach check uses the entire entry.

The timing table keeps zxcvbn's original guess estimate separate from the verdict. For each measured rate I show a tenth of the estimate through the full estimate divided by hashes per second. It's an illustration, with no calibrated confidence interval. At 10¹⁴ guesses I stop reporting pattern times. The uniform average assumes half of N^L guesses, where L is the length and N the combined printable ASCII classes present. L × log₂(N) is the corresponding upper bound in bits. I omit this calculation for other alphabets.

Rates in [lib/rates.ts](lib/rates.ts) come from hashcat v6.2.6-851 optimized benchmarks on [one RTX 5090](https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c) and [eight RTX 5090s](https://gist.github.com/ZephrFish/086b1700912cfedd9800405373a210fd). The eight-card figures are measured totals. I divide bcrypt cost 5 throughput by 32 for an estimate at cost 10. Neither source measures Argon2id. I assume one offline target and unsalted fast hashes. Salts prevent sharing work across accounts. Drivers, parameters and hardware affect throughput.

I compare length and blocklist results with [NIST SP 800-63B-4 §3.1.1.2](https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver). This can't establish compliance for another site's verifier. I use no character composition requirements.

## Privacy

- Web Crypto computes SHA-1 locally. Only the first five hexadecimal characters go to https://api.pwnedpasswords.com/range/ as a path suffix. I compare the remaining hash locally. The service sees your IP and the prefix. Several pauses while typing can disclose prefixes of partial entries.
- I send Add-Padding: true, discard zero-count padding and count real suffixes. Padding reduces the information available from response size. A missing match doesn't prove the entry is private.
- Requests omit credentials, use no-referrer and no-store, and reject redirects. I wait 700 ms after input, abort earlier lookups and ignore stale results. When the service is unavailable I report an unknown result.
- I don't log or persist passwords, hashes or replies. No cookies, local storage, session storage or analytics. The input disables autocomplete and spellcheck. It stays masked unless you show it. The polite status never echoes your entry.
- The service worker caches only listed same-origin app files. It ignores the breach API. The CSP restricts connections to this origin and api.pwnedpasswords.com.
- The generator uses crypto.getRandomValues and rejection sampling for independent draws from 7,776 words. It displays the phrase on request. Only “Use this” starts the normal check.

## Credits

[Electronic Frontier Foundation, large wordlist](https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt), with dice labels removed. [EFF copyright and attribution terms](https://www.eff.org/copyright). The file doesn't state a separate license version. Fonts are served locally with next/font via Fontsource. Pattern analysis uses [zxcvbn-ts](https://github.com/zxcvbn-ts/zxcvbn). Breach data comes from [Have I Been Pwned](https://haveibeenpwned.com/Passwords).

Project code is [MIT licensed](LICENSE).
