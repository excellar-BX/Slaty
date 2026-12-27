const CACHE_VERSION = "slaty-student-pwa-v8";
const APP_SHELL_ASSETS = [
  "/download",
  "/download/styles.css?v=7",
  "/download/manifest.webmanifest",
  "/download/icons/slaty-logo.png",
  "/download/icons/icon-192.png",
  "/download/icons/icon-512.png",
  "/download/icons/apple-touch-icon.png",
  "/download/js/app.js?v=7",
  "/download/js/firebase.js",
  "/download/js/ui.js",
  "/download/js/cbt.js",
  "/download/js/webrtc.js",
  "/download/js/views-landing.js",
  "/download/js/views-home.js",
  "/download/js/views-live.js",
  "/download/js/views-connect.js",
  "/download/js/views-personal.js",
  "/download/data/Biology.json",
  "/download/data/math5000.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then(async (cache) => {
        await Promise.allSettled(
          APP_SHELL_ASSETS.map(async (assetUrl) => {
            const resp = await fetch(assetUrl, { cache: "no-cache" });
            if (resp.ok && !resp.redirected) {
              await cache.put(assetUrl, resp);
            }
          })
        );
      })
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never intercept backend API routes or cross-origin Firebase/CDN calls
  if (url.pathname.startsWith("/api/") || url.origin !== self.location.origin) {
    return;
  }

  // HTML navigations: network-first, and NEVER return a redirected response from cache
  if (req.mode === "navigate" || req.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok && !resp.redirected) {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put("/download", copy));
          }
          return resp;
        })
        .catch(() =>
          caches.match("/download").then((cached) => {
            if (cached && !cached.redirected) return cached;
            return new Response("Offline — please reconnect and reload Slaty Student.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" }
            });
          })
        )
    );
    return;
  }

  // Static app shell & CBT question JSONs: stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((resp) => {
          if (resp.ok && !resp.redirected) {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return resp;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/download";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.postMessage({ type: "OPEN_URL", url: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});
