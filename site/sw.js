// Cachar app-skalet (HTML/CSS/JS/ikoner) för snabb/offline-start.
// data.json hämtas alltid färskt från nätet, aldrig ur cache.
const CACHE_NAME = "badapp-shell-v4";
const SHELL_FILES = [
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = event.request.url;
  // Data och API ska alltid vara färska, aldrig ur cache. cache.put kastar på POST.
  if (event.request.method !== "GET" || url.includes("data.json") || url.includes("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

// --- Pushnotiser ------------------------------------------------------------
self.addEventListener("push", (event) => {
  let payload = { title: "Badläget", body: "Nytt badläge tillgängligt." };
  if (event.data) {
    try { payload = { ...payload, ...event.data.json() }; } catch { /* ignorera trasig payload */ }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "icon-192.png",
      badge: "icon-192.png",
      data: { url: payload.url || "./" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "./";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      const existing = clients.find((c) => c.url.includes(self.location.origin));
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    })
  );
});
