// Service worker: makes the app installable on phones and open fast.
// - Pages: always try the internet first (so a new deploy shows up right away),
//   and fall back to the saved copy when offline.
// - Built files in /assets/ never change (their names have a hash), so the saved copy is used.
// - /api/ (your data, the AI chat) is never saved here; it always goes to the server.
const CACHE = 'study-assistant-v3';

/** True when a page is this app, not Render's "service waking up" page or an error page */
async function isApp(res) {
  if (!res || !res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return false;
  const text = await res.clone().text();
  return text.includes('id="root"') && text.includes('/manifest.webmanifest');
}

self.addEventListener('install', (event) => {
  // Save the app for opening offline or while the server wakes up (never Render's waiting page)
  event.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.add('/logo.png').catch(() => {});
    const res = await fetch('/').catch(() => null);
    if (res && await isApp(res)) await c.put('/', res);
  }).then(() => self.skipWaiting()));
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
  // asleep (Render's free plan), Render answers with its own "waking up" page, or nothing
  // for a while. Then open the saved app instead: it shows "Waking up the server…" and
  // loads your data as soon as the server is up. Only the real app is ever saved.
  if (req.mode === 'navigate') {
    const fresh = fetch(req).then(async (res) => ({ res, ours: await isApp(res) }));
    event.respondWith(new Promise((resolve) => {
      let done = false;
      const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
      const saved = () => caches.match('/');
      const timer = setTimeout(() => saved().then(finish), 3000);
      fresh.then(({ res, ours }) => {
        clearTimeout(timer);
        if (ours) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          finish(res);
        } else saved().then((hit) => finish(hit || res));
      }).catch(() => {
        clearTimeout(timer);
        saved().then((hit) => finish(hit || Response.error()));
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
