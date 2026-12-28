// One-off: builds public/ngram.bin, the word n-gram model behind
// lib/ngram.ts. Run by hand with `node --import tsx scripts/ngram.mjs`, then
// commit public/ngram.bin. Raw downloads are cached under
// node_modules/.cache/passcrack-ngram (already outside git) and are never
// committed.
//
// Sources, both attribution-only licences:
// - Unigram counts: Google Books Ngram, English, version 20200217, CC BY 3.0
//   (storage.googleapis.com/books/ngrams/books/datasetsv3.html). The 24
//   1-gram shards (about 6.4 GB) are streamed and reduced on the fly. The
//   2-gram set is 589 shards of about 400 MB each, too large to reduce here.
// - Bigram and trigram counts: Tatoeba English sentences, CC BY 2.0 FR
//   (tatoeba.org/en/downloads). Short everyday sentences, close to the kind
//   of phrase people type as a passphrase.
//
// Model: interpolated absolute discounting (Ney, Essen and Kneser 1994),
// which stays a proper distribution after pruning, so it can be sampled for
// the Monte Carlo rank table (Dell'Amico and Filippone, CCS 2015).
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createGunzip, gzipSync } from "node:zlib";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";

const CACHE = "node_modules/.cache/passcrack-ngram";
mkdirSync(CACHE, { recursive: true });
const SHARDS = 24;
const FROM_YEAR = 1970; // modern usage only
const MIN_UNI = 2000; // drop rare and OCR-noise tokens early

// Reduce one Google 1-gram shard to "word\tcount" for lowercase a-z words.
// Lines look like "Token\t1990,12,9\t1991,3,3...", POS-tagged copies
// ("token_NOUN") are skipped because the untagged line already counts them.
async function shard(i) {
  const name = `1-${String(i).padStart(5, "0")}-of-${String(SHARDS).padStart(5, "0")}`;
  const out = `${CACHE}/${name}.tsv`;
  if (existsSync(out)) return out;
  const url = `http://storage.googleapis.com/books/ngrams/books/20200217/eng/${name}.gz`;
  for (let attempt = 1; ; attempt++) {
    try {
      return await reduce(url, out, name);
    } catch (e) {
      if (attempt >= 5) throw e;
      console.log("retry", name, String(e));
    }
  }
}
async function reduce(url, out, name) {
  const res = await fetch(url);
  if (!res.ok) throw Error(url + " " + res.status);
  const counts = new Map();
  let failed = null;
  const src = Readable.fromWeb(res.body);
  const gz = createGunzip();
  const stop = (e) => {
    failed = e;
    gz.destroy(e);
  };
  src.on("error", stop);
  gz.on("error", (e) => (failed = e));
  const rl = createInterface({ input: src.pipe(gz), crlfDelay: Infinity });
  for await (const line of rl) {
    const tab = line.indexOf("\t");
    const tok = line.slice(0, tab).toLowerCase();
    if (!/^[a-z]+$/.test(tok)) continue;
    let n = 0;
    for (const f of line.slice(tab + 1).split("\t")) {
      const c1 = f.indexOf(",");
      if (+f.slice(0, c1) >= FROM_YEAR) n += +f.slice(c1 + 1, f.indexOf(",", c1 + 1));
    }
    if (n) counts.set(tok, (counts.get(tok) ?? 0) + n);
  }
  if (failed || !gz.writableFinished) throw failed ?? Error("truncated " + name);
  const body = [...counts].filter(([, n]) => n >= MIN_UNI).map(([w, n]) => w + "\t" + n).join("\n") + "\n";
  writeFileSync(out + ".part", body);
  renameSync(out + ".part", out);
  console.log("google", name, counts.size);
  return out;
}

async function google() {
  const todo = [...Array(SHARDS).keys()];
  const workers = Array.from({ length: 8 }, async () => {
    while (todo.length) await shard(todo.shift());
  });
  await Promise.all(workers);
  const uni = new Map();
  for (let i = 0; i < SHARDS; i++) {
    const f = `${CACHE}/1-${String(i).padStart(5, "0")}-of-${String(SHARDS).padStart(5, "0")}.tsv`;
    for (const l of readFileSync(f, "utf8").split("\n")) {
      if (!l) continue;
      const [w, n] = l.split("\t");
      uni.set(w, (uni.get(w) ?? 0) + +n);
    }
  }
  return uni;
}

async function tatoeba() {
  const out = `${CACHE}/eng_sentences.tsv`;
  if (!existsSync(out)) {
    const url = "https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2";
    const res = await fetch(url);
    if (!res.ok) throw Error(url + " " + res.status);
    const bz = spawn("bunzip2", ["-c"], { stdio: ["pipe", "pipe", "inherit"] });
    const file = createWriteStream(out + ".part");
    bz.stdout.pipe(file);
    Readable.fromWeb(res.body).pipe(bz.stdin);
    await new Promise((ok, bad) => file.on("finish", ok).on("error", bad));
    renameSync(out + ".part", out);
  }
  // id \t lang \t text
  return readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")[2] ?? "");
}

if (process.argv.includes("--fetch")) {
  await Promise.all([google(), tatoeba()]);
  console.log("fetched");
  process.exit(0);
}

const { parse, log10Prob, sample, writeVarint, zigzag, MAGIC } = await import("../lib/ngram.ts");

const VOCAB = 40000; // top Google words, plus every EFF word
const D = 0.75; // absolute discount; 0.75 is a conventional choice, not a value from Ney, Essen and Kneser
const MIN_BI = 3; // Tatoeba bigrams seen fewer times are pruned, their mass backs off
const MIN_TRI = 4; // chosen to keep the file under 2 MB gzip
// Per phrase length. Dell'Amico and Filippone (CCS 2015) report "a relative
// error around 1% when the sample size is 100,000", and less precision for
// low-probability (strong) phrases (their Fig. 4); 20,000 is below that, so
// figures for rare phrases are rougher. One table per length assumes the
// guesser knows the phrase length.
const SAMPLES = 20000;
const LENGTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];

const uni = await google();
const sentences = await tatoeba();
const eff = readFileSync("public/eff.txt", "utf8").split("\n").filter(Boolean);
const ranked = [...uni].sort((a, b) => b[1] - a[1]);
const chosen = new Map(ranked.slice(0, VOCAB));
for (const w of eff) if (uni.has(w)) chosen.set(w, uni.get(w));
const vocab = [...chosen].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const id = new Map(vocab.map(([w], i) => [w, i]));
const V = vocab.length;
const BOS = V;
console.log("vocab", V, "missing eff", eff.filter((w) => !id.has(w)).length);

// Tatoeba tokens: lowercase, accents and apostrophes dropped ("don't" -> "dont",
// as typed in a passphrase), split on anything that is not a-z. An unknown
// word breaks the context.
const bi = new Map(),
  tri = new Map();
const bump = (m, h, w) => {
  let c = m.get(h);
  if (!c) m.set(h, (c = new Map()));
  c.set(w, (c.get(w) ?? 0) + 1);
};
for (const s of sentences) {
  const toks = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['\u2019]/g, "").split(/[^a-z]+/).filter(Boolean);
  let u = -1,
    v = BOS;
  for (const t of toks) {
    const w = id.get(t) ?? -1;
    if (w < 0) {
      u = v = -1;
      continue;
    }
    if (v >= 0) bump(bi, v, w);
    if (u >= 0 && v >= 0) bump(tri, u * (V + 1) + v, w);
    u = v;
    v = w;
  }
}

const out = [...new TextEncoder().encode(MAGIC)];
writeVarint(out, Math.round(D * 1000));
const wbytes = new TextEncoder().encode(vocab.map(([w]) => w).join("\n"));
writeVarint(out, wbytes.length);
for (const b of wbytes) out.push(b);
// log10 count in hundredths: the first as is, then the (non-negative) drops.
let q0 = -1;
for (const [, n] of vocab) {
  const q = Math.round(Math.log10(n) * 100);
  writeVarint(out, q0 < 0 ? q : q0 - q);
  q0 = q;
}
function section(m, min) {
  const rows = [];
  let pairs = 0;
  for (const [h, c] of m) {
    let total = 0;
    for (const n of c.values()) total += n;
    const kept = [...c].filter(([, n]) => n >= min).sort((a, b) => a[0] - b[0]);
    if (kept.length) rows.push([h, total, kept]);
    pairs += kept.length;
  }
  rows.sort((a, b) => a[0] - b[0]);
  writeVarint(out, rows.length);
  let k0 = 0;
  for (const [h, total, kept] of rows) {
    writeVarint(out, h - k0);
    k0 = h;
    writeVarint(out, total);
    writeVarint(out, kept.length);
    let w0 = 0;
    for (const [w, n] of kept) {
      writeVarint(out, w - w0);
      w0 = w;
      writeVarint(out, n);
    }
  }
  return [rows.length, pairs];
}
console.log("bigram histories, pairs", section(bi, MIN_BI));
console.log("trigram histories, triples", section(tri, MIN_TRI));

// Monte Carlo rank table (Dell'Amico and Filippone, CCS 2015, eq. 2): sample
// n phrases from the model; a phrase of probability p needs about
// sum over samples with p_i > p of 1 / (n p_i) guesses.
const m = parse(new Uint8Array([...out, 0]));
let seed = 0x9e3779b9;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0; // mulberry32
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
writeVarint(out, LENGTHS.length);
for (const len of LENGTHS) {
  const lps = Array.from({ length: SAMPLES }, () => log10Prob(m, sample(m, len, rand))).sort((a, b) => b - a);
  const pts = [];
  let acc = 0;
  const want = new Set();
  for (let t = 0; t <= 120; t++) want.add(Math.min(SAMPLES - 1, Math.floor(SAMPLES ** (t / 120)) - 1));
  for (let t = 0; t <= 80; t++) want.add(Math.round(((SAMPLES - 1) * t) / 80));
  for (let j = 0; j < SAMPLES; j++) {
    acc += 10 ** -lps[j] / SAMPLES;
    if (!want.has(j)) continue;
    const lp = Math.round(lps[j] * 100),
      lr = Math.round(Math.log10(acc) * 100);
    if (pts.length && pts[pts.length - 1][0] === lp) pts[pts.length - 1][1] = lr;
    else pts.push([lp, lr]);
  }
  writeVarint(out, len);
  writeVarint(out, pts.length);
  let a = 0,
    b = 0;
  for (const [lp, lr] of pts) {
    writeVarint(out, zigzag(lp - a));
    writeVarint(out, zigzag(lr - b));
    a = lp;
    b = lr;
  }
  console.log("len", len, "median log10 P", lps[SAMPLES >> 1].toFixed(1), "top rank", pts[0], "last", pts[pts.length - 1]);
}

const bin = Uint8Array.from(out);
writeFileSync("public/ngram.bin", bin);
console.log("public/ngram.bin", bin.length, "bytes,", gzipSync(bin, { level: 9 }).length, "gzip");
