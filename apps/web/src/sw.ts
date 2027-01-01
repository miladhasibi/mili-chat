/// <reference lib="webworker" />
export {};
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string | null }[];
};
const entries = self.__WB_MANIFEST;
const assets = new Set(entries.map((entry) => new URL(entry.url, self.location.origin).pathname));
const cacheName = `mili-static-${entries.find((entry) => entry.url.endsWith("index.html"))?.revision ?? "1"}`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...assets])));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith("mili-static-") && key !== cacheName)
              .map((key) => caches.delete(key)),
          ),
        ),
    ]),
  );
});
self.addEventListener("message", (event) => {
  if (event.data === "update") event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith("/api/") || path.startsWith("/socket.io/")) return;
  const resource = request.mode === "navigate" ? "/index.html" : path;
  const emoji = /^\/emoji\/[\d\-a-f]+\.svg$/u.test(resource);
  if (!assets.has(resource) && !emoji) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(resource);
      if (hit) return hit;
      const response = await fetch(resource);
      if (response.ok && emoji && response.headers.get("content-type")?.includes("image/svg"))
        await cache.put(resource, response.clone());
      return response;
    })(),
  );
});
