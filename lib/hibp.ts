async function digestHex(algorithm: "SHA-1" | "SHA-256", input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest(algorithm, data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface HIBPResult {
  /** Times the password appears in the Pwned Passwords corpus. 0 if absent. */
  count: number;
  /** Number of real (non-padding) suffixes returned for the prefix. */
  bucketSize: number;
}

/**
 * Pwned Passwords range query using k-anonymity.
 *
 * The password is hashed with SHA-1 locally. Only the first 5 hex characters
 * of that hash are sent. The API returns every suffix that shares the prefix
 * and the match is done here, in the browser. "Add-Padding: true" asks the API
 * to pad the response with fake zero-count entries so the response size does
 * not reveal which prefix was queried.
 */
export async function checkHIBP(password: string, signal?: AbortSignal): Promise<HIBPResult> {
  const hashHex = (await sha1Hex(password)).toUpperCase();
  const prefix = hashHex.slice(0, 5);
  const suffix = hashHex.slice(5);

  const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { "Add-Padding": "true" },
    cache: "no-store",
    referrerPolicy: "no-referrer",
    credentials: "omit",
    signal,
  });

  if (!response.ok) throw new Error(`HIBP API error ${response.status}`);

  const text = await response.text();
  let count = 0;
  let bucketSize = 0;
  for (const line of text.split(/\r?\n/)) {
    const [hashSuffix, rawCount] = line.trim().split(":");
    if (!hashSuffix || rawCount === undefined) continue;
    const n = parseInt(rawCount, 10);
    if (n > 0) bucketSize++; // padding entries have a count of 0
    if (hashSuffix === suffix) count = n;
  }
  return { count, bucketSize };
}

export function sha1Hex(input: string): Promise<string> {
  return digestHex("SHA-1", input);
}

export function computeSHA256(input: string): Promise<string> {
  return digestHex("SHA-256", input);
}
