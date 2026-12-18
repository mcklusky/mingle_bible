/* Mingle Bible service worker: offline app shell, cached pages and images, web push.
   Never caches /api responses: personal data stays out of the cache (the QR payload is kept by the page itself). */
const VERSION = "mb-v2";
const SHELL = ["/", "/qr", "/events", "/scriptures", "/offline.html", "/logo-white.webp", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      // Keep "mb-scriptures": the scriptures a member chose to download (managed by the Scriptures page).
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== "mb-scriptures").map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Build assets are content-hashed: cache first.
  if (url.pathname.startsWith("/_next/static/") || /\.(webp|png|svg|woff2)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: network first, fall back to the last copy, then to the offline page.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
          return res;
        })
        // /scriptures?book=&chapter= is one page that reads the downloaded scriptures, so any saved copy will do.
        .catch(() => caches.match(req, { ignoreSearch: url.pathname === "/scriptures" }).then((hit) => hit || caches.match("/offline.html"))),
    );
  }
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    (async () => {
      if (data.call || data.ring) {
        // App open on screen: it rings by itself.
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (wins.some((w) => w.visibilityState === "visible")) return;
      }
      await self.registration.showNotification(data.title || "Mingle Bible", {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { link: data.link || "/notifications" },
        tag: data.tag || "",
        renotify: Boolean(data.tag) && !data.quiet,
        requireInteraction: Boolean(data.call),
        vibrate: data.call || data.ring ? [800, 400, 800, 400, 800, 400, 800, 400, 800] : undefined,
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data && event.notification.data.link;
  // Only open links inside this app.
  const target = typeof link === "string" && link.startsWith("/") && !link.startsWith("//") ? link : "/notifications";
  event.waitUntil(self.clients.openWindow(target));
});
