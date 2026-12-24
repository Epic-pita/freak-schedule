/**
 * FREAK TLV — the schedule app · the page that switches on alerts for a closed app, on this phone (22/12/2026, MGT-28). Server: 40_Push.gs.
 *
 * - The person is whoever is signed in to the schedule on this phone (its key in the storage). Every request is a POST: a key never sits in an address.
 * - The phone's token is made here, goes only to our server and to this phone's own storage (IndexedDB, read by sw.js). The phone is "on" only after
 *   the server said yes. alerts.js clears it when the person signs out.
 * - ./?seen=1 (an iPhone, from a tap on an alert): the alert sw.js kept under 'open', and one large "ראיתי". Sent with the phone's token, as sw.js does.
 * - Everything from the server is written as text (textContent). No alert / confirm / prompt.
 */
const API_URL = 'https://script.google.com/macros/s/AKfycbyBpSBlk-Z8R3cU4g9ADhW1JxRz0RG1c6CqEiOBTVD0_Ud27UWEE3s9tEoDpmeFMJznuw/exec';   // = app.js (test_push_client.js)
const FOLDER = new URL('./', window.location.href);
const DB = 'freak-push:' + FOLDER.pathname;   // the same name as in sw.js and alerts.js
const NO_NET = 'אין קליטה. לנסות שוב.';

function $(id) { return document.getElementById(id); }
function myKey() { try { return window.localStorage.getItem('freak_schedule_key') || ''; } catch (e) { return ''; } }
function flag(on) { try { if (on) window.localStorage.setItem('freak_push_on', '1'); else window.localStorage.removeItem('freak_push_on'); } catch (e) {} }

function kv(mode, fn) {
  return new Promise(function (ok, no) {
    const o = indexedDB.open(DB, 1);
    o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
    o.onerror = function () { no(o.error); };
    o.onsuccess = function () {
      const t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv'));
      t.oncomplete = function () { o.result.close(); ok(r && r.result); };
      t.onerror = t.onabort = function () { o.result.close(); no(t.error); };
    };
  });
}
function kvGet(k) { return kv('readonly', function (s) { return s.get(k); }); }

/** Always resolves: the server's answer, or { success: false, error } when there was none. */
async function api(action, body) {
  const stop = new AbortController(), fuse = setTimeout(function () { stop.abort(); }, 30000);
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action: action, k: myKey() }, body || {})), signal: stop.signal });
    const out = await res.json();
    if (out && out.success) return out;
    const err = String((out && out.error) || '');
    return { success: false, error: /^פעולה לא מוכרת/.test(err) ? 'ההתראות עוד לא הופעלו במערכת.' : err || NO_NET };
  } catch (e) {
    return { success: false, error: NO_NET };
  } finally { clearTimeout(fuse); }
}

function b64(bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64(s) { return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }
/** Who switched it on in this phone: a print of the key, never the key. */
async function owner() { return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('owner:' + myKey())))).slice(0, 22); }

function tapId() { return b64(crypto.getRandomValues(new Uint8Array(12))).replace(/_/g, '-'); }

/** Our own registration. getRegistration() alone may answer the app's worker, whose scope holds this folder too. */
async function myReg() {
  const r = await navigator.serviceWorker.getRegistration(FOLDER.href);
  return r && r.scope === FOLDER.href ? r : null;
}
function active(reg) {
  return new Promise(function (ok, no) {
    if (reg.active) { ok(reg); return; }
    const w = reg.installing || reg.waiting;
    if (!w) { no(new Error('no worker')); return; }
    w.addEventListener('statechange', function () { if (w.state === 'activated') ok(reg); else if (w.state === 'redundant') no(new Error('redundant')); });
  });
}

/** Which of the page's screens fits this phone now: 'iphone' | 'old' | 'none' | 'login' | 'blocked' | 'ready'. */
function screenOf() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && 'indexedDB' in window;
  if (ios) {
    const v = / OS (\d+)_(\d+)/.exec(ua);
    if (v && (+v[1] < 16 || (+v[1] === 16 && +v[2] < 4))) return 'old';
    if (navigator.standalone !== true && !window.matchMedia('(display-mode: standalone)').matches) return 'iphone';
    if (!can) return 'old';
  }
  if (!can) return 'none';
  if (!myKey()) return 'login';
  return Notification.permission === 'denied' ? 'blocked' : 'ready';
}
function show(name, msg) {
  document.querySelectorAll('[data-screen]').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== name; });
  $('msg').textContent = msg || '';
  if (name === 'on') sayArrived();
}
function busy(on) { ['btnOn', 'btnOff', 'btnAgain'].forEach(function (id) { $(id).disabled = on; }); }

/** The alert a tap brought here, or null: no such alert, or the person signed out since (the storage was cleared). */
async function tapped() {
  if (new URL(window.location.href).searchParams.get('seen') !== '1') return null;
  try { return (await kvGet('token')) ? (await kvGet('open')) || null : null; } catch (e) { return null; }
}
let onScreen = null;   // the alert showTapped shows: the only one the button confirms
function showTapped(a, msg) {
  onScreen = a;
  $('seenTitle').textContent = a.title;
  $('seenLink').hidden = !/^\/(freak-pos|freak-schedule)\/[A-Za-z0-9\/_.?=&-]{0,190}$/.test(a.link);
  if (!$('seenLink').hidden) $('seenLink').href = a.link;
  $('btnSeen').hidden = false;
  show('seen', msg);
}
async function sendSeen() {
  const b = $('btnSeen'), a = onScreen;
  b.disabled = true;
  $('msg').textContent = 'שולחים את האישור…';
  let res = { success: false, error: NO_NET };
  try { res = await api('pushSeen', { d: await kvGet('token'), id: a.id, tapId: tapId() }); } catch (e) {}
  b.disabled = false;
  if (!res.success) { $('msg').textContent = 'לא התקבל אישור. ' + res.error; return; }
  b.hidden = true;
  $('msg').textContent = '✓ נרשם שראית';
  try {
    const kept = await kvGet('open');
    if (kept && kept.id !== a.id) showTapped(kept, 'ההתראה הקודמת נרשמה. זאת התראה נוספת.');   // another alert was tapped meanwhile
    else await kv('readwrite', function (s) { return s.put(null, 'open'); });
  } catch (e) {}
}

/** On opening: a phone that is on tells the server again (one row at most), so "on" on the screen is always the server's word. */
async function start() {
  const a = await tapped();
  if (a) { showTapped(a); return; }
  const s = screenOf();
  if (s !== 'ready') { show(s); return; }
  show('wait');
  try {
    const reg = await myReg(), sub = reg && Notification.permission === 'granted' ? await reg.pushManager.getSubscription() : null;
    const token = sub ? await kvGet('token') : '';
    if (!token || (await kvGet('owner')) !== await owner()) { show('ready'); return; }
    const res = await api('pushSub', { endpoint: sub.endpoint, device: token });
    if (res.success) show('on'); else show(res.error === NO_NET ? 'again' : 'ready', res.error);
  } catch (e) { show('ready'); }
}

async function turnOn() {
  busy(true);
  $('msg').textContent = '';
  try {
    const p = await Notification.requestPermission();   // first, straight from the tap: an iPhone asks only then
    if (p !== 'granted') { show(p === 'denied' ? 'blocked' : 'ready'); if (p !== 'denied') $('msg').textContent = 'לא התקבל אישור. ללחוץ שוב ולאשר בשאלה של הדפדפן.'; return; }
    $('msg').textContent = 'רגע…';
    const k = await api('pushKey');
    if (!k.success) { show('ready', k.error); return; }
    const reg = await active(await navigator.serviceWorker.register('./sw.js', { scope: './' }));
    let sub = await reg.pushManager.getSubscription();
    if (sub && (await kvGet('key')) !== k.key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(k.key) });
    const me = await owner(), kept = (await kvGet('owner')) === me ? await kvGet('token') : '';
    const token = kept || b64(crypto.getRandomValues(new Uint8Array(32)));
    const res = await api('pushSub', { endpoint: sub.endpoint, device: token });
    if (!res.success) { show('ready', res.error); return; }
    await kv('readwrite', function (s) { s.put(token, 'token'); s.put(me, 'owner'); s.put(API_URL, 'api'); return s.put(k.key, 'key'); });
    flag(true);
    show('on');
  } catch (e) {
    show('ready', 'ההפעלה לא הצליחה. לנסות שוב.');
  } finally { busy(false); }
}

async function turnOff() {
  busy(true);
  try {
    const res = await api('pushOff', { device: await kvGet('token') });
    if (!res.success) { $('msg').textContent = res.error; return; }
    await kv('readwrite', function (s) { return s.clear(); });
    flag(false);
    const reg = await myReg(), sub = reg && await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
    show('ready', 'ההתראות כבויות במכשיר הזה.');
  } catch (e) {
    $('msg').textContent = 'הכיבוי לא הצליח. לנסות שוב.';
  } finally { busy(false); }
}

/** When an alert last reached this phone (written by sw.js the moment it lands, also when the phone's settings hide it). */
async function arrived() { try { return +(await kvGet('arrived')) || 0; } catch (e) { return 0; } }
async function sayArrived() {
  const at = await arrived();
  $('arrived').textContent = at ? 'ההתראה האחרונה הגיעה למכשיר הזה ב־' + new Date(at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + '. לא ראיתם אותה? בהגדרות של הטלפון או המחשב פותחים את ההתראות של הדפדפן.' : '';
}
let watching = 0;
/** After a test: looks every 5 seconds for up to 8 minutes whether it landed. The server sends once in 5 minutes. */
function watchTest(since) {
  clearInterval(watching);
  const end = Date.now() + 480000;
  watching = setInterval(async function () {
    if (await arrived() > since) { clearInterval(watching); $('msg').textContent = ''; sayArrived(); }
    else if (Date.now() > end) { clearInterval(watching); $('msg').textContent = 'עברו 8 דקות וההתראה לא הגיעה.'; }
  }, 5000);
}

async function sendTest() {
  const b = $('btnTest'), since = await arrived();
  b.disabled = true;
  $('msg').textContent = 'שולחים…';
  let res = { success: false, error: NO_NET };
  try { res = await api('pushTest', { device: await kvGet('token'), tapId: tapId() }); } catch (e) {}
  $('msg').textContent = res.success ? 'נשלחה. היא מגיעה תוך כמה דקות.' : res.error;
  if (res.success) watchTest(since);
  setTimeout(function () { b.disabled = false; }, res.success ? 60000 : 3000);
}

$('btnOn').addEventListener('click', turnOn);
$('btnOff').addEventListener('click', turnOff);
$('btnTest').addEventListener('click', sendTest);
$('btnSeen').addEventListener('click', sendSeen);
$('btnAgain').addEventListener('click', start);
start();
