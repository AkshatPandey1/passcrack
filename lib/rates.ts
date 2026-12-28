// hashcat -b rates per GPU, from the public benchmark runs linked in `source`.
// Columns follow `hashes` below: NTLM, MD5, SHA-1, SHA-256, bcrypt cost 5.
// All runs use hashcat's default optimised kernels. None includes Argon2id.
export type Gpu = { name: string; source: string; hashcat: string; rates: number[] };
export const gpus: Gpu[] = [
  { name: "one RTX 5090", hashcat: "v6.2.6-851", source: "https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c", rates: [340.1e9, 220.6e9, 70245.1e6, 28353.3e6, 304.8e3] },
  { name: "eight RTX 5090s", hashcat: "v6.2.6-851", source: "https://gist.github.com/ZephrFish/086b1700912cfedd9800405373a210fd", rates: [2626.6e9, 1697.8e9, 552.1e9, 223.7e9, 2287.9e3] },
  { name: "one RTX 4090", hashcat: "v6.2.6", source: "https://gist.github.com/Chick3nman/32e662a5bb63bc4f51b847bb422222fd", rates: [288.5e9, 164.1e9, 50638.7e6, 21975.5e6, 184.0e3] },
  { name: "one RTX 4080 SUPER", hashcat: "v6.2.6", source: "https://gist.github.com/jgoosey/d9a79d90f88a23537282e3409f84dae4", rates: [165.1e9, 97613.2e6, 30920.6e6, 13524.2e6, 121.2e3] },
  { name: "one RTX 4070 Ti", hashcat: "v6.2.6", source: "https://gist.github.com/OhGodANoob/7b921ca4b2c2c36de08418461fb2fe61", rates: [122.3e9, 73187.8e6, 23643.8e6, 10212.7e6, 95128] },
  { name: "one RTX 3090", hashcat: "v6.1.1-83", source: "https://gist.github.com/Chick3nman/e4fcee00cb6d82874dace72106d73fef", rates: [121.2e9, 65079.1e6, 22757.6e6, 9713.2e6, 96662] },
  { name: "one AMD RX 7900 XT", hashcat: "v6.2.6", source: "https://gist.github.com/gartnera/4b9dca45cb6be647dbb12e25c2b645db", rates: [97751.9e6, 61748.3e6, 24809.5e6, 10583.4e6, 83426] },
  { name: "one H100 PCIe", hashcat: "v6.2.6-514", source: "https://gist.github.com/Chick3nman/e1417339accfbb0b040bcd0a0a9c6d54", rates: [158.6e9, 87530.6e6, 28050.3e6, 12200.4e6, 251.5e3] },
  { name: "one A100 PCIe", hashcat: "v6.1.1", source: "https://gist.github.com/Chick3nman/d65bcd5c137626c0fcb05078bba9ca89", rates: [120.2e9, 64935.2e6, 21951.2e6, 9409.1e6, 138.4e3] },
];
// [name, hashcat mode]. bcrypt cost 10 is the cost 5 benchmark divided by 32.
export const hashes: [string, number][] = [
  ["NTLM", 1000],
  ["MD5", 0],
  ["SHA-1", 100],
  ["SHA-256", 1400],
  ["bcrypt (cost 10)", 3200],
  ["Argon2id", 34000],
];
// Argon2id has no single rate: it depends on memory, passes and lanes. The one
// public GPU figure for hashcat's mode 34000 (added in v7.0.0, August 2025) is
// from the pull request that added it.
export const argon = {
  rate: 1667,
  gpu: "one RTX 4090",
  params: "m=64 MiB, t=3, p=1",
  source: "https://github.com/hashcat/hashcat/pull/4284",
  release: "https://github.com/hashcat/hashcat/releases/tag/v7.0.0",
};
export function rate(hash: number, gpu: number) {
  if (hashes[hash][1] === 34000) return argon.rate;
  const r = gpus[gpu].rates[hash];
  return hashes[hash][1] === 3200 ? r / 32 : r;
}
// Guessing at a login page: zxcvbn's default for a site that never slows
// anyone down. NIST SP 800-63B-4 caps failed attempts at 100 per account.
export const online = 10;
// Plain time for 10^log guesses at `perSecond`. The maths stays in log10 so
// very long inputs, past what a double holds, still give a readable number.
export function duration(log: number, perSecond: number) {
  if (!Number.isFinite(log) || !(perSecond > 0)) return "no estimate";
  const ls = log - Math.log10(perSecond);
  if (ls < 0) return "under a second";
  const units: [number, string][] = [
    [31536000, "year"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ];
  const [size, unit] = units.find(([u]) => ls >= Math.log10(u))!;
  const ln = ls - Math.log10(size);
  if (unit === "year" && ln >= 3) {
    // Big times as numbers people can read: thousand to trillion in words, beyond that powers of ten.
    if (ln < 15) {
      const n = 10 ** ln;
      const scales: [number, string][] = [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]];
      const [v, w] = scales.find(([x]) => n >= x)!;
      const m = n / v;
      return "about " + Number(m < 10 ? m.toFixed(0) : m.toPrecision(2)).toLocaleString("en-US") + " " + w + " years";
    }
    let e = Math.floor(ln),
      lead = Math.round(10 ** (ln - e));
    if (lead === 10) (lead = 1), e++;
    const sup = String(e).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d]);
    return "about " + (lead === 1 ? "" : lead + " × ") + "10" + sup + " years";
  }
  const n = 10 ** ln;
  const rounded = n < 10 ? Math.round(n) : Number(n.toPrecision(2));
  return "about " + rounded.toLocaleString("en-US") + " " + unit + (rounded === 1 ? "" : "s");
}
export const perSecond = (n: number) =>
  n >= 1e9 ? Number((n / 1e9).toPrecision(4)).toLocaleString("en-US") + " billion" : n >= 1e6 ? Number((n / 1e6).toPrecision(4)).toLocaleString("en-US") + " million" : Math.round(n).toLocaleString("en-US");
