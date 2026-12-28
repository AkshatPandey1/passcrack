export type Breach = { prefix: string; total: number; count: number };
export async function check(
  value: string,
  signal: AbortSignal,
  onPrefix: (p: string) => void,
): Promise<Breach> {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(value),
  );
  signal.throwIfAborted();
  const hash = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();
  const prefix = hash.slice(0, 5);
  onPrefix(prefix);
  const res = await fetch("https://api.pwnedpasswords.com/range/" + prefix, {
    signal,
    headers: { "Add-Padding": "true" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw Error();
  let count = 0,
    total = 0;
  for (const line of (await res.text()).trim().split(/\r?\n/)) {
    if (!/^[a-f0-9]{35}:\d+$/i.test(line)) throw Error();
    const [suffix, n] = line.split(":");
    if (+n > 0) total++;
    if (suffix.toUpperCase() === hash.slice(5)) count = Number(n);
  }
  if (!total) throw Error();
  return { prefix, count, total };
}
