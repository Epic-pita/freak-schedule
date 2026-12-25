/**
 * FREAK TLV: the schedule app · "my month" (P-04-my-month-page, MON-20 and MON-23, 22/12/2026)
 *
 * Three screens, one file:
 *   1. the card "אישור שעות" on the tab "שלי": the worker sees the till's hours of the running month all month, may say "not right" on any day and says
 *      "right" by its last day (MNY-44). A press on a shift opens its correction: the right hours and why (APP-34). Until the 10th the month that ended is there too, for whoever is late; the server says which one comes first
 *   2. the fold "✅ אישור שעות" on the managers' tab: the guides' manager and the final approver go over the list
 *      The corrections that wait for an approver stand on the tab "משימות" (mountFixes, #tskFixes)
 *   3. the card "המסמכים שלי" on the tab "שלי": a link to the person's own folder in Drive
 *   On the first card too: lines that the server prepared from the app's clock and the till does not hold (APP-41). The worker says "right" or "not right"; nothing
 *      is counted before that. The approver sees them beside the hours of the month
 * The server is 41_HoursApproval.gs (hoursOkMine, hoursOkSay, hoursOkList, hoursOkDecide), 47_HoursReady.gs (hoursReadySay, hoursReadyPick) and 42_MyDocuments.gs (myDocs) of the schedule server.
 *
 * How the app mounts it (nothing runs before mount is called):
 *   FreakMyMonth.mount(element, { api, tag, docs })  the root of the hours card on the tab "שלי" (#myMonthRoot); docs = the root of the documents card, under
 *                                            the shifts (#myDocsRoot). tag() = a text made of EVERY credential that can fetch data
 *                                            (personal code, the app's sign-in, the schedule key): taken when a request starts, compared before anything is drawn
 *   FreakMyMonth.mountManager(element)       the root inside the managers' fold (#mgrHoursOk); the fold is its parent <details>
 *   FreakMyMonth.open()                      the tab "שלי" was opened: reads the two cards (the documents only once after a login)
 *   FreakMyMonth.openManager()               the managers' tab was opened
 *   FreakMyMonth.reset()                     sign-out: the three roots are emptied and everything in memory is dropped
 * api is the app's own api(action, params, opts); a write goes with { post: true }.
 *
 * Rules kept here:
 * - Public file: no address, no key, no name. Who is asking is decided on the server from the sign-in; no request carries an identity.
 * - NOTHING is written to the phone's storage: not the note, not the days, not the folder link. A shared phone holds nothing of the last person
 *   after sign-out: reset() empties the roots and the memory, and an answer that arrives after it is dropped.
 * - Everything that comes from the server goes through esc(). No inline handlers, no alert / confirm / prompt.
 * - A refusal (401, 403, any answer that is not JSON, a code that is not on the short list of the server's own) clears the memory and the three roots at once
 *   and is never a lost connection. Only a request that did not arrive, a time-out, 408, 429 and 5xx are. An answer that comes after the sign-out, after a
 *   refusal, or after another person took the phone (the tag changed) is dropped: not drawn, not kept.
 * - The order is the server's (MNY-29, MNY-30): the worker, then for a guide the manager of the activities, then the last approver. people[].wait is
 *   the reason a row waits; such a row has no buttons and the button for many people does not take it.
 * - A note that was typed and could not be saved is shown again with the reason; it never disappears without a word.
 * - One press = one tap id. A retry after no answer sends the SAME tap id, so the server writes one row.
 * - Presses are gathered (APP-72): a press marks its own line at once ("נשמר…") and the next line can be pressed at once. What was pressed while a request is
 *   on its way goes in the next one, a few lines together, each with the print of what the person saw when they pressed. "✓ נשמר" is written only after the
 *   server said so. A line that was not saved gets its buttons back with the reason. The whole card or list is read again once, when the presses stopped. The
 *   lines do not move meanwhile, so a finger never meets another line. All of it is in memory only: what waits is dropped with a sign-out (waiting() says so).
 */
(function (root) {
  'use strict';
  var MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  var NOTE_MIN = 2, NOTE_MAX = 300, WRITE_MS = 45000, REST_MS = 1500;     // REST_MS: how long after the last press the whole card is read again
  var T = {
    LOADING: 'טוען…',
    NET: 'אין חיבור. לנסות שוב.',
    REFUSED: 'הפעולה לא התקבלה. לרענן את האפליקציה ולנסות שוב.',
    BUSY: 'המערכת עסוקה כרגע. לנסות שוב.',
    FAIL: 'לא הצלחנו לשמור. לנסות שוב.'
  };

  var els = { card: null, docs: null, mgr: null, fix: null };
  var host = null, gen = 0, S = fresh();

  function fresh() {
    return {
      tag: null, month: '', lmonth: '', mine: null, mineState: '', days: false, note: '', noting: false, busy: false, msg: null, last: null, fix: null, fixMsg: '', fixTap: null, rdyTap: null, logAll: false,
      hold: {}, turn: 0, rdyGo: false, missed: false, drawn: {}, drawnAll: '',          // hold: line -> {v, st: 'wait' | 'sent' | 'ok', print, from}; turn grows with every press and every answer: a read that began before it is old
      queue: null, queueState: '', qOpen: '', qNote: {}, qMsg: {}, qBusy: '', qTap: null, qAll: null, qHold: {}, qGo: false, qSaid: null, qTaps: {},
      docs: null, docsState: '', docsAsked: false,
      year: null, yearState: '', yearAt: 0,
      list: null, listState: '', listAt: 0, listMsg: null, rowNote: {}, rowOpen: '', bulkAsk: false, mbusy: false, lastM: null, rowMsg: {}, mgrAsked: false, mHold: {}, mTurn: 0, mGo: false,
      pHold: {}, pMsg: {}, pTap: {}, pGo: false, pLoad: false, gapsAsk: false, gapsList: '', movedAt: 0      // 25/12: the lines where the till and the app do not agree, pressed one after the other
    };
  }

  /* ---------- small things ---------- */
  function str(v) { return String(v == null ? '' : v); }
  function esc(v) { return str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function hrs(v) { var n = num(v); return (Math.round(n * 100) / 100).toString(); }
  function monthName(ym) { var m = /^(\d{4})-(\d{2})$/.exec(str(ym)); return m && MONTHS[+m[2] - 1] ? MONTHS[+m[2] - 1] : str(ym); }
  function monthYear(ym) { var m = /^(\d{4})-(\d{2})$/.exec(str(ym)); return m && MONTHS[+m[2] - 1] ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; }
  function day(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(v));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : str(v);
  }
  /** "31/12" out of "2026-12-31": every date of the app is written so. */
  function dm(v) { var m = /^\d{4}-(\d{2})-(\d{2})/.exec(str(v)); return m ? m[2] + '/' + m[1] : ''; }
  function other(x) { return (Array.isArray(x.months) ? x.months : []).filter(function (y) { return y !== x.month; })[0] || ''; }
  /** The link to the other open month, or nothing. */
  function swap(x, act) { var o = other(x); return o ? '<button type="button" class="mm-link" data-act="' + act + '" data-month="' + esc(o) + '">לעבור ל' + esc(monthName(o)) + '</button>' : ''; }
  function clock(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function tapId() {
    var a = new Uint8Array(8), s = '';
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(a);
    else for (var j = 0; j < 8; j++) a[j] = Math.floor(Math.random() * 256);
    for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    return s;                                  // 16 random characters, as the server's pattern wants
  }
  function online() { return !(root.navigator && root.navigator.onLine === false); }
  function docsUrl(v) { v = str(v); return /^https:\/\/(drive|docs)\.google\.com\/[^\s"'<>]+$/.test(v) ? v : ''; }
  /** Who is on this phone now: a text made of EVERY credential that can fetch data (the personal code, the app's sign-in, the schedule key). The app gives it. */
  function tagNow() { try { return host && typeof host.tag === 'function' ? str(host.tag()) : ''; } catch (e) { return ''; } }
  /** Only a request that failed to reach the server, a time-out, 429, 408 and 5xx are a lost connection. A refusal (401, 403, any other 4xx), a page that is not
   *  JSON (Google's sign-in page comes back as HTML with 200) and any text that is not on this short list are NOT: the view is dropped, not kept. */
  function isLost(r) {
    var e = str(r.error), m = /HTTP (\d{3})/.exec(e);
    if (/^לא התקבלה תשובה מהשרת/.test(e)) return true;                   // the app's own time-out text
    if (m) return +m[1] === 429 || +m[1] === 408 || +m[1] >= 500;
    if (/JSON|Unexpected|SyntaxError|<!DOCTYPE|<html/i.test(e)) return false;
    return /Failed to fetch|NetworkError|Load failed|Network request failed/i.test(e) || !online();
  }
  var KNOWN = { CLOSED: 1, CHANGED: 1, DONE: 1, WAIT: 1, NOT_ALLOWED: 1, OWN: 1, BAD: 1, EARLY: 1, FIX: 1, READY: 1, TIME: 1, BUSY: 1, HEADER: 1, NONE: 1 };   // answers of the server that are not refusals
  /** One request. Always resolves: the answer, {lost: true}, or {gone: true} (the answer is dropped: nobody drew it, nobody keeps it). */
  function ask(action, params, post, soft) {   // soft: a list beside the main ones; a refusal of it alone clears nothing
    var refuse = function () { if (soft) return { refused: true }; refuseAll(); return { gone: true }; };
    var my = gen, t = tagNow();
    if (S.tag == null) S.tag = t;
    else if (S.tag !== t) { clearAll(); return Promise.resolve({ gone: true }); }       // another person on this phone since the view was made
    return Promise.resolve().then(function () {
      var send = params || {};
      if (/^hours/.test(action)) { send = { rd: 1 }; Object.keys(params || {}).forEach(function (k) { send[k] = params[k]; }); }   // rd: this page knows the hours that are only in the app
      return host.api(action, send, post ? { post: true, ms: WRITE_MS } : undefined);
    }).then(function (r) { return r; }, function (e) { return { success: false, transport: true, error: str(e && e.message) }; }).then(function (r) {
      if (my !== gen) return { gone: true };                                          // the person signed out, or a refusal cleared the view, meanwhile
      if (tagNow() !== t) { clearAll(); return { gone: true }; }                      // another person meanwhile: nothing of this answer is drawn
      if (!r || typeof r !== 'object') return refuse();
      if (r.transport) { return isLost(r) ? { lost: true } : refuse(); }
      if (r.success) return r;
      if (r.code && KNOWN[r.code]) return r;
      return refuse();                                                                // refused, or not an answer we know: clear everything
    });
  }
  /** Sign-out, another person, or a refusal: the three roots are emptied and all that was in memory goes. */
  function clearAll() {
    gen++;
    S = fresh();
    if (els.card) els.card.innerHTML = '';
    if (els.docs) els.docs.innerHTML = '';
    if (els.year) els.year.innerHTML = '';
    if (els.mgr) els.mgr.innerHTML = '';
    if (els.fix) els.fix.innerHTML = '';
    if (els.lead) els.lead.innerHTML = '';
    fold(false);
  }
  function refuseAll() {
    clearAll();
    S.mineState = 'refused'; S.docsState = 'refused'; S.listState = 'refused';
    if (els.card) drawCard();
  }
  function dead(r) { return !r || r.gone; }
  /* the presses that are gathered: one little table for each of the three lists */
  function keys(h, st) { return Object.keys(h).filter(function (k) { return st ? h[k].st === st : h[k].st !== 'ok'; }); }
  /** Not saved: those lines get their buttons back. */
  function drop(h) { keys(h).forEach(function (k) { delete h[k]; }); }
  function heldHtml(x, id) { return '<div class="mm-acts mm-saving' + (x.st === 'ok' && !x.done ? ' ok' : '') + '" data-id="' + esc(id) + '" role="status">' + (x.done ? 'כבר ענו על הבקשה הזאת' : x.st === 'ok' ? '✓ נשמר' : 'נשמר…') + '</div>'; }
  function later(f) { var my = gen, g = function () { if (my === gen) f(); }; if (typeof root.setTimeout === 'function') root.setTimeout(g, REST_MS); else g(); }
  /** How many answers did not reach the server yet: a sign-out waits for them (app.js). */
  function waiting() { return keys(S.hold).length + keys(S.mHold).length + keys(S.qHold).length + keys(S.pHold).length; }

  /* ---------- screen 1: the hours card ---------- */
  /** "יום ג' 22.12" */
  function dayName(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(v)); return m ? 'יום ' + "אבגדהוש"[new Date(Date.UTC(+m[1], m[2] - 1, +m[3])).getUTCDay()] + "' " + dm(v) : str(v); }
  function range(a, b) { return a || b ? 'מ-' + esc(a || '?') + ' עד ' + esc(b || '?') : ''; }
  /** The hours between two times; an exit at or before the entry is on the next day. */
  function between(a, b) {
    var x = /^(\d{2}):(\d{2})$/.exec(str(a)), y = /^(\d{2}):(\d{2})$/.exec(str(b));
    if (!x || !y) return 0;
    var n = (+y[1] * 60 + +y[2]) - (+x[1] * 60 + +x[2]);
    return Math.round((n <= 0 ? n + 1440 : n) / 60 * 100) / 100;
  }
  function pad(v) { v = str(v); return /^\d:/.test(v) ? '0' + v : v; }
  function fixes() { return (S.mine && Array.isArray(S.mine.fixes) ? S.mine.fixes : []).filter(function (f) { return f.state !== 'done'; }); }
  function fixing() { return fixes().some(function (f) { return f.state === 'open'; }); }
  function keyOf(date, a, b) { return [date, a, b].join('|'); }
  /** The shifts of the card, the newest first: the till's, each with its correction, and the ones the person said are missing. */
  function shifts() {
    var sh = (S.mine && S.mine.shown) || {}, seen = {}, list = (Array.isArray(sh.pairs) ? sh.pairs : []).map(function (p) {
      var k = keyOf(p.date, p.tin, p.tout), n = seen[k] = (seen[k] || 0) + 1;                 // the till may hold the same shift twice: each has its own row
      return { key: n > 1 ? k + '#' + n : k, p: p, date: p.date, at: p.date + pad(p.tin), fix: fixes().filter(function (f) { return n === 1 && keyOf(f.date, f.oldIn, f.oldOut) === k; })[0] || null };
    });
    fixes().forEach(function (f) { if (f.state !== 'app' && !seen[keyOf(f.date, f.oldIn, f.oldOut)]) list.push({ key: 'fix:' + f.fix, p: null, date: f.date, at: f.date + f.tin, fix: f }); });
    return list.sort(function (a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); });
  }
  function shiftOf(key) { return shifts().filter(function (x) { return x.key === key; })[0] || null; }
  var FIX_CHIP = { open: ['warn', 'מחכה למנהל'], app: ['ok', 'אושר באפליקציה'], no: ['no', 'לא אושר'], closed: ['', 'המנהל סגר'] };
  var WHY = ['שכחתי להחתים כניסה', 'שכחתי להחתים יציאה', 'נשארתי יותר'];
  /** The hours in the open panel are the very hours that are written for this shift: nothing to correct, and that is what the person is told (24/12/2026). */
  var SAME = 'אלה השעות שכבר רשומות. אם הן נכונות, אין מה לתקן. לוחצים "ביטול".';
  function unchanged(p) { var o = S.fix; return !!p && o.tin === pad(p.tin) && o.tout === pad(p.tout) && Math.abs(between(o.tin, o.tout) - num(p.hours)) < 0.2; }
  /** The hours of the open panel in words: "7.5 שעות במקום 7". */
  function calc() {
    var o = S.fix, n = between(o.tin, o.tout), was = o.key === 'rdy' ? num(o.was && o.was.hours) : o.key === 'add' ? 0 : num((shiftOf(o.key) || {}).p && shiftOf(o.key).p.hours);
    if (!n || (o.tin === o.tout)) return 'לבחור שעת כניסה ושעת יציאה.';
    if (o.key !== 'rdy' && o.key !== 'add' && unchanged((shiftOf(o.key) || {}).p)) return SAME;
    return hrs(n) + ' שעות' + (was ? ' במקום ' + hrs(was) : '') + (o.tout < o.tin ? ', עד למחרת' : '') + '.';
  }
  /* "על מה?" (APP-70): the list of "לדווח על יום קודם", in one line until it is opened. The day of an added shift decides its events. */
  function whatOn() { return !!(host && host.what && S.fix.date && host.what.list(S.fix.date)); }
  function whatHtml(d) {
    return '<div id="mmWhatBox">' + whatIn(d) + '</div>';
  }
  function whatIn(d) {
    var o = S.fix, W = o.what;
    if (!whatOn()) return '';
    var c = host.what.of(o.date, W.pick);
    return '<div class="mm-lab">על מה?</div>' + (c && !W.open ? '<div class="mm-what"><b>✓ ' + esc(c.label) + (W.typed && W.note ? ': ' + esc(W.note) : '') + '</b><button type="button" class="btn btn-secondary btn-sm" data-act="whatOpen"' + d + '>לשנות</button></div>'
      : W.open ? '<div class="mm-whatlist" id="mmWhat"></div>' : '<button type="button" class="btn btn-secondary mm-full" data-act="whatOpen"' + d + '>לבחור מהרשימה</button>');
  }
  /** The open list is drawn by the app's own list (clockChoicesEl), after the card. */
  function whatDraw() {
    var el = S.fix && S.fix.what && S.fix.what.open && !S.busy && whatOn() ? document.getElementById('mmWhat') : null, W = S.fix && S.fix.what;
    if (el) host.what.draw(el, S.fix.date, W, function (key, typed) { if (W.pick !== key) W.note = ''; W.pick = key; W.typed = typed; W.open = typed; S.fixMsg = ''; drawCard(); });
  }
  function fixForm(x) {
    var o = S.fix, d = S.busy ? ' disabled' : '', end = S.mine.running && S.mine.asOf ? str(S.mine.asOf).slice(0, 10) : str(S.mine.until);
    var h = '<div class="mm-fix">';
    if (o.key === 'add') h += '<label class="mm-lab" for="mmFixDate">באיזה יום?</label><input type="date" id="mmFixDate" class="mm-in" value="' + esc(o.date) + '" min="' + esc(S.mine.month) + '-01" max="' + esc(end) + '"' + d + '>';
    h += '<div class="mm-two"><label class="mm-lab">כניסה<input type="time" id="mmFixIn" class="mm-in" value="' + esc(o.tin) + '"' + d + '></label>' +
         '<label class="mm-lab">יציאה<input type="time" id="mmFixOut" class="mm-in" value="' + esc(o.tout) + '"' + d + '></label></div>' +
         '<div class="mm-calc" id="mmCalc" aria-live="polite">' + esc(calc()) + '</div>' + whatHtml(d) +
         '<label class="mm-lab" for="mmFixWhy">למה?</label><div class="mm-whys">' +
         WHY.map(function (w) { return '<button type="button" class="mm-why" data-act="why" data-v="' + esc(w) + '"' + d + '>' + esc(w) + '</button>'; }).join('') + '</div>' +
         '<input type="text" id="mmFixWhy" class="mm-in" maxlength="200" placeholder="או לכתוב כאן" value="' + esc(o.note) + '"' + d + '>' + (S.fixMsg && S.fixMsg !== SAME ? '<div class="mm-msg no" role="status">' + esc(S.fixMsg) + '</div>' : '') +   // SAME stands above already, and it is no fault
         '<div class="mm-acts"><button type="button" class="btn" data-act="fixSend"' + d + '>' + (S.busy ? 'נשלח…' : 'לשלוח למנהל') + '</button><button type="button" class="btn btn-secondary" data-act="fixClose"' + d + '>ביטול</button></div>';
    return h + '</div>';
  }
  /** Under a shift that already has a correction: where it stands. */
  /** "24/12 10:30". */
  function when(s) { var m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(str(s)); return m ? '<bdi>' + m[2] + '/' + m[1] + ' ' + m[3] + '</bdi>' : esc(s); }
  function fixState(f, p) {
    var d = S.busy ? ' disabled' : '', h = '<div class="mm-fix"><div class="mm-line">ביקשת ' + range(f.tin, f.tout) + ', ' + '<b>' + esc(hrs(f.hours)) + ' שעות</b>.</div>' + (f.what ? '<div class="mm-small">על מה: ' + esc(f.what) + '</div>' : '') + '<div class="mm-small">' + esc(f.note) + '</div>';
    if (f.moved && f.state !== 'no' && f.state !== 'closed') h += '<div class="mm-small">השעות של המשמרת בכספית השתנו בינתיים, אבל לא למה שביקשת.</div>';
    if (f.state === 'open') h += '<div class="mm-small">' + (f.at ? 'מחכה למנהל מאז ' + when(f.at) + '.' : 'הבקשה ברשימת המשימות של המנהל.') + '</div>' + (S.fixMsg ? '<div class="mm-msg no" role="status">' + esc(S.fixMsg) + '</div>' : '') +
      '<div class="mm-acts">' + (p ? '<button type="button" class="btn btn-secondary" data-act="fixEdit"' + d + '>לשנות את הבקשה</button>' : '') + '<button type="button" class="btn btn-secondary" data-act="fixDrop" data-fix="' + esc(f.fix) + '"' + d + '>לבטל את הבקשה</button></div>';
    else if (f.state === 'app') h += '<div class="mm-small">המנהל אישר' + (f.decided ? ' ב־' + when(f.decided) : '') + '. בקופה רשום ' + (p ? hoursOf(p) + '.' : '') + ' ההפרש נספר באפליקציה.</div>';
    else h += '<div class="mm-msg no">' + (f.state === 'closed' ? 'המנהל סגר את התיקון' : 'המנהל לא אישר') + (f.decided ? ' ב־' + when(f.decided) : '') + ': ' + esc(f.reason) + '</div>' + (p ? '<div class="mm-acts"><button type="button" class="btn btn-secondary" data-act="fixEdit"' + d + '>לבקש שוב</button></div>' : '');
    return h + '</div>';
  }
  function daysList(name) {
    var list = shifts(), o = S.fix, cut = S.days ? list.length : 5;
    if (!list.length) return '';
    var h = (name ? '<div class="mm-sub">בקופה</div>' : '') + '<div class="mm-hint">שעה לא נכונה? לוחצים על המשמרת ומתקנים.</div><div class="mm-days">';
    list.forEach(function (x, i) {
      var open = o && o.key === x.key;
      if (i >= cut && !open && !x.fix) return;
      var p = x.p, f = x.fix, ch = f ? FIX_CHIP[f.state] : null;
      h += '<button type="button" class="mm-day' + (open ? ' on' : '') + '" data-act="shift" data-key="' + esc(x.key) + '" aria-expanded="' + !!open + '"><span class="mm-d">' + esc(dayName(x.date)) + '</span><span class="mm-t">' +
           (p ? range(p.tin, p.tout) : range(f.tin, f.tout)) + '</span><b>' + esc(hrs(p ? p.hours : f.hours)) + '</b>';
      if (ch) h += '<i class="mm-mk ' + ch[0] + '">' + ch[1] + '</i>';
      else if (!p.tin || !p.tout) h += '<i class="mm-mk warn">' + (p.tin ? 'חסרה יציאה' : 'חסרה כניסה') + '</i>';
      else if (p.manual) h += '<i class="mm-mk">עודכן ידנית</i>';
      if (p && p.over12) h += '<i class="mm-mk warn">מעל 12 שעות</i>';
      h += '</button>';
      if (open) h += f && !o.edit ? fixState(f, p) : fixForm(x);
    });
    h += '</div>';
    if (list.length > 5) h += '<button type="button" class="mm-link" data-act="days">' + (S.days ? 'להציג רק את האחרונות' : 'לכל המשמרות של החודש (' + list.length + ')') + '</button>';
    return h;
  }
  /* ---------- lines that were prepared from the clock (47_HoursReady.gs) ---------- */
  function rdy() { return (S.mine && S.mine.ready) || { lines: [], log: [] }; }
  function readyLines(st) { return rdy().lines.filter(function (l) { return l.state === st; }); }
  function lineOf(id) { return rdy().lines.filter(function (l) { return l.id === id; })[0] || null; }
  var BY = { fix: 'לפי התיקון שלך.', add: 'לפי ההוספה שלך.' };
  /** A difference with its sign, "+1.8"; it reads from left to right also inside Hebrew. */
  function signed(n) { n = num(n); return '<bdi dir="ltr">' + (n > 0 ? '+' : '') + esc(hrs(n)) + '</bdi>'; }
  function hoursOf(p) { return range(p.tin, p.tout) + ', ' + esc(hrs(p.hours)) + ' שעות'; }
  /** The till, the app and the groups' log, each one apart. */
  function totals(sh) {
    var R = rdy(), box = function (name, n, more) { return '<div><span>' + name + '</span><b><bdi dir="ltr">' + esc(hrs(n)) + '</bdi></b><i>' + more + '</i></div>'; };
    return '<div class="mm-tot">' + box('בקופה', sh.hours, 'שעות') + (R.lines.length || R.hours ? box('באפליקציה', R.hours, R.waiting ? 'ועוד ' + esc(hrs(R.waiting)) + ' מחכות לך' : 'שעות') : '') +
      (sh.isGuide && sh.dnd ? box('בחוגים', num(sh.dnd.hours) - num(R.off) - num(R.once), R.dup ? esc(hrs(R.dup)) + ' נראות כפולות' : 'שעות') : '') + '</div>';
  }
  /** The panel under a line whose hours are not right: the right hours go to the manager as a correction; or the shift is not to be counted at all. */
  function readyPanel(l) {
    if (S.hold[l.id]) return '';
    var d = S.busy ? ' disabled' : '', no = l.kind === 'change' ? 'השעות בקופה נכונות' : 'לא עבדתי במשמרת הזאת';
    if (l.state === 'no') return '<div class="mm-fix"><div class="mm-acts"><button type="button" class="btn" data-act="rdyOk" data-id="' + esc(l.id) + '"' + d + '>בעצם זה נכון</button></div></div>';
    return (l.state === 'check' ? '' : '<div class="mm-fix mm-fix0"><button type="button" class="btn btn-secondary mm-full" data-act="rdyNo" data-id="' + esc(l.id) + '"' + d + '>' + no + '</button><div class="mm-small">או לכתוב את השעות הנכונות:</div></div>') + fixForm(null);
  }
  function openId(id) { return !!S.fix && S.fix.key === 'rdy' && S.fix.id === id; }
  /** In the block of what waits for the worker: also a line that was answered a moment ago, in its place, until the card is read again. */
  function inBlock(l) { var x = S.hold[l.id]; return x ? x.from === 'ready' : l.state === 'ready'; }
  function readyBlock() {
    var L = rdy().lines.filter(inBlock), d = S.busy ? ' disabled' : '', h = '', n = L.filter(function (l) { return !S.hold[l.id]; }).length;
    if (!L.length) return '';
    h = '<div class="mm-rdy"><div class="mm-rh">' + (n ? 'מוכן, מחכה לאישור שלך' + (n > 1 ? ' (' + n + ')' : '') : 'ענית על הכול') + '</div><div class="mm-small">הוכן מהשעון שבאפליקציה.</div>';
    L.forEach(function (l) {
      var on = openId(l.id);
      h += '<div class="mm-rl"><div class="mm-rt"><b>' + esc(dayName(l.date)) + '</b>' + (l.label ? '<span>' + esc(l.label) + '</span>' : '') + '</div>';
      h += l.was ? '<div class="mm-line">בקופה: ' + hoursOf(l.was) + '.<br><b>בשעון: ' + hoursOf(l) + '.</b></div>' : '<div class="mm-line"><b>' + hoursOf(l) + '.</b> לא רשום בקופה.</div>';
      if (l.by) h += '<div class="mm-small">' + BY[l.by] + (l.since ? ' מחכה למנהל מאז ' + when(l.since) + '.' : '') + '</div>';
      if (l.old) h += '<div class="mm-small">השעות השתנו אחרי שענית.</div>';
      if (l.no) h += '<div class="mm-small">התיקון שביקשת לא נכנס. המנהל כתב: ' + esc(l.no) + '</div>';
      h += S.hold[l.id] ? heldHtml(S.hold[l.id], l.id) : on ? readyPanel(l) : '<div class="mm-acts"><button type="button" class="btn" data-act="rdyOk" data-id="' + esc(l.id) + '"' + d + '>נכון</button><button type="button" class="btn btn-secondary" data-act="rdyFix" data-id="' + esc(l.id) + '"' + d + '>לא נכון</button></div>';
      h += '</div>';
    });
    if (n > 1 && !S.fix) h += '<button type="button" class="btn mm-full" data-act="rdyAll"' + d + '>הכול נכון, לאשר ' + n + ' משמרות</button>';
    return h + '</div>';
  }
  /** What the worker already answered, each with a way back. */
  function answered() {
    var L = rdy().lines.filter(function (l) { return (l.state === 'ok' || l.state === 'no' || l.state === 'till') && !(S.hold[l.id] && S.hold[l.id].from === 'ready'); }), F = fixes().filter(function (f) { return f.state === 'app'; }), h = '';
    if (!L.length && !F.length) return '';
    h = '<div class="mm-sub">באפליקציה</div><div class="mm-days">';
    F.forEach(function (f) {      // approved by a manager: it ends here and is not typed in Caspit. Of a shift that the till holds only the difference counts
      h += '<div class="mm-day"><span class="mm-d">' + esc(dayName(f.date)) + '</span><span class="mm-t">' + range(f.tin, f.tout) + '</span><b>' + (f.moved ? '' : f.base ? signed(f.counts) : esc(hrs(f.counts != null ? f.counts : f.hours))) + '</b><i class="mm-mk ok">' + FIX_CHIP.app[1] + '</i>' + (f.base ? '<i class="mm-mk">בקופה ' + range(f.base.tin, f.base.tout) + '</i>' : f.moved ? '<i class="mm-mk">נספרת בקופה</i>' : f.counts != null && f.counts < f.hours ? '<i class="mm-mk">השאר נספר במשמרת אחרת</i>' : '') + '</div>';
    });
    L.forEach(function (l) {
      var on = openId(l.id);
      if (l.boss || l.state === 'till') {      // an approver decided: there is nothing to answer here
        h += '<div class="mm-day"><span class="mm-d">' + esc(dayName(l.date)) + '</span><span class="mm-t">' + range(l.tin, l.tout) + '</span><b>' + (!l.boss ? '' : l.was ? signed(num(l.hours) - num(l.was.hours)) : esc(hrs(l.hours))) + '</b><i class="mm-mk' + (l.boss ? ' ok">מנהל החליט לפי האפליקציה' : l.was ? '">מנהל החליט לפי הקופה' : '">מנהל החליט לא לספור') + '</i>' + (l.was ? '<i class="mm-mk">בקופה ' + range(l.was.tin, l.was.tout) + '</i>' : '') + '</div>';
        return;
      }
      h += '<button type="button" class="mm-day' + (on ? ' on' : '') + '" data-act="rdyFix" data-id="' + esc(l.id) + '" aria-expanded="' + on + '"><span class="mm-d">' + esc(dayName(l.date)) + '</span><span class="mm-t">' + range(l.tin, l.tout) + '</span><b>' + (l.state !== 'ok' ? '' : l.was ? signed(num(l.hours) - num(l.was.hours)) : esc(hrs(l.hours))) + '</b>' +
           (S.hold[l.id] ? '<i class="mm-mk">' + (S.hold[l.id].st === 'ok' ? '✓ נשמר' : 'נשמר…') + '</i>' : '') + '<i class="mm-mk ' + (l.state === 'ok' ? 'ok">' + (l.asked ? 'ביקשת ומנהל אישר' : 'אישרת') : '">לא נספרת') + '</i>' + (l.state === 'ok' && l.was ? '<i class="mm-mk">בקופה ' + range(l.was.tin, l.was.tout) + '</i>' : '') + '</button>' + (on ? readyPanel(l) : '');
    });
    return h + '</div>';
  }
  /** Lines nobody can count as they are, with the reason. */
  function checks() {
    var L = readyLines('check'), log = rdy().log || [], G = log.filter(function (g) { return g.why; }), N = readyLines('note'), h = '', d = S.busy ? ' disabled' : '';
    if (!L.length && !G.length && !N.length) return '';
    h = '<div class="mm-sub">לבדיקה</div>';
    var row = function (id, date, what, why, can) {
      return '<div class="mm-rl"><div class="mm-rt"><b>' + esc(dayName(date)) + '</b>' + (what ? '<span>' + what + '</span>' : '') + '</div><div class="mm-line">' + esc(why) + '</div>' +
        (openId(id) ? fixForm(null) : can ? '<button type="button" class="mm-link" data-act="rdyFix" data-id="' + esc(id) + '"' + d + '>לכתוב את השעות הנכונות</button>' : '') + '</div>';
    };
    L.forEach(function (l) { h += row(l.id, l.date, range(l.tin, l.tout), l.why + (l.kind === 'change' && !l.was ? ' לתקן במשמרות שברשימה.' : ''), l.kind === 'new' || l.was); });
    G.forEach(function (g) { h += row('log' + log.indexOf(g), g.date, esc(g.what), g.why, g.fix); });
    N.forEach(function (l) { h += row(l.id, l.date, esc(l.label), l.why, false); });
    return h;
  }
  /** Hours of a session that a shift holds too: they count once (APP-63). */
  function onceSay(g) { return num(g.once) >= num(g.hours) ? 'כבר נספר במשמרת' : 'מהן ' + esc(hrs(g.once)) + ' כבר נספרו במשמרת'; }
  /** The groups' log of a guide, line by line. */
  function logList() {
    var L = (rdy().log || []).slice().reverse(), cut = S.logAll ? L.length : 5, h = '';
    if (!L.length) return '';
    h = '<div class="mm-sub">בחוגים</div><div class="mm-days">';
    L.forEach(function (g, i) {
      if (i >= cut && !g.dup) return;
      h += '<div class="mm-day mm-log"><span class="mm-d">' + esc(dayName(g.date)) + '</span><span class="mm-w">' + esc(g.what) + '</span><b>' + (g.fixed ? '' : esc(hrs(g.hours))) + '</b><i class="mm-mk' + (g.out ? '">לא נספר' : g.fixed ? ' ok">תוקן באפליקציה' : g.dup ? ' warn">נראה כפול' : num(g.once) ? '">' + onceSay(g) : '">דווח בחוגים') + '</i></div>';
    });
    h += '</div>' + (L.length > 5 ? '<button type="button" class="mm-link" data-act="logAll">' + (S.logAll ? 'להציג רק את האחרונים' : 'לכל מה שדווח החודש (' + L.length + ')') + '</button>' : '');
    return h + (rdy().dup ? '<div class="mm-small">' + esc(hrs(rdy().dup)) + ' שעות נראות כפולות. הן מחכות לבדיקה של מנהל. אם זה דיווח כפול, לכתוב למנהל.</div>' : '');
  }
  function readyFix(id) {
    var l = lineOf(id), g = !l && /^log\d+$/.test(id) ? (rdy().log || [])[+id.slice(3)] : null, was = l && l.was;
    if (S.busy || S.hold[id] || (!l && !(g && g.fix))) return;
    if (openId(id)) { fixClose(); drawCard(); return; }
    S.fix = { key: 'rdy', id: id, log: !!g, was: was || null, date: was ? was.date : (l || g).date, tin: pad(l ? l.tin : g.fix.tin), tout: pad(l ? l.tout : g.fix.tout), note: '' };
    whatNew();
    S.fixMsg = ''; S.fixTap = null; S.noting = false; S.month = str(S.mine.month); say(true, ''); drawCard();
  }
  /** What happened is said above the lines, where the person looks. */
  function sayTop(ok, text) { say(ok, text); S.msg.top = true; drawCard(); var el = els.card.querySelector && els.card.querySelector('.mm-msg'); if (el) el.scrollIntoView({ block: 'nearest' }); }
  /** One answer on one line or on all that are ready: each line is marked at once and the next one can be pressed. */
  function readySay(lines, verdict) {
    lines = lines.filter(function (l) { return !S.hold[l.id]; });
    if (S.busy || !lines.length) return;
    if (lines.some(function (l) { return S.drawn[l.id] !== l.print; })) { fixClose(); sayTop(false, 'השעות השתנו בזמן שהדף היה פתוח. אלה השעות של עכשיו. צריך לבדוק שוב.'); return; }   // the hours behind the button are not the ones on the screen
    lines.forEach(function (l) { S.hold[l.id] = { v: verdict, st: 'wait', print: l.print, from: l.state }; });
    S.turn++; S.month = str(S.mine.month); fixClose(); say(true, ''); drawCard();
    readySend();
  }
  /** What waits goes together, the lines of one answer in one request. The same lines again after no answer send the same tap. */
  function readySend() {
    if (S.rdyGo) return;
    var ids = keys(S.hold, 'wait'), v = ids.length && S.hold[ids[0]].v;
    if (!ids.length) { readyRest(); return; }
    ids = ids.filter(function (id) { return S.hold[id].v === v; });
    var items = ids.map(function (id) { return { id: id, print: S.hold[id].print }; }), key = v + JSON.stringify(items);
    if (!S.rdyTap || S.rdyTap.key !== key) S.rdyTap = { key: key, tap: tapId() };
    ids.forEach(function (id) { S.hold[id].st = 'sent'; });
    S.rdyGo = true;
    ask('hoursReadySay', { month: S.mine.month, verdict: v, items: items, tap: S.rdyTap.tap }, true).then(function (r) {
      if (dead(r)) return;
      S.rdyGo = false; S.turn++;
      if (r.success) {
        S.rdyTap = null; S.mine.ready = r.ready;
        ids.forEach(function (id) { S.hold[id].st = 'ok'; });
        if (S.fix || (S.noting && keys(S.hold).length)) savedMarks(); else drawCard();      // a person who is typing keeps the field; when nothing waits, the note's buttons open again
        readySend(); return;
      }
      if (r.code === 'CHANGED') {
        // nothing of this request was written. A line that is as it was when it was pressed goes once more; one that changed comes back to be looked at
        S.rdyTap = null; S.mine.ready = r.ready;
        ids.forEach(function (id) {
          var l = lineOf(id), x = S.hold[id];
          if (l && l.print === x.print && !l.boss && ids.length > 1 && !x.again) { x.st = 'wait'; x.again = true; } else delete S.hold[id];
        });
        sayTop(false, 'הרישומים השתנו בזמן שהדף היה פתוח. אלה השעות של עכשיו. צריך לבדוק שוב.');
        readySend(); return;
      }
      drop(S.hold);         // also what waited behind it: it was not sent
      sayTop(false, r.lost ? 'אין חיבור. לא ידוע אם זה נשמר. אפשר ללחוץ שוב, התשובה לא תירשם פעמיים.' : r.code === 'BUSY' ? T.BUSY : r.code === 'CLOSED' ? 'החודש הזה נסגר. לפנות למנהל.' : r.code === 'NONE' ? 'השעות לא זמינות כרגע. לנסות שוב מאוחר יותר.' : T.FAIL);
      readyRest();
    });
  }
  /** Nothing waits: when the presses stopped, the whole card is read again, once. */
  function readyRest() {
    if (!Object.keys(S.hold).length && !S.missed) return;       // nothing was saved and no reading was put aside: the card is up to date
    var t = S.turn; S.missed = false;
    later(function () { if (t === S.turn && !keys(S.hold).length) loadMine(true); });
  }
  /** The marks on the lines without drawing the card. */
  function savedMarks() {
    if (!els.card.querySelectorAll) return;
    [].forEach.call(els.card.querySelectorAll('.mm-saving[data-id]'), function (el) { var x = S.hold[el.getAttribute('data-id')]; if (x && x.st === 'ok') { el.textContent = '✓ נשמר'; el.classList.add('ok'); } });
  }
  function addShift() {
    return S.fix && S.fix.key === 'add' ? '<div class="mm-day on"><b>משמרת שחסרה</b></div>' + fixForm(null) : '<button type="button" class="mm-link" data-act="fixAdd">חסרה כאן משמרת</button>';
  }
  /** The hours of the month are not there. "feed": they were not read now. "month": the till's list no longer holds that month, so no "try again later". */
  function noHours(mn, why, ended) {
    if (why === 'nothing') return ended ? 'לא רשומות שעות ב' + mn + '.' : 'עוד אין שעות ב' + mn + '.';
    return why === 'month' ? 'השעות של ' + mn + ' לא מופיעות כאן עכשיו. אי אפשר לאשר אותן מכאן.' : 'השעות של ' + mn + ' לא זמינות כרגע. לנסות שוב מאוחר יותר.';
  }
  function msgLine(top) { return S.msg && !!S.msg.top === !!top ? '<div class="mm-msg ' + (S.msg.ok ? 'ok' : 'no') + '" role="status">' + esc(S.msg.text) + '</div>' : ''; }
  function hoursCard() {
    var m = S.mine, h = '';
    if (S.mineState === 'load') return '<div class="card mm-card"><div class="mm-skel">' + T.LOADING + '</div></div>';
    if (S.mineState === 'net') return '<div class="card mm-card"><div class="mm-h"><b>אישור שעות</b>' + helpBtn('hoursok') + reload('hours') + '</div><div class="mm-msg no">' + T.NET + '</div></div>';
    if (S.mineState === 'refused') return '<div class="card mm-card"><div class="mm-h"><b>אישור שעות</b></div><div class="mm-msg no">' + T.REFUSED + '</div></div>';
    if (!m || !m.open) return '';
    var mn = monthName(m.month);
    if (m.none) {
      if (m.why === 'nothing' && (m.ready || fixes().length)) return '<div class="card mm-card"><div class="mm-h"><b>אישור שעות: ' + esc(mn) + '</b>' + helpBtn('hoursok') + reload('hours') + '</div><div class="mm-line">' + esc(noHours(mn, m.why, m.running === false)) + '</div>' + msgLine(true) + checks() + daysList(false) + answered() + msgLine() + (S.busy || keys(S.hold).length ? '' : swap(m, 'month')) + '</div>';
      if (m.why === 'nothing') return other(m) ? '<div class="card mm-card"><div class="mm-h"><b>אישור שעות: ' + esc(mn) + '</b>' + helpBtn('hoursok') + '</div><div class="mm-line">' + esc(noHours(mn, m.why, m.running === false)) + '</div>' + swap(m, 'month') + '</div>' : '';
      return '<div class="card mm-card"><div class="mm-h"><b>אישור שעות: ' + esc(mn) + '</b>' + helpBtn('hoursok') + reload('hours') + '</div><div class="mm-msg no">' + esc(noHours(mn, m.why)) + (m.why === 'month' ? ' אם יש בהן טעות, אפשר לכתוב למנהל.' : '') + '</div>' + msgLine() + swap(m, 'month') + '</div>';
    }
    var sh = m.shown || {}, st = m.state || {}, self = st.self || {}, mine = self.v && !self.old ? self.v : '', done = st.overall === 'approved', dis = S.busy || keys(S.hold).length ? ' disabled' : '';
    h = '<div class="card mm-card"><div class="mm-h"><b>אישור שעות: ' + esc(mn) + '</b>' + helpBtn('hoursok') + reload('hours') + '</div>';
    var rich = !!m.ready;
    if (rich) h += totals(sh);
    else h += '<div class="mm-line">לפי הקופה עבדת ב' + esc(mn) + (m.running ? ' עד עכשיו ' : ' ') + '<b class="mm-sum">' + esc(hrs(sh.hours)) + ' שעות</b> ב-' + esc(num(sh.days)) + ' ימים.</div>';
    if (!rich && sh.isGuide && sh.dnd) h += '<div class="mm-line">ביומן החוגים רשומות לך ' + esc(hrs(sh.dnd.hours)) + ' שעות.</div>';
    if (m.running && m.asOf) h += '<div class="mm-small">השעות מהקופה מתעדכנות פעם ביום בבוקר. נכון ל-' + esc(dm(m.asOf)) + ' בשעה ' + esc(str(m.asOf).slice(11, 16)) + '.</div>';
    h += msgLine(true) + readyBlock() + checks() + daysList(rich) + answered() + logList() + addShift();
    if (S.fix) return h + msgLine() + '</div>';        // one thing at a time: the hours of a shift are being corrected
    h += '<div class="mm-end">';
    if (fixing() && !done) {
      h += '<div class="mm-small">את כל החודש מאשרים אחרי שהתיקון נסגר.</div>';
    } else if (rdy().open && !done) {
      h += '<div class="mm-small">את כל החודש מאשרים אחרי שעונים על המשמרות שמחכות לך למעלה.</div>';
    } else if (done) {
      h += '<div class="mm-msg ok">השעות של ' + esc(mn) + ' אושרו.</div>';
    } else if (mine === 'ok') {
      h += '<div class="mm-msg ok">אישרת את השעות ב-' + esc(day(self.at)) + '. תודה.</div>';
      if (self.plus) h += '<div class="mm-small">אחרי האישור נוספו השעות של ' + esc(dm(self.plus)) + '. אם הן לא נכונות, לוחצים על המשמרת ומתקנים.</div>';
      else if (m.running) h += '<div class="mm-small">אם יתווספו שעות עד סוף החודש, צריך לאשר שוב.</div>';
    } else if (mine === 'no') {
      h += '<div class="mm-msg no">כתבת שמשהו לא נכון. מנהל יבדוק ויחזור אליך.</div>';
      (self.notes || (self.note ? [{ at: self.at, note: self.note }] : [])).forEach(function (n) { h += '<div class="mm-own">' + esc(dm(n.at)) + ': ' + esc(n.note) + '</div>'; });
      if (self.moved) h += '<div class="mm-small">השעות השתנו מאז שכתבת. לבדוק במשמרות אם זה תוקן.</div>';
      h += '<div class="mm-small">אחרי שהעניין מסתדר מאשרים כאן את השעות' + (m.running ? ', עד ' + esc(dm(m.until)) : '') + '.</div>';
    } else {
      if (self.v && self.old) h += '<div class="mm-msg warn">השעות עודכנו מאז שענית. צריך לבדוק ולאשר שוב' + (m.running ? ' עד ' + esc(dm(m.until)) : '') + '.</div>';
      else if (m.running) h += '<div class="mm-line"><b>לאשר עד ' + esc(dm(m.until)) + '</b>, אחרי המשמרת האחרונה שלך בחודש. לא צריך להקליד שעות: בודקים את מה שרשום ומה שלא נכון מתקנים בלחיצה על המשמרת.</div>';
      if (m.running === false) h += '<div class="mm-msg warn">האישור היה עד ' + esc(dm(m.until)) + '. אפשר לאשר עכשיו.</div>';
    }
    if (S.noting) {
      h += '<label class="mm-lab" for="mmNote">מה לא נכון? לכתוב למנהל.</label>' +
           '<textarea id="mmNote" class="mm-note" rows="3" maxlength="' + NOTE_MAX + '"' + dis + '>' + esc(S.note) + '</textarea>' +
           '<div class="mm-acts"><button type="button" class="btn" data-act="sendNo"' + dis + '>לשלוח</button>' +
           '<button type="button" class="btn btn-secondary" data-act="cancelNo"' + dis + '>ביטול</button></div>';
    } else {
      h += (done || mine === 'ok' || fixing() || rdy().open ? '' : '<div class="mm-acts"><button type="button" class="btn" data-act="sayOk"' + dis + '>השעות נכונות</button></div>') +
           '<button type="button" class="mm-link" data-act="openNo"' + dis + '>משהו אחר לא נכון</button>' + (S.busy || keys(S.hold).length ? '' : swap(m, 'month'));
    }
    return h + msgLine() + '</div></div>';
  }
  function helpBtn(part) { return '<button type="button" class="hq-q mm-q" data-act="help" data-part="' + part + '" aria-label="עזרה">?</button>'; }
  function reload(which) { return '<button type="button" class="mm-reload" data-act="reload" data-which="' + which + '" aria-label="רענון">↻</button>'; }

  /* ---------- screen 3: the documents card ---------- */
  function docsCard() {
    var d = S.docs, h = '<div class="card mm-card"><div class="mm-h"><b>המסמכים שלי</b>' + helpBtn('mydocs') + reload('docs') + '</div>';
    if (S.docsState === 'load') return h + '<div class="mm-skel">' + T.LOADING + '</div></div>';
    if (S.docsState === 'net') return h + '<div class="mm-msg no">' + T.NET + '</div></div>';
    if (S.docsState === 'refused' || !d) return h + '<div class="mm-msg no">' + T.REFUSED + '</div></div>';
    var link = d.has ? docsUrl(d.url) : '';
    if (!d.has || !link) return h + '<div class="mm-line">עוד אין לך תיקייה אישית. לכתוב למנהל.</div></div>';
    if (d.feed) {
      h += '<div class="mm-line">התלושים ודוחות השעות שלך נשמרים בתיקייה אישית בגוגל דרייב.</div>';
      if (d.lastPayslip) h += '<div class="mm-line">התלוש האחרון: ' + esc(monthYear(d.lastPayslip)) + '</div>';
      else h += '<div class="mm-line">עוד לא הועלה תלוש לתיקייה.</div>';
      if (d.lastHours) h += '<div class="mm-line">דוח השעות האחרון: ' + esc(monthYear(d.lastHours)) + '</div>';
    } else {
      h += '<div class="mm-line">התלושים ודוחות השעות שלך נשמרים בתיקייה אישית בגוגל דרייב.</div><div class="mm-msg no">לא הצלחנו לקרוא מה יש בתיקייה כרגע.</div>';
    }
    h += '<a class="btn mm-open" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">לפתוח את התיקייה שלי</a>';
    h += '<div class="mm-small">התיקייה נפתחת רק בחשבון הגוגל שלך. אם היא לא נפתחת, לכתוב למנהל.</div>';
    return h + '</div>';
  }

  function drawCard() {
    if (!els.card) return;
    var a = typeof document !== 'undefined' && document.activeElement, at = a && a.id === 'mmNote' ? a.selectionStart : -1;
    els.card.innerHTML = hoursCard();
    S.drawn = {}; rdy().lines.forEach(function (l) { S.drawn[l.id] = l.print; });      // what the person sees now: only that can be answered
    S.drawnAll = str(S.mine && S.mine.shown && S.mine.shown.print);
    var f = at >= 0 && document.getElementById('mmNote');                               // a person who is typing stays in the field
    if (f) { try { f.focus(); f.setSelectionRange(at, at); } catch (e) { /* the note itself is kept */ } }
    whatDraw();
    if (els.docs) els.docs.innerHTML = docsCard();
  }

  /* ---------- screen 1: reading and answering ---------- */
  function loadMine(quiet) {
    if (!quiet) { S.mineState = 'load'; drawCard(); if (!S.mine) drawQueue(); }
    var t = S.turn;
    return ask('hoursOkMine', S.month ? { month: S.month } : {}).then(function (r) {
      if (dead(r)) return null;
      if (quiet && S.mine && t !== S.turn) { S.missed = true; if (!keys(S.hold).length && !S.rdyGo) readyRest(); return r; }       // answers were pressed or saved since this read began: a newer read follows
      if (r.success && t === S.turn && !keys(S.hold).length && Object.keys(S.hold).length) { S.hold = {}; if (!S.msg && !S.fix && !S.noting && !S.busy) { say(true, 'נשמר.'); S.msg.top = true; } }
      if (r.lost) { if (!S.mine || !quiet) S.mineState = 'net'; }
      else if (!r.success) S.mineState = 'refused';
      else if ((S.noting || S.busy || S.fix) && S.mine && (r.month !== S.mine.month || !r.open || !r.shown)) S.mineState = 'ok';   // a person who is writing stays on the month the words are about
      else if (!r.open && S.month) { S.month = ''; return loadMine(quiet); }   // the month that was chosen closed while the page was open
      else { S.mine = r; S.mineState = 'ok'; }
      if (r.success && r.approver) loadQueue(); else if (!S.queue) { if (!S.mine && r.lost) S.queueState = host && typeof host.isManager === 'function' && host.isManager() ? 'net' : ''; drawQueue(); }
      if (!(quiet && (S.noting || S.busy || S.fix))) drawCard();     // a quiet re-read never takes the field from a person who is typing
      return r;
    });
  }
  function say(ok, text) { S.msg = text ? { ok: ok, text: text } : null; }
  /** The note that was typed and not saved, given back in the message; the field is closed and emptied. */
  function kept() {
    var n = S.note.replace(/^\s+|\s+$/g, '');
    S.noting = false; S.note = ''; S.last = null;
    return n ? ' מה שכתבת לא נשלח: "' + n + '"' : '';
  }
  function applyAnswer(r) {   // the server's answer of a write: the state, or a code
    var m = S.mine || {}, mn = monthName(m.month);
    if (r.success && r.state) { m.state = r.state; S.mine = m; S.last = null; S.note = ''; S.noting = false; say(true, ''); return; }
    if (r.code === 'CHANGED') {
      if (r.shown) { m.shown = r.shown; if (m.state && m.state.self) { if (m.state.self.v === 'no') m.state.self.moved = true; else m.state.self.old = true; } S.mine = m; }
      S.last = null; S.noting = false; say(false, 'השעות השתנו בזמן שהדף היה פתוח. הדף התעדכן, צריך לבדוק שוב.'); return;
    }
    if (r.code === 'CLOSED') { say(false, 'אישור השעות של ' + mn + ' נסגר. לפנות למנהל.' + kept()); return; }
    if (r.code === 'NONE') { m.none = true; m.why = r.why || 'feed'; m.shown = null; S.mine = m; say(false, kept()); return; }
    if (r.code === 'BUSY') { say(false, T.BUSY); return; }
    if (r.code === 'FIX') { m.fixes = r.fixes || m.fixes; S.mine = m; S.last = null; say(false, 'יש תיקון שעות פתוח. מאשרים את החודש אחרי שהוא נסגר.'); return; }
    if (r.code === 'READY') { m.ready = r.ready || m.ready; S.mine = m; S.last = null; say(false, 'יש משמרות שמחכות לתשובה שלך. מאשרים את החודש אחרי שעונים עליהן.'); return; }
    if (r.code === 'DONE') {   // a manager approved while the field was open
      var lost = kept();
      say(false, lost && 'השעות של ' + mn + ' כבר אושרו.' + lost + ' אם משהו לא נכון, אפשר לכתוב למנהל.');
      S.month = str(m.month); loadMine(true); return;
    }
    say(false, T.FAIL);
  }
  function press(verdict) {
    if (S.busy || keys(S.hold).length || !S.mine || !S.mine.shown) return;
    var note = verdict === 'no' ? S.note.replace(/^\s+|\s+$/g, '') : '';
    if (verdict === 'no' && note.length < NOTE_MIN) { say(false, 'צריך לכתוב מה לא נכון.'); drawCard(); return; }
    var print = str(S.mine.shown.print);
    if (verdict === 'ok' && print !== S.drawnAll) { sayTop(false, 'השעות השתנו בזמן שהדף היה פתוח. אלה השעות של עכשיו. צריך לבדוק שוב.'); return; }
    S.month = str(S.mine.month);     // whoever answered stays on this month: the next read does not jump to another one
    // the same press again (same words) after no answer: the same tap id
    var same = S.last && S.last.verdict === verdict && S.last.note === note && S.last.print === print;
    var tap = same ? S.last.tap : tapId();
    S.last = { verdict: verdict, note: note, print: print, tap: tap };
    S.busy = true; say(true, ''); drawCard();
    ask('hoursOkSay', { month: S.mine.month, verdict: verdict, note: note, print: print, tap: tap }, true).then(function (r) {
      if (dead(r)) return;
      if (r.lost) return lost();
      S.busy = false; applyAnswer(r); drawCard();
    });
  }
  function lost() {
    if (!online()) { S.busy = false; say(false, 'אין חיבור. התשובה לא נשלחה. לנסות שוב.'); drawCard(); return; }
    say(true, 'לא התקבלה תשובה. בודקים אם התשובה נשמרה…'); drawCard();
    var want = S.last && S.last.verdict, flat = function (v) { return str(v).replace(/\s+/g, ' ').trim(); }, words = flat(S.last && S.last.note);
    return ask('hoursOkMine', { month: S.mine.month }).then(function (r) {
      if (dead(r)) return;
      S.busy = false;
      if (r.lost || !r.success) { say(false, 'אין חיבור. התשובה לא נשלחה. לנסות שוב.'); drawCard(); return; }
      S.mine = r; S.mineState = 'ok';
      var self = r.state && r.state.self;
      if (self && self.v === want && !self.old && (want === 'ok' || flat(self.note) === words)) { S.last = null; S.note = ''; S.noting = false; say(true, ''); }
      else if (want === 'ok' && r.state && r.state.overall === 'approved') applyAnswer({ code: 'DONE' });
      else say(false, 'אין חיבור. התשובה לא נשלחה. לנסות שוב.');   // not saved: the typed note stays in the field
      drawCard();
    });
  }

  /* ---------- a correction of one shift (44_HoursFix.gs) ---------- */
  function fixOpen(key, edit) {
    var x = key === 'add' ? null : shiftOf(key), f = x && x.fix, p = x && x.p;
    S.fix = { key: key, edit: !!edit, date: p ? p.date : '', tin: pad(f && edit ? f.tin : p ? p.tin : ''), tout: pad(f && edit ? f.tout : p ? p.tout : ''), note: f && edit && f.state === 'open' ? f.note : '' };
    whatNew(edit && f && f.what);
    S.fixMsg = ''; S.fixTap = null; S.noting = false; S.month = str(S.mine.month); say(true, ''); drawCard();
    // a form that closes above moves the list: the form, then the shift that was pressed, are brought back into view
    if (els.card.querySelector) ['.mm-fix', '.mm-day.on'].forEach(function (q) { var el = els.card.querySelector(q); if (el) el.scrollIntoView({ block: 'nearest' }); });
  }
  /** What the clock already knows about that shift is chosen; the person can change it. */
  function whatNew(words) {
    var o = S.fix, W = o.date && host && host.what, was = W && words ? W.said(o.date, words) : null;
    o.what = { pick: was ? was.pick : W ? W.guess(o.date, o.tin) : '', note: was ? was.note : '', open: false, typed: !!(was && was.note) };
  }
  function fixClose() { S.fix = null; S.fixMsg = ''; S.fixTap = null; }
  /** One write of the correction screen: the answer holds the corrections as they are now. */
  function fixWrite(action, params, saved) {
    var key = action + JSON.stringify(params);
    if (!S.fixTap || S.fixTap.key !== key) S.fixTap = { key: key, tap: tapId() };
    params.month = S.mine.month; params.tap = S.fixTap.tap;
    S.busy = true; S.fixMsg = ''; drawCard();
    ask(action, params, true).then(function (r) {
      if (dead(r)) return;
      S.busy = false;
      if (r.success) { var from = S.fix && S.fix.key === 'rdy', told = S.fix && S.fix.key === 'add' && r.told ? ' ' + str(r.told) : ''; S.mine.fixes = r.fixes || []; fixClose(); say(true, saved + told); drawCard(); if (from || rdy().lines.length) loadMine(true); return; }
      if (r.code === 'CHANGED') { var n = params.note; fixClose(); say(false, 'השעות של המשמרת השתנו בינתיים. הרשימה התעדכנה, צריך לבדוק שוב.' + (n ? ' מה שכתבת לא נשלח: "' + n + '"' : '')); loadMine(true); return; }
      if (r.code === 'DONE') { S.mine.fixes = r.fixes || S.mine.fixes; fixClose(); say(false, 'המנהל כבר ענה על הבקשה. התשובה ליד המשמרת.'); drawCard(); return; }
      S.fixMsg = r.lost ? 'אין חיבור. לא ידוע אם זה נשמר. אפשר ללחוץ שוב, הבקשה לא תישלח פעמיים.' : r.code === 'TIME' ? str(r.text) : r.code === 'BUSY' ? T.BUSY : r.code === 'CLOSED' ? 'החודש הזה נסגר. לפנות למנהל.' : r.code === 'NONE' ? 'השעות לא זמינות כרגע. לנסות שוב מאוחר יותר.' : T.FAIL;
      drawCard();
    });
  }
  function fixSend() {
    var o = S.fix, x = o.key === 'add' ? null : o.key === 'rdy' ? (o.was ? { p: o.was } : null) : shiftOf(o.key), note = o.note.replace(/^\s+|\s+$/g, '');
    var same = function (l) { return !!l && l.state !== 'check' && o.tin === pad(l.tin) && o.tout === pad(l.tout); };
    if (S.busy) return;
    if (o.key !== 'add' && o.key !== 'rdy' && !x) { fixClose(); drawCard(); return; }
    S.fixMsg = o.key === 'add' && !o.date ? 'צריך לבחור יום.' : !o.tin || !o.tout ? 'צריך לבחור שעת כניסה ושעת יציאה.' : x && unchanged(x.p) ? (o.key === 'rdy' ? 'השעות לא השתנו. צריך לבחור את השעות הנכונות.' : SAME) : !x && o.key === 'rdy' && same(lineOf(o.id)) ? 'אלה אותן שעות. אם הן נכונות, לסגור כאן וללחוץ "נכון".' : note.length < NOTE_MIN ? 'צריך לכתוב למה, בכמה מילים.' : '';
    var w = !S.fixMsg && whatOn() ? host.what.body(o.date, o.what) : {};
    if (w.err) S.fixMsg = w.err;
    if (S.fixMsg) { drawCard(); return; }
    var send = { date: x ? x.p.date : o.date, oldIn: x ? x.p.tin : '', oldOut: x ? x.p.tout : '', tin: o.tin, tout: o.tout, note: note };
    if (w.purpose) { send.purpose = w.purpose; send.purposeNote = w.purposeNote; }
    if (o.log) send.log = 1;                          // written from a line of the groups' log: its hours take the place of that line
    fixWrite('hoursFixAsk', send, 'הבקשה נשלחה למנהל.');
  }

  /* ---------- the approvers' tasks: corrections that wait (the tab "משימות") ---------- */
  function noteField(f, label, act) {
    var d = S.qBusy ? ' disabled' : '';
    return '<label class="mm-lab" for="mmQ">' + label + '</label><input type="text" id="mmQ" class="mm-in" maxlength="200" data-fix="' + esc(f.fix) + '" value="' + esc(S.qNote[f.fix] || '') + '"' + d + '>' +
      '<div class="mm-acts"><button type="button" class="btn" data-act="' + act + '" data-fix="' + esc(f.fix) + '"' + d + '>לשלוח</button><button type="button" class="btn btn-secondary" data-act="qNoClose"' + d + '>ביטול</button></div>';
  }
  function queueView() {
    var Q = S.queue, h = '';
    if (!Q && queueLoading()) return '<div class="card mm-card"><div class="mm-h"><b>תיקוני שעות</b></div><div class="mm-line" role="status">בודקים אם יש בקשות…</div></div>';
    if (!Q) return S.queueState === 'net' ? '<div class="card mm-card"><div class="mm-h"><b>תיקוני שעות</b></div><div class="mm-msg no">' + T.NET + '</div><button type="button" class="btn btn-secondary btn-sm" data-act="qReload">לנסות שוב</button></div>' : '';
    var ask = Q.items.filter(function (f) { return f.state === 'open'; }), general = S.qMsg[''], left = ask.filter(function (f) { return !S.qHold[f.fix]; }).length;
    if (!ask.length && !general) return '';
    h = '<div class="card mm-card"><div class="mm-h"><b>תיקוני שעות' + (left ? ' (' + left + ')' : '') + '</b><button type="button" class="mm-reload" data-act="qReload" aria-label="רענון">↻</button></div>';
    if (general) h += '<div class="mm-msg ' + (general.ok ? 'ok' : 'no') + '" role="status">' + esc(general.text) + '</div>' + (general.left && general.left.length ? '<div class="mm-msg no">לא אושרו:' + general.left.map(function (t) { return '<br>' + esc(t); }).join('') + '</div>' : '');
    ask.forEach(function (f) {
      var e = esc(f.fix), d = S.qBusy ? ' disabled' : '';
      h += '<div class="mm-p"><div class="mm-pl"><b class="mm-pn">' + esc(f.name) + '</b><span>' + esc(dayName(f.date)) + '</span></div>' +
           '<div class="mm-line">' + (f.oldIn || f.oldOut ? (f.moved ? 'השעות בכספית השתנו מאז הבקשה. היה רשום ' : 'רשום ') + range(f.oldIn, f.oldOut) + ', ' + esc(hrs(f.was)) + ' שעות.<br>' : 'המשמרת לא רשומה.<br>') + (f.logged ? 'בחוגים כבר רשומות ביום הזה ' + esc(hrs(f.logged)) + ' שעות.<br>' : '') + '<b>מבקש ' + range(f.tin, f.tout) + ', ' + esc(hrs(f.hours)) + ' שעות.</b>' + (f.what ? '<br>על מה: <b>' + esc(f.what) + '</b>' : '') + '</div><div class="mm-own">' + esc(f.note) + '</div>';
      (Array.isArray(f.held) ? f.held : []).forEach(function (t) { h += '<div class="mm-small mm-held">' + esc(t) + '</div>'; });
      if (f.stop && !f.own) h += '<div class="mm-small">את הבקשה הזאת בודקים בנפרד. ״לאשר הכול״ לא כולל אותה.</div>';
      if (S.qMsg[f.fix]) h += '<div class="mm-msg no" role="status">' + esc(S.qMsg[f.fix]) + '</div>';
      if (S.qHold[f.fix]) h += heldHtml(S.qHold[f.fix], f.fix);
      else if (f.own) h += '<div class="mm-small">את השעות שלך מאשר מנהל אחר.</div>';
      else if (S.qOpen === f.fix) h += noteField(f, 'למה לא? העובד יראה את זה.', 'qNoSend');
      else h += '<div class="mm-acts"><button type="button" class="btn" data-act="qOk" data-fix="' + e + '"' + d + '>לאשר</button><button type="button" class="btn btn-secondary" data-act="qNo" data-fix="' + e + '"' + d + '>לא לאשר</button></div>';
      h += '</div>';
    });
    var easy = qEasy(), dis = S.qBusy || keys(S.qHold).length ? ' disabled' : '';
    if (S.qAll) {            // the question, from what was on the screen when it opened (S.qAll), and exactly that is sent
      h += '<div class="mm-rdy"><div class="mm-rh">לאשר ' + S.qAll.length + ' בקשות?</div>';
      S.qAll.forEach(function (f) { h += '<div class="mm-line"><b>' + esc(f.name) + '</b>, ' + esc(dayName(f.date)) + ', ' + range(f.tin, f.tout) + ', ' + esc(hrs(f.hours)) + ' שעות<br><span class="mm-from">' + (f.what ? 'על מה: ' + esc(f.what) + '. ' : '') + esc(f.note) + '</span></div>'; });
      h += '<div class="mm-acts"><button type="button" class="btn" data-act="qAllGo"' + dis + '>' + (S.qBusy === '*' ? 'נשמר…' : 'כן, לאשר') + '</button><button type="button" class="btn btn-secondary" data-act="qAllNo"' + dis + '>ביטול</button></div></div>';
    } else if (easy.length > 1) h += '<button type="button" class="btn mm-full" data-act="qAll"' + dis + '>לאשר הכול (' + easy.length + ')</button>';
    if (Q.stale) h += '<div class="mm-small">השעות מכספית לא נקראו כרגע, אז ייתכן שמשהו כאן כבר תוקן.</div>';
    return h + '</div>';
  }
  /** The first read takes some seconds: a manager sees that it is under way and does not take the empty place for "no requests". */
  function queueLoading() {
    var mgr = S.mine ? !!S.mine.approver : !!(host && typeof host.isManager === 'function' && host.isManager());
    return mgr && (S.queueState === 'load' || (!S.mine && S.mineState === 'load'));
  }
  /** The line on "ניהול" that leads to the list. */
  function drawLead() {
    if (!els.lead) return;
    var a = fixCount(), b = host && typeof host.clockWaits === 'function' ? num(host.clockWaits()) : 0, n = a + b;
    els.lead.innerHTML = !n ? '' : '<div class="card mm-card"><div class="mm-line"><b>' + (n === 1 ? 'תיקון שעות אחד מחכה לך' : n + ' תיקוני שעות מחכים לך') + '</b></div><div class="mm-acts">' +
      (a ? '<button type="button" class="btn" data-act="toFixes">' + (b ? 'תיקונים מהקופה (' + a + ')' : 'לעבור לרשימה') + '</button>' : '') + (b ? '<button type="button" class="btn" data-act="toClock">' + (a ? 'תיקונים מהשעון (' + b + ')' : 'לעבור לרשימה') + '</button>' : '') + '</div></div>';
  }
  function drawQueue() {
    drawLead();
    if (!els.fix) return;
    els.fix.innerHTML = queueView();
    if (host && typeof host.onFixes === 'function') host.onFixes(fixCount());
  }
  /** How many corrections wait for this approver's answer. */
  function fixCount() { return S.queue ? S.queue.items.filter(function (f) { return f.state === 'open' && !f.own && !S.qHold[f.fix]; }).length : 0; }
  function loadQueue() {
    if (!els.fix) return Promise.resolve();
    var seq = S.queueSeq = (S.queueSeq || 0) + 1;
    if (!S.queue) { S.queueState = 'load'; drawQueue(); }
    return ask('hoursFixList', {}, false, true).then(function (r) {
      if (dead(r) || seq !== S.queueSeq) return;      // a newer read, or a decision, was sent meanwhile
      if (r.lost) { S.queueState = 'net'; if (S.queue) S.qMsg[''] = { ok: false, text: 'אין חיבור. ייתכן שהרשימה לא מעודכנת.' }; }
      else if (r.success) {
        if (!keys(S.qHold).length) S.qHold = {};
        var fresh1 = { items: Array.isArray(r.items) ? r.items : [], stale: !!r.stale }, ids = function (q) { return q ? q.items.map(function (f) { return f.fix; }) : []; };
        if (moved(ids(S.queue), ids(fresh1))) S.movedAt = Date.now();
        S.queue = fresh1;
        if (S.qAll && qKey(qEasy()) !== qKey(S.qAll)) { S.qAll = null; S.qMsg[''] = { ok: false, keep: true, text: 'הרשימה התעדכנה. לעבור עליה שוב לפני שמאשרים.' }; }   // another list is on the screen now
        S.queueState = 'ok'; if (S.qMsg[''] && !S.qMsg[''].ok && !S.qMsg[''].keep) delete S.qMsg['']; }
      else { S.queue = null; S.qAll = null; S.queueState = r.code === 'NOT_ALLOWED' ? '' : 'net'; }
      var a = typeof document !== 'undefined' && document.activeElement;
      if (!(a && a.id === 'mmQ')) drawQueue();
    });
  }
  /** The requests that go together: not the approver's own, and nothing is recorded on their hours (stop; a server that does not say it has no button). */
  function qEasy() { return S.queue ? S.queue.items.filter(function (f) { return f.state === 'open' && !f.own && !S.qHold[f.fix] && f.stop === false && typeof f.print === 'string'; }) : []; }
  function qKey(L) { return (L || []).map(function (f) { return f.fix + '|' + f.print; }).join('\n'); }
  function qDecideAll() {
    var shown = S.qAll;
    if (S.qBusy || keys(S.qHold).length || !shown || !shown.length) return;
    var L = shown.map(function (f) { return { month: f.month, fix: f.fix, print: f.print }; }), key = 'all|' + qKey(shown);
    if (!S.qTap || S.qTap.key !== key) S.qTap = { key: key, tap: tapId() };
    var clock = !!(S.qSaid && S.qSaid.clock && Object.keys(S.qHold).length);      // of single answers a moment ago
    S.queueSeq = (S.queueSeq || 0) + 1;
    S.qBusy = '*'; S.qMsg = {}; drawQueue();
    ask('hoursFixDecideAll', { items: L, tap: S.qTap.tap }, true).then(function (r) {
      if (dead(r)) return;
      S.qBusy = '';
      if (r.success) {
        if (clock) r.clock = 'fail';
        var n = num(r.done), left = (Array.isArray(r.left) ? r.left : []).map(function (x) {
          var f = shown.filter(function (y) { return y.fix === x.fix; })[0];
          return (f ? f.name + ', ' + dayName(f.date) + ': ' : '') + str(x.text);
        });
        S.qTap = null; S.qAll = null;
        S.qMsg[''] = { ok: r.clock !== 'fail' && !!n, keep: r.clock === 'fail', left: left, text: (!n ? 'לא אושר אף תיקון.' : n === 1 ? 'תיקון אחד אושר.' : n + ' תיקונים אושרו.') + (r.clock === 'fail' ? ' השעון שבאפליקציה לא התעדכן בכולם, צריך לתקן אותו ב"ניהול".' : '') };
        return loadQueue();
      }
      S.qMsg[''] = { ok: false, keep: true, text: r.lost ? 'אין חיבור. לא ידוע אם זה נשמר. אפשר ללחוץ שוב.' : r.code === 'BUSY' ? T.BUSY : T.FAIL };
      drawQueue();
    });
  }
  /** One answer to one request. The request is marked at once and the next one can be answered; they go to the server one after the other, each with its own tap. */
  function qDecide(fix, verdict, note) {
    var f = ((S.queue && S.queue.items) || []).filter(function (x) { return x.fix === fix; })[0];
    if (S.qBusy || S.qHold[fix]) return;
    if (!f) { S.qOpen = ''; S.qMsg = { '': { ok: false, text: 'לא נשלח. הבקשה כבר לא ברשימה: מישהו ענה עליה, העובד ביטל אותה או שהרשימה לא נקראה.' } }; drawQueue(); return; }
    var key = [fix, verdict, note].join('|');
    if (!S.qTaps[key]) S.qTaps[key] = tapId();        // each request has a tap of its own until it is answered, also when another one was pressed meanwhile
    if (!Object.keys(S.qHold).length || !S.qSaid) S.qSaid = { n: 0, done: 0, clock: false, last: '' };      // the first of a new round
    S.qHold[fix] = { st: 'wait', month: f.month, v: verdict, note: note, tap: S.qTaps[key], key: key };
    if (S.qOpen === fix) S.qOpen = '';
    S.queueSeq = (S.queueSeq || 0) + 1;               // a read that is under way does not bring the answered request back
    S.qAll = null; S.qMsg = {}; qClock(); drawQueue();
    qSend();
  }
  function qSend() {
    if (S.qGo) return;
    var fix = keys(S.qHold, 'wait')[0], x = S.qHold[fix];
    if (!x) { qRest(); return; }
    x.st = 'sent'; S.qGo = true;
    ask('hoursFixDecide', { month: x.month, fix: fix, verdict: x.v, note: x.note, tap: x.tap }, true).then(function (r) {
      if (dead(r)) return;
      S.qGo = false; S.queueSeq = (S.queueSeq || 0) + 1;
      if (r.success || r.code === 'DONE') {
        x.st = 'ok'; delete S.qTaps[x.key]; delete S.qNote[fix];
        if (r.success) { S.qSaid.n++; if (r.clock === 'fail') { S.qSaid.clock = true; qClock(); } } else { x.done = true; S.qSaid.done++; }
        if (r.success) S.qSaid.last = x.v === 'ok' ? 'התיקון אושר.' : 'העובד יראה שהתיקון לא אושר ולמה.';
        drawIdle(); qSend(); return;
      }
      delete S.qHold[fix];
      if (x.v === 'no') S.qOpen = fix;                 // the reason that was typed is in its field again
      S.qMsg[fix] = r.lost ? 'אין חיבור. לא ידוע אם זה נשמר. אפשר ללחוץ שוב.' : r.code === 'BUSY' ? T.BUSY : r.code === 'CLOSED' ? 'החודש הזה כבר נסגר.' : T.FAIL;
      if (r.lost) keys(S.qHold).forEach(function (k) { S.qMsg[k] = 'לא נשלח, אין חיבור. ללחוץ שוב.'; delete S.qHold[k]; });
      drawQueue(); qSend();
    });
  }
  /** Drawn only when nobody is typing a reason. */
  function drawIdle() { var a = typeof document !== 'undefined' && document.activeElement; if (!(a && a.id === 'mmQ')) drawQueue(); }
  /** Said at once and kept: the clock in the app was not corrected. */
  function qClock() { if (S.qSaid && S.qSaid.clock) S.qMsg[''] = { ok: false, keep: true, text: (S.qSaid.n > 1 ? 'התיקונים נשמרו. השעון שבאפליקציה לא התעדכן בכולם' : 'התיקון אושר. השעון שבאפליקציה לא התעדכן') + ', צריך לתקן אותו ב"ניהול".' }; }
  function qRest() {
    var t = S.queueSeq, o = S.qSaid;
    if (!Object.keys(S.qHold).length || !o) return;
    later(function () {
      if (t !== S.queueSeq || keys(S.qHold).length) return;
      qClock();                        // a reason that was opened meanwhile wiped it
      var done = !o.done ? '' : o.done === 1 && !o.n ? 'על הבקשה הזאת כבר ענו, או שהשעות כבר תוקנו.' : o.done === 1 ? ' על בקשה אחת כבר ענו קודם.' : ' על ' + o.done + ' בקשות כבר ענו קודם.';
      if (!S.qMsg['']) S.qMsg[''] = { ok: true, text: (!o.n ? '' : o.n === 1 ? o.last : 'ענית על ' + o.n + ' בקשות.') + done };
      else if (o.done) S.qMsg[''].text += (o.n ? '' : ' ') + done;
      loadQueue();
    });
  }
  function onQueue(e) {
    if (changed()) return;
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t || t.disabled || S.qBusy) return;
    var a = t.getAttribute('data-act'), fix = str(t.getAttribute('data-fix')), note = str(S.qNote[fix]).replace(/^\s+|\s+$/g, '');
    if (a === 'qReload') { S.qMsg = {}; loadQueue(); }
    else if (a === 'qAll' || a === 'qAllNo') { S.qAll = a === 'qAll' ? qEasy().slice() : null; S.qOpen = ''; S.qMsg = {}; drawQueue(); }
    else if (a === 'qAllGo') qDecideAll();
    else if (a === 'qOk' && tooSoon()) { S.qMsg[fix] = 'הרשימה התעדכנה עכשיו. לבדוק את השם וללחוץ שוב.'; drawQueue(); }
    else if (a === 'qOk') qDecide(fix, 'ok', '');
    else if (a === 'qNo') { S.qOpen = fix; S.qMsg = {}; drawQueue(); }
    else if (a === 'qNoClose') { S.qOpen = ''; drawQueue(); }
    else if (a === 'qNoSend') { if (note.length < NOTE_MIN) { S.qMsg[fix] = 'צריך לכתוב למה.'; drawQueue(); return; } qDecide(fix, 'no', note); }
  }
  function onQueueInput(e) { var t = e.target; if (t && t.id === 'mmQ') S.qNote[t.getAttribute('data-fix')] = str(t.value); }
  function mountFixes(el) { els.fix = el; if (el && !el._mm) { el._mm = true; el.addEventListener('click', onQueue); el.addEventListener('input', onQueueInput); } }
  function mountLead(el) { els.lead = el; if (el && !el._mm) { el._mm = true; el.addEventListener('click', function (e) { var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null; if (!t || !host) return; if (t.getAttribute('data-act') === 'toClock') { if (typeof host.toClock === 'function') host.toClock(); } else if (typeof host.toFixes === 'function') host.toFixes(); }); } }
  /** The tab "משימות" was opened, or its minute passed: an approver's list is read again. Who the person is was maybe not read yet, or its read failed. */
  function openFixes() {
    if (!host || !els.fix) return;
    changed();
    if (S.qBusy || keys(S.qHold).length) return;
    if (S.mine) { if (S.mine.approver) loadQueue(); }
    else if (S.mineState !== 'load') loadMine(false);
    else drawQueue();
  }

  /* ---------- the person's own hours by month (MNY-50, 23/12/2026): read only when the button is pressed ---------- */
  function yearCard() {
    if (!S.yearState) return '<button type="button" class="btn btn-secondary" data-act="year">השעות שלי בכל השנה</button>';
    if (S.yearState === 'load') return '<div class="mm-skel">' + T.LOADING + '</div>';
    var again = '<button type="button" class="btn btn-secondary btn-sm" data-act="year">לנסות שוב</button>';
    if (S.yearState !== 'ok' || !S.year) return '<div class="mm-msg no">' + (S.yearState === 'net' ? 'אין חיבור.' : 'השעות של השנה לא נקראו.') + '</div>' + again;
    var ys = Array.isArray(S.year.years) ? S.year.years : [], y = ys[S.yearAt] || ys[0];
    if (!y) return '<div class="mm-msg no">השעות של השנה לא נקראו.</div>' + again;
    var ms = Array.isArray(y.months) ? y.months : [], lost = ms.some(function (m) { return m.total === null; }), read = ms.some(function (m) { return m.total !== null; });
    var h = '<div class="mgr-sub clock-month-h">השעות שלי ב-<bdi>' + esc(y.year) + '</bdi>' + (read ? ' · סה״כ <b><bdi>' + n2(y.total) + '</bdi></b> שעות' + (lost ? ' בלי החודשים שלא נקראו' : '') : '') + '</div>';
    if (ys.length > 1) h += '<div class="mm-years">' + ys.map(function (x, i) { return '<button type="button" class="btn btn-sm ' + (x === y ? 'btn-primary' : 'btn-secondary') + '" aria-pressed="' + (x === y) + '" data-act="yearAt" data-v="' + i + '">' + esc(x.year) + '</button>'; }).join('') + '</div>';
    var rows = ms.filter(function (m) { return m.total === null || m.total > 0 || m.waiting > 0; });
    if (!rows.length) return h + '<div class="mm-small">אין שעות רשומות בשנה הזאת.</div>';
    h += '<table class="mgr-staff-hrs clock-groups">' + rows.map(function (m) {
      return '<tr><td>' + esc(MONTHS[+str(m.ym).slice(5) - 1] || m.ym) + '</td><td>' + (m.total === null ? 'לא נקרא' : '<bdi>' + n2(m.total) + '</bdi>') + (m.waiting > 0 ? '<br><span class="mm-small">עוד <bdi>' + n2(m.waiting) + '</bdi> שעות מחכות לאישור</span>' : '') + '</td></tr>';
    }).join('') + '</table>';
    return h + '<div class="mm-small">עד נובמבר 2026 השעות הן כמו בכספית. מדצמבר 2026 הן לפי האפליקציה.</div>';
  }
  function n2(v) { return typeof v === 'number' && isFinite(v) ? String(Math.round(v * 100) / 100) : '0'; }
  function drawYear() { if (els.year) els.year.innerHTML = host ? yearCard() : ''; }
  function onYear(e) {
    if (changed()) { drawYear(); return; }
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null, a = t && t.getAttribute('data-act');
    if (a === 'yearAt') { S.yearAt = +t.getAttribute('data-v') || 0; drawYear(); }
    if (a !== 'year' || S.yearState === 'load') return;
    S.yearState = 'load'; S.yearAt = 0; drawYear();
    ask('hoursYearMine', {}, false, true).then(function (r) {
      if (dead(r)) return;
      S.year = r.success ? r : null; S.yearState = r.lost ? 'net' : r.success ? 'ok' : 'no';
      drawYear();
    });
  }

  /* ---------- screen 3: reading ---------- */
  function loadDocs() {
    S.docsAsked = true; S.docsState = 'load'; drawCard();
    return ask('myDocs').then(function (r) {
      if (dead(r)) return;
      if (r.lost) S.docsState = 'net';
      else if (!r.success) S.docsState = 'refused';
      else { S.docs = r; S.docsState = 'ok'; }
      drawCard();
    });
  }

  /* ---------- screen 2: the managers' fold ---------- */
  function fold(show) { var f = els.mgr && els.mgr.parentNode; if (f && 'hidden' in f) f.hidden = !show; }
  function chip(p) {
    var st = p.state || {}, s = st.self || {}, g = st.guides || {}, f = st.final || {};
    if (st.overall === 'approved') return ['ok', 'אושר'];
    if ((s.v && s.old) || (g.v && g.old) || (f.v && f.old)) return ['warn', 'השעות השתנו'];
    if ((f.v === 'no' && !f.old) || (g.v === 'no' && !g.old)) return ['no', 'לא אושר'];
    if (s.v === 'no') return ['no', 'כתב שמשהו לא נכון'];
    if (g.v === 'ok') return ['ok', 'אושר אצל מנהל הפעילויות'];
    if (s.v === 'ok') return ['ok', 'אישר בעצמו'];
    return ['', 'עוד לא ענה'];
  }
  /** The answer of this approver that stands now: "ok", "no" or "". */
  function myStep(p) {
    var st = p.state || {}, x = (S.list && S.list.role === 'guides' ? st.guides : st.final) || {};
    return x.v && !x.old ? x.v : '';
  }
  /** The button for many people takes only rows whose turn it is (the server says so) and that this approver did not answer yet. */
  function ready(p) { return !p.wait && !myStep(p) && (p.state || {}).overall !== 'approved'; }
  function bulkItems() { return ((S.list && S.list.people) || []).filter(ready).filter(function (p) { return !S.mHold[p.emp]; }); }
  function waitingCount() { return ((S.list && S.list.people) || []).filter(function (p) { return p.wait && !p.own; }).length; }
  function inApp(p) { return !!p.app && (p.app.open > 0 || p.app.off > 0 || p.app.once > 0 || p.app.lines.some(function (l) { return l.state === 'ok'; })); }
  /** Beside a person: what is only in the app, with where it came from, and what is to be checked. */
  function appLines(p) {
    var A = p.app, h = '';
    if (!A) return '';
    var ok = A.lines.filter(function (l) { return l.state === 'ok'; }), odd = A.lines.filter(function (l) { return l.state !== 'ok'; });
    if (inApp(p)) h += '<div class="mm-tot">' + '<div><span>בקופה</span><b>' + esc(hrs(p.hours)) + '</b></div><div><span>באפליקציה</span><b><bdi dir="ltr">' + esc(hrs(A.hours)) + '</bdi></b></div>' + (p.isGuide && p.dnd ? '<div><span>בחוגים</span><b>' + esc(hrs(num(p.dnd.hours) - num(A.off) - num(A.once))) + '</b></div>' : '') + '</div>';
    ok.forEach(function (l) {
      h += '<div class="mm-own"><b>' + esc(dayName(l.date)) + '</b> ' + hoursOf(l) + '.' + (l.was ? ' בקופה: ' + hoursOf(l.was) + '. ההפרש: <b>' + signed(l.diff) + '</b>.' : ' לא רשום בקופה.') +
           '<br><span class="mm-from">' + (l.by === 'pick' ? 'מהשעון שבאפליקציה. מנהל החליט לפי האפליקציה.' : l.by === 'boss' ? (l.was ? 'העובד ביקש לתקן. מנהל אישר.' : 'העובד ביקש להוסיף. מנהל אישר.') : 'מהשעון שבאפליקציה' + (l.by ? ', עם תיקון של העובד' : '') + '. העובד אישר.') + (l.label ? '<br>' + esc(l.label) + '.' : '') + '</span></div>';
    });
    if (A.open) h += '<div class="mm-small">' + (A.open === 1 ? 'משמרת אחת מוכנה ומחכה' : A.open + ' משמרות מוכנות ומחכות') + ' לתשובה של העובד.</div>';
    odd.forEach(function (l) { h += '<div class="mm-small">לבדיקה, ' + esc(dayName(l.date)) + ': ' + esc(l.why) + '</div>'; });
    A.log.forEach(function (g) { h += '<div class="mm-small">בחוגים, ' + esc(dayName(g.date)) + ', ' + esc(g.what) + ': ' + (g.fixed ? 'תוקן באפליקציה, ' + esc(hrs(g.hours)) + ' השעות שדווחו לא נספרות.' : g.dup ? 'נראה כפול, ' + esc(hrs(g.hours)) + ' שעות. ' : num(g.once) ? esc(hrs(g.hours)) + ' שעות, ' + onceSay(g) + '.' : '') + esc(g.out || g.why) + '</div>'; });
    return h;
  }
  /** What decides the hours (47): every line where the till and the app do not agree, by name, until a person decided it. Nobody's side is taken here. */
  function gaps(L, people) {
    var h = '', n = 0, sum = 0, on = false;
    people.forEach(function (p) {
      if (!p.decides) return;
      on = true; sum += num(p.decides.openHours);
      p.decides.rows.forEach(function (r) {
        if (r.state !== 'counted' && r.state !== 'out') n++;
        h += '<div class="mm-own"><b>' + esc(p.name) + '</b>, ' + esc(dayName(r.date)) + (r.small ? ' <i class="mm-mk">הפרש קטן</i>' : '') + '<br>' + (r.source === 'log' ? '' : 'בקופה: ' + (r.till ? hoursOf(r.till) : 'לא רשום') + '.<br>') + (r.source === 'log' ? 'בחוגים' + (r.what ? ', ' + esc(r.what) : '') : 'באפליקציה') + ': ' + (r.app ? (r.app.tin || r.app.tout ? hoursOf(r.app) : esc(hrs(r.app.hours)) + ' שעות') : 'לא רשום') +
             '.<br>' + (r.source === 'log' ? '' : 'ההפרש: <b>' + signed(r.diff) + '</b>. ') + '<span class="mm-from">' + esc(r.why) + '</span>' + (S.pMsg[pKey(p.emp, r.line)] ? '<div class="mm-msg no" role="status">' + esc(S.pMsg[pKey(p.emp, r.line)]) + '</div>' : '') + (r.line && S.pHold[pKey(p.emp, r.line)] ? '<div class="mm-acts mm-saving' + (S.pHold[pKey(p.emp, r.line)].st === 'ok' ? ' ok' : '') + '" role="status">' + (S.pHold[pKey(p.emp, r.line)].st === 'ok' ? '✓ נשמר' : 'נשמר…') + '</div>' : r.line && L.role === 'final' && !p.own ? '<div class="mm-acts">' + (r.source === 'log' ? [['app', r.part ? 'לספור רק ' + (r.part === 1 ? 'דקה אחת' : 'את ' + num(r.part) + ' הדקות') : r.beside ? 'נספר בנפרד' : 'לספור'], ['till', r.beside ? 'כבר כלול במשמרת' : 'לא לספור']] : [['app', 'לפי האפליקציה'], ['till', r.till ? 'לפי הקופה' : 'לא לספור']]).map(function (b) {
               return r.pick === b[0] || (r.source === 'log' && b[0] === 'app' && (r.part === 0 || !(r.app.hours > 0))) ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-act="pick" data-emp="' + esc(p.emp) + '" data-line="' + esc(r.line) + '" data-v="' + b[0] + '"' + (S.mbusy ? ' disabled' : '') + '>' + b[1] + '</button>'; }).join('') + '</div>' : '') + '</div>';
      });
    });
    (L.missing || []).forEach(function (m) { h += '<div class="mm-small">' + esc(m.name) + (m.hours == null ? ': שם בקופה שלא נמצא ברשימת העובדים.' : ': ' + esc(hrs(m.hours)) + ' שעות החודש, לא פעיל ברשימת העובדים.') + '</div>'; });
    if (!on || !h) return '';
    return '<div class="mm-rdy"><div class="mm-rh">אי התאמות בין הקופה לאפליקציה' + (n ? ' (' + n + ')' : '') + '</div>' + (n ? '<div class="mm-line">עד ' + esc(hrs(sum)) + ' שעות עוד לא הוכרעו.</div>' : '') +
      '<button type="button" class="mm-link" data-act="gaps" aria-expanded="' + !!S.gaps + '">' + (S.gaps ? 'לסגור את הרשימה' : 'לרשימה') + '</button>' + (S.gaps ? easyHtml(L) + h : '') + '</div>';
  }
  /** One press for the shifts that the worker said are right and the till does not hold; asked once, with how many and how much. */
  function easyHtml(L) {
    var l = L.role === 'final' ? pickEasy() : [], sum = l.reduce(function (n, x) { return n + num(x[1].app.hours); }, 0);
    if (l.length < 2) return '';
    return S.gapsAsk ? '<div class="mm-own"><b>לאשר לפי האפליקציה ' + l.length + ' משמרות, ' + esc(hrs(sum)) + ' שעות?</b><br>' + l.map(function (x) { return esc(x[0].name) + ', ' + esc(dayName(x[1].date)) + ': ' + hoursOf(x[1].app); }).join('<br>') + '<div class="mm-acts"><button type="button" class="btn" data-act="gapsYes">כן, לאשר</button><button type="button" class="btn btn-secondary" data-act="gapsNo">ביטול</button></div></div>'
      : '<button type="button" class="btn btn-secondary" data-act="gapsAsk">לפי האפליקציה לכל מה שהעובדים אישרו ואין בקופה (' + l.length + ')</button>';
  }
  function mgrView() {
    var L = S.list, h = '';
    if (S.listState === 'load' && !L) return '<div class="mm-skel">' + T.LOADING + '</div>';
    if (!L) return '<div class="mm-msg no">' + (S.listState === 'refused' ? T.REFUSED : T.NET) + '</div><button type="button" class="btn btn-secondary btn-sm" data-act="mgrReload">↻</button>';
    var mn = monthName(L.month), c = L.counts || {};
    if (!L.open) return '<div class="mm-msg no">אישור השעות של ' + esc(mn) + ' נסגר.</div>';
    if (L.none) return '<div class="mm-msg no">' + esc(noHours(mn, L.why)) + '</div>' + swap(L, 'mgrMonth') + '<button type="button" class="btn btn-secondary btn-sm" data-act="mgrReload">↻</button>';
    var people = Array.isArray(L.people) ? L.people : [];
    if (!people.length) return '<div class="mm-line">אין שעות לאישור ב' + esc(mn) + '.</div>' + swap(L, 'mgrMonth');
    var early = L.decide === false, wrong = function (p) { return (p.state || {}).overall === 'disputed' ? 0 : 1; };
    people = people.map(function (p, i) { return [p, i]; }).sort(function (a, b) { return wrong(a[0]) - wrong(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });   // who wrote that something is wrong comes first
    if (early) h += '<div class="mm-line"><b>' + esc(mn) + ' עד עכשיו.</b> כתבו שמשהו לא נכון: ' + people.filter(function (p) { return !wrong(p); }).length + '.</div>' + (people.some(function (p) { return p.fixing; }) ? '<div class="mm-line">תיקוני שעות פתוחים: ' + people.filter(function (p) { return p.fixing; }).length + '. הם בלשונית "משימות".</div>' : '') + '<div class="mm-small">מאשרים מ-' + esc(dm(L.until)) + '.</div>';
    else h += '<div class="mm-line"><b>' + esc(mn) + ': אושרו ' + esc(num(c.done)) + ' מתוך ' + esc(num(c.all)) + '.</b> ' + esc(num(c.self)) + ' עובדים אישרו בעצמם.</div>';
    h += swap(L, 'mgrMonth') + gaps(L, people);
    var bulk = early ? [] : bulkItems();
    var wait = early ? 0 : waitingCount();
    if (bulk.length && !S.bulkAsk) h += '<button type="button" class="btn" data-act="bulkAsk"' + (S.mbusy ? ' disabled' : '') + '>לאשר את כל מי שאישר בעצמו (' + bulk.length + ')</button>';
    if (bulk.length && S.bulkAsk) h += '<div class="mm-ask">לאשר ' + bulk.length + ' עובדים?<div class="mm-acts"><button type="button" class="btn" data-act="bulkYes"' + (S.mbusy ? ' disabled' : '') + '>כן, לאשר</button><button type="button" class="btn btn-secondary" data-act="bulkNo"' + (S.mbusy ? ' disabled' : '') + '>ביטול</button></div></div>';
    if (wait && !S.bulkAsk) h += '<div class="mm-small">מחכים לשלב קודם: ' + wait + '</div>';
    people.forEach(function (p) {
      var e = esc(p.emp), ch = chip(p), self = (p.state || {}).self || {}, d = S.mbusy ? ' disabled' : '';
      h += '<div class="mm-p" data-emp="' + e + '"><div class="mm-pl"><b class="mm-pn">' + esc(p.name) + '</b>' + (inApp(p) ? '' : '<span>' + esc(hrs(p.hours)) + ' שעות' +
           (p.isGuide && p.dnd ? ' · ' + esc(hrs(p.dnd.hours != null ? p.dnd.hours : p.dnd)) + ' שעות חוגים' : '') + '</span>') + '<i class="mm-chip ' + ch[0] + '">' + esc(ch[1]) + '</i></div>';
      var st2 = p.state || {}, mgrNo = st2.final && st2.final.v === 'no' && !st2.final.old ? st2.final : (st2.guides && st2.guides.v === 'no' && !st2.guides.old ? st2.guides : null);
      if (mgrNo && mgrNo.note) h += '<div class="mm-own">' + (mgrNo === st2.final ? 'הערה באישור האחרון: ' : 'הערה של מנהל הפעילויות: ') + esc(mgrNo.note) + '</div>';
      if (self.v === 'no') (self.notes || (self.note ? [{ at: self.at, note: self.note }] : [])).forEach(function (n) { h += '<div class="mm-own">העובד כתב ב-' + esc(dm(n.at)) + ': ' + esc(n.note) + '</div>'; });
      if (self.moved) h += '<div class="mm-small">השעות השתנו מאז שהעובד כתב.</div>';
      if (self.plus) h += '<div class="mm-small">השעות של ' + esc(dm(self.plus)) + ' נוספו אחרי שהעובד אישר.</div>';
      h += appLines(p);
      if (S.rowMsg[p.emp] && S.rowMsg[p.emp] !== p.wait) h += '<div class="mm-msg no">' + esc(S.rowMsg[p.emp]) + '</div>';
      var done = st2.overall === 'approved', back = done ? L.role === 'final' : myStep(p) === 'ok';   // back: my own approval stands and may be taken back
      if (early) {
        h += '';
      } else if (S.mHold[p.emp]) {
        h += heldHtml(S.mHold[p.emp], p.emp);
      } else if (p.wait) {
        h += '<div class="mm-small">' + esc(p.wait) + '</div>';
      } else if (done && !back) {
        h += '';
      } else if (S.rowOpen === str(p.emp)) {
        h += '<label class="mm-lab" for="mmRow_' + e + '">מה צריך לתקן?</label><textarea id="mmRow_' + e + '" class="mm-note" rows="2" maxlength="' + NOTE_MAX + '" data-emp="' + e + '"' + d + '>' + esc(S.rowNote[p.emp] || '') + '</textarea>' +
             '<div class="mm-acts"><button type="button" class="btn" data-act="rowSendNo" data-emp="' + e + '"' + d + '>לשלוח</button><button type="button" class="btn btn-secondary" data-act="rowCancel"' + d + '>ביטול</button></div>';
      } else {
        h += '<div class="mm-acts">' + (back ? '' : '<button type="button" class="btn btn-sm" data-act="rowOk" data-emp="' + e + '"' + d + '>לאשר</button>') +
             '<button type="button" class="btn btn-secondary btn-sm" data-act="rowNo" data-emp="' + e + '"' + d + '>' + (back ? 'לבטל את האישור' : 'לא לאשר') + '</button></div>';
      }
      h += '</div>';
    });
    return h;
  }
  function drawMgr() {
    if (!els.mgr) return;
    var h = mgrView();
    if (S.listMsg) h += '<div class="mm-msg ' + (S.listMsg.ok ? 'ok' : 'no') + '" role="status">' + esc(S.listMsg.text) + '</div>';
    var a = typeof document !== 'undefined' && document.activeElement, id = a && a.id && String(a.id).indexOf('mmRow_') === 0 ? a.id : '', at = id ? a.selectionStart : 0;
    els.mgr.innerHTML = h;
    var f = id && document.getElementById(id);     // a person who is typing stays in the field
    if (f) { try { f.focus(); f.setSelectionRange(at, at); } catch (e) { /* the note itself is kept */ } }
  }
  function loadList(fromAnswer) {
    if (!S.list) { S.listState = 'load'; drawMgr(); }
    var t = S.mTurn;
    return ask('hoursOkList', S.lmonth ? { month: S.lmonth } : {}).then(function (r) {
      if (dead(r)) return;
      if (S.list && t !== S.mTurn) return;                 // approvals were pressed or saved since this read began: a newer read follows
      if (r.success && !keys(S.mHold).length) S.mHold = {};
      if (r.success) Object.keys(S.pHold).forEach(function (k) { if (S.pHold[k].st === 'ok') delete S.pHold[k]; });
      if (r.lost) {
        S.listState = 'net';
        if (S.list && !fromAnswer) S.listMsg = { ok: false, text: 'אין חיבור. מוצג המצב מ-' + clock(S.listAt) + '.' };
        drawMgr(); return;
      }
      if (!r.success) {
        if (r.code === 'NOT_ALLOWED') { S.list = null; fold(false); if (els.mgr) els.mgr.innerHTML = ''; return; }
        if (r.code === 'NONE') { S.list = { month: r.month || (S.mine && S.mine.month) || '', open: true, none: true, why: r.why || '', people: [], counts: {}, months: r.months }; S.listState = 'ok'; S.listAt = Date.now(); drawMgr(); return; }
        S.listState = 'refused'; drawMgr(); return;
      }
      if (r.open === false && S.lmonth) { S.lmonth = ''; S.list = null; return loadList(fromAnswer); }   // the month that was chosen closed while the page was open
      if (moved(gapKeys(S.list), gapKeys(r))) S.movedAt = Date.now();
      S.list = r; S.listState = 'ok'; S.listAt = Date.now();
      if (!fromAnswer) S.listMsg = null;
      drawMgr();     // always: an approval sends the print of S.list, so the screen must show the same list. The typed note is kept in S.rowNote
    });
  }
  function decide(items) {
    items = items.filter(function (x) { return !S.mHold[x.emp] && !keys(S.pHold).some(function (k) { return k.indexOf(str(x.emp) + '|') === 0; }); });      // a line of this person is still being saved: the sum is about to change
    if (S.mbusy || !items.length) return;
    items.forEach(function (x) { S.mHold[x.emp] = { st: 'wait', item: x }; delete S.rowMsg[x.emp]; if (S.rowOpen === str(x.emp)) S.rowOpen = ''; });
    S.mTurn++; S.bulkAsk = false; S.listMsg = null; drawMgr();
    decideSend();
  }
  /** Not saved: the buttons come back, and a note that was typed is in its field again. */
  function mDrop() { keys(S.mHold).forEach(function (e) { if (S.mHold[e].item.verdict === 'no') S.rowOpen = str(e); }); drop(S.mHold); }
  function decideSend() {
    if (S.mGo) return;
    var emps = keys(S.mHold, 'wait');
    if (!emps.length) { mRest(); return; }
    var items = emps.map(function (e) { return S.mHold[e].item; }), key = JSON.stringify(items), tap = S.lastM && S.lastM.key === key ? S.lastM.tap : tapId();
    S.lastM = { key: key, tap: tap };
    emps.forEach(function (e) { S.mHold[e].st = 'sent'; });
    S.mGo = true;
    var month = S.list.month, my = gen;
    ask('hoursOkDecide', { month: month, items: items, tap: tap }, true).then(function (r) {
      if (dead(r)) return;
      S.mGo = false; S.mTurn++;
      if (r.lost) {
        mDrop();
        if (!online()) { S.listMsg = { ok: false, text: 'אין חיבור. מוצג המצב מ-' + clock(S.listAt) + '.' }; drawMgr(); return; }
        S.mbusy = true; S.listMsg = { ok: true, text: 'לא התקבלה תשובה. הרשימה נקראת שוב ומוצג מה שנשמר.' }; drawMgr();
        return loadList(true).then(function () { if (my === gen) { S.mbusy = false; S.listMsg = S.listState === 'ok' ? { ok: true, text: 'הרשימה נקראה שוב ומוצג מה שנשמר.' } : { ok: false, text: 'אין חיבור. מוצג המצב מ-' + clock(S.listAt) + '.' }; drawMgr(); } });
      }
      if (!r.success) {
        if (r.code === 'NOT_ALLOWED') { S.list = null; S.mHold = {}; fold(false); els.mgr.innerHTML = ''; return; }
        mDrop();
        if (r.code === 'CLOSED') S.listMsg = { ok: false, text: 'אישור השעות של ' + monthName(month) + ' נסגר.' };
        else if (r.code === 'EARLY') S.listMsg = { ok: false, text: 'את ' + monthName(month) + ' מאשרים מ-' + dm(r.until) + '.' };
        else if (r.code === 'NONE') S.listMsg = { ok: false, text: noHours(monthName(month), r.why) };
        else S.listMsg = { ok: false, text: r.code === 'BUSY' ? T.BUSY : T.FAIL };
        if (emps.length === 1) { S.rowMsg[emps[0]] = S.listMsg.text; S.listMsg = null; }      // one row was pressed: the answer stands in it, not under the last one
        drawMgr(); mRest(); return;
      }
      S.lastM = null;
      var got = {};
      (r.results || []).forEach(function (x) { got[x.emp] = x; });
      emps.forEach(function (e) {      // saved is only what the server says it holds
        var x = got[e] || {}, no = S.mHold[e].item.verdict === 'no';
        if (x.code === 'OK' || (x.code === 'DONE' && !no)) { S.mHold[e].st = 'ok'; delete S.rowNote[e]; return; }
        S.rowMsg[e] = x.code === 'CHANGED' ? 'השעות של העובד השתנו. הרשימה התעדכנה.' : x.code === 'OWN' ? 'את השעות שלך מאשר מנהל אחר.' : x.code === 'WAIT' ? str(x.text) : x.code === 'DONE' ? 'לא נשמר. השעות כבר קיבלו אישור סופי.' : 'לא ידוע אם זה נשמר. ללחוץ שוב.';
        delete S.mHold[e];
        if (no && x.code !== 'WAIT' && x.code !== 'OWN') S.rowOpen = str(e);      // the words that were typed are in their field again
      });
      drawMgr();
      decideSend();
    });
  }
  function mRest() {
    var t = S.mTurn;
    later(function () { if (t === S.mTurn && !keys(S.mHold).length && S.list) loadList(true); });
  }
  /** A final approver decides one line, by the app or by the till. */
  function pick(p, line, verdict) {
    var r = p.decides.rows.filter(function (x) { return x.line === line; })[0], key = JSON.stringify([p.emp, line, verdict]);
    if (!r || S.mbusy || S.mHold[p.emp] || S.pHold[pKey(p.emp, line)]) return;
    delete S.pTap[JSON.stringify([p.emp, line, verdict === 'app' ? 'till' : 'app'])];      // the other answer was given in between: the first one, pressed again, is a new decision
    // 25/12 (APP-79): the line is marked at once and the next one can be pressed. They go one after the other, and the list is read once, when nothing waits
    S.pHold[pKey(p.emp, line)] = { st: 'wait', body: { month: S.list.month, emp: p.emp, line: line, print: r.print, verdict: verdict, tap: S.pTap[key] || (S.pTap[key] = tapId()) }, key: key };
    delete S.pMsg[pKey(p.emp, line)]; S.listMsg = null; S.mTurn++; drawMgr();
    pickSend();
  }
  /** A list that was read again may put another person's button where the finger already goes (25/12, the review of APP-79). moved = some place in it holds another row now; a press
   *  that comes in the first moment after that is not taken, and it says so. */
  function moved(a, b) { return a.some(function (k, i) { return i < b.length && b[i] !== k; }); }
  function gapKeys(L) { var out = []; ((L && L.people) || []).forEach(function (p) { ((p.decides && p.decides.rows) || []).forEach(function (r) { out.push(pKey(p.emp, r.line || r.date)); }); }); return out; }
  function tooSoon() { return Date.now() - num(S.movedAt) < 700; }
  function pKey(emp, line) { return str(emp) + '|' + str(line); }
  function pickSend() {
    if (S.pGo) return;
    var k = keys(S.pHold, 'wait')[0], h = S.pHold[k], my = gen;
    if (!k) { var t = S.mTurn; if (S.pLoad) later(function () { if (my === gen && t === S.mTurn && !keys(S.pHold).length && !keys(S.mHold).length && S.list) { S.pLoad = false; loadList(true); } }); return; }
    h.st = 'sent'; S.pGo = true;
    ask('hoursReadyPick', h.body, true).then(function (x) {
      if (dead(x)) return;
      S.pGo = false; S.pLoad = true; S.mTurn++;
      if (x.success) { h.st = 'ok'; delete S.pTap[h.key]; }
      else {
        delete S.pHold[k];
        if (!x.lost) delete S.pTap[h.key];       // no answer: the same press again keeps its tap, so nothing is written twice
        S.pMsg[k] = x.lost ? 'לא ידוע אם זה נשמר. ללחוץ שוב.' : x.code === 'CHANGED' ? 'השעות של העובד השתנו. הרשימה מתעדכנת.' : x.code === 'CLOSED' ? 'אישור השעות של ' + monthName(h.body.month) + ' נסגר.' : x.code === 'BUSY' ? T.BUSY : T.FAIL;
      }
      drawMgr();
      pickSend();
    });
  }
  /** The lines that "by the app, for all" may decide together: the worker said they are right, and the till has nothing for that shift. Every other line is looked at by itself. */
  function pickEasy() {
    var out = [];
    ((S.list && S.list.people) || []).forEach(function (p) {
      if (!p.decides || p.own || S.mHold[p.emp]) return;
      p.decides.rows.forEach(function (r) { if (r.line && r.state === 'open' && r.source !== 'log' && !r.till && !r.pick && r.app && /^העובד אישר\./.test(str(r.why)) && !S.pHold[pKey(p.emp, r.line)]) out.push([p, r]); });
    });
    return out;
  }
  function find(emp) {
    var ps = (S.list && S.list.people) || [];
    for (var i = 0; i < ps.length; i++) if (str(ps[i].emp) === str(emp)) return ps[i];
    return null;
  }
  function item(p, verdict, note) { var x = { emp: p.emp, verdict: verdict, note: note || '', print: p.print }; if (p.app) x.app = str(p.app.print); return x; }

  /* ---------- events ---------- */
  /** True when the person on this phone is not the one this view was made for (any credential changed, also in another tab): the view is cleared. */
  function changed() { if (S.tag != null && S.tag !== tagNow()) { clearAll(); return true; } return false; }
  function onCard(e) {
    if (changed()) return;
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t || t.disabled) return;
    var a = t.getAttribute('data-act');
    if (a === 'help') { if (typeof root.openScheduleHelp === 'function') root.openScheduleHelp(t.getAttribute('data-part')); }
    else if (a === 'month') { if (S.busy || keys(S.hold).length) return; S.hold = {}; fixClose(); S.month = str(t.getAttribute('data-month')); S.days = false; S.last = null; S.note = ''; say(true, ''); loadMine(); }
    else if (a === 'days') { S.days = !S.days; drawCard(); }
    else if (a === 'sayOk') press('ok');
    else if (a === 'rdyAll') readySay(readyLines('ready'), 'ok');
    else if (a === 'rdyOk' || a === 'rdyNo') readySay([lineOf(str(t.getAttribute('data-id')))].filter(Boolean), a === 'rdyOk' ? 'ok' : 'no');
    else if (a === 'rdyFix') readyFix(str(t.getAttribute('data-id')));
    else if (a === 'logAll') { S.logAll = !S.logAll; drawCard(); }
    else if (a === 'shift') { if (S.busy) return; var k = str(t.getAttribute('data-key')); if (S.fix && S.fix.key === k) { fixClose(); drawCard(); } else fixOpen(k); }
    else if (a === 'fixAdd') { if (!S.busy) fixOpen('add'); }
    else if (a === 'fixEdit') { if (S.fix) fixOpen(S.fix.key, true); }
    else if (a === 'fixClose') { fixClose(); drawCard(); }
    else if (a === 'fixSend') fixSend();
    else if (a === 'fixDrop') fixWrite('hoursFixDrop', { fix: str(t.getAttribute('data-fix')) }, 'הבקשה בוטלה.');
    else if (a === 'whatOpen') { S.fix.what.open = true; drawCard(); }
    else if (a === 'why') { S.fix.note = str(t.getAttribute('data-v')); var w = document.getElementById('mmFixWhy'); if (w) w.value = S.fix.note; }
    else if (a === 'openNo') { S.noting = true; S.month = str(S.mine && S.mine.month); say(true, ''); drawCard(); }
    else if (a === 'cancelNo') { S.noting = false; S.note = ''; S.last = null; say(true, ''); drawCard(); }
    else if (a === 'sendNo') press('no');
    else if (a === 'reload') { if (t.getAttribute('data-which') === 'docs') loadDocs(); else loadMine(); }
  }
  function onCardInput(e) {
    var t = e.target, id = t && t.id, f = { mmFixDate: 'date', mmFixIn: 'tin', mmFixOut: 'tout', mmFixWhy: 'note' }[id];
    if (id === 'mmNote') S.note = str(t.value);
    if (!f || !S.fix) return;
    S.fix[f] = str(t.value);
    if (f === 'date') {                                  // the events are those of one day: only that part is drawn again, the field under the finger stays
      if (/^(event|oneshot):/.test(S.fix.what.pick) && !/^event:other\|/.test(S.fix.what.pick)) S.fix.what = { pick: '', note: '', open: S.fix.what.open, typed: false };
      var wb = document.getElementById('mmWhatBox');
      if (wb) { wb.innerHTML = whatIn(''); whatDraw(); }
      return;
    }
    var c = f === 'tin' || f === 'tout' ? document.getElementById('mmCalc') : null;
    if (c) c.textContent = calc();                                                    // the fields are not drawn again under the finger
  }
  function onMgr(e) {
    if (changed()) return;
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t || t.disabled || S.mbusy) return;
    var a = t.getAttribute('data-act'), emp = t.getAttribute('data-emp'), p = emp ? find(emp) : null;
    if (a === 'mgrReload') loadList();
    else if (a === 'mgrMonth') { if (keys(S.mHold).length) return; S.mHold = {}; S.lmonth = str(t.getAttribute('data-month')); S.list = null; S.listMsg = null; S.rowOpen = ''; S.rowNote = {}; S.rowMsg = {}; S.bulkAsk = false; loadList(); }
    else if (a === 'gaps') { S.gaps = !S.gaps; drawMgr(); }
    else if (a === 'gapsAsk') { S.gapsAsk = true; S.gapsList = pickEasy().map(function (x) { return pKey(x[0].emp, x[1].line) + '|' + x[1].print; }).join('\n'); drawMgr(); }
    else if (a === 'gapsNo') { S.gapsAsk = false; drawMgr(); }
    else if (a === 'gapsYes') {
      var easy = pickEasy(), same = easy.map(function (x) { return pKey(x[0].emp, x[1].line) + '|' + x[1].print; }).join('\n') === S.gapsList;
      S.gapsAsk = false;
      if (!same) { S.listMsg = { ok: false, text: 'הרשימה התעדכנה. לעבור עליה שוב לפני שמאשרים.' }; drawMgr(); return; }      // what was read is what is approved
      easy.forEach(function (x) { pick(x[0], str(x[1].line), 'app'); });
    }
    else if (a === 'pick' && p && tooSoon()) { S.pMsg[pKey(p.emp, t.getAttribute('data-line'))] = 'הרשימה התעדכנה עכשיו. לבדוק את השם וללחוץ שוב.'; drawMgr(); }
    else if (a === 'pick' && p) pick(p, str(t.getAttribute('data-line')), str(t.getAttribute('data-v')));
    else if (a === 'bulkAsk') { S.bulkAsk = true; drawMgr(); }
    else if (a === 'bulkNo') { S.bulkAsk = false; drawMgr(); }
    else if (a === 'bulkYes') decide(bulkItems().map(function (x) { return item(x, 'ok'); }));
    else if (a === 'rowOk' && p) decide([item(p, 'ok')]);
    else if (a === 'rowNo' && p) { S.rowOpen = str(p.emp); S.rowMsg = {}; drawMgr(); }
    else if (a === 'rowCancel') { S.rowOpen = ''; drawMgr(); }
    else if (a === 'rowSendNo' && p) {
      var note = str(S.rowNote[p.emp]).replace(/^\s+|\s+$/g, '');
      if (note.length < NOTE_MIN) { S.rowMsg[p.emp] = 'צריך לכתוב מה צריך לתקן.'; drawMgr(); return; }
      decide([item(p, 'no', note)]);
    }
  }
  function onMgrInput(e) { var t = e.target; if (t && t.getAttribute && t.getAttribute('data-emp') && t.id && t.id.indexOf('mmRow_') === 0) S.rowNote[t.getAttribute('data-emp')] = str(t.value); }

  /* ---------- the app's calls ---------- */
  function mount(el, h) {
    host = h || host; els.card = el; els.docs = (host && host.docs) || null; els.year = (host && host.year) || null;
    if (els.year && !els.year._mm) { els.year._mm = true; els.year.addEventListener('click', onYear); }
    [els.card, els.docs].forEach(function (x) { if (x && !x._mm) { x._mm = true; x.addEventListener('click', onCard); x.addEventListener('input', onCardInput); } });
  }
  function mountManager(el) {
    els.mgr = el;
    if (el && !el._mm) { el._mm = true; el.addEventListener('click', onMgr); el.addEventListener('input', onMgrInput); }
    fold(false);
  }
  function open() {
    if (!host || !els.card) return;
    changed();
    drawYear();
    var my = gen;
    loadMine(!!S.mine).then(function () { if (my !== gen) return; if (!S.docsAsked) loadDocs(); else drawCard(); });
  }
  function openManager() {
    if (!host || !els.mgr) return;
    changed();
    var go = function () {
      var m = S.mine;
      if (!m || !m.approver) { fold(false); return; }          // the fold stays hidden and hoursOkList is never called
      fold(true);
      loadList();
      if (!S.qBusy && !keys(S.qHold).length) loadQueue();
    };
    if (S.mine) { go(); return; }
    ask('hoursOkMine').then(function (r) {
      if (dead(r) || r.lost || !r.success) return;      // dead = the person signed out meanwhile
      S.mine = r; S.mineState = 'ok'; drawCard(); go();
    });
  }
  function reset() { clearAll(); }

  root.FreakMyMonth = { mount: mount, mountManager: mountManager, mountFixes: mountFixes, mountLead: mountLead, openFixes: openFixes, fixCount: fixCount, lead: drawLead, waiting: waiting, open: open, openManager: openManager, reset: reset };
})(typeof window !== 'undefined' ? window : this);
