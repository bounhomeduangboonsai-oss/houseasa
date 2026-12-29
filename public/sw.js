// Service worker: ເປີດແອັບໄດ້ໄວ/ຕອນອອບລາຍ ແລະ ຮັບແຈ້ງເຕືອນ
const CACHE = 'houseasa-dev';      // ເຊີບເວີປ່ຽນເປັນລະຫັດຂອງໜ້າຈໍ (src/app.js /sw.js)
const SHELL = ['/', '/css/app.css', '/js/app.js', '/js/lib.js', '/js/seen.js', '/js/route.js', '/js/nettest.js', '/js/icons.js', '/js/push.js', '/js/voice.js', '/js/regions.js', '/js/docs.js', '/js/notices.js', '/js/certificate.js', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png',
  '/fonts/noto-sans-lao-lao-wght-normal.woff2', '/fonts/noto-sans-lao-latin-wght-normal.woff2', '/fonts/noto-sans-lao-looped-lao-wght-normal.woff2', '/fonts/noto-sans-lao-looped-latin-wght-normal.woff2'];
const ours = (r) => r && r.ok && r.headers.get('x-app') === 'houseasa';      // ບໍ່ເກັບໜ້າລໍຖ້າຂອງ hosting

// ໂຫຼດຄົບທັງຊຸດ ຈຶ່ງເລີ່ມໃຊ້: ໄຟລ໌ຈະບໍ່ປົນລຸ້ນກັນ
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(SHELL.map(async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!ours(r)) throw new Error(u); await cache.put(u, r); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

const GATEWAY = 'https://bdoednaisgwysmkzxpvi.supabase.co/functions/v1/houseasa';
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // ຮູບ ແລະ ສຽງ: ຖ້າເຄືອຂ່າຍໄປບໍ່ຮອດເຊີບເວີ ໃຫ້ໃຊ້ທາງ Supabase
  if (e.request.method === 'GET' && u.origin === location.origin && u.hostname === 'houseasa.onrender.com' && u.pathname.startsWith('/files/')) {
    const range = e.request.headers.get('range');
    e.respondWith(fetch(e.request).catch(() => fetch(GATEWAY + u.pathname, range ? { headers: { range } } : {}))); return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  e.respondWith((async () => {
    const hit = await caches.open(CACHE).then((c) => c.match(u.pathname));
    if (!hit) return fetch(e.request);
    // ໜ້າຜູ້ດູແລມາຈາກເຄືອຂ່າຍສະເໝີ ຈຶ່ງຕ້ອງໃຊ້ໄຟລ໌ລຸ້ນດຽວກັນກັບມັນ
    const page = e.request.mode !== 'navigate' && e.clientId ? await self.clients.get(e.clientId) : null;
    if (page && new URL(page.url).pathname.startsWith('/admin')) return fetch(e.request).then((r) => (ours(r) ? r : hit), () => hit);
    return hit;
  })());
});

self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* ບໍ່ມີຂໍ້ມູນ */ }
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    // Safari ຕັດການແຈ້ງເຕືອນຖ້າຮັບແລ້ວບໍ່ສະແດງ ຈຶ່ງຕ້ອງສະແດງທຸກເທື່ອ
    const safari = !/Chrome|Chromium|Firefox/.test(self.navigator.userAgent);
    if (!safari && !d.admin && open.some((c) => c.visibilityState === 'visible' && c.focused)) return;  // ໜ້າຈໍເປີດຢູ່: ແອັບແຈ້ງເອງແລ້ວ
    await self.registration.showNotification(d.title || 'ເຮົາອາສາ', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/badge.png', lang: 'lo', data: { path: d.path || '#/' } });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL('/' + (e.notification.data?.path || ''), location.origin).href;
  e.waitUntil((async () => {
    const adm = String(e.notification.data?.path || '').startsWith('admin'), all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = all.find((c) => new URL(c.url).pathname.startsWith('/admin') === adm);
    if (w) { await w.focus(); w.postMessage({ go: e.notification.data?.path || '#/' }); } else await self.clients.openWindow(url);
  })());
});
