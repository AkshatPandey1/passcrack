import { audit, addPacks, type Pack } from "./audit";
import files from "./dicts.json";
// English and the hand lists ship in this chunk. The other dictionaries and
// the EFF list are fetched from this site after the first message, merged
// once, and the latest value is scored again. Nothing here leaves the origin.
let last: { id: number; value: string } | undefined,
  loading: Promise<void> | undefined,
  full = false;
const score = (d: { id: number; value: string }) => self.postMessage({ id: d.id, full, result: audit(d.value) });
const json = (f: string) =>
  fetch(f).then((r) => {
    if (!r.ok) throw Error(f);
    return r.json() as Promise<Pack>;
  });
const load = () =>
  (loading ??= Promise.all([
    ...files.map(json),
    fetch("/eff.txt")
      .then((r) => r.text())
      .then((t): Pack => ({ dictionary: { "diceware-eff": t.trim().split(/\r?\n/) } })),
  ])
    .then((packs) => {
      addPacks(packs);
      full = true;
      if (last) score(last);
    })
    .catch(() => {
      loading = undefined;
    }));
self.onmessage = ({ data }) => {
  last = data;
  score(data);
  load();
};
