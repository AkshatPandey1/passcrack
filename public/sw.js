const assets = [
  "/",
  "/how-it-works/",
  "/passphrase/",
  "/eff.txt",
  "/p.svg",
  "/manifest.webmanifest",
];
const version = "passcrack-dev";
// Only install writes to the cache, so each version's pages and assets come from the same build.
// cache: "reload" skips the HTTP cache, so an older page can't be saved beside new assets
// (https://developer.mozilla.org/en-US/docs/Web/API/Request/cache).
self.addEventListener("install", (e) =>
  // Take over as soon as the new version is cached, so an old copy never lingers.
  e.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(assets.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("passcrack-") && key !== version)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const path = /^\/(how-it-works|passphrase)$/.test(url.pathname)
    ? url.pathname + "/"
    : url.pathname;
  if (!assets.includes(path)) return;
  e.respondWith(
    caches.open(version).then(async (c) => {
      // Pages: online always gets the server's copy; offline falls back to the saved one.
      // The fresh copy is not saved: it may point at assets from a newer build than this
      // cache holds. Each version keeps its own name and is filled at install
      // (https://web.dev/articles/service-worker-lifecycle#install).
      if (e.request.mode === "navigate") {
        try {
          return await fetch(e.request, { cache: "no-store" });
        } catch {
          return (await c.match(path)) || Response.error();
        }
      }
      const cached = await c.match(path);
      if (!cached) return fetch(e.request);
      return e.request.destination === "worker"
        ? new Response(cached.body, { headers: cached.headers })
        : cached;
    }),
  );
});
