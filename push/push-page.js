/**
 * FREAK TLV — the schedule app · the page that switches on alerts for a closed app, on this phone (22/12/2026, MGT-28). Server: 40_Push.gs.
 *
 * - The person is whoever is signed in to the schedule on this phone (its key in the storage). Every request is a POST: a key never sits in an address.
 * - The phone's token is made here, goes only to our server and to this phone's own storage (IndexedDB, read by sw.js). The phone is "on" only after
 *   the server said yes. alerts.js clears it when the person signs out.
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
    return { success: false, error: /^פעולה לא מוכרת/.test(err) ? 'ההתראות לטלפון עוד לא הופעלו במערכת.' : err || NO_NET };
  } catch (e) {
    return { success: false, error: NO_NET };
  } finally { clearTimeout(fuse); }
}

function b64(bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64(s) { return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }
/** Who switched it on in this phone: a print of the key, never the key. */
async function owner() { return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('owner:' + myKey())))).slice(0, 22); }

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
}
function busy(on) { ['btnOn', 'btnOff', 'btnAgain'].forEach(function (id) { $(id).disabled = on; }); }

/** On opening: a phone that is on tells the server again (one row at most), so "on" on the screen is always the server's word. */
async function start() {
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
    if (p !== 'granted') { show(p === 'denied' ? 'blocked' : 'ready'); return; }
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

async function sendTest() {
  const b = $('btnTest');
  b.disabled = true;
  $('msg').textContent = 'שולחים…';
  let res = { success: false, error: NO_NET };
  try { res = await api('pushTest', { device: await kvGet('token'), tapId: b64(crypto.getRandomValues(new Uint8Array(12))).replace(/_/g, '-') }); } catch (e) {}
  $('msg').textContent = res.success ? 'נשלחה. היא מגיעה תוך כמה דקות.' : res.error;
  setTimeout(function () { b.disabled = false; }, res.success ? 60000 : 3000);
}

$('btnOn').addEventListener('click', turnOn);
$('btnOff').addEventListener('click', turnOff);
$('btnTest').addEventListener('click', sendTest);
$('btnAgain').addEventListener('click', start);
start();
