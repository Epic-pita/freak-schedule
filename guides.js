/**
 * FREAK TLV — the schedule app · the guides' screen (21/12/2026, APP-13, GOL-21)
 *
 * One more tab of the schedule app: a guide's groups, attendance, hours, gigs and links. The server is 12_GuideApi.gs of the groups system;
 * it calls the same functions as the guides' app that Google serves, so what is ticked here lands in the same cells.
 *
 * How the app mounts it (nothing runs before mount is called):
 *   FreakGuides.mount(element, { getPass, owner, onWaiting })
 *     getPass()     → a promise of the schedule server's answer to `guidePass`: {success, pass, exp, api} or {success, none: true}
 *     owner         a text that stands for the person on this phone (not the key): whose unsent reports these are
 *     onWaiting(n)  how many reports have not reached the server yet (for a badge); optional
 *   FreakGuides.prepare()  asks for the pass in the background, so the first screen waits for one server and not for two
 *   FreakGuides.open()     the tab was opened          FreakGuides.reset()    log-out: the screen and the memory are emptied
 *   FreakGuides.waiting()  reports not sent yet        FreakGuides.unsaved()  marks on an open group that were not saved
 *   FreakGuides.part(make)  the managers' screen (groups.js) plugs in here. With it, a person whose pass has the manager's or the owner's mark lands
 *                           on that screen; without it everything is as before
 *
 * Rules kept here:
 * - This file is public: no address, no code, no name. The address of the server comes with the pass.
 * - A child's name is in memory only while the group is open; never in the phone's storage, an address or a log. What is stored until it is
 *   sent: the group's id, the player's number (P…), the tick, and a note if one was typed. It leaves the phone when the server says "saved".
 * - A report is written to the phone BEFORE it is sent, with an id of its own. The same id sent again is done once. "Not saved yet" stays on
 *   the screen until the server answers.
 * - A report carries the month and the session that were on the screen, so one that waited lands in its own session.
 * - Everything from the server goes through esc(). No inline handlers, no alert / confirm / prompt.
 */
(function (root) {
  'use strict';
  var Q_KEY = 'freak_guides_queue', D_KEY = 'freak_guides_draft';
  var DRAFT_MS = 8 * 86400000, PASS_MS = 270000, OLD_MS = 5 * 60000, FAR_MS = 6 * 3600000, READ_MS = 20000, WRITE_MS = 45000, UNSURE_MS = 15 * 60000;
  var WAITS = [15000, 30000, 60000, 120000, 300000];
  var STATUSES = ['התקיים', 'בוטל - פיצוי בשעות', 'חופשה'];
  var CLOCK_TYPES = ['אירוע', 'וואן-שוט', 'אחר'];
  var LETTERS = { 'א': 'ראשון', 'ב': 'שני', 'ג': 'שלישי', 'ד': 'רביעי', 'ה': 'חמישי', 'ו': 'שישי', 'ש': 'שבת' };
  var STAY = { BUSY: 1, ERROR: 1, NET: 1, BAD_PASS: 1 };      // not saved, and worth trying again by itself
  var FREE = /^(cPhone|cMail|ckType|ckDesc|lk[TUNC])$/;       // typed fields that live only in the page: a redraw puts them back
  var TEXTS = {
    NET: 'אין חיבור לשרת.',
    BUSY: 'המערכת עסוקה כרגע.',
    ERROR: 'זה לא הצליח כרגע. לנסות שוב בעוד דקה.',
    BAD_PASS: 'הכניסה לא אושרה. לסגור את האפליקציה ולפתוח שוב.',
    NOT_GUIDE: 'המסך הזה פתוח למנחים ולמנהלים.',
    NOT_LINKED: 'השם שלך עוד לא מחובר לרשימת המנחים. לבקש ממנהל החוגים להוסיף את קוד העובד שלך.',
    NO_ACCESS: 'אין לך הרשאה לפעולה הזאת.',
    NO_GROUP: 'הקבוצה לא נמצאה.',
    BAD_REQUEST: 'הפעולה לא התקבלה. לרענן את האפליקציה ולנסות שוב.'
  };

  var el = null, host = {}, gen = 0, S = fresh();
  var pass = null, passing = null;
  var mem = null, noStore = false;      // the queue, when the phone refuses to store it
  var sending = false, timer = 0, tries = 0, armed = null, deafTill = 0;
  var MGR = null, unsure = {}, ownPop = 0, down = 0, owed = 0;   // the managers' part · presses with no clear answer, by what was asked · a step back that this file made itself · a finger on a button since, and the drawing that waits for it

  function fresh() {
    return { tab: 'groups', boot: null, bootState: '', bootErr: '', alerts: [], duty: null, dutyAt: 0, focus: 0, gid: '', g: null, gState: '', gErr: '', gAt: 0, d: null, stale: false, newDate: '', hours: null, gigs: null,
             links: null, all: false, grid: false, notes: {}, guest: null, edit: false, msg: null, busy: '', cat: '', err: {}, forget: false, mode: '', bad: null, gigsN: null };
  }

  /* ---------- small things ---------- */
  function str(v) { return String(v == null ? '' : v); }
  function esc(v) { return str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function url(v) { v = str(v); return /^https?:\/\/[^\s"'<>]+$/.test(v) ? v : ''; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function some(o) { return Object.keys(o).length > 0; }
  function owner() { return str(host.owner); }
  function say(ok, text, warn) { S.msg = text ? { ok: ok, text: text, warn: warn } : null; S.bad = null; }
  /** What is not right in a form is said under its field, and the field comes into view. */
  function bad(f, text) {
    say(); S.bad = { f: f, text: text }; draw();
    var x = el.querySelector('[aria-invalid]');
    if (!x) { say(false, text); draw(); scrollUp(); return; }
    x.scrollIntoView({ block: 'center' }); x.focus({ preventScroll: true });
  }
  function markBad() {
    var x = S.bad && el.querySelector('[data-f="' + S.bad.f + '"]');
    if (x) { x.setAttribute('aria-invalid', 'true'); x.insertAdjacentHTML('afterend', '<span class="gd-ferr" role="alert">' + esc(S.bad.text) + '</span>'); }
  }
  function words(r) { return r.text || TEXTS[r.code] || TEXTS.ERROR; }
  function rid() {
    var a = new Uint8Array(16), s = 'r';
    root.crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    return s;
  }

  /* ---------- the server ---------- */
  function getPass() {
    if (pass && Date.now() < pass.until) return Promise.resolve(pass);
    if (passing) return passing;
    var my = gen;
    passing = Promise.resolve().then(function () { return host.getPass(); }).then(function (r) {
      if (my !== gen) throw { code: 'NET' };
      if (r && r.success && r.none) throw { code: 'NOT_GUIDE' };
      if (r && r.code === 'NO_KEY') throw { code: 'BAD_PASS', text: r.error };
      if (!r || !r.success || !r.pass || !url(r.api)) throw { code: 'NET' };
      passing = null;
      return (pass = { pass: r.pass, api: r.api, until: Date.now() + PASS_MS });   // by the phone's own clock: it may differ from the server's
    }).catch(function (e) { if (my === gen) passing = null; throw e && e.code ? e : { code: 'NET' }; });
    return passing;
  }
  function post(address, body, ms) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, ms);
    // text/plain on purpose: JSON would ask Apps Script for a preflight it cannot answer
    return fetch(address, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function (r) { return r.text(); })
      .then(function (x) { var o = JSON.parse(x); if (!o || typeof o.ok !== 'boolean') throw new Error('not ours'); return o; })   // a page instead of an answer = no answer
      .finally(function () { clearTimeout(t); });
  }
  /** The marks inside the pass, only to know which screen to draw. What a person may do is decided by the server. */
  function marks(p) {
    try { return JSON.parse(atob(p.pass.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).roles || []; } catch (e) { return []; }
  }
  function managing() { return !!MGR && S.mode === 'mgr'; }
  /** One action. Always resolves: the server's answer, or {ok: false, code}. more = how many times to ask again when there is no answer. */
  function call(a, body, ms, more) {
    var my = gen, renewed = false;
    function go(left) {
      return getPass().then(function (p) {
        return post(p.api, Object.assign({}, body, { app: 'guides', a: a, p: p.pass }), ms || READ_MS);
      }).then(function (r) {
        // my === gen: after a log-out it is never asked again with the next person's pass
        if (!r.ok && r.code === 'BAD_PASS' && !renewed && my === gen) { renewed = true; pass = null; return go(left); }
        return r;
      }, function (e) {
        if (e && e.code && e.code !== 'NET') return { ok: false, code: e.code, text: e.text };
        if (left > 0 && my === gen) return new Promise(function (f) { setTimeout(f, 700); }).then(function () { return go(left - 1); });
        return { ok: false, code: 'NET' };
      });
    }
    return go(more == null ? 1 : more).then(function (r) { return my === gen ? r : { ok: false, code: 'GONE' }; });
  }

  /* ---------- what waits on the phone ---------- */
  function qRead() {
    if (mem) return mem;
    var o = null;
    try { o = JSON.parse(root.localStorage.getItem(Q_KEY) || 'null'); } catch (e) { o = null; }
    return (o && Array.isArray(o.items) ? o.items : []).filter(function (x) { return x && /^r[0-9a-f]{32}$/.test(str(x.rid)) && x.body && Array.isArray(x.body.ticks); });
  }
  function qWrite(items) {
    var raw = JSON.stringify({ v: 1, items: items });
    try {
      if (items.length) root.localStorage.setItem(Q_KEY, raw); else root.localStorage.removeItem(Q_KEY);
      if (items.length && root.localStorage.getItem(Q_KEY) !== raw) throw new Error('not kept');
      mem = null; noStore = false;
    } catch (e) { mem = items; noStore = items.length > 0; }
    tellHost();
  }
  function tellHost() { if (host.onWaiting) try { host.onWaiting(waiting()); } catch (e) {} }
  function mine() { return owner() ? qRead().filter(function (x) { return x.owner === owner(); }) : []; }
  var CLOSED_REPORT = 'הדיווח לא נשמר כי החודש כבר נסגר. להגיד למנהל החוגים.';   // hours may be missing: never "nothing to do"
  function closedReport(x) {
    return x.closed || (x.state === 'stuck' && x.code === 'REFUSED' && /החודש (כבר נסגר|סגור)/.test(x.text));
  }
  function actionable(x) { return !closedReport(x) && !x.saved && !x.read; }
  function waiting() { return mine().filter(actionable).length; }
  /** fn(item) → the item as it should be, or null to take it out. The store is read again each time: two windows live side by side. */
  function qSet(id, fn) {
    var out = [];
    qRead().forEach(function (x) { if (x.rid === id) x = fn(x); if (x) out.push(x); });
    qWrite(out);
  }
  function nextOne() { return mine().filter(function (x) { return x.state === 'wait'; })[0]; }
  /** Sends what waits, one at a time, in the order it was pressed. What the server refuses stays, with its words, until the person decides. */
  function send() {
    clearTimeout(timer);
    var it = el && !sending ? nextOne() : null, my = gen;
    if (!it) return Promise.resolve();
    sending = true;
    return call('attend', Object.assign({}, it.body, { rid: it.rid }), WRITE_MS, 0).then(function (r) {
      if (my !== gen) return;
      sending = false;
      if (r.ok) {
        tries = 0;
        qSet(it.rid, function () { return null; });
        var extra = '', t = str(r.text);
        t = t.replace('נשמר! 1 נוכחים ', 'נשמר! נוכח אחד ');
        if (it.body.kind === 'grid') t = t.replace(/^נשמר! נוכח אחד במפגש \d/, 'התיקון נשמר').replace(/^נשמר! \d+ נוכחים במפגש \d/, 'התיקון נשמר');   // the server counts only the marks that were sent: not how many came
        if (r.left) extra += ' ' + (r.left === 1 ? 'סימון אחד לא נשמר, כי הילד כבר לא ברשימת הקבוצה.' : r.left + ' סימונים לא נשמרו, כי הילדים כבר לא ברשימת הקבוצה.') + ' לעדכן את מנהל החוגים.';
        if (r.kept) extra += ' השעות נשארו על שם מי שהעביר את המפגש.';
        say(!r.left, it.label + ': ' + (extra && !/[.!?]$/.test(t) ? t + '.' : t) + extra, !!r.left);
        S.hours = null;
        if (S.duty) loadAlerts();       // the alert of this session goes by the server's word
        draw();
        if (managing() && !nextOne()) MGR.load(true);
        return send();
      }
      if (STAY[r.code]) {
        qSet(it.rid, function (x) { x.code = r.code; return x; });
        timer = setTimeout(send, WAITS[Math.min(tries++, WAITS.length - 1)]);
        draw();
        return;
      }
      qSet(it.rid, function (x) {
        x.state = 'stuck'; x.code = r.code; x.text = words(r);
        x.closed = !!(r.more && r.more.closed);
        x.saved = !!(r.more && r.more.saved);
        if (closedReport(x)) { x.closed = true; x.text = x.text || CLOSED_REPORT; }
        return x;
      });
      if (r.more && (r.more.saved || r.more.closed) && S.duty) loadAlerts();
      draw();
      return send();
    });
  }
  function enqueue(body, name) { qWrite(qRead().concat([{ rid: rid(), owner: owner(), label: name, at: Date.now(), state: 'wait', body: body }])); }

  /* ---------- the marks that were not saved yet (a phone that closes the app in the middle of a session) ---------- */
  function dRead() {
    var o = null;
    try { o = JSON.parse(root.localStorage.getItem(D_KEY) || 'null'); } catch (e) { o = null; }
    return (Array.isArray(o) ? o : []).filter(function (x) { return x && x.d && Date.now() - x.at < DRAFT_MS; });
  }
  function dMine(x) { return x.owner === owner() && x.gid === S.gid; }
  function dSave() {
    if (!S.g) return;
    var list = dRead().filter(function (x) { return !dMine(x) || x.month !== S.g.month; });
    if (dirty()) list.push({ owner: owner(), gid: S.g.gid, month: S.g.month, week: S.g.week, date: S.g.dates[S.g.week - 1] || '', at: Date.now(), d: S.d });
    try { if (list.length) root.localStorage.setItem(D_KEY, JSON.stringify(list)); else root.localStorage.removeItem(D_KEY); } catch (e) {}
  }
  function dNew() { return { t: {}, notes: {}, status: '', hours: 0, by: '', held: '', makeup: '', grid: {}, gst: {}, gmk: {}, auto: {} }; }   // auto: the sessions whose status a tap on a child set, not the person
  function noteIds() { return Object.keys(S.d.notes).filter(function (p) { return str(S.d.notes[p]).trim(); }); }
  function dirtySession() { return some(S.d.t) || noteIds().length > 0 || !!S.d.status || !!S.d.hours || !!S.d.by || !!S.d.held || !!S.d.makeup; }
  function dirty() { return !!S.d && (dirtySession() || some(S.d.grid) || some(S.d.gst) || some(S.d.gmk)); }

  /* ---------- a group ---------- */
  /** A session that was opened from its missing report starts with no status: the guide says what it was, nothing is filled in for them. */
  function statusNow() { return S.d.status || S.g.statuses[S.g.week - 1] || (S.focus ? '' : STATUSES[0]); }
  /** The day field of a make-up: for a session that was reported as cancelled or holiday, or is reported late from its alert, once "held" is chosen. */
  function canMove() { var was = S.g.statuses[S.g.week - 1]; return statusNow() === STATUSES[0] && !!(S.focus || S.d.held || (was && was !== STATUSES[0])); }
  /**
   * The day of the make-up of a cancelled session, "yyyy-MM-dd" or "". S.g.makeups comes from the server; one that does not send it (an older version) would
   * drop the day without a word, so then it is not asked at all.
   */
  function due(w) { return (S.g.makeups || [])[w - 1] || ''; }
  function dm(iso) { return iso.slice(8) + '/' + iso.slice(5, 7); }
  /** The groups' server writes a date "24.12"; on the screen it is "24/12", as in the rest of the app. Only what is read between the tags: a field, what somebody typed in it
      and every value that goes back to the server stay as they are. */
  function dates(h) { return h.replace(/<textarea[\s\S]*?<\/textarea>|>[^<]+/g, function (t) { return t.charAt(0) === '<' ? t : t.replace(/(^|[^\d.\/₪])(\d{1,2})\.(0[1-9]|1[0-2])(?![\d.]*\d)(?! שעות)/g, function (m, b, d, mo) { return +d < 1 || +d > 31 ? m : b + ('0' + d).slice(-2) + '/' + mo; }); }); }
  function dayIso(w) { var x = str(S.g.dates[w - 1]).split('.'); return x.length === 2 ? S.g.month.slice(0, 4) + '-' + x[1] + '-' + x[0] : ''; }
  /** The day of the cancelled session itself is not a make-up of it, and the server refuses it. A day on which the group has its regular session is allowed (28/12/2026): both are kept. */
  function ownDay(iso, w) { return !!iso && iso === dayIso(w); }
  var OWN_DAY = 'זה היום של המפגש שבוטל. לבחור להשלמה יום אחר.';
  /** Under the day of a make-up: the group has a regular session on it too, and each one has a report of its own. It follows the field while the day is chosen (onInput). */
  function both(iso, w) { return !!iso && !ownDay(iso, w) && 'אבגדהוש'[new Date(iso + 'T12:00:00').getDay()] === S.g.day; }
  function bothSay(iso, w) { return '<p class="gd-good" data-both="' + w + '"' + (both(iso, w) ? '' : ' hidden') + '>ביום הזה יש גם מפגש רגיל. מדווחים על כל אחד בנפרד, והשעות של שניהם נרשמות.</p>'; }
  /** The make-ups that were set for today, over the report of another session of the group. */
  function todayHtml(w) {
    var g = S.g;
    if (!g.act || !g.grid || S.stale) return '';
    return g.dates.map(function (x, i) { return i + 1; }).filter(function (k) { return k !== w && !ahead(k) && gridStatus(k) === STATUSES[1] && due(k) === today(); }).map(function (k) {
      return '<div class="gd-card gd-note"><b>ההשלמה של ' + esc(g.dates[k - 1]) + ' נקבעה להיום</b><p>אחרי שהיא מתקיימת מדווחים עליה בנפרד.</p><button type="button" class="gd-b2" data-a="makeup" data-id="' + k + '">לדווח על ההשלמה</button></div>'; }).join('');
  }
  function tick(p, w) {               // the session on the screen lives in d.t, the other sessions of the month in d.grid
    if (w === S.g.week && !table()) return has(S.d.t, p.pid) ? S.d.t[p.pid] : p.w[w - 1];
    return has(S.d.grid, p.pid + '|' + w) ? S.d.grid[p.pid + '|' + w] : p.w[w - 1];
  }
  /** The month ended and is still open: its sessions are put right in the table only, each by its date (the server's rule, 12_GuideApi gaLate_). */
  /** The length that is written for this session, 0 = none yet (or an older server, which does not send it). */
  function recorded() { return +(S.g.lens || [])[S.g.week - 1] || 0; }
  function table() { return (S.g.late || ahead(S.g.week)) && !S.stale; }
  function ahead(w) { return S.g.ahead.indexOf(w) >= 0; }           // its date has not come: it can be called off, not reported as held
  function label(w) { return S.g.name + ' · ' + (S.g.dates[w - 1] || 'מפגש ' + w); }
  /** What is on its way already counts as the screen's own state: the next report starts from it. */
  function overlay(body) {
    var g = S.g, t = {};
    if (!g || body.gid !== g.gid || body.month !== g.month) return;
    body.ticks.forEach(function (x) { t[x[0]] = x[1]; });
    g.players.forEach(function (p) { if (has(t, p.pid)) p.w[body.week - 1] = t[p.pid]; });
    if (typeof body.status === 'string') { if (g.makeups && body.status !== g.statuses[body.week - 1]) g.makeups[body.week - 1] = ''; g.statuses[body.week - 1] = body.status; }
    if (body.makeup && g.makeups) g.makeups[body.week - 1] = body.makeup;
  }
  /** week: the session to report, when it is not the group's last one (a missing report, a make-up). A quiet read keeps the one that is open. */
  function openGroup(gid, quiet, week) {
    if (!quiet) {
      S.focus = +week || 0; S.madeUp = 0;
      if (!S.gid) try { root.history.pushState({ freakGuides: 1 }, ''); } catch (e) {}
      S.gid = gid; S.g = null; S.d = null; S.grid = false; S.notes = {}; S.guest = null; S.gState = 'loading';
      say(); draw(); scrollUp();
    }
    return call('group', { gid: gid }).then(function (r) {
      if (r.code === 'GONE' || S.gid !== gid) return;
      if (!r.ok) { if (S.g) return; S.gState = 'error'; S.gErr = words(r); draw(); return; }
      take(r);
      // "there was a make-up": it was held, on another day. Chosen for the person and seen on the screen, saved only when they press
      if (S.madeUp && S.madeUp === r.week && !S.stale && !S.d.status && r.statuses[r.week - 1] && r.statuses[r.week - 1] !== STATUSES[0]) {
        S.d.status = STATUSES[0];
        if (due(r.week) && due(r.week) <= today()) S.d.held = due(r.week);
        say(true, 'בוחרים באיזה תאריך הייתה ההשלמה, מסמנים מי הגיע ושומרים.');
      }
      S.madeUp = 0;
      draw();
      var ask = !quiet && S.focus && S.g.makeups && statusNow() === STATUSES[1] && el && el.querySelector('[data-f="makeup"]');
      if (ask) ask.parentNode.scrollIntoView({ block: 'center' });     // opened for its make-up: the question is below the list of the players
    });
  }
  /**
   * A group as the server has it now, under the marks that were not saved. Marks belong to the session they were made on: when the group has
   * moved on to another session since, the screen stays on the old one (stale) until the person saves them there or gives them up.
   */
  function take(r) {
    var drafts = dRead().filter(dMine);
    var had = S.g && dirty() ? { month: S.g.month, week: S.g.week, date: S.g.dates[S.g.week - 1] || '', d: S.d } :
      drafts.filter(function (x) { return x.month === r.month; })[0] || drafts[0], first = !S.g;
    if (S.g && dirty() && S.g.month !== r.month) dSave();
    if (S.focus && r.act && r.dates[S.focus - 1] && r.ahead.indexOf(S.focus) < 0) { r.week = S.focus; r.late = false; }   // the report names its session, so the turn of the month does not matter
    else {
      if (S.focus && r.grid && r.makeups && r.ahead.indexOf(S.focus) >= 0) { S.grid = true; say(true, 'את התאריך של ההשלמה כותבים בטבלה שלמטה.'); }   // called off before its day: it stands only in the table
      S.focus = 0;
    }
    S.g = r; S.gState = ''; S.gAt = Date.now(); S.d = dNew(); S.stale = false; S.newDate = '';
    mine().forEach(function (x) { if (x.state === 'wait') overlay(x.body); });
    if (!had) return;
    if (had.month !== r.month) { say(true, CLOSED_REPORT); return; }
    Object.assign(S.d, had.d);
    if (dirtySession() && (had.week !== r.week || r.late)) {
      S.stale = true; S.newDate = r.late ? '' : r.dates[r.week - 1] || ''; r.week = had.week;
      return;
    }
    if (!table()) {
      Object.keys(S.d.grid).forEach(function (k) { if (+k.split('|')[1] === r.week) { S.d.t[k.split('|')[0]] = S.d.grid[k]; delete S.d.grid[k]; } });
      if (!S.d.status && has(S.d.gst, r.week)) S.d.status = S.d.gst[r.week];
      if (!S.d.makeup && S.d.gmk[r.week]) S.d.makeup = S.d.gmk[r.week];
      clearGridWeek(S.d, r.week);
    }
    if (first && dirty()) say(false, 'הסימונים מהפעם הקודמת כאן. הם עוד לא נשמרו.', true);
    if (some(S.d.grid) || some(S.d.gst) || some(S.d.gmk)) S.grid = true;
  }
  function far() { return !!S.g && Date.now() - S.gAt > FAR_MS; }
  /** A group that was left open is read again. After hours nothing is marked or saved on it before that: it may be another session by now. */
  function refresh() {
    if (!S.g || Date.now() - S.gAt < OLD_MS) return;
    if (far()) { if (!dirty()) { openGroup(S.gid); return; } if (dirtySession()) S.stale = true; draw(); }
    openGroup(S.gid, true);
  }
  function closeGroup() { S.focus = 0; S.gid = ''; S.g = null; S.d = null; S.gState = ''; S.stale = false; S.grid = false; S.notes = {}; S.guest = null; draw(); if (managing()) MGR.load(true); else loadBoot(true); }
  function stepBack(n) { ownPop++; root.history.go(-(n || 1)); }  // the screen moved already: the steps in the history are only tidied
  /** Out of an open group (its marks stay as a draft) and out of n more steps of the managers' screen, in one move of the history. */
  function leave(n) {
    if (S.gid) { n++; S.focus = 0; S.gid = ''; S.g = null; S.d = null; S.gState = ''; S.stale = false; S.grid = false; S.notes = {}; S.guest = null; }
    if (n && root.history.state && root.history.state.freakGuides) stepBack(n);
  }
  function back() { if (root.history.state && root.history.state.freakGuides) root.history.back(); else closeGroup(); }

  function clearGridWeek(d, w) {
    delete d.gst[w];
    delete d.gmk[w];
    delete d.auto[w];
  }
  function saveSession() {
    if (far() && !S.stale) { refresh(); return; }
    var g = S.g, w = g.week, d = S.d;
    if (!statusNow()) { bad('status', 'עוד לא נבחר מה היה במפגש.'); return; }
    if (guestTyped()) { bad('gu_name', 'הפרטים האלה עוד לא נשלחו. לוחצים "להעביר למנהל החוגים" או "לסגור" ואז שומרים.'); return; }
    var off = statusNow() === STATUSES[1];
    if (off && ownDay(d.makeup, w)) { say(false, OWN_DAY); draw(); scrollUp(); return; }
    var body = { gid: g.gid, month: g.month, week: w, kind: 'session', status: statusNow(),
      ticks: g.players.map(function (p) { return [p.pid, tick(p, w)]; }),
      notes: noteIds().map(function (p) { return [p, str(d.notes[p]).trim()]; }),
      base: { t: g.players.map(function (p) { return [p.pid, p.w[w - 1]]; }), s: g.statuses[w - 1] || '' } };
    if (d.hours || !recorded()) body.hours = d.hours || g.len;   // hours that stand and were not touched are not sent: the server leaves them as they are
    if (d.by) body.by = d.by;
    if (d.held && canMove()) body.held = d.held;
    if (off && d.makeup) body.makeup = d.makeup;
    enqueue(body, label(w));
    overlay(body);
    clearGridWeek(d, w);
    d.t = {}; d.notes = {}; d.status = ''; d.hours = 0; d.by = ''; d.held = ''; d.makeup = ''; S.notes = {};
    saved();
  }
  function saveGrid() {
    if (far()) { refresh(); return; }
    var g = S.g, d = S.d, weeks = {};
    g.players.forEach(function (p) {
      p.w.forEach(function (was, i) { var k = p.pid + '|' + (i + 1); if (has(d.grid, k) && d.grid[k] !== was) (weeks[i + 1] = weeks[i + 1] || []).push([p.pid, d.grid[k], was]); });
    });
    Object.keys(d.gst).forEach(function (w) { if ((g.statuses[w - 1] || '') !== d.gst[w]) weeks[w] = weeks[w] || []; });
    var mk = Object.keys(d.gmk).filter(function (w) { return d.gmk[w] && d.gmk[w] !== due(w) && gridStatus(+w) === STATUSES[1]; });
    if (mk.some(function (w) { return ownDay(d.gmk[w], +w); })) { say(false, OWN_DAY); draw(); scrollUp(); return; }
    mk.forEach(function (w) { weeks[w] = weeks[w] || []; });
    var list = Object.keys(weeks).map(Number).sort();
    list.forEach(function (w) {
      var body = { gid: g.gid, month: g.month, week: w, kind: 'grid', ticks: weeks[w].map(function (x) { return [x[0], x[1]]; }), notes: [],
        base: { t: weeks[w].map(function (x) { return [x[0], x[2]]; }), s: g.statuses[w - 1] || '' } };
      if (has(d.gst, w)) body.status = d.gst[w];
      if (mk.indexOf(str(w)) >= 0) { body.status = STATUSES[1]; body.makeup = d.gmk[w]; }
      enqueue(body, label(w));
      overlay(body);
    });
    d.grid = {}; d.gst = {}; d.gmk = {};
    if (list.length) saved(); else { dSave(); say(true, 'אין שינויים לשמור.'); draw(); }
  }
  /** Written on the phone and on its way: back to the list, so the next report starts from a group that is read again. */
  function saved() {
    dSave(); say(); tries = 0; send();
    closeGroup();
    deafTill = Date.now() + 350;        // the second tap of a double tap must not press what the list has in that place
    if (root.history.state && root.history.state.freakGuides) stepBack();
    scrollUp();
  }
  function scrollUp() { if (el && el.getBoundingClientRect().top < 0) (el.firstElementChild || el).scrollIntoView({ block: 'start' }); }

  /* ---------- the other parts ---------- */
  function loadBoot(quiet) {
    if (!quiet || !S.boot) { S.bootState = 'loading'; draw(); }
    return call('open', {}).then(function (r) {
      if (r.code === 'GONE') return;
      if (r.ok) {
        if (S.boot && r.gigsOpen > S.boot.gigsOpen) S.gigsN = null;       // a new gig since the list was read
        S.boot = r; S.bootState = '';
        if (r.me.guide) loadAlerts();
      } else if (!S.boot || !STAY[r.code]) { S.boot = null; S.bootState = 'error'; S.bootErr = words(r); S.bootCode = r.code; }
      if (!S.gid) draw();
    });
  }
  var DUTY_MS = 120000;               // as long as the server's own copy of the alerts lives
  /** The person's alerts. duty = their sessions with no report, as the groups' server has them now (null = not read in this opening). */
  function loadAlerts() {
    return call('alerts', {}).then(function (a) {
      if (!a.ok) return;
      S.alerts = a.list || [];
      S.dutyAt = Date.now();
      S.duty = S.alerts.filter(function (x) { return x.report; }).map(function (x) { return x.report; });
      if (host.onDuty) try { host.onDuty(); } catch (e) {}
      if (!S.gid) draw();
    });
  }
  function loadPart(name) {           // hours, gigs, links
    S.err[name] = '';
    return call(name, {}).then(function (r) {
      if (r.code === 'GONE') return;
      if (r.ok) S[name] = r; else S.err[name] = words(r);
      if (r.ok && name === 'gigs') S.gigsN = r.list.filter(function (g) { return !g.mine; }).length;
      draw();
    });
  }
  /**
   * A press that is not a report: done now or not at all. When no clear answer came, the same press again goes with the same id, so it is done once.
   * what = the name of the thing, for the message when it was not saved.
   */
  function act(a, body, then, what) {
    if (S.busy) return;
    var sig = a + JSON.stringify(body), was = unsure[sig], id = was && Date.now() - was.at < UNSURE_MS ? was.rid : rid();   // whatever was pressed in between
    delete unsure[sig];
    S.busy = a; say(); draw();
    call(a, Object.assign({ rid: id }, body), WRITE_MS, 2).then(function (r) {
      if (r.code === 'GONE') return;
      S.busy = '';
      if (r.show) Object.assign(r, r.show);
      if (r.ok) { say(true, str(r.text)); if (!/^m[A-Z]/.test(a)) S.forget = true; }   // the managers' part lets go of its own fields only
      else if (STAY[r.code]) { unsure[sig] = { rid: id, at: Date.now() }; say(false, (what ? what + ': ' : '') + 'אין אישור שזה נשמר. ' + words(r) + ' אפשר ללחוץ שוב, זה לא יירשם פעמיים.'); }
      else say(false, (what ? what + ': לא נשמר. ' : '') + words(r));
      if (then && then(r) === 'told') return;                              // said beside its field
      draw(); scrollUp();
    });
  }

  /* ---------- drawing ---------- */
  function draw() {
    if (!el) return;
    // an answer that arrives while a finger is on a button waits for it: a button that is drawn again between the touch and its end loses the tap
    if (down && Date.now() - down < 600) { clearTimeout(owed); owed = setTimeout(draw, 80); return; }
    clearTimeout(owed);
    var put = keep();
    var en = english();
    el.innerHTML = '<div class="gd' + (managing() ? ' gm' : '') + '"' + (en ? ' dir="ltr" lang="en"' : '') + '>' + dates(message() + queueBox() + (managing() ? MGR.html() : S.gid ? groupHtml() : homeHtml())) + '</div>';
    markBad();
    if (en) EN.apply(el);
    put();
  }
  /* ---------- English (23/12/2026, APP-57): guides-en.js changes the words that were drawn; what is kept and what is sent stays as it is. The managers' part has no English ---------- */
  var EN = root.FreakGuidesEn, LANG_KEY = 'freak_guides_lang', lang = '';
  try { lang = localStorage.getItem(LANG_KEY) || ''; } catch (e0) {}
  function english() { return !!EN && lang === 'en' && !managing(); }
  function langBtn() { return EN ? '<button type="button" class="gd-q gd-lang" data-a="lang" translate="no" aria-label="' + (english() ? 'עברית' : 'English') + '">' + (english() ? 'עב' : 'EN') + '</button>' : ''; }
  /** The page is drawn whole each time: what was typed in the free fields, the focus and the cursor come back after it. */
  function keep() {
    var vals = {}, sk = {}, a = document.activeElement, f = a && el.contains(a) ? a.getAttribute('data-f') : '', at = null;
    if (f) try { at = a.selectionStart; } catch (e) {}
    var pressed = !f && a && el.contains(a) && a.getAttribute('data-a') ? [a.getAttribute('data-a'), a.getAttribute('data-id') || ''] : null, rolls = {};
    el.querySelectorAll('[data-roll]').forEach(function (x) { rolls[x.getAttribute('data-roll')] = x.scrollTop; });      // a list with a scroll of its own
    if (!S.forget) {
      el.querySelectorAll('[data-f]').forEach(function (x) { if (FREE.test(x.getAttribute('data-f'))) vals[x.getAttribute('data-f')] = x.value; });
      el.querySelectorAll('[data-sk]').forEach(function (x) { sk[x.getAttribute('data-sk')] = x.checked; });
    }
    S.forget = false;
    return function () {
      Object.keys(vals).forEach(function (k) { var x = el.querySelector('[data-f="' + k + '"]'); if (x) x.value = vals[k]; });
      Object.keys(sk).forEach(function (k) { var x = el.querySelector('[data-sk="' + k + '"]'); if (x) x.checked = sk[k]; });
      el.querySelectorAll('[data-roll]').forEach(function (x) { x.scrollTop = rolls[x.getAttribute('data-roll')] || 0; });
      if (pressed) el.querySelectorAll('[data-a="' + pressed[0] + '"]').forEach(function (x) { if ((x.getAttribute('data-id') || '') === pressed[1] && document.activeElement !== x) x.focus({ preventScroll: true }); });
      var b = f && el.querySelector('[data-f="' + f + '"]');
      if (!b) return;
      b.focus({ preventScroll: true });
      if (at != null) try { b.setSelectionRange(at, at); } catch (e2) {}
    };
  }
  function message() {
    return S.msg ? '<div class="gd-msg ' + (S.msg.ok ? 'ok' : S.msg.warn ? 'warn' : 'bad') + '" role="status"><span>' + esc(S.msg.text) + '</span><button type="button" class="gd-x" data-a="msgClose" aria-label="לסגור">✕</button></div>' : '';
  }
  function queueBox() {
    var list = mine(), wait = list.filter(function (x) { return x.state === 'wait'; }), h = '';
    if (wait.length) h += '<div class="gd-wait" role="status"><b>' + (sending && !wait[0].code ? 'שומר…' : 'עוד לא נשמר במערכת') + '</b><span>' + esc(wait.map(function (x) { return x.label; }).join(', ')) + '</span>' +
      (sending && !wait[0].code ? '' : '<span>' + (noStore ? 'המכשיר לא מצליח לשמור את הסימונים. לא לסגור את האפליקציה עד שהם נשלחים.' : esc(TEXTS[wait[0].code] || '') + ' הסימונים שמורים במכשיר הזה ויישלחו לבד כשהאפליקציה פתוחה.') + '</span>' +
        '<button type="button" class="gd-b2" data-a="sendNow"' + (sending ? ' disabled' : '') + '>' + (sending ? 'שולח…' : 'לשלוח עכשיו') + '</button>') + '</div>';
    list.forEach(function (x) {
      if (x.state !== 'stuck' || x.read) return;
      if (!actionable(x)) {
        h += '<p class="gd-dim" role="status">' + esc(x.label) + ' · <span>' + esc(x.text || CLOSED_REPORT) + '</span>' +
          ' <button type="button" class="gd-b2" data-a="qRead" data-id="' + esc(x.rid) + '">קראתי</button></p>';
        return;
      }
      h += '<div class="gd-stuck" role="alert"><b>לא נשמר: ' + esc(x.label) + '</b><span>' + esc(x.text) + '</span><div class="gd-row">' +
        '<button type="button" class="gd-b2" data-a="' + (x.code === 'CONFLICT' ? 'qForce' : 'qAgain') + '" data-id="' + esc(x.rid) + '">' + (x.code === 'CONFLICT' ? 'לשמור את הסימון שלי' : 'לנסות שוב') + '</button>' +
        two('qDrop', x.rid, 'לוותר על הדיווח', 'למחוק? עוד לחיצה') + '</div></div>';
    });
    return h;
  }
  /** A button that needs two presses. It is as wide as the longer of its two texts (data-alt), so the second press falls where the first one did. */
  function two(a, id, text, sure, cls) {
    var on = armed === a + '|' + id;
    return '<button type="button" class="' + (cls || 'gd-b2') + (on ? ' gd-sure' : '') + '" data-a="' + a + '" data-two="1" data-id="' + esc(id) + '" data-alt="' + (on ? text : sure || 'בטוח? עוד לחיצה').replace(/"/g, '&quot;') + '"' + off() + '>' + (on ? sure || 'בטוח? עוד לחיצה' : text) + '</button>';
  }
  function off() { return S.busy ? ' disabled' : ''; }
  function loader(t) { return '<div class="gd-load">' + (t || 'טוען…') + '</div>'; }
  function failed(t, a) { return '<div><div class="gd-card"><p>' + esc(t) + '</p>' + (a ? '<button type="button" class="gd-b2" data-a="' + a + '">לנסות שוב</button>' : '') + '</div></div>'; }
  /** A part of the screen with its title: its cards stand beside each other when there is room. */
  function sec(title, inner, cls) { return inner ? '<section class="gd-sec' + (cls ? ' ' + cls : '') + '"><h4>' + title + '</h4><div class="gd-list">' + inner + '</div></section>' : ''; }

  /* ---------- the "?" (SCR-26, 22/12/2026): a sheet over the screen with the steps of each part. Text only: it reads nothing and sends nothing ---------- */
  var GUIDES_AT = 'https://epic-pita.github.io/freak-pos/';
  var HELP = [
    ['groups', 'קבוצות', '<ol><li>"חסר דיווח": כרטיס כתום עם המפגשים שלך שעוד לא דווחו. לוחצים "לדווח", מסמנים מי הגיע, בוחרים מה היה ושומרים.</li>' +
      '<li>"היום" מראה את הקבוצות שלך שנפגשות היום. מתחת יש את שאר הקבוצות שלך.</li>' +
      '<li>לוחצים על קבוצה כדי לדווח עליה.</li>' +
      '<li>מחליפים מנחה אחר? פותחים "החלפה של מנחה אחר", לוחצים "להחליף" ליד הקבוצה ואז "לאשר החלפה". ההחלפה היא למפגש אחד. אם יש שני מפגשים אפשריים, בוחרים תאריך. היא נרשמת על שמכם ופתוחה עד שמדווחים עליו. התחרטתם? "לבטל את ההחלפה" בתוך הקבוצה.</li>' +
      '<li>התראה מההנהלה מופיעה ככרטיס. קוראים ולוחצים "ראיתי".</li>' +
      '<li>"חסרים לנו פרטים שלך": ממלאים טלפון או מייל ולוחצים "לשמור", כדי שנוכל לעדכן אותך על גיגים.</li>' +
      '<li>הכפתור "EN" ליד סימן השאלה מחליף את הלשונית לאנגלית. עוד לחיצה מחזירה לעברית.</li></ol>'],
    ['group', 'דיווח מפגש', '<ol><li>בראש הכרטיס כתוב איזה מפגש זה ואם הוא כבר דווח. ביום עם קוד Companion הקוד מופיע כאן.</li>' +
      '<li>לוחצים על כל שחקן שהגיע. ליד השם מופיע ✓ ו"מי הגיע" סופר כמה סומנו.</li>' +
      '<li>"הערה" פותח שדה להערה על השחקן. ההערה מגיעה למנהל החוגים.</li>' +
      '<li>שחקן שעזב: בתוך ההערה לוחצים "עזב את הקבוצה" ושוב לאישור.</li>' +
      '<li>הגיע מישהו שלא ברשימה? לוחצים "הגיע מישהו שלא ברשימה", כותבים שם ותאריך ולוחצים "להעביר למנהל החוגים". זה לא מסמן נוכחות ולא מחייב אף אחד.</li>' +
      '<li>"מה היה": התקיים, בוטל - פיצוי בשעות או חופשה. "משך": כמה זמן נמשך המפגש.</li>' +
      '<li>המפגש בוטל עם פיצוי בשעות? כותבים מתי ההשלמה. אם לא תהיה השלמה, לוחצים "לא תהיה השלמה". אם התאריך עבר בלי דיווח, תופיע התראה.</li>' +
      '<li>ההשלמה באותו יום של המפגש הרגיל? אפשר לכתוב את התאריך הזה. באותו יום מדווחים על המפגש הרגיל ושומרים, ואז לוחצים "לדווח על ההשלמה" ומדווחים גם עליה. השעות של שניהם נרשמות.</li>' +
      '<li>לוחצים "סיימתי, לשמור". השעות שלך נרשמות עם הדיווח.</li>' +
      '<li>שכחת מפגש קודם? "תיקון מפגשים אחרים בחודש": מסמנים בטבלה, בוחרים מה היה בכל תאריך ולוחצים "לשמור את התיקונים".</li>' +
      '<li>מפגש שבוטל והתקיים ביום אחר: באותה טבלה לוחצים "הייתה השלמה", בוחרים את התאריך, מסמנים מי הגיע ושומרים.</li></ol>' +
      '<p class="gd-dim">מפגש שעוד לא היה אפשר רק לבטל. מדווחים עליו אחרי שהוא מתקיים.</p>'],
    ['queue', 'בלי קליטה', '<ol><li>דיווח ששמרת בלי קליטה מחכה במכשיר במסגרת כתומה, "עוד לא נשמר במערכת". הוא נשלח לבד כשיש קליטה והאפליקציה פתוחה.</li>' +
      '<li>"לשלוח עכשיו" מנסה מיד.</li>' +
      '<li>מסגרת אדומה "לא נשמר" אומרת למה. "לנסות שוב" שולח שוב. "לוותר על הדיווח" ולחיצה נוספת מוחקים אותו מהמכשיר.</li>' +
      '<li>מישהו אחר שינה בינתיים את אותו מפגש? בוחרים "לשמור את הסימון שלי" או מוותרים.</li></ol>' +
      '<p class="gd-dim">לא סוגרים את האפליקציה כשכתוב שהמכשיר לא מצליח לשמור את הסימונים.</p>'],
    ['hours', 'שעות', '<ol><li>שעות של קבוצה נרשמות לבד עם הדיווח.</li>' +
      '<li>אירוע, יום פעילות או וואן-שוט: בוחרים סוג, כותבים תיאור קצר ולוחצים "כניסה" כשמתחילים.</li>' +
      '<li>בסוף לוחצים "יציאה". השעון עובד רק עם קליטה.</li>' +
      '<li>בכרטיס של החודש: כל השעות שנרשמו לך.</li></ol>'],
    ['gigs', 'גיגים', '<ol><li>"הכישורים שלי לגיגים": לוחצים "לערוך", מסמנים ולוחצים "לשמור כישורים".</li>' +
      '<li>בגיג פתוח לוחצים "אני בפנים" ושוב לאישור. בגיג עם דרישות, הלחיצה השנייה אומרת שקראת אותן.</li>' +
      '<li>חסר לך כישור לגיג? "מעניינת אותי הכשרה".</li>' +
      '<li>לצאת מגיג: "לבטל השתתפות" ושוב לאישור. פחות משבוע לפני הגיג יש במקומו כפתור וואטסאפ לחנות.</li></ol>'],
    ['links', 'קישורים', '<ol><li>קבצים ודפים לכל המנחים. "להציג" מסנן לפי קטגוריה.</li>' +
      '<li>קישור חדש: כותרת, כתובת שמתחילה ב-https, הערה וקטגוריה ואז "להוסיף".</li></ol>']
  ];
  var helpEl = null, helpFrom = null;
  function qBtn(id, what) { return '<button type="button" class="gd-q" data-a="help" data-id="' + esc(id) + '" aria-label="עזרה' + (what ? ' על ' + esc(what) : '') + '">?</button>'; }
  function helpPart(id) { return HELP.filter(function (x) { return x[0] === id; })[0]; }
  /** list: [[id, title, html]] (html is ours, never from the server) · at: the part to show first · page: the name of the guide's pages on freak-pos */
  function help(list, at, page) {
    if (!helpEl) {
      helpEl = document.createElement('div');
      helpEl.className = 'gd gd-help'; helpEl.hidden = true;
      helpEl.setAttribute('role', 'dialog'); helpEl.setAttribute('aria-modal', 'true'); helpEl.setAttribute('aria-label', 'עזרה');
      helpEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-h]') : null;
        if (!b) return;
        if (b.getAttribute('data-h') === 'x') { helpClose(); return; }
        var s = helpEl.querySelector('#gd-help-' + b.getAttribute('data-id'));
        if (s) s.scrollIntoView({ block: 'start' });
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && helpEl && !helpEl.hidden) helpClose(); });
      document.body.appendChild(helpEl);
    }
    if (helpEl.hidden) helpFrom = document.activeElement;
    helpEl.innerHTML = '<div class="gd-help-top"><b>עזרה</b><button type="button" class="gd-b2" data-h="x">סגור</button></div><div class="gd-help-in">' +
      '<nav class="gd-row" aria-label="חלקים">' + list.map(function (x) { return '<button type="button" class="gd-b2" data-h="go" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</nav>' +
      list.map(function (x) { return '<section class="gd-card" id="gd-help-' + x[0] + '"><h4>' + x[1] + '</h4>' + x[2] + '</section>'; }).join('') +
      '<p class="gd-foot"><a target="_blank" rel="noopener" href="' + GUIDES_AT + page + '-quickstart.html">התחלה מהירה</a> · <a target="_blank" rel="noopener" href="' + GUIDES_AT + page + '-guide.html">המדריך המלא</a></p></div>';
    helpEl.hidden = false; helpEl.scrollTop = 0;
    if (english()) { helpEl.dir = 'ltr'; helpEl.lang = 'en'; EN.apply(helpEl); } else { helpEl.removeAttribute('dir'); helpEl.removeAttribute('lang'); helpEl.setAttribute('aria-label', 'עזרה'); }
    var s = helpEl.querySelector('#gd-help-' + at);
    if (s && list[0][0] !== at) s.scrollIntoView({ block: 'start' });
    helpEl.querySelector('[data-h="x"]').focus({ preventScroll: true });
  }
  function helpClose() { if (!helpEl || helpEl.hidden) return; helpEl.hidden = true; if (helpFrom && helpFrom.focus && document.contains(helpFrom)) helpFrom.focus({ preventScroll: true }); helpFrom = null; }
  function opt(v, t, cur) { return '<option value="' + esc(v) + '"' + (str(v) === str(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; }
  function sub(g) { return [LETTERS[g.day] ? 'יום ' + LETTERS[g.day] : g.day, g.hour, g.loc].filter(Boolean).join(' · '); }

  function homeHtml() {
    var b = S.boot, h = '', tabs = [['groups', 'קבוצות']];
    var top = '<div class="gd-top"><h3>חוגים</h3>' + (S.mode || !MGR || S.bootState === 'error' ? langBtn() : '') + qBtn(S.tab, (helpPart(S.tab) || [])[1]) + '</div>';
    if (!b) return top + (S.bootState === 'error' ? failed(S.bootErr, S.bootCode === 'NOT_GUIDE' ? '' : S.mode ? 'boot' : 'start') : loader('טוען את הקבוצות…'));
    var open = S.gigsN == null ? +b.gigsOpen : S.gigsN;
    if (b.me.guide) tabs.push(['hours', 'שעות'], ['gigs', 'גיגים' + (open ? ' <i>' + open + '</i>' : '')]);
    tabs.push(['links', 'קישורים']);
    if (MGR && b.me.all) h += '<button type="button" class="gd-back" data-a="toAll">→ לכל החוגים</button>';
    h += top + '<div class="gd-tabs" role="tablist">' + tabs.map(function (t) {
      return '<button type="button" role="tab" aria-selected="' + (S.tab === t[0]) + '" data-a="tab" data-id="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    return h + (S.tab === 'hours' ? hoursHtml() : S.tab === 'gigs' ? gigsHtml() : S.tab === 'links' ? linksHtml() : groupsHtml());
  }
  function card(g) {
    var b = S.boot, needTag = g.needSub ? ' <i class="gd-tag bad">מחפשים מחליף' + (g.needSubDay ? ' · ' + esc(g.needSubDay) : '') + '</i>' : '';
    var inner = '<b>' + esc(g.name) + (g.cover ? ' <i class="gd-tag">החלפה</i>' : '') + needTag + '</b><span>' + esc(sub(g) + (!g.mine && g.dm ? ' · ' + g.dm : '')) + '</span>';
    var open = '<button type="button" class="gd-grp" data-a="group" data-id="' + esc(g.gid) + '">' + inner + '</button>';
    if (g.mine || g.cover || !b.me.guide) return open;
    if (b.me.all && !MGR) inner = open;
    return '<div class="gd-grp gd-other"><div>' + inner + '</div>' + (S.coverPick && S.coverPick.gid === g.gid ? '<div class="gd-row">' + S.coverPick.days.map(function (x) { return '<button type="button" class="gd-b2 gd-yes" data-a="coverDay" data-id="' + esc(g.gid + '|' + x.date) + '"' + off() + '>המפגש של ' + esc(x.say) + '</button>'; }).join('') + '</div>' : two('cover', g.gid, 'להחליף', 'לאשר החלפה', 'gd-b2 gd-yes')) + '</div>';
  }
  function cards(title, list) { return sec(title, list.map(card).join('')); }
  function groupsHtml() {
    var b = S.boot, own = b.groups.filter(function (g) { return g.mine || g.cover; }), rest = b.groups.filter(function (g) { return !g.mine && !g.cover; }), h = '', main, notes = '';
    var today = own.filter(function (g) { return g.day === b.day; }), other = own.filter(function (g) { return g.day !== b.day; });
    var need = b.me.guide ? rest.filter(function (g) { return g.needSub; }) : [], foldRest = need.length ? rest.filter(function (g) { return !g.needSub; }) : rest;
    var duty = S.alerts.filter(function (a) { return a.report; });
    if (duty.length) notes += '<div class="gd-card gd-duty" role="alert"><b class="gd-h">⏰ ' + (duty.length === 1 ? 'חסר דיווח של מפגש אחד' : 'חסרים דיווחים של ' + duty.length + ' מפגשים') + '</b><p>בלי דיווח לא נרשמות שעות. ההתראה יורדת אחרי שמדווחים.</p>' +
      duty.map(function (a) { return '<div class="gd-dr"><span><b>' + esc(a.report.group) + '</b> ' + esc(a.report.date) + (a.report.due ? '<br><span class="gd-dim">ההשלמה נקבעה ל-' + esc(a.report.due) + '</span>' : '') + '</span><button type="button" class="gd-b2" data-a="report" data-id="' + esc(a.report.gid + '.' + a.report.week) + '">לדווח</button></div>'; }).join('') + '</div>';
    var open = S.alerts.filter(function (a) { return a.makeup; });
    if (open.length) notes += '<div class="gd-card gd-duty"><b class="gd-h">📅 חסר תאריך להשלמה</b><p>המפגשים האלה בוטלו עם פיצוי בשעות. מתי ההשלמה?</p>' +
      open.map(function (a) { return '<div class="gd-dr"><span><b>' + esc(a.makeup.group) + '</b> ' + esc(a.makeup.date) + '</span><button type="button" class="gd-b2" data-a="report" data-id="' + esc(a.makeup.gid + '.' + a.makeup.week) + '">לכתוב תאריך</button></div>'; }).join('') + '</div>';
    main = cards('היום', today) + cards(today.length ? 'שאר הקבוצות שלי' : 'הקבוצות שלי', other) + (need.length ? cards('מחפשים מחליף', need) : '');
    if (b.me.guide && !own.length) main += '<div class="gd-card"><p>אין קבוצות רשומות על שמך.</p></div>';
    if (b.me.all && !MGR) main += cards(own.length ? 'כל שאר הקבוצות' : 'כל הקבוצות', foldRest);
    S.alerts.forEach(function (a) {
      if (!a.report && !a.makeup) notes += '<div class="gd-card gd-note"><b>' + esc(a.icon) + ' ' + esc(a.title) + '</b><p>' + esc(a.sub).replace(/\d{1,2}:\d{2}\s?[-–]\s?\d{1,2}:\d{2}/g, '<span class="hrs">$&</span>') + '</p><button type="button" class="gd-b2" data-a="ack" data-id="' + esc(a.key) + '"' + off() + '>ראיתי</button></div>';
    });
    if (b.upcoming.length) notes += '<div class="gd-card gd-note"><b>גיג בשבוע הקרוב</b>' + b.upcoming.map(function (x) { return '<p>' + esc(x).replace(/\([^()]*\)/g, function (m) { return m.replace(/ /g, '\u00a0'); }) + '</p>'; }).join('') + '</div>';     // the date and the hour stay in one line
    if (b.missing.length) notes += '<div class="gd-card gd-note"><b>חסרים לנו פרטים שלך</b><p>כדי שנוכל לעדכן אותך על גיגים.</p>' +
      (b.missing.indexOf('טלפון') >= 0 ? '<label>טלפון<input type="tel" data-f="cPhone" autocomplete="tel" dir="ltr"></label>' : '') +
      (b.missing.indexOf('מייל') >= 0 ? '<label>מייל<input type="email" data-f="cMail" autocomplete="email" dir="ltr"></label>' : '') +
      '<button type="button" class="gd-b2" data-a="contact"' + off() + '>לשמור</button></div>';
    h += '<div class="gd-cols gd-day">' + (notes ? '<section class="gd-side"><h4>עדכונים</h4>' + notes + '</section>' : '') + '<div class="gd-main">' + main + '</div></div>';
    if (b.me.guide && (!b.me.all || MGR) && foldRest.length) h += '<button type="button" class="gd-fold" data-a="all" aria-expanded="' + S.all + '">החלפה של מנחה אחר</button>' +
      (S.all ? '<p class="gd-dim">ההחלפה נרשמת על שמכם ופתוחה עד שמדווחים על המפגש.</p><div class="gd-list">' + foldRest.map(card).join('') + '</div>' : '');
    return h;
  }

  function needSubHtml(g) {
    var n = g.mine && g.needSub;
    if (!n || !n.date) return '';
    var day = dm(n.date);
    if (n.on) return '<p class="gd-tagline">מחפשים מחליף למפגש של ' + esc(day) + '. מנהל החוגים והמנחים רואים את זה.</p>' +
      '<div class="gd-row">' + two('needSubOff', g.gid + '|' + n.date, 'לבטל בקשה למחליף', 'לבטל? הבקשה תרד', 'gd-b2') + '</div>';
    return '<div class="gd-row">' + two('needSub', g.gid + '|' + n.date, 'לבקש מחליף', 'לבקש מחליף ל-' + esc(day) + '?', 'gd-b2 gd-yes') + '</div>';
  }
  function groupHtml() {
    var h = '<div class="gd-tabrow"><button type="button" class="gd-back" data-a="back">→ חזרה ל' + (managing() ? 'קבוצה' : 'קבוצות') + '</button>' + (managing() ? '' : langBtn()) + qBtn('group', 'הדיווח') + '</div>';
    if (S.gState === 'loading') return h + loader('טוען את הקבוצה…');
    if (S.gState === 'error') return h + failed(S.gErr, 'groupAgain');
    var g = S.g, d = S.d, w = g.week;
    if (mine().some(function (x) { return closedReport(x) && x.body.gid === g.gid && x.body.month === g.month; })) {
      return h + '<p class="gd-dim">' + CLOSED_REPORT + '</p>';
    }
    h += '<div class="gd-card gd-head"><div><b class="gd-h">' + esc(g.name) + '</b><p class="gd-dim">' + esc(sub(g)) + '</p>' +
      '<p>מפגש ' + w + (g.dates[w - 1] ? ' · ' + esc(g.dates[w - 1]) : '') + ' · ' + (mine().some(function (x) { return actionable(x) && x.body.gid === g.gid && x.body.month === g.month && x.body.week === w; }) ? 'הדיווח עוד לא נשמר' : g.statuses[w - 1] ? 'דווח: ' + esc(g.statuses[w - 1]) : 'עוד לא דווח') + '</p>' +
      (g.cover ? '<p class="gd-tagline">החלפה. השעות יירשמו על שמך.</p>' + (g.coverDay && !g.statuses[w - 1] ? '<div class="gd-row">' + two('coverOff', g.gid, 'לבטל את ההחלפה', 'לבטל? המפגש חוזר למנחה הקבוע', 'gd-b2') + '</div>' : '') : '') +
      needSubHtml(g) + '</div>' +
      (g.code ? '<div class="gd-code"><span>קוד Companion להיום</span><b dir="ltr">' + esc(g.code) + '</b>' + (g.codeNote ? '<span>' + esc(g.codeNote) + '</span>' : '') + '</div>' : '') + '</div>';
    if (S.stale) h += '<div class="gd-stuck" role="alert"><b>הסימונים של ' + esc(g.dates[w - 1] || 'מפגש ' + w) + ' עוד לא נשמרו</b><span>' +
      (S.newDate ? 'מאז היה מפגש חדש, ' + esc(S.newDate) + '. קודם מחליטים מה עושים עם הסימונים האלה.' : 'קודם מחליטים מה עושים איתם.') + '</span><div class="gd-row">' +
      '<button type="button" class="gd-b2" data-a="save">לשמור ל-' + esc(g.dates[w - 1] || 'מפגש ' + w) + '</button>' + two('staleDrop', '', 'לוותר על הסימונים', 'למחוק? עוד לחיצה') + '</div></div>';
    if (table() && !g.late) return h + '<div class="gd-card gd-note"><b>המפגש הזה עוד לא היה</b><p>מדווחים עליו אחרי שהוא מתקיים.</p></div>' + (g.grid ? gridHtml() : '');
    if (table()) return h + '<div class="gd-card gd-note"><b>' + esc(g.monthName) + ' עוד לא נסגר</b><p>' + (g.grid ? 'משלימים בטבלה את המפגשים של ' + esc(g.monthName) + ' שעוד לא דווחו.' : 'את המפגשים של ' + esc(g.monthName) + ' משלים המנחה של הקבוצה או מנהל החוגים.') +
      ' מפגש של ' + esc(g.realMonth) + ' מדווחים אחרי ש' + esc(g.monthName) + ' נסגר. מנהל סוגר אותו אחרי שכל הקבוצות דיווחו.</p></div>' + (g.guests && (g.act || g.guests.length) ? '<div class="gd-card">' + guestHtml(w) + '</div>' : '') + (g.grid && gridWeeks().length ? gridHtml() : '');
    var here = g.players.filter(function (p) { return tick(p, w); }).length;
    h += todayHtml(w) + '<div class="gd-card"><div class="gd-hd"><b class="gd-h">מי הגיע</b><span>' + here + ' מתוך ' + g.players.length + '</span></div>';
    if (!g.players.length) h += '<p>אין שחקנים בקבוצה.</p>';
    g.players.forEach(function (p) {
      var on = !!tick(p, w), n = str(d.notes[p.pid]), id = esc(p.pid);
      h += '<div class="gd-pl"><div class="gd-pr"><button type="button" class="gd-t" role="checkbox" aria-checked="' + on + '" data-a="tick" data-id="' + id + '"' + (g.act && !S.stale ? '' : ' disabled') + '><i aria-hidden="true">' + (on ? '✓' : '') + '</i><span><bdi translate="no">' + esc(p.name) + '</bdi>' +
        p.flags.map(function (f) { return ' <em>' + esc(f) + '</em>'; }).join('') + (p.trial ? ' <em class="new">ניסיון</em>' : '') + '</span></button>' +
        (g.act && !S.stale ? '<button type="button" class="gd-n' + (n.trim() ? ' on' : '') + '" data-a="note" data-id="' + id + '" aria-expanded="' + !!S.notes[p.pid] + '">הערה</button>' : '') + '</div>';
      if (S.notes[p.pid] && !S.stale) h += '<div class="gd-nb"><textarea data-f="n_' + id + '" maxlength="600" rows="2" aria-label="הערה על ' + esc(p.name) + '" placeholder="ההערה מגיעה למנהל החוגים">' + esc(n) + '</textarea>' +
        (g.gone ? two('gone', p.pid, 'עזב את הקבוצה', 'להוציא מהקבוצה? עוד לחיצה', 'gd-b3') : '') + '</div>';
      h += '</div>';
    });
    if (g.guests) h += guestHtml(w);
    if (g.act && !S.stale) {
      h += '<div class="gd-two gd-when"><label>מה היה<select data-f="status">' + (statusNow() ? '' : opt('', 'לבחור', '')) + STATUSES.map(function (s) { return opt(s, s, statusNow()); }).join('') + '</select></label>' +
        '<label>משך<select data-f="hours">' + lengths(d.hours || recorded() || g.len).map(function (n) { return opt(n, n === 0.5 ? 'חצי שעה' : n === 1 ? 'שעה' : n === 2 ? 'שעתיים' : n + ' שעות', d.hours || recorded() || g.len); }).join('') + '</select></label></div>';
      if (statusNow() && statusNow() !== STATUSES[0]) h += '<p class="gd-dim">' + (here ? 'סומנו נוכחים במפגש שלא התקיים. לבדוק מה נכון לפני ששומרים.' : statusNow() === STATUSES[2] && g.makeups ? 'המפגש לא התקיים ואין לו השלמה. לא נרשמות שעות.' : 'בלי נוכחות לא נרשמות שעות. אם תהיה השלמה, מדווחים עליה אחרי שהיא מתקיימת.') + '</p>';
      if (statusNow() === STATUSES[1] && g.makeups) h += (due(w) && due(w) < today() && !d.makeup ? '<p class="gd-late">ההשלמה נקבעה ל-' + dm(due(w)) + ' ואין עליה דיווח. אם היא התקיימה, בוחרים "התקיים". אם היא נדחתה, כותבים תאריך חדש.</p>' : '') +
        '<label class="gd-one">מתי ההשלמה?<input type="date" data-f="makeup" min="' + esc(g.month) + '-01" value="' + esc(d.makeup || due(w)) + '"></label>' + bothSay(d.makeup || due(w), w) +
        (d.makeup || due(w) ? '' : '<p class="gd-dim">עוד אין תאריך? אפשר לשמור ולכתוב אותו אחר כך. תישאר התראה עד שיהיה תאריך.</p>') + '<button type="button" class="gd-b2" data-a="noMakeup">לא תהיה השלמה</button>';
      if (canMove()) h += '<label class="gd-one">התקיים ביום אחר? באיזה תאריך<input type="date" data-f="held" min="' + esc(g.month) + '-01" max="' + today() + '" value="' + esc(d.held) + '"></label>' + bothSay(d.held, w) + '<p class="gd-dim">ריק = ביום הרגיל, ' + esc(g.dates[w - 1]) + '. השעות נרשמות ביום שבו המפגש התקיים.</p>';
      if (!g.mine && !g.cover && guideNames().length) h += '<label class="gd-one">מי העביר<select data-f="by">' + opt('', 'לפי מה שרשום', d.by) +
        guideNames().map(function (n) { return opt(n, n, d.by); }).join('') + '</select></label>';
      h += '<button type="button" class="gd-b1" data-a="save">סיימתי, לשמור</button>' + (dirtySession() ? '<p class="gd-dim">הסימונים עוד לא נשמרו.</p>' : '');
    }
    h += '</div>';
    if (g.grid && !S.stale && gridWeeks().length) h += '<button type="button" class="gd-fold" data-a="grid" aria-expanded="' + S.grid + '">תיקון מפגשים אחרים בחודש</button>' + (S.grid ? gridHtml() : '');
    return h;
  }
  /** Who came and is not on the list: what was passed on and still waits for the groups manager, and the form. A name is never kept on the phone. */
  function guestHtml(w) {
    var g = S.g, f = S.guest, h = '<div class="gd-gu">';
    if (g.guests.length) h += '<p class="gd-good">עבר למנהל החוגים ומחכה לטיפול:</p>' + g.guests.map(function (x) { return '<p><bdi translate="no">' + esc(x.name) + '</bdi> · ' + esc(x.days) + '</p>'; }).join('');
    if (g.act && !S.stale && !f) h += '<button type="button" class="gd-b2" data-a="guestOpen">הגיע מישהו שלא ברשימה</button>';
    if (g.act && !S.stale && f) h += '<b>הגיע מישהו שלא ברשימה</b><label>שם<input type="text" data-f="gu_name" maxlength="80" autocomplete="off" value="' + esc(f.name) + '"></label>' +
      f.dates.map(function (x, i) { return '<label>' + (i ? 'הגיע גם בתאריך' : 'באיזה תאריך הגיע') + '<input type="date" data-f="gu_d' + i + '" max="' + today() + '" value="' + esc(x) + '"></label>'; }).join('') +
      '<button type="button" class="gd-b2" data-a="guestDay">עוד תאריך</button>' +
      '<label>הערה, לא חובה<textarea data-f="gu_note" maxlength="600" rows="2" placeholder="למשל טלפון או שם של הורה">' + esc(f.note) + '</textarea></label>' +
      '<p class="gd-dim">הפרטים עוברים למנהל החוגים. זה לא מסמן נוכחות ולא מחייב אף אחד.</p>' +
      '<div class="gd-row"><button type="button" class="gd-b2 gd-go" data-a="guestSend"' + off() + '>' + (S.busy === 'guest' ? 'שולח…' : 'להעביר למנהל החוגים') + '</button><button type="button" class="gd-b2" data-a="guestClose"' + off() + '>לסגור</button></div>';
    return h + '</div>';
  }
  function guestTyped() { return !!S.guest && !!(S.guest.name.trim() || S.guest.note.trim()); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function guideNames() { return managing() ? MGR.guides() : S.boot ? S.boot.guides : []; }
  function lengths(cur) {             // half an hour to five; a length of the group's own (1.75) is added
    var l = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    return (l.indexOf(cur) < 0 ? l.concat([cur]) : l).sort(function (a, b) { return a - b; });
  }
  function gridWeeks() {              // the other sessions of the month (all of them when the month ended); a week in which this group does not meet is not offered
    var g = S.g, any = g.dates.some(Boolean);
    return g.dates.map(function (x, i) { return i + 1; }).filter(function (w) {   // as many weeks as the month has: the groups' script sends a date for each
      return (w !== g.week || table()) && (!any || g.dates[w - 1]); });
  }
  function gridStatus(w) { return has(S.d.gst, w) ? S.d.gst[w] : S.g.statuses[w - 1] || ''; }
  function gridHtml() {
    var g = S.g, ws = gridWeeks();
    var h = '<div><div class="gd-card gd-mon"><div class="gd-gw"><table class="gd-grid"><thead><tr><th scope="col">' + esc(g.monthName) + '</th>' + ws.map(function (w) { return '<th scope="col">' + esc(g.dates[w - 1] || w) + '</th>'; }).join('') + '</tr></thead><tbody>';
    g.players.forEach(function (p) {
      h += '<tr><th scope="row" translate="no">' + esc(p.name) + '</th>' + ws.map(function (w) {
        var on = !!tick(p, w);
        return '<td><button type="button" role="checkbox" aria-checked="' + on + '" aria-label="' + esc(p.name + ' ' + (g.dates[w - 1] || w)) + '"' + (ahead(w) ? ' disabled' : '') + ' data-a="cell" data-id="' + esc(p.pid + '|' + w) + '">' + (on ? '✓' : '') + '</button></td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div><div>' + ws.map(function (w) {
      var cur = gridStatus(w);
      return '<div class="gd-gr"><label class="gd-gs"><span>' + esc(g.dates[w - 1] || 'מפגש ' + w) + '</span><select data-f="gst_' + w + '">' + opt('', 'לא דווח', cur) + STATUSES.filter(function (s) { return !ahead(w) || s !== STATUSES[0] || s === cur; }).map(function (s) { return opt(s, s, cur); }).join('') + '</select></label>' +
        (cur === STATUSES[1] && g.makeups ? '<label class="gd-gs"><span>מתי ההשלמה?</span><input type="date" data-f="gmk_' + w + '" min="' + esc(g.month) + '-01" value="' + esc(S.d.gmk[w] || due(w)) + '" aria-label="מתי ההשלמה של ' + esc(g.dates[w - 1] || 'מפגש ' + w) + '"></label>' + bothSay(S.d.gmk[w] || due(w), w) : '') +
        (g.act && !ahead(w) && g.statuses[w - 1] ? '<button type="button" class="gd-b2" data-a="makeup" data-id="' + w + '">' + (g.statuses[w - 1] !== STATUSES[0] ? 'הייתה השלמה ל-' : 'לתקן את משך המפגש של ') + esc(g.dates[w - 1]) + '</button>' : '') + '</div>';
    }).join('');
    return h + '<button type="button" class="gd-b1" data-a="saveGrid">לשמור את התיקונים</button></div></div></div>';
  }

  function hoursHtml() {
    var r = S.hours, h = '';
    if (!r) return S.err.hours ? failed(S.err.hours, 'part') : loader();
    h += '<div class="gd-card"><b class="gd-h">שעון לאירוע, יום פעילות או וואן-שוט</b>';
    if (r.open) h += '<p>משמרת פתוחה מ-' + esc(r.open.start) + ' · ' + esc(r.open.type) + (r.open.desc ? ' · ' + esc(r.open.desc) : '') + '</p><button type="button" class="gd-b1" data-a="clockOut"' + off() + '>יציאה</button>';
    else h += '<div class="gd-two"><label>סוג<select data-f="ckType">' + CLOCK_TYPES.map(function (t) { return opt(t, t, ''); }).join('') + '</select></label><label>תיאור קצר<input type="text" data-f="ckDesc" maxlength="120"></label></div>' +
      '<button type="button" class="gd-b1" data-a="clockIn"' + off() + '>כניסה</button><p class="gd-dim">השעון עובד רק עם קליטה. שעות של קבוצה נרשמות לבד עם הדיווח.</p>';
    h += '</div><div class="gd-card"><div class="gd-hd"><b class="gd-h">' + esc(r.monthName) + '</b><span>' + esc(r.total) + ' שעות</span></div>';
    if (!r.rows.length) h += '<p>אין רישומים עדיין.</p>';
    r.rows.forEach(function (x) { h += '<div class="gd-hr"><div><b>' + esc(x.line1) + '</b><span>' + esc(x.line2) + '</span></div><b>' + esc(x.hoursStr) + '</b></div>'; });
    return h + '</div>';
  }

  function gigsHtml() {
    var r = S.gigs;
    if (!r) return S.err.gigs ? failed(S.err.gigs, 'part') : loader();
    var my = r.list.filter(function (g) { return g.mine; }), open = r.list.filter(function (g) { return !g.mine; }), m = r.skills.mine, h;
    h = '<div class="gd-cols"><div class="gd-main">' + sec('הגיגים שלי', my.map(gig).join('')) +
      sec('גיגים פתוחים', open.map(gig).join('') || '<div class="gd-card"><p>אין כרגע גיגים פתוחים.</p></div>') + '</div><section class="gd-side"><h4>הכישורים שלי לגיגים</h4><div class="gd-card">';
    h += '<div class="gd-hd">' + (S.edit ? '<span>מסמנים ושומרים.</span>' : '<b>' + (m.length ? esc(m.join(' · ')) : 'עוד לא סומנו כישורים.') + '</b>') + '<button type="button" class="gd-b2" data-a="skEdit">' + (S.edit ? 'לסגור' : 'לערוך') + '</button></div>';
    if (S.edit) h += r.skills.all.map(function (s, i) { var c = s.indexOf(': '); return '<label class="gd-ck' + (c > 0 ? ' sub' : '') + '"><input type="checkbox" data-sk="' + i + '"' + (m.indexOf(s) >= 0 ? ' checked' : '') + '>' + esc(c > 0 ? s.slice(c + 2) : s) + '</label>'; }).join('') +
      '<button type="button" class="gd-b1" data-a="skSave"' + off() + '>לשמור כישורים</button>';
    return h + '</div></section></div>';
  }
  function gig(g) {
    var urgent = g.prio === 'דחוף' && !g.mine;
    var h = '<div class="gd-card' + (urgent ? ' gd-urgent' : '') + '"><b class="gd-h">' + esc(g.type) + (g.name ? ' · <span translate="no">' + esc(g.name) + '</span>' : '') + '</b>' + (urgent ? ' <i class="gd-tag bad">דחוף</i>' : '') +
      '<p>' + esc((g.dateStr || 'בלי תאריך קבוע') + (g.from ? ' · ' + g.from + (g.to ? '-' + g.to : '') : '')) + '</p>';
    if (g.loc) h += '<p class="gd-a"><a target="_blank" rel="noopener" href="https://maps.google.com/?q=' + encodeURIComponent(g.loc) + '">📍 ' + esc(g.loc) + '</a></p>';
    if (g.reqSk) h += '<p>כישורים נדרשים: ' + esc(g.reqSk) + '</p>';
    if (g.req) h += '<p class="gd-pre" translate="no">' + esc(g.req) + '</p>';
    (g.links || []).forEach(function (l) { if (url(l.url)) h += '<p class="gd-a"><a target="_blank" rel="noopener" translate="no" href="' + esc(l.url) + '">🔗 ' + esc(l.title) + '</a></p>'; });
    h += '<p class="gd-dim">מנחים: ' + g.dms.length + ' מתוך ' + (+g.slots) + (g.dms.length ? ' · ' + esc(g.dms.join(', ')) : '') + '</p>';
    if (g.bonus) h += '<p class="gd-good">בונוס ₪' + (+g.bonus) + '</p>';
    if (g.mine) h += g.canLeave ? two('gigLeave', g.id, 'לבטל השתתפות') :
      '<a class="gd-b1" target="_blank" rel="noopener" href="https://wa.me/' + str(S.gigs.wa).replace(/\D/g, '') + '?text=' + encodeURIComponent('היי, לגבי הגיג ' + g.type + (g.name ? ' ' + g.name : '') + (g.dateStr ? ' בתאריך ' + g.dateStr : '') + ': אפשר לדבר?') + '">נשאר פחות משבוע. לדבר עם החנות</a>';
    else if (g.ok) h += two('gigClaim', g.id, 'אני בפנים', g.req || g.reqSk ? 'קראתי את הדרישות, לאשר' : 'לאשר', 'gd-b1');
    else h += '<p>חסר לך כישור שנדרש לגיג הזה.</p>' + (g.interested ? '<p class="gd-good">סומן שמעניינת אותך הכשרה.</p>' : '<button type="button" class="gd-b2" data-a="gigInterest" data-id="' + esc(g.id) + '"' + off() + '>מעניינת אותי הכשרה</button>');
    return h + '</div>';
  }
  function linksHtml() {
    var r = S.links, used = [], h = '<div class="gd-cols"><div class="gd-main"><div class="gd-card">';
    if (!r) return S.err.links ? failed(S.err.links, 'part') : loader();
    r.list.forEach(function (l) { if (l.cat && used.indexOf(l.cat) < 0) used.push(l.cat); });
    if (used.length) h += '<label>להציג<select data-f="cat">' + opt('', 'הכל', S.cat) + used.map(function (c) { return opt(c, c, S.cat); }).join('') + '</select></label>';
    var list = r.list.filter(function (l) { return (!S.cat || l.cat === S.cat) && url(l.url); });
    if (!list.length) h += '<p>אין קישורים עדיין.</p>';
    list.forEach(function (l) { h += '<div class="gd-lk"><a target="_blank" rel="noopener" translate="no" href="' + esc(l.url) + '">🔗 ' + esc(l.title) + '</a>' + (l.cat || l.note ? '<span>' + esc(l.cat) + (l.note ? (l.cat ? ' · ' : '') + '<i translate="no">' + esc(l.note) + '</i>' : '') + '</span>' : '') + '</div>'; });
    h += '</div></div>';
    if (S.boot ? S.boot.me.guide || S.boot.me.act : managing() && MGR.may()) h += '<div class="gd-side"><div class="gd-card"><b class="gd-h">קישור חדש לכל המנחים</b><label>כותרת<input type="text" data-f="lkT" maxlength="120"></label><label>כתובת<input type="url" data-f="lkU" dir="ltr" placeholder="https://"></label>' +
      '<label>הערה<input type="text" data-f="lkN" maxlength="200"></label><label>קטגוריה<select data-f="lkC">' + opt('', 'בלי', '') + r.cats.map(function (c) { return opt(c, c, ''); }).join('') + '</select></label><button type="button" class="gd-b1" data-a="linkAdd"' + off() + '>להוסיף</button></div></div>';
    return h + '</div>';
  }

  /* ---------- presses ---------- */
  function val(f) { var x = el.querySelector('[data-f="' + f + '"]'); return x ? x.value.trim() : ''; }
  function player(pid) { return S.g.players.filter(function (p) { return p.pid === pid; })[0]; }
  /** A tick turned over, in the session's marks or the month's; back to what the server has = no mark. */
  function turn(bag, key, p, w) { if (far()) { refresh(); return; } var v = tick(p, w) ? 0 : 1; if (v === p.w[w - 1]) delete bag[key]; else bag[key] = v; dSave(); draw(); }
  var DO = {
    msgClose: function () { say(); draw(); },
    lang: function () { lang = english() ? '' : 'en'; try { localStorage.setItem(LANG_KEY, lang); } catch (e) {} draw(); },
    help: function (id) {
      if (managing() && MGR.helpList) { help(MGR.helpList(), id, 'groups-tab'); return; }
      var me = S.boot ? S.boot.me : {};
      help((english() ? EN.help : HELP).filter(function (x) { return me.guide || (x[0] !== 'hours' && x[0] !== 'gigs'); }), id, 'guides-tab');
    },
    tab: function (id) { S.tab = id; say(); if (id !== 'groups') { S[id] = null; loadPart(id); } draw(); },
    boot: function () { loadBoot(); },
    start: start,
    part: function () { loadPart(S.tab); draw(); },
    all: function () { S.all = !S.all; draw(); },
    group: function (id) { openGroup(id); },
    groupAgain: function () { openGroup(S.gid); },
    back: back,
    toAll: function () { S.mode = 'mgr'; say(); draw(); MGR.load(true); scrollUp(); },
    report: function (id) { var i = id.lastIndexOf('.'); openGroup(id.slice(0, i), false, +id.slice(i + 1)); },
    makeup: function (w) {
      if (dirtySession()) { say(false, 'קודם שומרים את המפגש שמסומן כאן, ואז מדווחים על ההשלמה.'); draw(); scrollUp(); return; }
      openGroup(S.g.gid, false, +w); S.madeUp = +w;
    },
    grid: function () { S.grid = !S.grid; draw(); },
    noMakeup: function () { S.d.status = STATUSES[2]; S.d.makeup = ''; dSave(); draw(); },
    guestOpen: function () { S.guest = { name: '', dates: [dayIso(S.g.week) || today()], note: '' }; draw(); var t = el.querySelector('[data-f="gu_name"]'); if (t) t.focus(); },
    guestDay: function () { S.guest.dates.push(''); draw(); var t = el.querySelector('[data-f="gu_d' + (S.guest.dates.length - 1) + '"]'); if (t) t.focus(); },
    guestClose: function () { S.guest = null; say(); draw(); },
    guestSend: function () {
      var f = S.guest, gid = S.gid, days = f.dates.filter(Boolean);
      if (!f.name.trim() || !days.length) { bad(f.name.trim() ? 'gu_d0' : 'gu_name', f.name.trim() ? 'חסר תאריך.' : 'חסר שם.'); return; }
      act('guest', { gid: gid, name: f.name.trim(), dates: days, note: f.note.trim() }, function (r) { if (r.ok && S.gid === gid) { S.guest = null; openGroup(gid, true); } });
    },
    note: function (id) { S.notes[id] = !S.notes[id]; draw(); var t = el.querySelector('[data-f="n_' + id + '"]'); if (t) t.focus(); },
    tick: function (id) { turn(S.d.t, id, player(id), S.g.week); },
    cell: function (id) {             // a child was there = the session was held; without a status it stays "not reported" and the month cannot close
      var k = id.split('|'), w = +k[1], p = player(k[0]);
      if (!tick(p, w) && !far() && !(has(S.d.gst, w) ? S.d.gst[w] : S.g.statuses[w - 1])) S.d.gst[w] = STATUSES[0], S.d.auto[w] = 1;
      turn(S.d.grid, id, p, w);
      // the last tick taken back: the status goes with it, if the tap set it
      if (S.g && S.d && S.d.auto[w] && !S.g.players.some(function (x) { return tick(x, w); })) { delete S.d.gst[w]; delete S.d.auto[w]; dSave(); draw(); }
    },
    staleDrop: function () { S.d = dNew(); dSave(); openGroup(S.gid); },
    save: saveSession,
    saveGrid: saveGrid,
    sendNow: function () { tries = 0; send(); draw(); },
    qAgain: function (id, force) {      // a new id: the refused one was closed with nothing written
      qSet(id, function (x) { x.rid = rid(); x.state = 'wait'; x.code = ''; x.text = ''; if (force === true) x.body.force = true; return x; });
      send(); draw();
    },
    qForce: function (id) { DO.qAgain(id, true); },
    qRead: function (id) { qSet(id, function (x) { if (x.owner === owner() && !actionable(x)) x.read = true; return x; }); draw(); },
    qDrop: function (id) { qSet(id, function () { return null; }); draw(); if (S.gid) openGroup(S.gid, true); },
    coverOff: function (id) { act('coverOff', { gid: id }, function (r) { if (r.ok) closeGroup(); }); },
    needSub: function (id) {
      var i = id.lastIndexOf('|'), gid = id.slice(0, i), date = id.slice(i + 1);
      act('needSub', { gid: gid, date: date }, function (r) { if (r.ok && S.gid === gid) openGroup(gid, true); }, 'בקשה למחליף');
    },
    needSubOff: function (id) {
      var i = id.lastIndexOf('|'), gid = id.slice(0, i), date = id.slice(i + 1);
      act('needSubOff', { gid: gid, date: date }, function (r) { if (r.ok && S.gid === gid) openGroup(gid, true); }, 'ביטול בקשה למחליף');
    },
    cover: function (id) {
      S.coverPick = null;
      var grp = S.boot && S.boot.groups.filter(function (g) { return g.gid === id; })[0];
      var body = grp && grp.needSubDate ? { gid: id, date: grp.needSubDate } : { gid: id, pick: 1 };
      act('cover', body, function (r) { if (r.ok) openGroup(id); else if (r.code === 'CHOOSE' && r.more && Array.isArray(r.more.days)) S.coverPick = { gid: id, days: r.more.days.filter(function (x) { return x && /^\d{4}-\d{2}-\d{2}$/.test(x.date); }) }; });
    },
    coverDay: function (id) { var i = id.lastIndexOf('|'), gid = id.slice(0, i); S.coverPick = null; act('cover', { gid: gid, date: id.slice(i + 1) }, function (r) { if (r.ok) openGroup(gid); }); },
    gone: function (id) { act('gone', { gid: S.g.gid, pid: id }, function (r) {
      if (!r.ok || !S.g) return;
      delete S.d.t[id]; delete S.d.notes[id]; delete S.notes[id];
      S.g.players = S.g.players.filter(function (p) { return p.pid !== id; });
      dSave(); draw();
    }); },
    ack: function (id) { act('alertAck', { key: id }, function (r) { if (r.ok) { S.alerts = S.alerts.filter(function (x) { return x.key !== id; }); say(); draw(); } }); },
    contact: function () { act('contact', { phone: val('cPhone'), mail: val('cMail') }, function (r) {
      if (r.ok) loadBoot(true);
      else if (r.code === 'REFUSED') { bad(/מייל/.test(words(r)) ? 'cMail' : 'cPhone', words(r)); return 'told'; }
    }); },
    clockIn: function () { act('clockIn', { type: val('ckType'), desc: val('ckDesc') }, function () { loadPart('hours'); }); },
    clockOut: function () { act('clockOut', {}, function () { loadPart('hours'); }); },
    gigClaim: function (id) { act('gigClaim', { id: id }, function () { loadPart('gigs'); }); },
    gigLeave: function (id) { act('gigLeave', { id: id }, function (r) { if (r.ok) say(true, 'ההשתתפות בוטלה ✓'); loadPart('gigs'); }); },
    gigInterest: function (id) { act('gigInterest', { id: id }, function () { loadPart('gigs'); }); },
    skEdit: function () { S.edit = !S.edit; S.forget = true; draw(); },
    skSave: function () {
      var out = [];
      el.querySelectorAll('[data-sk]').forEach(function (c) { if (c.checked) out.push(S.gigs.skills.all[+c.getAttribute('data-sk')]); });
      act('skills', { list: out }, function (r) { if (r.ok) { S.edit = false; loadPart('gigs'); } });
    },
    linkAdd: function () {
      if (!val('lkT')) { bad('lkT', 'חסרה כותרת.'); return; }
      if (!val('lkU')) { bad('lkU', 'חסרה כתובת.'); return; }
      act('linkAdd', { title: val('lkT'), url: val('lkU'), note: val('lkN'), cat: val('lkC') }, function (r) {
        if (r.ok) loadPart('links');
        else if (r.code === 'REFUSED') { bad('lkU', words(r)); return 'told'; }
      });
    }
  };
  function onClick(e) {
    var b = e.target.closest ? e.target.closest('[data-a]') : null;
    if (!b || !el.contains(b) || b.disabled || (Date.now() < deafTill && deafTill - Date.now() < 400)) return;
    var a = b.getAttribute('data-a'), id = b.getAttribute('data-id') || '', key = a + '|' + id;
    if (b.getAttribute('data-two') && armed !== key) {
      armed = key; draw();
      setTimeout(function () { if (armed === key) { armed = null; draw(); } }, 4000);
      return;
    }
    armed = null;
    if (managing() && has(MGR.DO, a)) MGR.DO[a](id, b);
    else if (has(DO, a)) DO[a](id);
  }
  function onInput(e) {
    var f = e.target.getAttribute && e.target.getAttribute('data-f'), v = e.target.value;
    if (f && S.bad && S.bad.f === f) {                       // it is being put right
      S.bad = null; e.target.removeAttribute('aria-invalid');
      var t = e.target.nextElementSibling; if (t && t.className === 'gd-ferr') t.remove();
    }
    if (f === 'cat') { S.cat = v; draw(); return; }
    if (managing() && f && f.indexOf('m:') === 0) { MGR.input(f, e.target); return; }
    if (!f || !S.g || !S.d) return;
    if (f.indexOf('gu_') === 0) { if (S.guest) { if (f === 'gu_name') S.guest.name = v; else if (f === 'gu_note') S.guest.note = v; else S.guest.dates[+f.slice(4)] = v; } return; }
    if (f === 'status') {
      S.d.status = v;
      if (!canMove()) S.d.held = '';
      else if (!S.d.held && due(S.g.week) && due(S.g.week) <= today()) S.d.held = due(S.g.week);     // the day that was set for the make-up; it can be changed
      if (statusNow() !== STATUSES[1]) S.d.makeup = '';
      dSave(); draw(); return;
    }
    else if (f === 'makeup') S.d.makeup = v === due(S.g.week) ? '' : v;
    else if (f.indexOf('gmk_') === 0) S.d.gmk[f.slice(4)] = v;
    else if (f === 'held') S.d.held = v;
    else if (f === 'hours') S.d.hours = +v === recorded() ? 0 : +v;
    else if (f === 'by') S.d.by = v;
    else if (f.indexOf('gst_') === 0) { S.d.gst[f.slice(4)] = v; delete S.d.auto[f.slice(4)]; dSave(); draw(); return; }
    else if (f.indexOf('n_') === 0) S.d.notes[f.slice(2)] = v;
    var under = e.target.closest('label') && e.target.closest('label').nextElementSibling;
    if (under && under.hasAttribute('data-both')) under.hidden = !both(v, +under.getAttribute('data-both'));
    dSave();
  }
  function onPop() {
    if (!el) return;
    if (ownPop) { ownPop--; return; }
    if (S.gid) closeGroup(); else if (managing()) MGR.pop();
  }
  function onDown(e) { down = e.target.closest && e.target.closest('button, a') ? Date.now() : 0; }
  function onUp() { down = 0; }
  function onKey(e) { if (managing()) MGR.key(e); }
  function wake() { if (el && !document.hidden) { tries = 0; if (managing()) MGR.wake(); refresh(); send(); } }
  /**
   * The first opening: the marks in the pass say which screen. The server decides again at every request. Two servers answer one after the other, so what
   * the managers' screen kept from the last time (no child in it, and nothing to press that acts) is drawn before the first of them.
   */
  function wanted() { var w = S.want; S.want = null; if (w) (managing() ? MGR : DO).report(w); }   // a report that was asked for before the screen was known
  function start() {
    var my = gen;
    if (!MGR) { loadBoot(!!S.boot); return; }
    if (MGR.kept()) { S.mode = 'mgr'; draw(); } else { S.bootState = 'loading'; draw(); }
    getPass().then(function (p) {
      var m = marks(p);
      if (my !== gen) return;
      if (m.indexOf('manager') >= 0 || m.indexOf('owner') >= 0) { S.mode = 'mgr'; MGR.start(m.indexOf('dm') >= 0); wanted(); return; }
      if (managing()) MGR.reset(true);                                // the mark was taken away since: what was kept goes too
      S.mode = 'dm'; loadBoot(!!S.boot); wanted();
    }, function (e) {
      if (my !== gen) return;
      if (managing() && e.code === 'NET') { MGR.failed(words(e)); return; }
      if (managing()) MGR.reset(true);
      S.mode = ''; S.bootState = 'error'; S.bootErr = words(e); S.bootCode = e.code; draw();
    });
  }

  /* ---------- the door for the app ---------- */
  root.FreakGuides = {
    version: '1.1',
    mount: function (element, o) {
      if (el) this.reset();
      el = element; host = o || {};
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      root.addEventListener('online', wake);
      root.addEventListener('popstate', onPop);
      el.addEventListener('keydown', onKey);
      el.addEventListener('pointerdown', onDown);
      ['pointerup', 'pointercancel'].forEach(function (n) { root.addEventListener(n, onUp); });
      document.addEventListener('visibilitychange', wake);
      tellHost();
      send();
    },
    prepare: function () { if (el) getPass().catch(function () {}); },
    // The same placement app link as the groups screen. Give tasks only the address.
    collectionLink: function () {
      if (!el) return Promise.resolve('');
      return call('mHome', {}, 45000, 0).then(function (r) { return r.ok ? url(r.app) : ''; });
    },
    open: function () {
      if (!el) return;
      if (MGR && (!S.mode || (managing() && !MGR.started()))) start();
      else if (managing()) { draw(); if (S.gid) refresh(); else MGR.load(true); }
      else if (!S.gid) { loadBoot(!!S.boot); if (S.tab !== 'groups') loadPart(S.tab); }
      else { draw(); refresh(); }
      send();
    },
    reset: function () {
      gen++; clearTimeout(timer); sending = false; helpClose(); pass = null; passing = null; armed = null; tries = 0; unsure = {}; ownPop = 0; S = fresh();
      if (MGR) MGR.reset(!!el);
      if (el) {
        el.removeEventListener('keydown', onKey); el.removeEventListener('pointerdown', onDown); clearTimeout(owed); down = 0;
        ['pointerup', 'pointercancel'].forEach(function (n) { root.removeEventListener(n, onUp); });
        el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); el.innerHTML = '';
        root.removeEventListener('online', wake); root.removeEventListener('popstate', onPop); document.removeEventListener('visibilitychange', wake);
      }
      el = null; host = {};
    },
    /** The sessions with no report as they are now: [{gid, week, group, date}], the earliest first; null = not known, or read more than two minutes ago: then the server's alert decides. */
    duty: function () { return S.duty && Math.abs(Date.now() - S.dutyAt) < DUTY_MS ? S.duty : null; },
    /** Straight to the report of one session (the app's alert, a tap on the phone's alert). Its tab is open already. */
    report: function (gid, week) {
      if (!el) return;
      if (S.gid) leave(0);
      S.want = gid + '.' + week;
      if (!MGR || S.mode) wanted();
      loadAlerts();
    },
    /** Straight to who waits for placement, on a manager's screen (the alert of the registrations). Its tab is open already. */
    place: function () { if (el && MGR && (!S.mode || managing())) { if (S.gid) leave(0); MGR.tab('place'); } },
    waiting: waiting,
    unsaved: function () { return dirty() || guestTyped(); },
    /** The tab's own button was pressed while it is open: back to its first page, as the button "back" does. */
    first: function () { var b = el && S.gid && el.querySelector('[data-a="back"]'); if (b) b.click(); },
    part: function (make) {
      MGR = make({ str: str, esc: esc, url: url, has: has, call: call, act: act, say: say, bad: bad, words: words, draw: draw, two: two, off: off, opt: opt, failed: failed, scrollUp: scrollUp, group: groupHtml,
        openGroup: openGroup, links: linksHtml, help: help, helpPart: helpPart, qBtn: qBtn, loadPart: loadPart, waitsFor: function (gid) { return mine().some(function (x) { return actionable(x) && x.body.gid === gid; }); }, letters: LETTERS, leave: leave, start: start, owner: owner,
        state: function () { return S; }, el: function () { return el; } });
    }
  };
})(window);
