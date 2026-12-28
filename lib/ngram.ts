// Word n-gram price for natural-language passphrases ("today is a good day").
// Users pick phrases the way language runs, not uniformly: Bonneau and
// Shutova (USEC 2012) found Amazon PayPhrase choices follow natural-language
// bigram frequencies, though less skewed than bigrams in English text, and Rao, Jha and Kini (CODASPY 2013) and Sparell and
// Simovits (IACR ePrint 2016/246) cracked long passphrases far faster than
// exhaustive search with grammar and Markov word models. So a phrase is
// priced by its probability under a word model, turned into a guess rank with
// the Monte Carlo method of Dell'Amico and Filippone (CCS 2015).
//
// Model file: public/ngram.bin, built by scripts/ngram.mjs. Unigrams are
// Google Books Ngram counts (English 20200217, CC BY 3.0); bigrams and
// trigrams are Tatoeba English sentences (CC BY 2.0 FR). Smoothing is
// interpolated absolute discounting (Ney, Essen and Kneser 1994), which stays
// a proper distribution after pruning, so the build can sample from it.

export type Ngram = {
  vocab: Map<string, number>;
  words: string[];
  uni: Float64Array; // P(w), sums to 1 over the vocabulary
  cum: Float64Array; // running sum of uni, for sampling
  D: number;
  bi: Table; // history v (BOS = V)
  tri: Table; // history u * (V + 1) + v
  ranks: Map<number, Int16Array>; // length -> [log10 P, log10 rank, ...] in hundredths, P falling
};
// Flat tables keep the heap small in the worker: history keys sorted, with
// their continuations in one shared pair of arrays (off[h] .. off[h + 1]).
type Table = {
  keys: Float64Array;
  total: Float64Array;
  lambda: Float64Array; // backoff weight left after discounting and pruning
  off: Int32Array;
  ws: Int32Array;
  cs: Int32Array;
};

// Encoding helpers shared with the build script.
export function writeVarint(out: number[], n: number) {
  while (n >= 128) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
}
function reader(buf: Uint8Array) {
  let i = 0;
  return {
    get pos() {
      return i;
    },
    u() {
      let n = 0,
        m = 1,
        b;
      do {
        b = buf[i++];
        n += (b & 127) * m;
        m *= 128;
      } while (b & 128);
      return n;
    },
    s() {
      const n = this.u();
      return n % 2 ? -(n + 1) / 2 : n / 2; // zigzag
    },
    bytes(n: number) {
      i += n;
      return buf.subarray(i - n, i);
    },
  };
}
export const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
export const MAGIC = "PCNG1";

function table(r: ReturnType<typeof reader>, D: number): Table {
  const nh = r.u();
  const keys = new Float64Array(nh),
    total = new Float64Array(nh),
    lambda = new Float64Array(nh),
    off = new Int32Array(nh + 1);
  let ws = new Int32Array(1024),
    cs = new Int32Array(1024),
    n = 0,
    key = 0;
  for (let h = 0; h < nh; h++) {
    keys[h] = key += r.u();
    total[h] = r.u();
    const k = r.u();
    if (n + k > ws.length) {
      const grow = (a: Int32Array) => {
        const b = new Int32Array(Math.max(2 * a.length, n + k));
        b.set(a);
        return b;
      };
      ws = grow(ws);
      cs = grow(cs);
    }
    let w = 0,
      kept = 0;
    for (let j = 0; j < k; j++, n++) {
      ws[n] = w += r.u();
      cs[n] = r.u();
      kept += cs[n] - D;
    }
    off[h + 1] = n;
    lambda[h] = 1 - kept / total[h];
  }
  return { keys, total, lambda, off, ws: ws.slice(0, n), cs: cs.slice(0, n) };
}

export function parse(bytes: Uint8Array): Ngram {
  const r = reader(bytes);
  if (new TextDecoder().decode(r.bytes(MAGIC.length)) !== MAGIC) throw Error("ngram: bad file");
  const D = r.u() / 1000;
  const words = new TextDecoder().decode(r.bytes(r.u())).split("\n");
  const V = words.length;
  const uni = new Float64Array(V);
  let q = 0,
    sum = 0;
  for (let i = 0; i < V; i++) {
    q = i ? q - r.u() : r.u(); // log10 count in hundredths, descending
    uni[i] = 10 ** (q / 100);
    sum += uni[i];
  }
  const cum = new Float64Array(V);
  let acc = 0;
  for (let i = 0; i < V; i++) cum[i] = acc += uni[i] /= sum;
  const bi = table(r, D);
  const tri = table(r, D);
  const ranks = new Map<number, Int16Array>();
  const nt = r.u();
  for (let t = 0; t < nt; t++) {
    const len = r.u();
    const pts = r.u();
    const a = new Int16Array(pts * 2);
    let lp = 0,
      lr = 0;
    for (let j = 0; j < pts; j++) {
      a[2 * j] = lp += r.s();
      a[2 * j + 1] = lr += r.s();
    }
    ranks.set(len, a);
  }
  return { vocab: new Map(words.map((w, i) => [w, i])), words, uni, cum, D, bi, tri, ranks };
}

// Index of a history in a table, or -1.
function at(t: Table, key: number) {
  let lo = 0,
    hi = t.keys.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t.keys[mid] === key) return mid;
    if (t.keys[mid] < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
function count(t: Table, h: number, w: number) {
  let lo = t.off[h],
    hi = t.off[h + 1] - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t.ws[mid] === w) return t.cs[mid];
    if (t.ws[mid] < w) lo = mid + 1;
    else hi = mid - 1;
  }
  return 0;
}
// P(w | history) = max(c - D, 0) / c(history) + lambda(history) * P_lower(w)
function level(t: Table, key: number, w: number, D: number, lower: number) {
  const h = at(t, key);
  if (h < 0) return lower;
  return Math.max(count(t, h, w) - D, 0) / t.total[h] + t.lambda[h] * lower;
}

// Words outside the vocabulary get this probability each, as if drawn from a
// long tail of about ten million rarer tokens. A documented estimate.
export const OOV_P = 1e-7;

// log10 P(phrase) with a sentence-start context; ids of -1 are unknown words.
export function log10Prob(m: Ngram, ids: number[]) {
  const V = m.words.length;
  let lp = 0;
  let u = -1,
    v = V; // BOS
  for (const w of ids) {
    if (w < 0) {
      lp += Math.log10(OOV_P);
      u = v = -1;
      continue;
    }
    let p = m.uni[w];
    if (v >= 0) p = level(m.bi, v, w, m.D, p);
    if (u >= 0 && v >= 0) p = level(m.tri, u * (V + 1) + v, w, m.D, p);
    lp += Math.log10(p);
    u = v;
    v = w;
  }
  return lp;
}

// Draw one phrase of n words from the model (used by the build's rank table).
export function sample(m: Ngram, n: number, rand: () => number) {
  const V = m.words.length;
  const ids: number[] = [];
  let u = -1,
    v = V;
  const pick = (t: Table, key: number): number => {
    const h = at(t, key);
    if (h < 0) return -1;
    let x = rand() * t.total[h];
    for (let j = t.off[h]; j < t.off[h + 1]; j++) if ((x -= t.cs[j] - m.D) < 0) return t.ws[j];
    return -1; // backed off
  };
  for (let k = 0; k < n; k++) {
    let w = u >= 0 ? pick(m.tri, u * (V + 1) + v) : -1;
    if (w < 0) w = pick(m.bi, v);
    if (w < 0) {
      const x = rand();
      let lo = 0,
        hi = V - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (m.cum[mid] < x) lo = mid + 1;
        else hi = mid;
      }
      w = lo;
    }
    ids.push(w);
    u = v;
    v = w;
  }
  return ids;
}

// Guess rank from the Monte Carlo table for this phrase length. Between table
// points the curve is interpolated; past either end it is extended with slope
// one, and it never exceeds 1/P, the most guesses any phrase of probability P
// can need (at most 1/P phrases are at least that likely).
export function rankLog10(m: Ngram, n: number, lp: number) {
  const keys = [...m.ranks.keys()];
  const t = m.ranks.get(Math.min(n, Math.max(...keys))) ?? m.ranks.get(keys[0])!;
  const x = lp * 100;
  const pts = t.length / 2;
  let lr: number;
  if (x >= t[0]) lr = t[1] - (x - t[0]);
  else if (x <= t[2 * pts - 2]) lr = t[2 * pts - 1] + (t[2 * pts - 2] - x);
  else {
    let j = 1;
    while (t[2 * j] > x) j++;
    const f = (t[2 * j - 2] - x) / (t[2 * j - 2] - t[2 * j]);
    lr = t[2 * j - 1] + f * (t[2 * j + 1] - t[2 * j - 1]);
  }
  return Math.max(0, Math.min(lr / 100, -lp));
}

// Case and separator styles an attacker tries per phrase (lower, Capital,
// with or without spaces, hyphens): about four. An estimate, not measured.
export const VARIANTS = Math.log10(4);

let model: Ngram | null = null;
export function loadNgram(bytes: ArrayBuffer | Uint8Array) {
  model = parse(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  return model;
}
export const ngramLoaded = () => model !== null;

// Estimated log10 guess count for a lowercase word sequence, or null when the
// model is not loaded, the input is a single word, or unknown words make up
// more than a third of it.
export function ngramLog10(words: string[]): number | null {
  if (!model || words.length < 2) return null;
  const ids = words.map((w) => model!.vocab.get(w) ?? -1);
  const unknown = ids.filter((i) => i < 0).length;
  if (unknown * 3 > ids.length) return null;
  return rankLog10(model, ids.length, log10Prob(model, ids)) + VARIANTS;
}
