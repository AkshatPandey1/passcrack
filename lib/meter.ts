import { audit, addPacks, type Pack, type Result } from "./audit";
// Scoring loop shared by the worker and the tests. The first score uses English
// and the hand lists; once the other dictionaries load, the latest value is
// scored again with `full` set. If they can't load, the reply says `limited`.
// The value is kept only while that load is pending, and a message with an
// empty value drops it.
export type Reply = { id: number; full: boolean; limited: boolean; result: Result };
export type Request = { id: number; value: string };
export function meter(post: (r: Reply) => void, fetchPacks: () => Promise<Pack[]>) {
  let last: Request | undefined,
    loading: Promise<void> | undefined,
    full = false,
    limited = false;
  const score = (d: Request) => post({ id: d.id, full, limited, result: audit(d.value) });
  const load = () => {
    if (loading) return;
    limited = false;
    loading = fetchPacks().then(
      (packs) => {
        addPacks(packs);
        full = true;
        if (last) score(last);
        last = undefined;
      },
      () => {
        limited = true;
        loading = undefined;
        if (last) score(last);
        last = undefined;
      },
    );
  };
  return {
    message(d: Request) {
      if (!d.value) return void (last = undefined);
      if (full) return score(d);
      last = d;
      load();
      score(d);
    },
    held: () => last?.value,
    done: () => loading,
  };
}
