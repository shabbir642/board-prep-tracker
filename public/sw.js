// Board Prep Tracker service worker. Its one job: the app opens and works with no internet.
//
// - Pages: every screen's HTML is saved ahead of time, and refreshed whenever a new version of the
//   app is deployed. Online, pages come from the network; offline, from the saved copy.
// - Code, styles and fonts (/_next/static, content-hashed): saved copy first.
// - Never saved: anything under /api (her data, answer photos, sign-in) and other websites
//   (NCERT, CBSE). Her data lives in IndexedDB, not here.

const META = "bpt-meta";
const PAGES = "bpt-pages";
const STATIC = "bpt-static-";
const SHELL = "bpt-shell";

const ROUTES = [
  "/",
  "/plan",
  "/subjects",
  "/subjects/history",
  "/subjects/geography",
  "/subjects/polsci",
  "/subjects/english",
  "/subjects/economics",
  "/papers",
  "/drills",
  "/tests",
  "/tests/attempt",
  "/progress",
  "/focus",
  "/clat",
  "/exam-admin",
  "/more",
  "/settings",
  "/settings/shared",
  "/onboarding",
  "/guardian",
  "/guardian/tests",
  "/guardian/tests/edit",
  "/guardian/tests/check",
  "/guardian/reports",
];
const SHELL_FILES = ["/manifest.json", "/icons/icon-192.png", "/icons/icon-512.png", "/icon.png", "/apple-icon.png"];

const OFFLINE_PAGE =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Offline · Board Prep</title></head>' +
  '<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h1 style="font-size:22px">You\'re offline</h1>' +
  "<p>This screen hasn't been saved on this device yet. Your work is safe.</p><p><a href=\"/\" style=\"display:inline-block;padding:14px 20px;font-weight:700\">Back to Today</a></p></div></body></html>";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "precache" && typeof data.build === "string") event.waitUntil(precache(data.build).catch(() => undefined));
});

async function metaGet(key) {
  const res = await (await caches.open(META)).match("/__" + key);
  return res ? res.text() : null;
}
async function metaSet(key, value) {
  await (await caches.open(META)).put("/__" + key, new Response(value));
}

/** Every /_next/static file a page or stylesheet mentions. */
function assetsIn(text, base) {
  const out = new Set();
  for (const m of text.matchAll(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s)<>]+/g)) {
    out.add(new URL(m[0].startsWith("/") ? m[0] : "/_next/" + m[0], self.location.origin).href);
  }
  for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    try {
      const u = new URL(m[1], base);
      if (u.origin === self.location.origin && u.pathname.startsWith("/_next/static/")) out.add(u.href);
    } catch {
      /* not a URL */
    }
  }
  return out;
}

let running = null;

/**
 * Saves every screen and everything it needs, for one deployed version. All or nothing: the saved
 * pages are only replaced once every file they need is in hand, so a half-finished download can
 * never leave the app unable to open offline.
 */
function precache(build) {
  if (running) return running;
  running = (async () => {
    if ((await metaGet("build")) === build) return;
    const pages = [];
    const wanted = new Set();
    for (const route of ROUTES) {
      const res = await fetch(route, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok || res.redirected) throw new Error("page " + route);
      const html = await res.clone().text();
      for (const a of assetsIn(html, res.url)) wanted.add(a);
      pages.push([route, res]);
    }

    const store = await caches.open(STATIC + build);
    const seen = new Set();
    const queue = [...wanted];
    while (queue.length) {
      const batch = queue.splice(0, 8).filter((u) => !seen.has(u));
      await Promise.all(
        batch.map(async (href) => {
          seen.add(href);
          let res = await caches.match(href);
          if (!res) {
            res = await fetch(href, { credentials: "same-origin" });
            if (!res.ok) throw new Error("asset " + href);
          }
          await store.put(href, res.clone());
          if (new URL(href).pathname.endsWith(".css")) for (const a of assetsIn(await res.text(), href)) if (!seen.has(a)) queue.push(a);
        }),
      );
    }

    const pageCache = await caches.open(PAGES);
    for (const [route, res] of pages) await pageCache.put(route, res);
    const shell = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map((f) => fetch(f).then((r) => (r.ok ? shell.put(f, r) : undefined)).catch(() => undefined)));

    const previous = await metaGet("build");
    await metaSet("build", build);
    // Keep this version and the one before it; older code is no longer needed by any saved page.
    for (const name of await caches.keys()) {
      if (name.startsWith(STATIC) && name !== STATIC + build && name !== STATIC + previous) await caches.delete(name);
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

async function fromStatic(request) {
  const hit = (await caches.match(request)) || (await caches.match(request, { ignoreSearch: true }));
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") {
    const build = (await metaGet("build")) || "first";
    const copy = res.clone();
    caches.open(STATIC + build).then((c) => c.put(request, copy)).catch(() => undefined);
  }
  return res;
}

async function page(request, url) {
  const pageCache = await caches.open(PAGES);
  const saved = () => pageCache.match(url.pathname === "/" ? "/" : url.pathname.replace(/\/$/, ""));
  const network = fetch(request).then((res) => {
    // A fresh copy of a known screen replaces the saved one, so what she sees offline is current.
    if (res.ok && !res.redirected && res.type === "basic" && ROUTES.includes(url.pathname)) pageCache.put(url.pathname, res.clone()).catch(() => undefined);
    return res;
  });
  try {
    // On a connection that hangs, don't keep her waiting if there is a saved copy.
    const slow = new Promise((resolve) => setTimeout(() => resolve(null), 4000));
    const first = await Promise.race([network, slow]);
    if (first) return first;
    return (await saved()) || (await network);
  } catch {
    network.catch(() => undefined);
    return (await saved()) || new Response(OFFLINE_PAGE, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

async function shellFile(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone()).catch(() => undefined);
    return res;
  } catch (e) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // other sites are left alone
  if (url.pathname.startsWith("/api/")) return; // her data and photos are never stored here
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(fromStatic(request));
  if (request.mode === "navigate") return event.respondWith(page(request, url));
  if (SHELL_FILES.includes(url.pathname)) return event.respondWith(shellFile(request));
  // Everything else (the router's background data requests) goes to the network. Offline these
  // fail, and the app falls back to a full page load, which is answered from the saved pages.
});
