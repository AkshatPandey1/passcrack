// Browser checks against the static build. Serve out/ first, for example
// `cd out && python3 -m http.server 3400`, then `node tests/browser.mjs`.
// The CSP from out/_headers is added to every same-origin response, so the
// checks run under the real policy.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const base = process.env.BASE || "http://localhost:3400";
const csp = readFileSync("out/_headers", "utf8").match(/Content-Security-Policy: (.+)/)[1];
assert.doesNotMatch(csp.match(/script-src [^;]+/)[0], /unsafe-inline/, "script-src still allows inline scripts");
assert.match(csp, /script-src 'self' 'sha256-/);
const shots = process.env.SHOTS || "../screens";
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const hibp = "1E4C9B93F3F0682250B6CF8331B7EE68FD8:12\r\n" + "A".repeat(35) + ":0";

async function context(options) {
  const ctx = await browser.newContext(options);
  const log = { hibp: [], same: [], errors: [] };
  await ctx.route(base + "/**", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": csp } });
  });
  await ctx.route("https://api.pwnedpasswords.com/**", (route) => {
    const req = route.request();
    assert.match(req.url(), /\/range\/[A-F0-9]{5}$/);
    assert.equal(req.headers()["add-padding"], "true");
    assert.ok(!req.headers().referer);
    log.hibp.push(req.url());
    return route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, body: hibp });
  });
  ctx.on("request", (req) => {
    if (req.url().startsWith(base)) log.same.push(req.url());
  });
  await ctx.addInitScript(() =>
    addEventListener("securitypolicyviolation", (e) => console.error("CSP violation: " + e.violatedDirective + " " + e.blockedURI)),
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => log.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && log.errors.push(m.text()));
  page.on("worker", (w) => w.on("console", (m) => m.type() === "error" && log.errors.push(m.text())));
  return { ctx, page, log };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function leaks(page, secret) {
  const where = await page.evaluate(
    (s) =>
      [
        location.href.includes(s) && "url",
        document.title.replace("this password", "").includes(s) && "title",
        JSON.stringify(history.state ?? null).includes(s) && "history.state",
        JSON.stringify({ ...localStorage }).includes(s) && "localStorage",
        JSON.stringify({ ...sessionStorage }).includes(s) && "sessionStorage",
        document.cookie.includes(s) && "cookie",
      ].filter(Boolean),
    secret,
  );
  assert.deepEqual(where, [], "password found in " + where.join(", "));
}

try {
  // Layout and flow, service workers blocked, at three widths.
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 720],
  ]) {
    const { ctx, page, log } = await context({
      serviceWorkers: "block",
      viewport: { width, height },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    await page.goto(base + "/");
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await fits(page), width + " empty overflows");
    await page.screenshot({ path: `${shots}/${width}-ask.png`, fullPage: true });
    await page.waitForTimeout(500);
    assert.equal(log.same.filter((u) => u.includes("/dicts/")).length, 0, "dictionaries before the first keystroke");
    const input = page.getByLabel("Password");
    for (const [value, grade, name] of [
      ["password", "Weak", "breach"],
      ["Summer2024!", "Weak", "summer"],
      ["Rahul@123", "Weak", "india"],
      ["correct horse battery staple", "Weak", "phrase"],
      ["Jk8#pQ6!zR2@tN9^xB4%", "Strong", "random"],
    ]) {
      const before = log.hibp.length;
      if (process.env.DEBUG) console.log(width, name);
      await input.pressSequentially(value, { delay: 15 });
      await page.waitForTimeout(800);
      assert.equal(log.hibp.length, before, "request while typing");
      await page.keyboard.press("Enter");
      const h1 = page.locator("h1.verdict");
      await h1.filter({ hasText: grade }).waitFor().catch(async (e) => {
        await page.locator("summary", { hasText: "Why?" }).click();
        await page.locator("summary", { hasText: "For the technical" }).click();
        console.log((await page.locator("main").innerText()).slice(-900), log.errors, log.same.filter((u) => u.includes("dicts")).length);
        throw e;
      });
      await page.getByText(/Seen 12 times|Not in known breaches\./).first().waitFor();
      assert.equal(log.hibp.length, before + 1, "one request per Check");
      assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("verdict")), true, "focus on verdict");
      await page.getByRole("status").filter({ hasText: grade }).waitFor();
      await leaks(page, value);
      assert.ok(await fits(page), width + " " + name + " overflows");
      if (name === "summer") {
        await page.getByText("See everything").click();
        assert.equal(await page.locator("details[open] summary").textContent(), "For the technical");
        await page.getByText(/^Sent [A-F0-9]{5}\. Got back /).waitFor();
        await page.getByLabel("Hash").selectOption({ label: "MD5" });
        await page.getByLabel("GPU").selectOption({ label: "eight RTX 5090s" });
        await page.getByRole("button", { name: "Copy command" }).click();
        assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^hashcat -m 0 /);
        await page.getByLabel("Hash").selectOption({ label: "Argon2id" });
        await page.getByText(/pull request #4284/).first().waitFor();
        await page.locator("summary", { hasText: "Why?" }).click();
        assert.equal(await page.locator("details[open]").count(), 1, "one row open at a time");
        assert.ok(await fits(page), width + " details overflow");
      }
      await page.screenshot({ path: `${shots}/${width}-${name}.png`, fullPage: true });
      await page.goBack();
      await page.locator("h1", { hasText: "How safe" }).waitFor();
      assert.equal(await page.getByLabel("Password").inputValue(), "");
      await leaks(page, value);
    }
    // Show password resets when screen 1 comes back, by Check another or reload.
    const masked = async () => {
      await page.locator("h1", { hasText: "How safe" }).waitFor();
      assert.equal(await page.getByLabel("Password").getAttribute("type"), "password", "field shown after returning");
      assert.equal(await page.getByRole("button", { name: "Show password" }).getAttribute("aria-pressed"), "false");
    };
    for (const leave of ["check another", "reload"]) {
      await page.getByRole("button", { name: "Show password" }).click();
      assert.equal(await page.getByLabel("Password").getAttribute("type"), "text");
      await page.getByLabel("Password").fill("Summer2024!");
      await page.keyboard.press("Enter");
      await page.locator("h1.verdict", { hasText: "Weak" }).waitFor();
      if (leave === "reload") await page.reload();
      else await page.getByRole("button", { name: "Check another" }).click();
      await masked();
    }
    // Reload from the result shows screen 1.
    await input.fill("Summer2024!");
    await page.getByRole("button", { name: "Check it" }).click();
    await page.locator("h1.verdict").waitFor();
    await page.reload();
    await page.locator("h1", { hasText: "How safe" }).waitFor();
    assert.equal(await page.getByLabel("Password").inputValue(), "");
    if (width === 390) {
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      await page.getByLabel("Password").fill("Summer2024!");
      await page.keyboard.press("Enter");
      await page.locator("h1.verdict", { hasText: "Weak" }).waitFor();
      await page.screenshot({ path: `${shots}/forced.png`, fullPage: true });
      await page.goBack();
      await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
      // 200% zoom on a 640px window is the 320px layout at double size.
      await page.setViewportSize({ width: 640, height: 800 });
      await page.evaluate(() => (document.documentElement.style.zoom = "2"));
      await page.getByLabel("Password").fill("Summer2024!");
      await page.keyboard.press("Enter");
      await page.locator("h1.verdict").waitFor();
      await page.getByText("See everything").click();
      assert.ok(await fits(page), "200% zoom overflows");
      await page.screenshot({ path: `${shots}/zoom200.png`, fullPage: true });
      await page.goBack();
      await page.evaluate(() => (document.documentElement.style.zoom = ""));
    }
    // Keyboard: Tab from the field reaches Show password, Enter checks.
    await page.getByLabel("Password").focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Show password");
    const dicts = log.same.filter((u) => u.includes("/dicts/"));
    await page.goto(base + "/passphrase/");
    await page.getByText("Generate", { exact: true }).click();
    await page.getByRole("button", { name: "Copy" }).waitFor();
    await page.goto(base + "/how-it-works/");
    await page.getByText("Data and credits").waitFor();
    assert.ok(await fits(page));
    if (width === 1440) await page.screenshot({ path: `${shots}/guide.png`, fullPage: true });
    assert.deepEqual(log.errors, [], "console errors at " + width);
    await ctx.close();
    console.log("layout ok at", width, "dictionary requests (once per page load):", dicts.length);
  }

  // Other-language dictionaries unavailable: the verdict says it is limited.
  {
    const { ctx, page } = await context({ serviceWorkers: "block" });
    await ctx.route("**/dicts/**", (route) => route.abort());
    await page.goto(base + "/");
    await page.getByLabel("Password").fill("Jk8#pQ6!zR2@tN9^xB4%");
    await page.keyboard.press("Enter");
    await page.locator("h1.verdict", { hasText: "Strong" }).waitFor();
    await page.getByText("only checks English and the built-in lists").waitFor();
    await page.getByText("Not in known breaches").first().waitFor();
    await page.locator("summary", { hasText: "Why?" }).click();
    await page.getByText(/isn't in Have I Been Pwned/).waitFor();
    await page.locator("summary", { hasText: "For the technical" }).click();
    await page.getByText(/Blocklist: local lists pass, checked against English and the built-in lists only/).waitFor();
    await ctx.close();
    console.log("limited ok");
  }

  // Offline: let the service worker install and precache, then go offline.
  {
    const { ctx, page, log } = await context({ serviceWorkers: "allow" });
    await page.goto(base + "/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(async () => {
      let n = 0;
      for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length;
      return n > 30;
    });
    // An online page load comes from the network but is not saved, so the cache keeps
    // the HTML that install stored beside its own assets.
    const fresh = async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": csp, "x-fresh": "1" } });
    };
    await ctx.route(base + "/", fresh);
    assert.equal((await page.reload()).headers()["x-fresh"], "1", "page load did not come from the network");
    const saved = await page.evaluate(async () => {
      const out = [];
      for (const k of await caches.keys()) {
        const res = await (await caches.open(k)).match("/");
        if (res) out.push(res.headers.get("x-fresh"));
      }
      return out;
    });
    assert.deepEqual(saved, [null], "a page load was written to the cache");
    await ctx.unroute(base + "/", fresh);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByLabel("Password").fill("wojiushiwo");
    await page.waitForTimeout(1500);
    await page.keyboard.press("Enter");
    await page.locator("h1.verdict", { hasText: "Weak" }).waitFor();
    await page.getByText("You're offline, so I couldn't check known breaches.").first().waitFor();
    await page.locator("summary", { hasText: "Why?" }).click();
    await page.getByText("commonly used password").first().waitFor();
    await page.getByText("On common password lists attackers try first.").waitFor();
    assert.equal(await page.getByText(/Seen \d+ times?|leaked from websites/).count(), 0, "local match claims a breach");
    await page.locator("summary", { hasText: "For the technical" }).click();
    await page.getByText("Nothing was sent.").waitFor();
    assert.equal(await page.getByText(/^Sent /).count(), 0);
    await page.getByText(/Blocklist: local lists fail/).waitFor();
    assert.equal(log.hibp.length, 0);
    assert.deepEqual(log.errors, []);
    await ctx.close();
    console.log("offline ok");
  }
  // Passphrase: a slow list load started at 4 words, then 8 chosen, shows nothing stale.
  {
    const { ctx, page, log } = await context({ serviceWorkers: "block" });
    let slow = true;
    await ctx.route(base + "/eff.txt", async (route) => {
      if (slow) {
        slow = false;
        await new Promise((r) => setTimeout(r, 1500));
      }
      await route.fallback();
    });
    await page.goto(base + "/passphrase/");
    const words = page.locator("select").first();
    await words.selectOption("4");
    await page.getByText("Generate", { exact: true }).click();
    await words.selectOption("8");
    await page.waitForTimeout(2500);
    assert.equal(slow, false, "list load was not delayed");
    assert.equal(await page.locator("p.lead").count(), 0, "stale phrase shown");
    await page.getByText("8 × log₂(7,776) = 103.4 bits.").waitFor();
    await page.getByText("Generate", { exact: true }).click();
    assert.equal((await page.locator("p.lead").textContent()).split(" ").length, 8);
    await page.getByText("8 × log₂(7,776) = 103.4 bits.").waitFor();
    assert.deepEqual(log.errors, []);
    await ctx.close();
    console.log("generator race ok");
  }

  // The scoring worker fails (its bootstrap script throws): the result says so, Check another works, and a new worker scores.
  {
    const { ctx, page } = await context({ serviceWorkers: "block" });
    const broken = (route) =>
      setTimeout(
        () => route.fulfill({ contentType: "text/javascript", headers: { "cache-control": "no-store" }, body: "throw Error('test')" }),
        1000,
      );
    await ctx.route("**/turbopack-worker-*.js", broken);
    await page.goto(base + "/");
    await page.getByLabel("Password").fill("Summer2024!");
    await page.keyboard.press("Enter");
    await page.locator("h1.verdict", { hasText: "Not scored." }).waitFor();
    await page.getByText("Local analysis stopped").waitFor();
    await page.getByRole("status").filter({ hasText: /^Not scored\. Not in known breaches/ }).waitFor();
    await ctx.unroute("**/turbopack-worker-*.js", broken);
    await page.getByRole("button", { name: "Check another" }).click();
    await page.locator("h1", { hasText: "How safe" }).waitFor();
    await page.getByLabel("Password").fill("Summer2024!");
    await page.keyboard.press("Enter");
    await page.locator("h1.verdict", { hasText: "Weak" }).waitFor();
    await ctx.close();
    console.log("worker failure ok");
  }

  // A value set without an input event, as some password managers do, is scored on Check it.
  {
    const { ctx, page, log } = await context({ serviceWorkers: "block" });
    const strong = "Jk8#pQ6!zR2@tN9^xB4%";
    const prefix = createHash("sha1").update(strong).digest("hex").slice(0, 5).toUpperCase();
    const set = (v) => page.getByLabel("Password").evaluate((el, v) => (el.value = v), v);
    await page.goto(base + "/");
    await set(strong);
    await page.getByRole("button", { name: "Check it" }).click();
    await page.locator("h1.verdict", { hasText: "Strong" }).waitFor();
    await page.getByText("Not in known breaches.").first().waitFor();
    assert.ok(log.hibp.at(-1).endsWith(prefix));
    await page.goBack();
    // Typed first, then replaced without an event: the verdict is for the replacement.
    await page.getByLabel("Password").fill("password");
    await page.waitForTimeout(800);
    await set(strong);
    await page.getByRole("button", { name: "Check it" }).click();
    await page.locator("h1.verdict", { hasText: "Strong" }).waitFor();
    await page.getByText("Not in known breaches.").first().waitFor();
    assert.equal(await page.locator("h1.verdict").textContent(), "Strong.");
    assert.ok(log.hibp.at(-1).endsWith(prefix));
    await leaks(page, strong);
    await ctx.close();
    console.log("eventless value ok");
  }

  // A new service worker taking over reloads an idle page but not one showing a passphrase.
  {
    const { ctx, page } = await context({ serviceWorkers: "allow" });
    await page.goto(base + "/passphrase/");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const swap = () =>
      page.evaluate(() => {
        window.mark = 1;
        setTimeout(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
      });
    await Promise.all([page.waitForEvent("load"), swap()]);
    assert.equal(await page.evaluate(() => window.mark), undefined, "idle page did not reload");
    await page.getByText("Generate", { exact: true }).click();
    const phrase = await page.locator("p.lead").textContent();
    await swap();
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.mark), 1, "reloaded with a phrase on screen");
    assert.equal(await page.locator("p.lead").textContent(), phrase);
    await ctx.close();
    console.log("update deferred ok");
  }
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
