"use strict";

const CACHE_PREFIX = "flag-quiz-offline-";
const CACHE = CACHE_PREFIX + "v4";

const FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./game.js",
  "./countries-offline.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./privacy.html",
  "./about.html",
  "./data/countries.json",
  "./data/LICENSE.txt",
  "./data/NOTICE.txt"
];

const urls = FILES.map(path =>
  new URL(path, self.registration.scope).href
);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);

    await cache.addAll(
      urls.map(url => new Request(url, { cache: "reload" }))
    );

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys.filter(key =>
        key.startsWith(CACHE_PREFIX) && key !== CACHE
      ).map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "CHECK_OFFLINE") return;

  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);

    const matches = await Promise.all(
      urls.map(url => cache.match(url))
    );

    event.source?.postMessage({
      type: "OFFLINE_STATUS",
      ready: matches.every(Boolean)
    });
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  if (!request.url.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);

    const cached = await cache.match(request, {
      ignoreSearch: true
    });

    if (cached) return cached;

    try {
      return await fetch(request);
    } catch {
      return new Response("Offline nicht verfügbar", {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
    }
  })());
});