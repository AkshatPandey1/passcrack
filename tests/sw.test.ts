// The offline worker in a stub service worker scope: only install writes to
// the cache, pages come from the network when online and from the cache offline.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function load() {
  const on: Record<string, (e: any) => void> = {};
  const writes: string[] = [];
  const store = new Map<string, string>();
  const cache = {
    addAll: async (reqs: { url: string; cache?: string }[]) => {
      for (const r of reqs) {
        assert.equal(r.cache, "reload", "install skips the HTTP cache");
        writes.push("install " + r.url);
        store.set(r.url, "cached " + r.url);
      }
    },
    put: async (k: string) => void writes.push("put " + k),
    match: async (k: string) => (store.has(k) ? new Response(store.get(k)) : undefined),
  };
  let network: (url: string) => Promise<Response> = async (url) => new Response("fresh " + url);
  const scope = {
    self: { addEventListener: (t: string, f: (e: any) => void) => (on[t] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    location: { origin: "https://example.test" },
    fetch: (r: { url: string }) => network(new URL(r.url).pathname),
    Request: class {
      constructor(
        public url: string,
        init?: { cache?: string },
      ) {
        Object.assign(this, init);
      }
    },
    Response,
    URL,
  };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), scope);
  const install = async () => {
    let wait: Promise<unknown> = Promise.resolve();
    on.install({ waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
  };
  const navigate = async (path: string) => {
    let res: Promise<Response> | undefined;
    on.fetch({
      request: { url: "https://example.test" + path, method: "GET", mode: "navigate", destination: "document" },
      respondWith: (p: Promise<Response>) => (res = p),
    });
    return (await res!).text();
  };
  return { install, navigate, writes, offline: () => (network = () => Promise.reject(new TypeError("offline"))) };
}

test("an online page load comes from the network and is not written to the cache", async () => {
  const sw = load();
  await sw.install();
  const before = sw.writes.length;
  assert.equal(await sw.navigate("/"), "fresh /");
  assert.equal(await sw.navigate("/passphrase"), "fresh /passphrase");
  assert.equal(sw.writes.length, before, sw.writes.slice(before).join(", "));
  assert.ok(sw.writes.every((w) => w.startsWith("install ")));
});

test("offline, a page comes from the copy saved at install", async () => {
  const sw = load();
  await sw.install();
  sw.offline();
  assert.equal(await sw.navigate("/"), "cached /");
  assert.equal(await sw.navigate("/passphrase"), "cached /passphrase/");
});
