// One-off: pull ranked common-password lists from SecLists at a pinned commit
// into data/lists/<name>.txt (top 10,000 lines each). Run by hand, then commit.
import { mkdirSync, writeFileSync } from "node:fs";
const sha = "9d4bac77227046b9dfb13f9caa4e5f0f96377e09";
const base = `https://raw.githubusercontent.com/danielmiessler/SecLists/${sha}/Passwords/Common-Credentials/`;
const ls = "Language-Specific/";
const lists = {
  global: "100k-most-used-passwords-NCSC.txt",
  zh: ls + "Chinese-common-password-list-top-10000.txt",
  de: ls + "German_common-password-list-top-10000.txt",
  fr: ls + "French-common-password-list-top-20000.txt",
  pl: ls + "Polish-common-password-list.txt",
  ar: ls + "Arabic_common-password-list-top-487.txt",
};
for (const lang of ["Hindi", "Indonesian", "Japanese", "Russian", "Spanish",
  "Portugese", "Turkish", "Italian", "Mandarin", "Cantonese", "Malay", "Thai",
  "Hebrew", "Ukranian", "Greek", "Hungarian"])
  lists[lang.toLowerCase()] = ls + `${lang}_Pwdb_common-password-list-top-150.txt`;
mkdirSync("data/lists", { recursive: true });
for (const [name, file] of Object.entries(lists)) {
  // Range keeps the 10 MB Polish file cheap; 400 KB covers 10k lines.
  const res = await fetch(base + file, { headers: { Range: "bytes=0-400000" } });
  if (!res.ok) throw Error(file + " " + res.status);
  const lines = (await res.text()).split(/\r?\n/).slice(0, -1);
  const top = [...new Set(lines.map((l) => l.trim()).filter(Boolean))].slice(0, 10000);
  writeFileSync(`data/lists/${name}.txt`, top.join("\n") + "\n");
  console.log(name, top.length);
}
