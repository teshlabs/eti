// Minimal offline shell. Same-origin GETs are served from cache and refreshed in the
// background, so the app opens with no signal and picks up a new build on the next
// visit. Built asset names are content-hashed, so a cached asset is never stale.
const CACHE = "eti-shell-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["/", "/manifest.webmanifest", "/icon.svg"])));
  self.skipWaiting();
});

// The tester, review and inbox pages, their API, the APK download and their fonts belong to the site,
// not the app. Served from this cache they showed testers a copy from their last visit after the page
// had changed, and the inbox showed an old list. They always go to the network now.
const SITE_PATHS = ["/tester", "/review", "/inbox", "/api/", "/download/", "/l/"];
const sitePage = (pathname) => SITE_PATHS.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : p + "/") || pathname.startsWith(p + "."));

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      // Clear site pages an earlier worker saved, without dropping the large models people already have.
      .then(() => caches.open(CACHE))
      .then((cache) => cache.keys().then((requests) => Promise.all(requests.filter((r) => sitePage(new URL(r.url).pathname)).map((r) => cache.delete(r)))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || sitePage(url.pathname)) return;

  // The recognition model and the runtime are about 30 MB between them and never change under
  // the same name (the model has a version in its file name when it does), so once saved they are
  // not fetched again. Refreshing them in the background on every visit would burn mobile data.
  const heavy = url.pathname.startsWith("/models/") || url.pathname.endsWith(".wasm");

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached && heavy) return cached;
      const refresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      if (cached) return cached;
      const fresh = await refresh;
      if (fresh) return fresh;
      // Offline on a page we have not seen: fall back to the app shell.
      if (request.mode === "navigate") return (await cache.match("/")) ?? Response.error();
      return Response.error();
    }),
  );
});
