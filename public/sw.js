// The builders app lives at the site's root and each trade app in its own folder (built from the same code,
// see vite.config.js). TRADE_ID and the names below are filled in for each trade at build time.
const TRADE_ID = 'builder';
const CACHE = 'sole-work-' + TRADE_ID + '-v2';
const OTHER_APPS = ['electrician', 'plumber', 'roofer', 'bricklayer', 'plasterer', 'carpenter', 'decorator', 'tiler', 'landscaper'];
const SHELL = ['./', './index.html', './config.js', './manifest.webmanifest', './icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && (k.startsWith('sole-work-' + TRADE_ID + '-') || (TRADE_ID === 'builder' && k === 'sole-work-v1'))).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function idbPut(files) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sole-shared', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('shared', { autoIncrement: true });
    req.onsuccess = () => {
      const tx = req.result.transaction('shared', 'readwrite');
      const st = tx.objectStore('shared');
      files.forEach(f => st.add({ name: f.name, type: f.type, blob: f }));
      tx.oncomplete = resolve; tx.onerror = reject;
    };
    req.onerror = reject;
  });
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const files = form.getAll('files').filter(f => f && f.size);
      await idbPut(files);
      return Response.redirect('./#/share', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // The builders app (at the root) leaves the trade apps' folders to their own service workers
  if (TRADE_ID === 'builder' && OTHER_APPS.some(t => url.pathname.includes('/' + t + '/'))) return;
  // Network first for the page and config so updates arrive; cache first for hashed assets.
  const isShell = e.request.mode === 'navigate' || url.pathname.endsWith('config.js');
  if (isShell) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); }
      return r;
    })));
  }
});

// Daily background check for urgent reminders (Android Chrome, installed app)
function readDue() {
  return new Promise(res => {
    const q = indexedDB.open('sole-reminders', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('kv')
    q.onsuccess = () => {
      const tx = q.result.transaction('kv', 'readwrite'), st = tx.objectStore('kv')
      const g = st.get('due'), s2 = st.get('sent')
      tx.oncomplete = () => res({ due: g.result || [], sent: s2.result || {}, db: q.result })
    }
    q.onerror = () => res({ due: [], sent: {} })
  })
}
self.addEventListener('periodicsync', e => {
  if (e.tag !== 'reminders') return
  e.waitUntil((async () => {
    const { due, sent, db } = await readDue()
    const today = new Date().toISOString().slice(0, 10)
    for (const it of due) {
      // To-do reminders (it.at) show once their time has passed, and only once; the rest once a day
      const key = it.at ? it.id : it.id + today
      if (sent[key] || (it.at && it.at > Date.now())) continue
      const alarm = it.alarm ? { vibrate: [120, 80, 120] } : {}
      await self.registration.showNotification(it.title, { body: it.body, tag: it.id, icon: 'icons/icon-192.png', data: { url: it.url }, ...alarm })
      sent[key] = 1
    }
    if (db) db.transaction('kv', 'readwrite').objectStore('kv').put(sent, 'sent')
  })())
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.navigate(url); return c.focus() } }
    return self.clients.openWindow(url)
  }))
})
