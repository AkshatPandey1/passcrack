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
  e.waitUntil(caches.open(version).then((cache) => cache.addAll(assets))),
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
      const cached = await c.match(path);
      if (!cached) return fetch(e.request);
      return e.request.destination === "worker"
        ? new Response(cached.body, { headers: cached.headers })
        : cached;
    }),
  );
});
