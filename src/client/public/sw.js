// Service worker: makes the app installable on phones and open fast.
// - Pages: always try the internet first (so a new deploy shows up right away),
//   and fall back to the saved copy when offline.
// - Built files in /assets/ never change (their names have a hash), so the saved copy is used.
// - /api/ (your data, the AI chat) is never saved here; it always goes to the server.
const CACHE = 'study-assistant-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/logo.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Opening a page: internet first, so a new deploy shows up right away. If the server is
  // asleep (Render's free plan) and hasn't answered in 3 seconds, open the saved app instead;
  // it then shows "Waking up the server…" while the server starts. The fresh copy still
  // gets saved for next time.
  if (req.mode === 'navigate') {
    const fresh = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); }
      return res;
    });
    event.respondWith(new Promise((resolve) => {
      let done = false;
      const useSaved = () => caches.match('/').then((hit) => {
        if (done) return;
        if (hit) { done = true; resolve(hit); }
      });
      const timer = setTimeout(useSaved, 3000);
      fresh.then((res) => {
        if (done) return;
        if (res.ok || res.status < 500) { done = true; clearTimeout(timer); resolve(res); return; }
        clearTimeout(timer);
        caches.match('/').then((hit) => { if (!done) { done = true; resolve(hit || res); } });
      }).catch(() => {
        clearTimeout(timer);
        caches.match('/').then((hit) => { if (!done) { done = true; resolve(hit || Response.error()); } });
      });
    }));
    event.waitUntil(fresh.catch(() => {}));
    return;
  }

  // Built files, icons, logo: saved copy first, then the internet
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && (url.pathname.startsWith('/assets/') || /\.(png|ico|webmanifest)$/.test(url.pathname))) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});

// Push notifications (Reminders): show them, and open the right page when one is tapped
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Study Assistant', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag,
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (c.url.startsWith(self.location.origin) && 'focus' in c) return c.focus().then(() => c.navigate?.(url));
    }
    return self.clients.openWindow(url);
  }));
});
