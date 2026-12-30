/* PDF-Editor – offline nutzbar. Eigener Code: erst Netz, sonst Cache. Bibliotheken und Schriften: erst Cache. */
const VER = 'pdf-v1';
const CORE = ['./', 'app.css', 'app.js', 'core.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest', '../fonts.css',
  'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/pdf-lib.min.js', 'lib/fontkit.min.js', 'fonts/arimo-r.ttf', 'fonts/arimo-b.ttf', 'fonts/tinos-r.ttf',
  '../fonts/barlow-latin-400-normal.woff2', '../fonts/barlow-latin-500-normal.woff2', '../fonts/barlow-latin-600-normal.woff2', '../fonts/barlow-condensed-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pdf-') && k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const fixed = /\/pdf\/(lib|fonts)\/|\.woff2$/.test(u.pathname);
  e.respondWith(caches.open(VER).then(async c => {
    if (fixed) { const hit = await c.match(r); if (hit) return hit; }
    try { const n = await fetch(r); if (n.ok && !n.redirected) c.put(r, n.clone()); return n; }
    catch (err) { return (await c.match(r, { ignoreSearch: true })) || (r.mode === 'navigate' && await c.match('./')) || Response.error(); }
  }));
});
