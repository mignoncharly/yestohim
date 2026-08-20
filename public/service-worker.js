/*
 * Service worker.
 *
 * Deliberately small, and deliberately conservative about what it keeps.
 *
 * The caching rule is the important part: **only static assets are cached, and
 * no HTML document ever is.** Every page in this product is personal — a
 * private story, an anonymous request, a conversation between two people — and
 * a cached document survives sign-out, sits in a shared browser profile, and
 * has no idea whose session produced it. Caching one to make navigation feel
 * faster would be trading somebody's privacy for a few hundred milliseconds.
 *
 * What that leaves is a genuine offline fallback: when the network is gone and
 * a page cannot be fetched, the person gets a page that says so, in a shell
 * that still looks like the product.
 */

const VERSION = 'v1';
const STATIC_CACHE = `impact-static-${VERSION}`;
const OFFLINE_URL = '/offline.html';

const PRECACHE = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Same-origin only. Anything else — Supabase, an image host — goes to the
  // network untouched, so nothing authenticated is ever handled here.
  if (url.origin !== self.location.origin) return;

  // Never touch the API surface or the auth callback.
  if (url.pathname.startsWith('/api') || url.pathname.includes('/auth/')) return;

  if (request.mode === 'navigate') {
    // Network first, and nothing kept. If the network fails, the offline page.
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match(OFFLINE_URL)) ?? Response.error();
      }),
    );
    return;
  }

  // Build output and icons: immutable, content-hashed, and impersonal.
  const isStatic =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:png|jpg|jpeg|webp|avif|svg|woff2?|css|js)$/.test(url.pathname);

  if (!isStatic) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      // Only cache a clean same-origin success. An opaque or partial response
      // tells us nothing about what it contains.
      if (response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    }),
  );
});
