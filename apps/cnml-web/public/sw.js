// CNML service worker (TODO.cnml/32).
//
// Scope: /cnml/. Registered from the verify page (and only the verify
// page — the rest of the site does not need offline support and a
// wider scope would cache the docs unnecessarily).
//
// Strategy: precache the verify page, its hashed JS/CSS assets, schemas,
// trust-anchor/trust-status files and the transparency heads on install;
// stale-while-revalidate for same-origin GETs thereafter. The first
// online visit leaves enough cached to verify a CNML file offline.
//
// The cache version increments when the SW logic changes. The
// activate handler deletes old caches.

const CACHE = 'cnml-verify-v2';
const BASE = '/cnml/';
const CORE_URLS = [
  BASE,
  `${BASE}verify/`,
  `${BASE}trust-anchors.json`,
  `${BASE}.well-known/jwks.json`,
  `${BASE}did.json`,
  `${BASE}.well-known/cnml/trust-status.json`,
  `${BASE}.well-known/cnml/algorithms.json`,
  `${BASE}.well-known/cnml/capabilities.json`,
  `${BASE}transparency/log/head.json`,
  `${BASE}transparency/log/state-index.json`,
  `${BASE}sw.js`,
];
const SCHEMA_URLS = ['R60', 'R21', 'R76', 'R99', 'R61', 'R105', 'R129']
  .map((id) => `${BASE}schemas/${id}.yaml`);

async function discoverAssets() {
  const urls = new Set();
  try {
    const res = await fetch(`${BASE}verify/`, { cache: 'reload' });
    if (res.ok) {
      const html = await res.text();
      for (const match of html.matchAll(/(?:href|src)="(\/cnml\/[^"#?]+)"/g)) {
        const url = match[1];
        if (url.startsWith(`${BASE}_astro/`) || url.startsWith(`${BASE}schemas/`)) {
          urls.add(url);
        }
      }
    }
  } catch {
    // Discovery is best-effort; the core list still installs.
  }
  return [...urls];
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const discovered = await discoverAssets();
      const urls = [...new Set([...CORE_URLS, ...SCHEMA_URLS, ...discovered])];
      await Promise.all(
        urls.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) await cache.put(url, res);
          } catch {
            // Network failure during install is non-fatal; the
            // stale-while-revalidate handler will retry on fetch.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only handle same-origin requests. Cross-origin (OIML API, etc.)
  // goes straight to the network.
  if (url.origin !== self.location.origin) return;

  event.respondWith(staleWhileRevalidate(request));
});

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((response) => {
      if (response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch((err) => {
      if (cached) return cached;
      throw err;
    });

  return cached || networkPromise;
}
