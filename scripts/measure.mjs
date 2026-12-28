// Measures first-load bytes, time to first score under 4x CPU throttling,
// time until the lazy dictionaries change a score, worker/page heap, and
// whether a scored check still works offline after the service worker
// installs. Usage: node scripts/measure.mjs [runs]
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, resolve, join } from "node:path";
import { gzipSync } from "node:zlib";
const runs = Number(process.argv[2] || 5);
const csp = readFileSync("out/_headers", "utf8").match(/Content-Security-Policy: (.+)/)[1];
const gz = new Map();
const size = (p) => {
  if (!gz.has(p)) gz.set(p, gzipSync(readFileSync(p), { level: 9 }).length);
  return gz.get(p);
};
const served = [];
const server = createServer((req, res) => {
  const path = resolve("out", "." + new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  try {
    if (!path.startsWith(resolve("out") + "/")) throw Error();
    const file = readFileSync(path);
    served.push({ path, t: performance.now() });
    res.writeHead(200, {
      "Content-Security-Policy": csp,
      "Content-Type": { ".js": "application/javascript", ".json": "application/json", ".html": "text/html; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" }[extname(path)] || "text/plain",
    });
    res.end(file);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const fake = (route) => route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, body: "A".repeat(35) + ":0" });
// Picked so en+common alone scores it differently from the full set.
const probe = process.env.PROBE || "wojiushiwo";
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const rows = [];
for (let i = 0; i < runs; i++) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("https://api.pwnedpasswords.com/**", fake);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // Also throttle the dedicated worker (non-flat child session).
  let workerSession;
  const replies = new Map();
  let seq = 0;
  cdp.on("Target.attachedToTarget", (e) => {
    if (e.targetInfo.type !== "worker") return;
    workerSession = e.sessionId;
    cdp.send("Target.sendMessageToTarget", { sessionId: e.sessionId, message: JSON.stringify({ id: ++seq, method: "Emulation.setCPUThrottlingRate", params: { rate: 4 } }) }).catch(() => {});
  });
  cdp.on("Target.receivedMessageFromTarget", (e) => {
    const m = JSON.parse(e.message);
    if (m.id && replies.has(m.id)) replies.get(m.id)(m);
  });
  const ask = (method, params = {}) => new Promise((ok) => {
    const id = ++seq; replies.set(id, ok);
    cdp.send("Target.sendMessageToTarget", { sessionId: workerSession, message: JSON.stringify({ id, method, params }) });
  });
  await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
  const graded = () => page.waitForFunction(() => /Weak|Predictable|Strong/.test(document.querySelector(".lead")?.textContent || ""), null, { timeout: 60000 });
  const packed = () => page.waitForFunction(() => /whole entry is in a local dictionary/.test(document.body.textContent), null, { timeout: 30000 }).then(() => true, () => false);
  const grade = async () => (await page.locator(".lead").first().textContent()).match(/Weak|Predictable|Strong/)?.[0];
  served.length = 0;
  const t0 = performance.now();
  await page.goto(origin + "/");
  const input = page.locator("input");
  await input.waitFor();
  const tInput = performance.now();
  // Pass 1: type the probe as soon as the field exists.
  await input.fill(probe);
  await graded();
  const tScore = performance.now();
  const firstGrade = await grade();
  const hit = await packed();
  const tPacks = performance.now();
  const finalGrade = await grade();
  await page.waitForTimeout(500);
  const heap = workerSession ? (await ask("Runtime.getHeapUsage")).result?.usedSize : null;
  await page.evaluate(() => { globalThis.gc?.(); });
  const pageHeap = (await cdp.send("Performance.enable"), (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "JSHeapUsedSize").value);
  const all = served.map((s) => s.path);
  const js = (l) => l.filter((p) => /\.(js|json)$/.test(p));
  // Pass 2: fresh page, wait for the network to settle, count first-load
  // bytes, then time one keystroke-to-score with the worker already up.
  const page2 = await ctx.newPage();
  const cdp2 = await ctx.newCDPSession(page2);
  await cdp2.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  served.length = 0;
  await page2.goto(origin + "/");
  await page2.waitForLoadState("networkidle");
  const initial = js(served.map((s) => s.path));
  const t2 = performance.now();
  await page2.locator("input").fill("Summer2024!");
  await page2.locator(".lead").filter({ hasText: "Weak" }).first().waitFor({ timeout: 60000 });
  const warm = performance.now() - t2;
  rows.push({
    nav_to_input_ms: Math.round(tInput - t0),
    nav_to_first_score_ms: Math.round(tScore - t0),
    keystroke_to_score_warm_ms: Math.round(warm),
    probe_first: firstGrade, probe_final: finalGrade, packs_applied: hit,
    keystroke_to_packs_ms: hit ? Math.round(tPacks - tInput) : null,
    initial_js_gz: initial.reduce((a, p) => a + size(p), 0),
    session_js_gz: js(all).reduce((a, p) => a + size(p), 0),
    worker_heap_mb: heap && +(heap / 2 ** 20).toFixed(1),
    page_heap_mb: +(pageHeap / 2 ** 20).toFixed(1),
  });
  await ctx.close();
}
const out = {};
for (const k of Object.keys(rows[0])) out[k] = typeof rows[0][k] === "number" ? median(rows.map((r) => r[k])) : rows[0][k];
const files = readdirSync("out", { recursive: true }).map((f) => join("out", f)).filter((p) => statSync(p).isFile() && /\.(js|json)$/.test(p));
out.total_js_json_gz = files.reduce((a, p) => a + size(resolve(p)), 0);
// Offline: let the service worker install, go offline, reload, score again.
const ctx = await browser.newContext();
await ctx.route("https://api.pwnedpasswords.com/**", fake);
const page = await ctx.newPage();
await page.goto(origin + "/");
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.waitForFunction(async () => (await caches.keys()).length > 0);
await page.waitForTimeout(3000);
out.cached_entries = await page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; });
await ctx.setOffline(true);
await page.reload();
await page.locator("input").fill(probe);
let offline = "fail";
try {
  await page.waitForFunction(() => /whole entry is in a local dictionary/.test(document.body.textContent), null, { timeout: 20000 });
  offline = "probe scored with lazy packs while offline";
} catch {
  try { await page.waitForFunction(() => /Weak|Predictable|Strong/.test(document.querySelector(".lead")?.textContent || ""), null, { timeout: 5000 }); offline = "scored offline (en+common only)"; } catch {}
}
out.offline = offline;
const cspErrors = [];
await browser.close();
server.close();
console.log(JSON.stringify({ runs, probe, ...out, per_run: rows.map((r) => [r.nav_to_first_score_ms, r.keystroke_to_packs_ms]) }, ));
