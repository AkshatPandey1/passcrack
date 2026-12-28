const assets = [
  "/",
  "/how-it-works/",
  "/passphrase/",
  "/eff.txt",
  "/p.svg",
  "/manifest.webmanifest",
];
const version = "passcrack-dev";
self.addEventListener("install", (e) =>
  // Take over as soon as the new version is cached, so an old copy never lingers.
  e.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting())),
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
      // Pages: online always gets the server's copy (and refreshes the cache); offline falls back to the saved one.
      if (e.request.mode === "navigate") {
        try {
          const fresh = await fetch(e.request, { cache: "no-store" });
          if (fresh.ok) await c.put(path, fresh.clone());
          return fresh;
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
