import { meter } from "./meter";
import type { Pack } from "./audit";
import files from "./dicts.json";
// English and the hand lists ship in this chunk. The other dictionaries and
// the EFF list are fetched from this site after the first message and merged
// once. Nothing here leaves the origin.
const get = (f: string) =>
  fetch(f, { signal: AbortSignal.timeout(30000) }).then((r) => {
    if (!r.ok) throw Error(f);
    return r;
  });
const m = meter(
  (reply) => self.postMessage(reply),
  () =>
    Promise.all([
      ...files.map((f) => get(f).then((r) => r.json() as Promise<Pack>)),
      get("/eff.txt")
        .then((r) => r.text())
        .then((t): Pack => ({ dictionary: { "diceware-eff": t.trim().split(/\r?\n/) } })),
    ]),
);
self.onmessage = ({ data }) => m.message(data);
