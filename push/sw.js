/**
 * FREAK TLV — the schedule app · the worker of the alerts on a closed phone (22/12/2026, MGT-28). Server: 40_Push.gs.
 *
 * A push arrives EMPTY. This worker asks our own server what to show (pushPeek, with this phone's token) and shows it. It always shows something: a
 * push that shows nothing can cost the permission on an iPhone. It keeps no files and does not touch the page's requests (no fetch handler), so it
 * has nothing to do with the app's own worker (../sw.js), which is the one that updates the phones.
 *
 * "ראיתי" on the alert itself (APP-29): the worker sends pushSeen with the same token and says "recorded" only after the server's yes. A phone that shows
 * no buttons on an alert (iPhone) opens ./?seen=1 from a tap: the alert and one large button (push-page.js).
 */
const FOLDER = new URL('./', self.registration.scope);
const HOME = new URL('../', FOLDER).href;              // the schedule
const DB = 'freak-push:' + FOLDER.pathname;            // push-page.js writes it: token, api, key
const PEEK_MS = 15000;
const BUTTONS = typeof Notification !== 'undefined' && 'actions' in Notification.prototype;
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

/** data: {link, ask {id, title}}: ask is there only while "ראיתי" can be pressed. */
function show(body, tag, data, more) {
  return self.registration.showNotification('FREAK צוות', Object.assign({ body, tag, dir: 'rtl', lang: 'he', icon: HOME + 'icon-192.png', data: Object.assign({ link: '' }, data) },
    data && data.ask && BUTTONS ? { actions: [{ action: 'seen', title: 'ראיתי' }] } : {}, more));
}

/** "ראיתי" was pressed on the alert. Every step replaces the alert in its own place (its tag). */
async function seen(ask, tag, link) {
  const say = (line, data, more) => show(ask.title + '\n' + line, tag, data, more);
  await say('שולחים את האישור. עוד לא נרשם.', {}, { silent: true });
  let ok = false;
  try {
    const res = await post({ action: 'pushSeen', d: await get('token'), id: ask.id, tapId: crypto.randomUUID() });
    ok = !!res && res.success === true;
  } catch (e) { /* no answer: it may still have been recorded (the server can wait for its lock longer than PEEK_MS) */ }
  return ok ? say('✓ נרשם שראית', { link }, { silent: true }) : say('לא התקבל אישור. פתחו את האפליקציה ותראו שם אם זה נרשם.', {}, { renotify: true });
}

async function onPush() {
  let items = [], shown = [];
  try { await put('arrived', Date.now()); } catch (e) { /* only for the line on the page */ }
  try {
    const d = await get('token');
    const res = d ? await post({ action: 'pushPeek', d }) : null;
    if (res && Array.isArray(res.items)) items = res.items.filter(i => i && i.id && i.title);
    shown = (await get('shown')) || [];
  } catch (e) { /* the plain line below */ }
  if (!items.length) return show('יש עדכון חדש. לפתוח את האפליקציה.', 'freak');
  const mark = i => i.id + (i.ring ? '@' + i.ring : '');   // 24/12: the same alert that rings again after some hours is a new one for the phone
  const fresh = items.filter(i => shown.indexOf(mark(i)) === -1);
  // A shift task rings once. Only the older alert types can repeat on an empty wake.
  const repeat = items.filter(i => !String(i.id).startsWith('SND-')).slice(0, 1);
  for (const i of (fresh.length ? fresh : repeat).reverse()) {
    const id = String(i.id), title = String(i.title);
    await show(title, String(i.tag || id), { link: i.link || '', ask: i.ask === true ? { id, title } : null }, { renotify: true });   // one line for a subject (tag): it takes the place of the one before
  }
  try { await put('shown', shown.concat(fresh.map(mark)).slice(-50)); } catch (e) { /* it may be shown twice */ }
}
self.addEventListener('push', e => e.waitUntil(onPush()));

self.addEventListener('notificationclick', e => {
  const data = e.notification.data || {}, link = String(data.link || '');
  if (e.action === 'seen' && data.ask) { e.waitUntil(seen(data.ask, e.notification.tag, link)); return; }
  e.notification.close();
  e.waitUntil((async () => {
    if (data.ask && !BUTTONS) {
      const kept = await put('open', { id: data.ask.id, title: data.ask.title, link }).then(() => true, () => false);
      return self.clients.openWindow(kept ? FOLDER.href + '?seen=1' : HOME);
    }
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
