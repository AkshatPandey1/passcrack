// The static export puts inline scripts in every page. Instead of allowing
// any inline script, list the sha256 of each one in script-src.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const hashes = new Set();
for (const file of readdirSync("out", { recursive: true }).filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(join("out", file), "utf8");
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attrs) || !body) continue;
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1];
    if (type && !/^(text\/javascript|module)$/i.test(type)) continue;
    hashes.add("'sha256-" + createHash("sha256").update(body, "utf8").digest("base64") + "'");
  }
  if (/<[^>]+\son[a-z]+\s*=/i.test(html)) throw Error(file + " has an inline event handler, which a hash can't allow");
}
const path = "out/_headers";
const headers = readFileSync(path, "utf8");
if (!/script-src 'self';/.test(headers)) throw Error("script-src 'self'; not found in " + path);
const next = headers.replace(/script-src 'self';/, "script-src 'self' " + [...hashes].sort().join(" ") + ";");
const line = next.match(/Content-Security-Policy: .+/)[0];
// Cloudflare Pages drops header values over 2,000 characters.
if (line.length > 2000) throw Error("CSP is " + line.length + " characters");
writeFileSync(path, next);
console.log("CSP: " + hashes.size + " inline script hashes, " + line.length + " characters");
