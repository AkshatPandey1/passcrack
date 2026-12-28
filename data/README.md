# Data

Inputs for `scripts/dicts.mjs`, which writes `public/dicts/` at build time.

- `lists/`: top common-password lists by region from SecLists (MIT), pinned commit, pulled by `scripts/fetch-lists.mjs`.
- `names-in.txt`: given names of people with Indian citizenship, from a Wikidata query (CC0), lowercased, initials removed.
- `hinglish.txt`: Hindi words written in Latin letters, spelling-folded (see `fold` in `lib/patterns.ts`) and ranked by Hindi Wikipedia frequency. Built from the Dakshina dataset (Google Research, CC BY-SA 4.0) and Aksharantar (AI4Bharat). Licensed CC BY-SA 4.0 and shipped as its own file.
