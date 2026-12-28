// One-off: pull Shakespeare lines from Bartlett's Familiar Quotations (9th
// edition, 1905, public domain) on Project Gutenberg into data/quotes.txt.
// Run by hand, then commit. Only the Shakespeare chapter is kept. Each verse
// line and each sentence becomes one entry, lowercased with everything but
// a to z removed, so "To be, or not to be: that is the question:" becomes
// "tobeornottobethatisthequestion". Entries need 3 words and 10 letters.
import { writeFileSync } from "node:fs";
const url = "https://www.gutenberg.org/ebooks/27889.txt.utf-8";
const res = await fetch(url);
if (!res.ok) throw Error(url + " " + res.status);
const text = (await res.text()).replace(/\r/g, "");
const start = text.indexOf("\nWILLIAM SHAKESPEARE. 1564-1616.");
const end = text.indexOf("\nFRANCIS BACON. 1561-1626.");
if (start < 0 || end < start) throw Error("chapter not found");
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const keep = (s) => s.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length >= 3 && norm(s).length >= 10;
const out = new Set();
// Blocks are separated by blank lines; source lines are in _underscores_.
for (const block of text.slice(start, end).split(/\n\s*\n/)) {
  if (/^\s*[_(]/.test(block) || /^[A-Z ]+\. \d{4}/.test(block.trim())) continue;
  // Footnotes and cross-references name a play, act and scene; drop those lines.
  const lines = block
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/_|\bsc\.|\bact [ivx]+\b|\bp\. \d|^\d/i.test(l));
  for (const l of lines) if (keep(l)) out.add(norm(l));
  for (const s of lines.join(" ").split(/[.;:!?]+/)) if (keep(s)) out.add(norm(s));
}
writeFileSync("data/quotes.txt", [...out].join("\n") + "\n");
console.log("quotes", out.size);
