/**
 * FREAK TLV — the schedule app · the alerts strip (22/12/2026, STF-22 / APP-07)
 *
 * An alert that every person on shift confirms on the own screen: a red strip under the app's top bar, on every tab, with "ראיתי". A manager also sees
 * who has not seen it yet. The server is 39_Alerts.gs (GET alertsMe, POST alertSeen — 18_StaffApi.gs).
 *
 * Loaded after tasks.js (index.html). Uses api(), esc(), clockTapId(), clockOwner(), clockNowText(), AppState and loginGen of app.js. It starts itself:
 * app.js does not know it. A login or a logout is seen by loginGen within a second; the strip sits inside #mainScreen, so a logout hides it at once.
 *
 * A guide's missing report (23/12/2026) is in the same strip, on that guide's screen only: "לדווח" opens that session's report. It has no "ראיתי" and goes
 * when the session is reported. For two minutes after the guides' screen read its own list, that list decides (it is newer than the server's copy); later the server's alert does.
 *
 * Rules kept here:
 * - A press is written to the phone's storage BEFORE it is sent (freak_alerts_queue, per person by an identity hash, never the key) and leaves it only on
 *   the server's answer. It goes again every minute and when the network is back, with the same tap id. One person's press is never sent for another.
 * - A read that failed is said; the last list stays. "No alerts" is only what the server answered.
 * - Everything from the server goes through esc(); a button carries only an id of the server's own pattern; no inline handler.
 * - Every localStorage access is inside try/catch; no alert / confirm / prompt. Nothing is sent to anyone.
 */

var ALR_PUSH_PAGE = true;     // the line that leads to ./push/ (alerts on a closed phone); false = the undo
var ALR_Q_KEY = 'freak_alerts_queue';
var ALR_EVERY_MS = 60000;     // an open screen reads again, and a press that waits goes again
var ALR_WATCH_MS = 1000;      // how fast a login is noticed (no network)
var ALR_DONE_MS = 3000;       // "✓ נרשם שראית" stays this long
var ALR_SHOW = 3;             // alerts to confirm on the strip at once; the rest are counted
var ALR_ID_RE = /^[A-Za-z0-9:_-]{3,90}$/;
var ALR_TAP_RE = /^[A-Za-z0-9-]{8,40}$/;
var ALR_LINK_RE = /^\/(freak-pos|freak-schedule)\/[A-Za-z0-9\/_.?=&-]{0,190}$/;

var alrGen = -1;       // the login the state below belongs to
var alrList = [];      // the last answer's alerts (memory only)
var alrNotes = [];
var alrOkAt = '';      // the phone's HH:mm of the last answer ('' = none in this login)
var alrFail = false;   // the last read failed
var alrReading = false;
var alrSeq = 0;        // only the latest read is taken
var alrSending = '';   // the tap id on its way
var alrDone = {};      // alert id → until when "✓ נרשם שראית" is shown
var alrKnown = null;   // the ids to confirm of the last answer (null = no answer yet: the first read never vibrates)
var alrFold = false;
var alrShut = {};      // BUY-04: a proposal of a new item, after "ראיתי": alert id → until when the strip leaves it out. Only in memory: every opening of the app shows it again until a manager answers
var ALR_SHUT_MS = 21600000;   // and a screen that is never closed shows it again after six hours, with no ring
var alrMem = {};       // owner → presses the phone's storage refused to keep
var alrHtml = '';

function alrStr(v) { return String(v == null ? '' : v); }
function alrOn() { return !!AppState.currentUserId; }

/* ---- the presses on the phone ---- */
function alrStore() {
  var o = null;
  try { o = JSON.parse(window.localStorage.getItem(ALR_Q_KEY) || 'null'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object' || o.v !== 1) o = { v: 1 };
  ['byOwner', 'refused'].forEach(function (k) { if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {}; });
  return o;
}
function alrItems(a) {
  return (Array.isArray(a) ? a : []).filter(function (x) { return x && typeof x === 'object' && ALR_TAP_RE.test(alrStr(x.tapId)) && ALR_ID_RE.test(alrStr(x.id)); });
}
/** This person's presses that wait, the oldest first: the storage, and what it refused to keep. */
function alrQueue() {
  var me = clockOwner(), q = alrItems(alrStore().byOwner[me]);
  return q.concat((alrMem[me] || []).filter(function (x) { return !q.some(function (y) { return y.tapId === x.tapId; }); }));
}
/** Change one person's list (byOwner / refused) in a fresh copy of the store. Returns false when the phone did not keep it. */
function alrChange(kind, fn) {
  var me = clockOwner(), o = alrStore(), list = fn(alrItems(o[kind][me]));
  if (list.length) o[kind][me] = list; else delete o[kind][me];
  try {
    var raw = JSON.stringify(o);
    window.localStorage.setItem(ALR_Q_KEY, raw);
    return window.localStorage.getItem(ALR_Q_KEY) === raw;
  } catch (e) { return false; }
}
function alrPut(it) {
  var other = function (x) { return x.tapId !== it.tapId; }, me = clockOwner(), mem = (alrMem[me] || []).filter(other);
  if (!alrChange('byOwner', function (l) { var at = l.findIndex(function (x) { return x.tapId === it.tapId; }); if (at === -1) l.push(it); else l[at] = it; return l; })) mem.push(it);
  alrMem[me] = mem;
}
function alrDrop(tapId) {
  var other = function (x) { return x.tapId !== tapId; }, me = clockOwner();
  alrMem[me] = (alrMem[me] || []).filter(other);
  alrChange('byOwner', function (l) { return l.filter(other); });
}

/* ---- "ראיתי" ---- */
function alrSeen(id) {
  if (alrList.some(function (a) { return a.id === id && a.source === 'ITEM'; })) { alrShut[id] = Date.now() + ALR_SHUT_MS; alrRender(); }
  if (!alrOn() || !alrList.some(function (a) { return a.id === id && a.mine === 'must' && !a.report && !a.list; })) return;
  if (alrQueue().some(function (x) { return x.id === id; })) return;   // the first tap is already on its way
  var a = alrList.filter(function (x) { return x.id === id; })[0];
  alrPut({ tapId: clockTapId(), id: id, title: alrStr(a.title).slice(0, 140), deviceAt: clockNowText(), nextAt: 0, why: '' });
  alrRender();
  alrSend();
}
/** The first press that may go now, one at a time. */
function alrSend() {
  if (alrSending || !alrOn()) return;
  var it = alrQueue().filter(function (x) { return !(Number(x.nextAt) > Date.now()); })[0];
  if (!it) return;
  var gen = loginGen;
  alrSending = it.tapId;
  alrRender();
  api('alertSeen', { id: it.id, tapId: it.tapId, deviceAt: it.deviceAt }, { post: true }).then(function (res) {
    if (gen !== loginGen) return;   // a logout meanwhile: the press stays stored, under its person
    alrSending = '';
    alrAnswer(it, res || {});
  });
}
function alrAnswer(it, res) {
  if (res.success) {
    alrDrop(it.tapId);
    alrDone[it.id] = Date.now() + ALR_DONE_MS;
    alrList.forEach(function (a) { if (a.id === it.id) a.mine = 'seen'; });
    setTimeout(alrRender, ALR_DONE_MS + 50);
    alrSeq++;                       // a read that left before this answer is older than it
    alrReading = false;
    alrTake(res);
  } else if (res.transport || res.retry || /^פעולה לא מוכרת/.test(alrStr(res.error))) {   // no answer, busy, or a server older than this phone: it waits
    it.nextAt = Date.now() + ALR_EVERY_MS - 1000;
    it.why = res.transport ? 'net' : 'retry';
    alrPut(it);
  } else {
    alrDrop(it.tapId);
    alrChange('refused', function (l) { l.push({ tapId: it.tapId, id: it.id, title: it.title, error: alrStr(res.error).slice(0, 200) }); return l.slice(-10); });
    alrLoad();
  }
  alrRender();
  alrSend();
}
/** "הבנתי" on a refused press. */
function alrOk(tapId) {
  alrChange('refused', function (l) { return l.filter(function (x) { return x.tapId !== tapId; }); });
  alrRender();
}

/* ---- reading ---- */
function alrLoad() {
  if (!alrOn() || document.hidden || alrReading) return;
  var gen = loginGen, seq = ++alrSeq;
  alrReading = true;
  api('alertsMe').then(function (res) {
    if (gen !== loginGen || seq !== alrSeq) return;
    alrReading = false;
    res = res || {};
    if (res.success) alrTake(res);
    else if (/^פעולה לא מוכרת/.test(alrStr(res.error))) { alrList = []; alrNotes = []; alrFail = false; alrOkAt = ''; }   // the server has no alerts (an undo): no strip
    else { alrFail = true; if (!res.transport && !res.retry) { alrList = []; alrNotes = []; } }   // refused is not a lost connection: nothing stays on the screen
    alrRender();
  });
}
function alrTake(res) {
  if (!Array.isArray(res.alerts)) { alrFail = true; return; }
  alrList = res.alerts.filter(function (a) { return a && typeof a === 'object' && ALR_ID_RE.test(alrStr(a.id)); });
  alrNotes = Array.isArray(res.notes) ? res.notes : [];
  alrFail = false;
  alrOkAt = clockNowText().slice(11, 16);
  var must = {}, fresh = false;
  alrList.forEach(function (a) { if (a.mine === 'must') { must[a.id] = true; if (alrKnown && !alrKnown[a.id]) fresh = true; } });
  alrKnown = must;
  if (fresh) try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) {}
}

/** Something was finished on another tab: the alerts are read now, also over a read that left before it. */
function alrAgain() { alrSeq++; alrReading = false; alrLoad(); }

/* ---- the strip ---- */
/** The guide's missing reports now: the alert as it should be shown, or null when everything was reported meanwhile. */
function alrDuty(a) {
  var d = window.FreakGuides && window.FreakGuides.duty ? window.FreakGuides.duty() : null;
  if (!d) return a;
  var tab = document.getElementById('tabGuides');
  if (!d.length || (tab && tab.style.display === 'block')) return null;   // on the guides' tab the same reports are listed one by one
  return Object.assign({}, a, { report: { n: d.length, gid: d[0].gid, week: d[0].week },
    title: (d.length === 1 ? 'חסר דיווח מפגש: ' : 'חסרים ' + d.length + ' דיווחי מפגש. הראשון: ') + alrStr(d[0].group) + ' · ' + alrStr(d[0].date) });
}
/** A reminder about the clock that is not needed any more: the line at the top says it (an exit), or the clock on this very screen already shows it done. */
function alrClockSaid(kind) {
  if (kind === 'out' && typeof olnShows === 'function' && olnShows('clock')) return true;
  if (typeof clockData === 'undefined' || !clockData || typeof clockView !== 'function') return false;
  return (kind === 'in') === !!clockView().open;
}
function alrReport(id) {
  var a = alrList.filter(function (x) { return x.id === id && x.report; })[0];
  a = a && alrDuty(a);
  if (a && typeof openGuideReport === 'function') openGuideReport(alrStr(a.report.gid), Number(a.report.week));
}
function alrTeam(a) {
  var t = a.team;
  if (!t) return '';
  if (t.of === null) return 'ראו ' + Number(t.seen);
  if (!t.of) return 'לפי הסידור אין היום מי שצריך לאשר';
  if (Number(t.seen) >= Number(t.of)) return 'כולם ראו';
  return 'ראו ' + Number(t.seen) + ' מתוך ' + Number(t.of) + (a.open === false ? '' : '. עוד לא: ' + (t.missing || []).map(alrStr).join(', '));
}
function alrLine(cls, text) { return text ? '<div class="' + cls + '">' + esc(text) + '</div>' : ''; }
/** The groups' screen may still be loading: the row the alert speaks of is brought into view when it is there. */
function alrSeek(what, left) {
  var row = document.querySelector('#tabGuides [data-seek="' + what + '"]');
  if (row) { row.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90); }
  else if (left > 0) setTimeout(function () { alrSeek(what, left - 1); }, 400);
}
/** The tab of the groups is on this person's bar. */
function alrHasGuides() { var n = document.getElementById('navGuides'); return !!n && n.style.display !== 'none'; }
/* A report of a fault that waits (24/12/2026, APP-74), for whoever handles them: its words, its picture, and "טופל". */
var alrFault = {};        // report id -> {busy, err, pic: 'loading' | 'no' | 'signin' | 'wait' | a picture}
function alrFaultRow(a) {
  var f = a.fault, s = alrFault[f.id] || {}, at = alrStr(a.at), h = '<div class="alr-s">' + esc([alrStr(f.who), at.slice(8, 10) + '/' + at.slice(5, 7) + ' ' + at.slice(11, 16), alrStr(f.system)].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="alr-say"><bdi>' + esc(f.text) + '</bdi></div>';
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(alrStr(s.pic))) h += '<img class="alr-pic" alt="התמונה של הדיווח" src="' + s.pic + '">';
  else if (s.pic) h += alrLine('alr-m', { loading: 'התמונה נטענת…', no: 'אין לך גישה לתמונה הזאת.', signin: 'כדי לראות תמונות נכנסים פעם אחת ב-FREAK צוות בטלפון הזה.', wait: 'התמונה עוד לא הגיעה. לנסות שוב בעוד דקה.' }[s.pic]);
  if (s.err) h += alrLine('alr-m', s.err);
  return h + '<div class="alr-acts"><button type="button" data-alr="fixed" data-id="' + esc(f.id) + '"' + (s.busy ? ' disabled' : '') + '>' + (s.busy ? 'נשמר…' : 'טופל') + '</button>' +
    (f.pic && !/^(loading|data:)/.test(alrStr(s.pic)) ? '<button type="button" data-alr="faultpic" data-id="' + esc(f.id) + '">📷 לראות תמונה</button>' : '') +
    (a.mine === 'must' ? '<button type="button" data-alr="seen" data-id="' + esc(a.id) + '">ראיתי</button>' : '') + '</div>';
}
function alrFixed(id) {
  if ((alrFault[id] || {}).busy) return;
  var gen = loginGen, s = alrFault[id] = Object.assign({}, alrFault[id], { busy: true, err: '' });
  alrRender();
  api('reportDone', { id: id }, { post: true }).then(function (res) {
    if (gen !== loginGen) return;
    res = res || {}; s.busy = false;
    if (res.success) { delete alrFault[id]; alrSeq++; alrReading = false; alrTake(res); }
    else s.err = res.transport ? 'אין קליטה, ולכן זה לא סומן. ללחוץ שוב כשיש קליטה.' : alrStr(res.error).slice(0, 200) || 'זה לא סומן. ללחוץ שוב.';
    alrRender();
  });
}
function alrFaultPic(id) {
  var a = alrList.filter(function (x) { return x.fault && x.fault.id === id; })[0], gen = loginGen, s = alrFault[id] = Object.assign({}, alrFault[id], { pic: 'loading' });
  if (!a || typeof tspAsk !== 'function') return;
  alrRender();
  tspAsk({ action: 'taskPhotoGet', ref: alrStr(a.fault.pic) }).then(function (r) {
    if (gen !== loginGen) return;
    s.pic = r && r.ok ? 'data:image/jpeg;base64,' + alrStr(r.imageBase64).replace(/^data:image\/jpeg;base64,/, '') : r && r.error === 'NOT_ALLOWED' ? 'no' : r && r.why === 'signin' ? 'signin' : 'wait';
    alrRender();
  });
}
/** 28/12 (BUY-14): the deliveries that arrived and were not typed, with the items; or that nobody can say now. Under the title, for whoever handles them only. */
function alrGoods(g) {
  if (g.down) return alrLine('alr-s', 'יכול להיות שיש משלוחים שמחכים ולא רואים אותם כאן. כדאי לבדוק במסך הניהול.');
  var h = (Array.isArray(g.list) ? g.list : []).map(function (d) {
    var items = (Array.isArray(d.items) ? d.items : []).map(alrStr), more = Number(d.n) - items.length;
    return '<div class="alr-g"><b><bdi>' + esc(d.supplier) + '</bdi></b>' + (d.day ? ' · הגיע ' + esc(d.day) : '') + (items.length ? '<ul>' + items.map(function (t) { return '<li><bdi>' + esc(t) + '</bdi></li>'; }).join('') + '</ul>' : '') +
      (more > 0 ? '<div>' + (items.length ? 'ועוד ' : '') + (more === 1 ? 'פריט אחד' : more + ' פריטים') + '</div>' : '') + '</div>';
  }).join('');
  if (h) h = '<div class="alr-gs" tabindex="0">' + h + '</div>';   // a long list scrolls in its own place, the buttons stay near
  if (Number(g.more) > 0) h += alrLine('alr-s', Number(g.more) === 1 ? 'ועוד משלוח אחד במסך הניהול.' : 'ועוד ' + Number(g.more) + ' משלוחים במסך הניהול.');
  return h + alrLine('alr-s', 'אלה הפריטים שלא הוקלד מהם כלום. אחרי שמקלידים אותם בכספית ההתראה יורדת לבד.');
}
function alrRow(o) {
  var busy = o.item && alrSending === o.item.tapId, h = '<div class="alr-row' + (o.done ? ' ok' : '') + '"><div class="alr-t">🔔 <bdi>' + esc(o.title) + '</bdi></div>';
  if (o.a && o.a.unknownShift) h += alrLine('alr-s', 'לא ידוע מי במשמרת היום, לכן זה מופיע אצל כולם.');
  if (o.a) h += alrLine('alr-s', alrTeam(o.a));
  if (o.a && o.a.goods && !o.done) h += alrGoods(o.a.goods);
  if (o.done) h += alrLine('alr-m', '✓ נרשם שראית');
  else if (o.item) h += alrLine('alr-m', !busy && o.item.why === 'net' ? 'אין קליטה. האישור יישלח לבד כשהקליטה תחזור.'
                                      : !busy && o.item.why ? 'האישור עוד לא נרשם. הוא יישלח שוב לבד בעוד דקה.' : 'נשלח…');
  else if (o.a.fault) h += alrFaultRow(o.a);
  else if (o.a.report) h += '<div class="alr-acts"><button type="button" data-alr="report" data-id="' + esc(o.a.id) + '">לדווח</button></div>';
  else if (o.a.list) h += '<div class="alr-acts"><button type="button" data-alr="list" data-id="' + esc(o.a.id) + '">לרשימה</button></div>';   // APP-59
  else {
    h += '<div class="alr-acts">' + (o.a.clock ? '<button type="button" data-alr="clock">לשעון</button>' : '') + '<button type="button" data-alr="seen" data-id="' + esc(o.a.id) + '">ראיתי</button>' +
         (o.a.go === 'tasks' || (o.a.go === 'staff' && typeof mgrGoStaff === 'function') || (o.a.go === 'items' && typeof tskItemsOpen === 'function') || ((o.a.go === 'guides' || o.a.go === 'place' || o.a.go === 'notes') && alrHasGuides()) ? '<button type="button" data-alr="go" data-id="' + esc(o.a.id) + '">לטפל</button>' : ALR_LINK_RE.test(alrStr(o.a.link)) ? '<a href="' + esc(o.a.link) + '">לפתוח</a>' : '') + '</div>';
  }
  return h + '</div>';
}
function alrRender() {
  var box = alrBox();
  if (!box) return;
  var h = '', now = Date.now(), rows = [], shown = {};
  if (alrOn()) {
    var q = alrQueue();
    alrList.forEach(function (a) {
      if (a.in && alrList.some(function (x) { return x.id === a.in && x.mine === 'must'; })) return;   // 24/12: it is counted in the one line of its subject
      if (a.list && typeof olnShows === 'function' && olnShows('list')) return;   // the line at the top says it already
      if (a.report && ((typeof olnShows === 'function' && olnShows('report')) || !(a = alrDuty(a)))) return;   // the line at the top says it already (oneline.js)
      if (a.clock && alrClockSaid(a.clock)) return;
      var it = q.filter(function (x) { return x.id === a.id; })[0], done = Number(alrDone[a.id]) > now;
      var stays = a.source === 'ITEM' && a.open && a.mine === 'seen' && !(alrShut[a.id] > now);   // the server does not ask again, and it still waits for an answer
      if (a.mine === 'must' || done || stays) rows.push({ a: a, title: a.title, item: a.mine === 'must' ? it : null, done: done && a.mine !== 'must' });
    });
    // a press that waits and is not in the list (the app was opened again with no signal, or the alert closed meanwhile)
    q.forEach(function (x) { if (!alrList.some(function (a) { return a.id === x.id; })) rows.push({ title: x.title, item: x }); });
    var more = rows.length - ALR_SHOW;
    rows = rows.slice(0, ALR_SHOW);
    rows.forEach(function (r) { if (r.a) shown[r.a.id] = true; });
    alrItems(alrStore().refused[clockOwner()]).forEach(function (r) {
      h += '<div class="alr-row"><div class="alr-t">🔔 <bdi>' + esc(r.title) + '</bdi></div>' + alrLine('alr-m', r.error) +
           '<div class="alr-acts"><button type="button" data-alr="ok" data-id="' + esc(r.tapId) + '">הבנתי</button></div></div>';
    });
    h += rows.map(alrRow).join('');
    if (more > 0) h += alrLine('alr-more', more === 1 ? 'ועוד התראה אחת אחרי אלה' : 'ועוד ' + more + ' התראות אחרי אלה');
    if (alrFail) h += alrLine('alr-old', alrOkAt ? 'ההתראות לא התעדכנו מאז ' + alrOkAt : 'ההתראות לא נקראו. ננסה שוב בעוד דקה.');
    h += alrFoldHtml(shown);
    if (h) h += '<button type="button" class="alr-q" data-alr="help" aria-label="עזרה: התראות">?</button>';
  }
  if (h === alrHtml) return;   // nothing changed: a finger on the button, an open fold and a screen reader are left alone
  alrHtml = h;
  box.innerHTML = h;
}
/** "התראות של היום": what is not on the strip now, for a manager; and the line to the alerts of a closed app, for everyone, once that page exists. */
function alrFoldHtml(shown) {
  var mgr = alrNotes.length > 0 || alrList.some(function (a) { return !!a.team; });
  var rest = alrList.filter(function (a) { return !shown[a.id] && !a.report && !a.list && (mgr || (ALR_PUSH_PAGE && a.mine === 'seen')); });   // a worker sees what they confirmed today
  if (!rest.length && !(mgr && alrNotes.length) && !ALR_PUSH_PAGE) return '';
  return '<details class="alr-fold"' + (alrFold ? ' open' : '') + '><summary>התראות של היום' + (rest.length ? ' · ' + rest.length : '') + '</summary>' +
    rest.map(function (a) {
      return '<div class="alr-old1"><bdi>' + esc(a.title) + '</bdi>' + alrLine('alr-s', [alrStr(a.at).slice(11, 16), a.mine === 'seen' ? 'ראית ב-' + alrStr(a.seenAt).slice(11, 16) : '', alrTeam(a)]
        .filter(Boolean).join(' · ')) + '</div>';
    }).join('') +
    alrNotes.map(function (n) { return alrLine('alr-s', n); }).join('') +
    (rest.length || alrNotes.length || Object.keys(shown).length ? '' : alrLine('alr-s', 'אין עכשיו התראות פתוחות.')) +
    (ALR_PUSH_PAGE ? '<a class="alr-push" href="./push/">🔔 התראות גם כשהאפליקציה סגורה</a>' : '') + '</details>';
}
/** The strip's place: inside #mainScreen under the one line (oneline.js), above every tab, made once with its style. */
function alrBox() {
  var box = document.getElementById('alrBox'), main = document.getElementById('mainScreen');
  if (box || !main) return box;
  var st = document.createElement('style');
  st.textContent = '#alrBox{position:relative;max-width:600px;margin:0 auto;padding:0 16px;font-size:15px;line-height:1.45}#alrBox:empty{display:none}#alrBox bdi{overflow-wrap:anywhere}' +
    '.alr-row{margin-top:10px;padding:12px 14px;border-radius:12px;background:#991b1b;border:1px solid #f87171;color:#fff}.alr-row.ok{background:#065f46;border-color:#34d399}' +
    '.alr-t{font-size:16px;font-weight:700}.alr-s{font-size:14px;margin-top:4px}.alr-m{margin-top:8px;font-weight:700}.alr-acts{display:flex;gap:10px;margin-top:10px}' +
    '.alr-acts button,.alr-acts a{flex:1;min-height:48px;display:flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid #fff;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}' +
    '.alr-acts button{background:#fff;color:#7f1d1d}.alr-acts a{background:none;color:#fff}.alr-more,.alr-old{margin-top:8px;color:var(--warning)}' +
    '.alr-fold{margin-top:10px;padding:0 12px;border-radius:10px;background:var(--card-bg);border:1px solid var(--border)}.alr-fold summary{display:flex;align-items:center;gap:8px;min-height:46px;font-weight:700;cursor:pointer;list-style:none}.alr-fold summary::-webkit-details-marker{display:none}.alr-fold summary::before{content:"";flex:none;width:7px;height:7px;margin-inline:3px 4px;border:solid var(--text-muted);border-width:0 0 2px 2px;transform:rotate(45deg)}.alr-fold[open] summary::before{transform:rotate(-45deg)}' +
    '.alr-say{margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}.alr-pic{display:block;max-width:100%;max-height:60vh;border-radius:8px;margin:8px 0}.alr-acts{flex-wrap:wrap}' +
    '.alr-gs{max-height:38vh;overflow-y:auto}.alr-g{margin-top:8px;font-size:15px}.alr-g ul{margin:4px 0;padding-inline-start:20px}.alr-g li{overflow-wrap:anywhere}' +
    '.alr-old1{padding:9px 0;border-top:1px solid var(--border)}.alr-fold .alr-s{color:var(--text-muted)}.alr-fold>.alr-s{padding:8px 0;border-top:1px solid var(--border)}' +
    '.alr-push{display:flex;align-items:center;min-height:48px;border-top:1px solid var(--border);color:var(--info)}' +
    '.alr-q{position:absolute;top:11px;inset-inline-end:20px;width:44px;height:44px;border-radius:50%;border:1px solid var(--border);background:var(--card-inner);color:var(--info);font-size:16px;font-weight:800;cursor:pointer}' +
    '#alrBox :focus-visible{outline:3px solid var(--info);outline-offset:2px}';
  document.head.appendChild(st);
  box = document.createElement('div');
  box.id = 'alrBox';
  box.setAttribute('aria-live', 'polite');
  var line = document.getElementById('oneLine');   // 24/12: the one line stays first, the alerts are under it
  main.insertBefore(box, line ? line.nextSibling : main.firstChild);
  box.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-alr]') : null;
    if (!b) return;
    var what = b.getAttribute('data-alr'), id = b.getAttribute('data-id');
    if (what === 'seen') alrSeen(id);
    else if (what === 'report') alrReport(id);
    else if (what === 'fixed') alrFixed(id);
    else if (what === 'faultpic') alrFaultPic(id);
    else if (what === 'list') alrList.forEach(function (a) { if (a.id === id && a.list && typeof tskOpenList === 'function') tskOpenList(alrStr(a.list.key)); });
    else if (what === 'go') {   // to the place where it is handled. It is a "ראיתי" too: the strip is out of the way, and what was not done comes back after some hours
      var to = alrList.filter(function (a) { return a.id === id; })[0];
      alrSeen(id);
      if (to && to.go === 'staff') { mgrGoStaff(); return; }   // 28/12: a new worker waits; it scrolls to the list by itself
      if (to && to.go === 'items') { delete alrShut[id]; tskItemsOpen(); return; }   // BUY-04: the form of the reports, over any screen, on the proposals that wait. Not answered: the strip still shows it
      switchTab(to && to.go === 'tasks' ? 'tabTasks' : 'tabGuides');
      if (to && to.go === 'guides') alrSeek('applies', 20);
      if (to && to.go === 'notes') alrSeek('notes', 20);
      if (to && to.go === 'place' && window.FreakGuides && window.FreakGuides.place) window.FreakGuides.place();
      window.scrollTo(0, 0);
    }
    else if (what === 'ok') alrOk(id);
    else if (what === 'clock') {
      switchTab('tabMyShifts');
      var card = document.getElementById('clockCard');
      if (card) try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e2) {}
    }
    else if (typeof window.openScheduleHelp === 'function') window.openScheduleHelp('alerts');
  });
  box.addEventListener('toggle', function (e) { if (e.target && e.target.className === 'alr-fold') alrFold = !!e.target.open; }, true);
  return box;
}

/* ---- the alerts of a closed app (./push/) ---- */
/** Nobody is signed in on this phone, or somebody else than the one who switched it on: it forgets the push address and its token at once, so the next
 *  person never gets the last one's alerts. The owner is the print of the key that push-page.js keeps (owner() there). */
function alrPushForget() {
  try {
    if (window.localStorage.getItem('freak_push_on') !== '1') return;
    var key = KEY || storedKey(), folder = new URL('./push/', window.location.href), o = window.indexedDB.open('freak-push:' + folder.pathname, 1);
    o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
    var clear = function () {
      var t = o.result.transaction('kv', 'readwrite');
      t.objectStore('kv').clear();
      t.oncomplete = function () { o.result.close(); try { window.localStorage.removeItem('freak_push_on'); } catch (e) {} };
      drop();
    };
    o.onsuccess = function () {
      if (!key) { clear(); return; }
      var t = o.result.transaction('kv', 'readonly'), r = t.objectStore('kv').get('owner');
      t.oncomplete = function () {
        crypto.subtle.digest('SHA-256', new TextEncoder().encode('owner:' + key)).then(function (d) {
          var me = btoa(String.fromCharCode.apply(null, new Uint8Array(d))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
          if (r.result === me) o.result.close(); else clear();
        }).catch(function () { o.result.close(); });
      };
    };
    var drop = function () { navigator.serviceWorker.getRegistration(folder.href).then(function (r) {   // the app's own worker answers here too when the page's is not there
      return r && r.scope === folder.href ? r.pushManager.getSubscription() : null;
    }).then(function (s) { return s && s.unsubscribe(); }).catch(function () {}); };
  } catch (e) {}
}

/* ---- it starts itself ---- */
/** A login, a logout, another person: nothing of the one before stays. */
function alrWatch() {
  if (alrGen === loginGen) return;
  alrGen = loginGen;
  alrList = []; alrNotes = []; alrOkAt = ''; alrFail = false; alrReading = false; alrSeq++; alrSending = ''; alrDone = {}; alrKnown = null; alrFold = false; alrShut = {};
  alrRender();
  alrPushForget();
  alrLoad();
  alrSend();
}
function alrWake() {
  alrWatch();
  if (!alrOn() || document.hidden) return;
  alrLoad();
  alrSend();
}
setInterval(alrWatch, ALR_WATCH_MS);
setInterval(alrWake, ALR_EVERY_MS);
document.addEventListener('visibilitychange', function () { if (!document.hidden) alrShut = {}; alrWake(); alrRender(); });
window.addEventListener('online', function () {
  if (alrOn()) alrQueue().forEach(function (it) { if (it.nextAt) { it.nextAt = 0; alrPut(it); } });
  alrWake();
});
alrWatch();
