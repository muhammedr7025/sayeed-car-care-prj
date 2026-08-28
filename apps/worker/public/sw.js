/* Worker Portal service worker (JOB-6). Two caches:
 *   - app shell: navigation requests, network-first then cache, so the
 *     portal opens in a basement with no signal.
 *   - reads: GET /api/trpc (job.queue, checklist.getForJob, ...),
 *     stale-while-revalidate so the last-known job cards + checklists show
 *     instantly and refresh in the background.
 * Mutations are never cached here — the app's offline-queue owns replay.
 */
const SHELL_CACHE = "scc-worker-shell-v1";
const READ_CACHE = "scc-worker-reads-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.add("/")));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== READ_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/").then((c) => c || Response.error()))
    );
    return;
  }

  if (url.pathname.startsWith("/api/trpc")) {
    event.respondWith(
      caches.open(READ_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || network;
      })
    );
  }
});
