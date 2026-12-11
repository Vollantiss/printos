// При выпуске новой версии достаточно поменять CACHE — старые кэши удалятся сами.
const CACHE = 'printos-v5';
const NAV_TIMEOUT = 3000; // при медленном интернете через 3 с открываем сохранённую версию
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('printos-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Страница: сначала сеть, свежую версию кладём в кэш. Без сети или при очень медленной сети — последняя сохранённая
  if (req.mode === 'navigate') {
    const network = fetch(req);
    // Копию снимаем сразу, до того как страница начнёт читать ответ
    e.waitUntil(network.then(res => {
      if (!res.ok) return;
      const copy = res.clone();
      return caches.open(CACHE).then(c => c.put('./index.html', copy));
    }).catch(() => {}));
    e.respondWith(new Promise(resolve => {
      let done = false;
      const finish = r => { if (!done && r) { done = true; resolve(r); } };
      const timer = setTimeout(() => caches.match('./index.html').then(finish), NAV_TIMEOUT);
      network.then(
        res => { clearTimeout(timer); finish(res); },
        () => { clearTimeout(timer); caches.match('./index.html').then(c => finish(c || Response.error())); }
      );
    }));
    return;
  }

  // Остальное: отдаём из кэша сразу и обновляем кэш в фоне
  e.respondWith(
    caches.open(CACHE).then(c => c.match(req).then(cached => {
      const network = fetch(req)
        .then(res => { if (res.ok) c.put(req, res.clone()); return res; })
        .catch(() => cached);
      if (cached) { e.waitUntil(network); return cached; }
      return network;
    }))
  );
});
