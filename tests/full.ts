// The meter as the worker ends up after the lazy packs load: every file in
// lib/dicts.json plus the EFF list. Run `node scripts/dicts.mjs` first.
import { readFileSync } from "node:fs";
import { audit, addPacks } from "../lib/audit";
const files: string[] = JSON.parse(readFileSync(new URL("../lib/dicts.json", import.meta.url), "utf8"));
addPacks([
  ...files.map((f) => JSON.parse(readFileSync(new URL("../public" + f, import.meta.url), "utf8"))),
  { dictionary: { "diceware-eff": readFileSync(new URL("../public/eff.txt", import.meta.url), "utf8").trim().split(/\r?\n/) } },
]);
import { loadNgram, ngramLog10 } from "../lib/ngram";
import { phraseModel } from "../lib/audit";
const bin = readFileSync(new URL("../public/ngram.bin", import.meta.url));
loadNgram(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
phraseModel.log10 = ngramLog10;
export { audit };
