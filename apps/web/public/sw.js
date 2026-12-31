const RELEASE = "opentrainyard-shell-v18";
const APP_ROOT = self.registration.scope;
// Cache storage is shared by every project on this origin. Retain the
// original cache names for root installs and isolate each subdirectory.
const CACHE_PREFIX = APP_ROOT === `${self.location.origin}/` ? "" : `${APP_ROOT} `;
const CACHE_NAME = CACHE_PREFIX + RELEASE + (self.PAGES_BUILD ? `-${self.PAGES_BUILD}` : "");
const IMMUTABLE_ASSET_PREFIX = `${APP_ROOT}assets/`;
const PACK_ROOT = `${APP_ROOT}packs/starter/`;
const PACK_MANIFEST_PATH = `${PACK_ROOT}manifest.json`;
const CORE_ASSETS = [
  "manifest.webmanifest",
  "NOTICE.txt",
  "favicon.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "wasm/trainyard_core.js",
  "wasm/trainyard_core_bg.wasm",
];

function cached(request) {
  return caches.match(request, { cacheName: CACHE_NAME });
}

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const [page, manifestResponse] = await Promise.all([
    fetch(APP_ROOT, { cache: "reload" }),
    fetch(PACK_MANIFEST_PATH, { cache: "reload" }),
  ]);
  if (!page.ok || !manifestResponse.ok) {
    throw new Error(`Unable to precache the app shell (${page.status})`);
  }

  const [markup, manifest] = await Promise.all([
    page.clone().text(),
    manifestResponse.clone().json(),
  ]);
  const assets = new Set(CORE_ASSETS.map((path) => APP_ROOT + path));
  for (const [, path] of markup.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(path, APP_ROOT);
    url.hash = "";
    if (url.href.startsWith(APP_ROOT)) assets.add(url.href);
  }
  if (Array.isArray(manifest.files)) {
    for (const entry of manifest.files) {
      if (typeof entry?.path !== "string") continue;
      const url = new URL(entry.path, PACK_ROOT);
      url.hash = "";
      if (url.href.startsWith(PACK_ROOT)) assets.add(url.href);
    }
  }
  assets.delete(APP_ROOT);
  assets.delete(PACK_MANIFEST_PATH);

  await Promise.all([
    cache.put(APP_ROOT, page),
    cache.put(PACK_MANIFEST_PATH, manifestResponse),
    cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" }))),
  ]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key !== CACHE_NAME &&
                key.startsWith(CACHE_PREFIX) &&
                /^opentrainyard-shell-v\d+(?:-[a-f0-9]{16})?$/.test(key.slice(CACHE_PREFIX.length)),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "GET_OFFLINE_RELEASE") return;
  event.source?.postMessage({
    type: "OFFLINE_RELEASE",
    cacheName: RELEASE,
  });
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  if (!request.url.startsWith(APP_ROOT)) return;

  if (request.mode === "navigate") {
    const path = request.url.split(/[?#]/, 1)[0];
    // Linked documents such as the credits have their own precached entries.
    // Never replace the game shell with a document visited through a link.
    if (path !== APP_ROOT && path !== `${APP_ROOT}index.html`) {
      event.respondWith(fetch(request).catch(() => cached(request)));
      return;
    }
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(APP_ROOT, response.clone());
          }
          return response;
        })
        .catch(() => cached(APP_ROOT)),
    );
    return;
  }

  const fetchAndCache = async () => {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  };
  if (request.url.startsWith(IMMUTABLE_ASSET_PREFIX)) {
    event.respondWith(
      cached(request).then((response) => response || fetchAndCache()),
    );
    return;
  }

  event.respondWith(
    fetchAndCache().catch(async () => {
      const response = await cached(request);
      return response ?? Response.error();
    }),
  );
});
