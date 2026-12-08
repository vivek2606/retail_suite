// Retail Suite till: keeps the till pages and their code on the device so
// a till opens and sells with no internet. Scope: /till/ only - the rest
// of the app always comes from the server.
//
// - Till pages: from the network when it answers within a few seconds
//   (and the copy is updated), otherwise the saved copy.
// - The app's code and fonts (/_next/static, content-hashed): saved once,
//   then served from the device.
// - API calls are never cached: the till keeps its own data in IndexedDB.

const CACHE = "till-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// The page tells us what it loaded before this worker was in charge.
self.addEventListener("message", (event) => {
  const urls = event.data && event.data.type === "cache" ? event.data.urls : null;
  if (!urls) return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        urls
          .filter((u) => new URL(u, self.location.href).origin === self.location.origin)
          .map((u) => cache.match(u).then((hit) => hit || fetch(u, { credentials: "same-origin" }).then((res) => (res.ok ? cache.put(u, res) : undefined)).catch(() => undefined))),
      ),
    ),
  );
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate" && url.pathname.startsWith("/till/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const key = url.origin + url.pathname; // one copy per till, whatever the query
        try {
          const res = await Promise.race([fetch(req), timeout(6000)]);
          // Keep only a real till page (not a sign-in redirect or an error).
          if (res.ok && !res.redirected) await cache.put(key, res.clone());
          return res;
        } catch {
          const saved = await cache.match(key);
          return saved || new Response("<h1>Offline</h1><p>Open this till once while online so it can work offline.</p>", { headers: { "Content-Type": "text/html" }, status: 503 });
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) await cache.put(req, res.clone());
        return res;
      })(),
    );
  }
});
