# PassCrack

[PassCrack](https://passcrack.akshatpandey.com) checks password strength in the browser. I use it to explain why a long password can still be predictable. Only test passwords you own. Avoid entering real credentials on a shared or untrusted machine.

## Build and test

Use Node 22.13.1 or a compatible newer release.

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npx playwright install chromium
cd out && python3 -m http.server 3400   # in a second terminal
node tests/browser.mjs
node scripts/measure.mjs 5
```

`npm test` runs the unit tests in `tests/*.test.ts`. `tests/browser.mjs` drives Chromium against the export on port 3400 (set BASE to change it, CHROME_PATH to use an existing Chromium, SHOTS for the screenshot folder, default `../screens`). It adds the CSP from `out/_headers`, replaces Have I Been Pwned with synthetic data and checks three widths, keyboard use, a failed dictionary load and offline use. `scripts/measure.mjs [runs]` is the bench: first-load bytes, time to first score under 4x CPU throttling, time until the lazy dictionaries change a score, heap, and an offline check.

For development run `npm run dev`. For Cloudflare Pages run `npm run build` and publish `out`. The build makes the dictionaries, runs Next's static export, then writes the hashed asset list into the exported service worker. Cloudflare reads `public/_headers`. Use HTTPS or localhost.

## How it scores

A worker runs zxcvbn-ts with its common and English dictionaries, hand lists and pattern matchers for the five most spoken languages (English, Mandarin, Hindi, Spanish and Arabic), such as pinyin names, Hindi words in English letters, Arabizi, mobile number shapes and 520/1314 codes. After the first keystroke it fetches dictionaries for 20 more languages and the EFF list from this site and scores again. Until they load, the result screen says "Checking more languages…". If they can't load, the result says it only covers English and the built-in lists. Inputs over 256 UTF-16 units are not scored.

Phrases are priced by their words: each word at its own price, capped at log10(7776) for an EFF list word; two or three words found in the CMU meter's Wikipedia phrase list at one pick from that list; a repeated block once, plus a small charge; a famous Shakespeare line, a proverbial phrase or a common saying at one pick from its list. Before that the input is cleaned: zero-width and other format characters, variation selectors and surrounding spaces are dropped for one rule, punctuation counts as a separator, keycap emoji count as their digit plus one rule, and an ending or prefix of digits, years, symbols or emoji is priced on its own. Look-alike swaps (0 for o, 3 for e and so on, as in hashcat's leetspeak rules) are undone at one rule per swap type, and run-together or CamelCase words are split with a word-break search over the zxcvbn word lists. A leading capital, title case, all caps, a trailing year or symbol each cost one hashcat rule; a capital anywhere else costs what Wheeler's capital count says, so a capital never makes a password cheaper. Where the word-sequence model in [lib/ngram.ts](lib/ngram.ts) prices the words lower, its price wins. Emoji are priced per grapheme by how often they are used. Sources are cited next to each rule in [lib/audit.ts](lib/audit.ts): Wheeler (USENIX Security 2016), Rao, Jha and Kini (CODASPY 2013), Kuo, Romanosky and Cranor (SOUPS 2006), Golla, Detering and Dürmuth (USEC 2017), Norvig's word segmentation chapter, and the hashcat rule and combinator docs. The worker sets `phraseModel.log10` to the n-gram model once `ngram.bin` loads; without it the word prices above still apply.

Below 10¹⁰ guesses, or with a familiar edit, a password is Weak. Below 10¹⁴ it is Predictable. Above that it is Strong, which only means my checks ran out of evidence. Times are always 10^guesses divided by the rate for the chosen hash and hardware, so a Strong password stored as NTLM can still fall in seconds. Very long times are shown as rough numbers, worked out in log space so very long inputs still get one. The meter only describes a password. It never builds guesses, wordlists or rules for the one you typed; the hashcat commands it shows are generic.

Rates in [lib/rates.ts](lib/rates.ts) are hashcat benchmarks for nine GPU options (RTX 5090, eight RTX 5090s, RTX 4090, 4080 SUPER, 4070 Ti, 3090, RX 7900 XT, H100 PCIe, A100 PCIe), each linked to its public benchmark run. bcrypt cost 10 is the cost 5 rate divided by 32. Argon2id has no single rate. hashcat added it as mode 34000 in v7.0.0, and the only public GPU figure is from [pull request #4284](https://github.com/hashcat/hashcat/pull/4284): about 1,667 guesses a second on an RTX 4090 at m=64 MiB, t=3, p=1. Fast hashes assume no salt and one target.

I compare length and blocklist results with [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver). That doesn't establish compliance for another site.

## Privacy

- Nothing is sent while typing. The breach check runs once when you press Check it.
- Web Crypto computes SHA-1 locally and only the first five hex characters go to `https://api.pwnedpasswords.com/range/` (k-anonymity). The rest is matched here. I send `Add-Padding: true` and discard the zero-count padding. Requests omit credentials, use no-referrer and no-store, and reject redirects.
- The result says whether the password was seen, not seen, still being checked, unreachable or skipped offline. It only says "not found" after a lookup that succeeded.
- No cookies, storage or analytics. The field is emptied before the result screen and masked again when you come back. The worker keeps the latest value only until the dictionaries load, and drops it when you leave the result or clear the field.
- The service worker precaches the app, the dictionaries and the EFF list, so everything except the breach check works offline after the first visit. It never touches the breach API. The CSP allows connections only to this origin and api.pwnedpasswords.com. It allows no inline script except the ones the build emits: `scripts/csp.mjs` runs after `next build` and writes their sha256 hashes into `out/_headers`.
- The passphrase page draws words from the EFF list with `crypto.getRandomValues` and rejection sampling.

## Credits

[EFF large wordlist](https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt), with dice labels removed ([terms](https://www.eff.org/copyright)). Pattern analysis uses [zxcvbn-ts](https://github.com/zxcvbn-ts/zxcvbn) and its language packs. Common-password lists from [SecLists](https://github.com/danielmiessler/SecLists). Common phrases from the [CMU data-driven password meter](https://github.com/cupslab/password_meter) (`dictionary-phrases-compressed.txt`, Copyright 2017-2021 by Felicia Alfieri, Maung Aung, Lujo Bauer, Nicolas Christin, Jessica Colnago, Lorrie Faith Cranor, Henry Dixon, Pardis Emami Naeini, Hana Habib, Noah Johnson, William Melicher, Michael Stroucken, Josh Tan, and Blase Ur. [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), copy in [LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt)). Shakespeare lines from John Bartlett's [Familiar Quotations](https://www.gutenberg.org/ebooks/27889), 9th edition, 1905 (public domain). Emoji order from the [Emoji Sentiment Ranking 1.0](https://www.clarin.si/repository/xmlui/handle/11356/1048) (Kralj Novak, Smailović, Sluban and Mozetič, PLOS ONE 2015, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), emoji column only, shipped as its own file. Proverbial phrases from Wikipedia's [List of proverbial phrases](https://en.wikipedia.org/wiki/List_of_proverbial_phrases) (revision 1392169211, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), shipped as its own file. Word counts from the Google Books Ngram dataset, English v3 (20200217), Google, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), from 1970 on, top 40,000 words, quantised. Word-pair and triple counts from English sentences by Tatoeba contributors ([tatoeba.org](https://tatoeba.org)), [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/); counts only, no sentences; export of 26 December 2026. Breach data from [Have I Been Pwned](https://haveibeenpwned.com/Passwords). Fonts are served locally via Fontsource.

Project code is [MIT licensed](LICENSE). The MIT licence does not cover `data/` or the generated dictionary files (`public/dicts/`, `public/ngram.bin`), which keep their own licences as listed above and in [data/README.md](data/README.md).
