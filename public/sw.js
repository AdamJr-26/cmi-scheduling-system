/* CMI Scheduler service worker: caches the whole app so it opens and works
 * without internet. The file list comes from /precache.json, written by
 * scripts/precache.mjs after `npm run build`. Data never goes through here:
 * it lives in the browser's IndexedDB. */
const PREFIX = 'cmi-scheduler-';
// replaced by scripts/precache.mjs on every build: a changed sw.js is how
// browsers notice a new version and install it
const BUILD = 'dev';

async function loadManifest() {
  const res = await fetch('/precache.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('precache.json missing');
  return res.json();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const { version, files } = await loadManifest();
      const cache = await caches.open(PREFIX + version);
      // a few at a time so one slow file doesn't fail everything
      for (let i = 0; i < files.length; i += 20) {
        await cache.addAll(files.slice(i, i + 20).map((f) => new Request(f, { cache: 'reload' })));
      }
      await cache.put('/precache.json', new Response(JSON.stringify({ version, files }), { headers: { 'Content-Type': 'application/json' } }));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = await caches.keys();
      const manifest = await loadManifest().catch(() => null);
      const keep = manifest ? PREFIX + manifest.version : null;
      await Promise.all(current.filter((k) => k.startsWith(PREFIX) && keep && k !== keep).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

// same rules as scripts/serve-offline.mjs
const DYNAMIC = [
  [/^\/courses\/[^/]+$/, '/courses/[course].html'],
  [/^\/scheduler\/schedule\/[^/]+$/, '/scheduler/schedule/[course].html'],
];
function pageFor(pathname, files) {
  let p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
  if (p === '/') return '/index.html';
  if (files.has(p)) return p;
  if (files.has(p + '.html')) return p + '.html';
  if (files.has(p + '/index.html')) return p + '/index.html';
  for (const [re, file] of DYNAMIC) if (re.test(p)) return file;
  return '/404.html';
}

async function currentCache() {
  const keys = (await caches.keys()).filter((k) => k.startsWith(PREFIX));
  return keys.length ? caches.open(keys[keys.length - 1]) : null;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/api/')) return;

  event.respondWith(
    (async () => {
      const cache = await currentCache();
      if (req.mode === 'navigate') {
        if (cache) {
          const manifest = await (await cache.match('/precache.json'))?.json().catch(() => null);
          if (manifest) {
            const hit = await cache.match(pageFor(url.pathname, new Set(manifest.files)));
            if (hit) return hit;
          }
        }
        try {
          return await fetch(req);
        } catch {
          return (cache && (await cache.match('/index.html'))) || Response.error();
        }
      }
      const hit = cache && (await cache.match(req, { ignoreSearch: url.pathname.startsWith('/_next/') }));
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok && cache && url.pathname.startsWith('/_next/')) cache.put(req, res.clone());
        return res;
      } catch {
        return Response.error();
      }
    })()
  );
});
