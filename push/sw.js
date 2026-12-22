/**
 * FREAK TLV — the schedule app · the worker of the alerts on a closed phone (22/12/2026, MGT-28). Server: 40_Push.gs.
 *
 * A push arrives EMPTY. This worker asks our own server what to show (pushPeek, with this phone's token) and shows it. It always shows something: a
 * push that shows nothing can cost the permission on an iPhone. It keeps no files and does not touch the page's requests (no fetch handler), so it
 * has nothing to do with the app's own worker (../sw.js), which is the one that updates the phones.
 */
const FOLDER = new URL('./', self.registration.scope);
const HOME = new URL('../', FOLDER).href;              // the schedule
const DB = 'freak-push:' + FOLDER.pathname;            // push-page.js writes it: token, api, key
const PEEK_MS = 15000;
const LINK_RE = /^\/(freak-pos|freak-schedule)\/[A-Za-z0-9\/_.?=&-]{0,190}$/;

self.addEventListener('install', () => self.skipWaiting());

function kv(mode, fn) {
  return new Promise((ok, no) => {
    const o = indexedDB.open(DB, 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv'));
      t.oncomplete = () => { o.result.close(); ok(r.result); };
      t.onerror = t.onabort = () => { o.result.close(); no(t.error); };
    };
  });
}
const get = k => kv('readonly', s => s.get(k));
const put = (k, v) => kv('readwrite', s => s.put(v, k));

async function post(body) {
  const stop = new AbortController(), fuse = setTimeout(() => stop.abort(), PEEK_MS);
  try {
    const res = await fetch(await get('api'), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: stop.signal });
    return await res.json();
  } finally { clearTimeout(fuse); }
}

function show(body, tag, link) {
  return self.registration.showNotification('FREAK צוות', { body, tag, dir: 'rtl', lang: 'he', icon: HOME + 'icon-192.png', data: { link: link || '' } });
}

async function onPush() {
  let items = [], shown = [];
  try {
    const d = await get('token');
    const res = d ? await post({ action: 'pushPeek', d }) : null;
    if (res && Array.isArray(res.items)) items = res.items.filter(i => i && i.id && i.title);
    shown = (await get('shown')) || [];
  } catch (e) { /* the plain line below */ }
  if (!items.length) return show('יש עדכון חדש. לפתוח את האפליקציה.', 'freak');
  const fresh = items.filter(i => shown.indexOf(i.id) === -1);
  // everything was shown already: the newest one again, on its own tag, so it replaces itself
  for (const i of (fresh.length ? fresh : items.slice(0, 1)).reverse()) await show(String(i.title), String(i.id), i.link);
  try { await put('shown', shown.concat(fresh.map(i => i.id)).slice(-50)); } catch (e) { /* it may be shown twice */ }
}
self.addEventListener('push', e => e.waitUntil(onPush()));

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = String((e.notification.data && e.notification.data.link) || '');
  e.waitUntil((async () => {
    if (LINK_RE.test(link)) return self.clients.openWindow(link);
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = open.filter(c => c.url.indexOf(HOME) === 0 && c.url.indexOf(FOLDER.href) !== 0)[0];
    return app ? app.focus() : self.clients.openWindow(HOME);
  })());
});

// the browser changed the address by itself: subscribe with the same key and tell the server
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const sub = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await get('key') });
  await post({ action: 'pushRenew', d: await get('token'), endpoint: sub.endpoint });
})().catch(() => {})));
