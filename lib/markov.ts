// Letter trigram model. Trained at build time on the meter's own word lists
// (dictionary words and names in every bundled language, never leaked
// passwords), shipped as a 27x27x27 table of rounded costs (about 20 KB raw).
// Markov guessers (Narayanan and Shmatikov 2005, OMEN by Duermuth et al.
// 2015, Ma et al. 2014) try pronounceable strings long before random ones, so
// a pronounceable run of unknown letters ("aboodi", "shahrfibrayir") is much
// cheaper to guess than its length suggests. Cost is -log10 P, a rough rank.
const A = 27; // a-z plus boundary
const ix = (c: string) => (c === "^" ? 26 : c.charCodeAt(0) - 97);
export function train(words: Iterable<string>) {
  const n = new Float64Array(A * A * A);
  for (const w of words) {
    if (!/^[a-z]{2,}$/.test(w)) continue;
    const s = "^^" + w + "^";
    for (let k = 2; k < s.length; k++) n[(ix(s[k - 2]) * A + ix(s[k - 1])) * A + ix(s[k])]++;
  }
  // add-0.1 smoothing, then store cost in tenths of log10 units (Uint8)
  const t = new Uint8Array(A * A * A);
  for (let ctx = 0; ctx < A * A; ctx++) {
    let tot = 0;
    for (let c = 0; c < A; c++) tot += n[ctx * A + c] + 0.1;
    for (let c = 0; c < A; c++) t[ctx * A + c] = Math.min(255, Math.round(-Math.log10((n[ctx * A + c] + 0.1) / tot) * 10));
  }
  return t;
}
export function cost(t: Uint8Array, run: string) {
  const s = "^^" + run.toLowerCase() + "^";
  let c = 0;
  for (let k = 2; k < s.length; k++) c += t[(ix(s[k - 2]) * A + ix(s[k - 1])) * A + ix(s[k])];
  return c / 10;
}
