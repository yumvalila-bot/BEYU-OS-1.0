/**
 * BEYU OS — offline application shell service worker (X10THINK P2).
 *
 * SCOPE AND LIMITS (deliberate, security-reviewed):
 *   - Precaches ONLY the static, tenant-free shell: the /offline fallback
 *     page, the PWA manifest and the public brand icons.
 *   - NEVER handles any /api/ request. The fetch handler returns early so the
 *     browser performs the plain network request; combined with the
 *     `Cache-Control: no-store` header on /api/*, no governed API response
 *     can enter Cache Storage. While offline, protected API calls fail
 *     exactly as the policy requires (no cached tenant data, no silent reads).
 *   - NEVER caches authenticated navigations: navigations are network-first,
 *     and ONLY the precached /offline shell is served when the network is
 *     unreachable. Responses of real pages are not written to any cache.
 *   - No background sync, no push, no message channel: queued mutations live
 *     in the ENCRYPTED provisional store and synchronize through the
 *     authenticated /api/v1/offline/sync preflight when the app is open.
 *
 * Bump CACHE_VERSION on any shell change; activation deletes older caches.
 */
const CACHE_VERSION = "beyu-shell-v1";
const PRECACHE_URLS = [
  "/offline",
  "/manifest.webmanifest",
  "/brand/beyu-app-icon-192.png",
  "/brand/beyu-app-icon-512.png",
];

/** Requests the service worker must never intercept or cache. */
function isBypassed(url) {
  return url.pathname.startsWith("/api/");
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Cross-origin and API traffic is never touched.
  if (url.origin !== self.location.origin || isBypassed(url)) return;

  // Navigations: network first; offline shell as the ONLY fallback.
  // The live response is NOT written to any cache.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches
          .match("/offline")
          .then((cached) => cached ?? new Response("Offline", { status: 503, statusText: "Offline" })),
      ),
    );
    return;
  }

  // Static precached shell assets only; everything else goes to the network.
  event.respondWith(
    caches.match(event.request).then((cached) => cached ?? fetch(event.request)),
  );
});
