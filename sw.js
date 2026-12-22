'use strict';
// NeoPN без интернета. Хранит только сами страницы программы; карт детей здесь нет.
// Сеть всегда первая: сохранённая страница открывается, если сети нет или она молчит дольше 5 секунд.
const PAGES = 'neopn-pages', WAIT = 5000;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), root = new URL(self.registration.scope).pathname;
  const page = url.pathname.replace(/index\.html$/, '');
  if (e.request.mode !== 'navigate' || url.origin !== location.origin || ![root, root + 'dnevnik/'].includes(page)) return;
  const net = fetch(e.request).then(async r => {
    if (r.ok && !r.redirected) await (await caches.open(PAGES)).put(page, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = await (await caches.open(PAGES)).match(page);
    if (!saved) return net;
    try {
      const r = await Promise.race([net, new Promise((_, no) => setTimeout(no, WAIT))]);
      return r.status >= 500 ? saved : r;
    } catch { return saved; }
  })());
});
