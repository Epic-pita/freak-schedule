/**
 * FREAK TLV — the schedule app · the one line (24/12/2026, APP-59)
 *
 * For everybody: one line at the top of "שלי" and of the guides' tab: "הכול מעודכן" with the hour it was checked, or what is missing, a button for each
 * thing, and the button opens the right place. For a manager: the fold "📋 מה חסר לצוות" on "ניהול", one row a person, by the same rule of the server
 * (48_OneLine.gs: GET oneLineMe, GET mgrOneLine).
 *
 * Loaded after alerts.js (index.html). Uses api(), esc(), mgrEl(), switchTab(), KEY, AppState and loginGen of app.js. It starts itself: a login, a logout
 * and another person are seen by loginGen within a second. app.js tells it one thing: a press reached the server (touched), so the line is read again.
 *
 * Rules kept here:
 * - "הכול מעודכן" is written only when the server read every source, the answer is of today and of the last ten minutes, and no press waits on this phone.
 * - What waits for a manager is said apart and is not counted as missing.
 * - A server that does not know the action (an undo of a release): no line and no fold.
 * - Everything from the server goes through esc(). Nothing is stored on the phone and nothing is written to the server.
 */

var OLN_WATCH_MS = 1000;       // how fast a login, a press that waits or another tab is noticed (no network)
var OLN_AGAIN_MS = 1200;       // after a press reached the server: read again, once for a few presses
var OLN_OLD_MS = 5 * 60000;    // an open screen, or one that is opened again, reads again when the answer is older than this
var OLN_TRUE_MS = 10 * 60000;  // an older answer, or one of another day, is not shown as what is true now
var olnData = null, olnGot = 0, olnState = '', olnAt = 0, olnSeq = 0, olnGen = -1, olnTimer = 0, olnHtml = '';
var olnTeam = null, olnTeamState = '', olnTeamErr = '', olnTeamSeq = 0, olnTeamAsked = false, olnTeamOpening = '';

function olnOn() { return !!KEY && !!AppState.currentUserId; }
function olnStr(v) { return String(v == null ? '' : v); }
/** The server's words with their dates as the rest of the app writes them: "יום ד׳ 23.12" is "יום ד׳ 23/12". Only a date after the name of a day, or at the end after a comma: hours are written with a point too. */
function olnText(v) {
  return olnStr(v).replace(/((?:יום [א-ו]['׳]|שבת) )(\d{1,2})\.(\d{1,2})(?!\d)/g, '$1$2/$3').replace(/, (\d{2})\.(0[1-9]|1[0-2])$/, ', $1/$2');
}
function olnList(v) { return Array.isArray(v) ? v : []; }
function olnTab(id) { var t = document.getElementById(id); return !!t && t.style.display === 'block'; }
/** Is the line on the screen now? */
function olnHere() { return olnOn() && !!olnState && olnState !== 'off' && (olnTab('tabMyShifts') || olnTab('tabGuides')); }

/* ---- the person's line ---- */
function olnLoad() {
  if (!olnOn() || document.hidden || olnState === 'load') return;
  var gen = loginGen, seq = ++olnSeq;
  olnState = 'load';
  olnRender();
  api('oneLineMe', {}, { ms: 45000 }).then(function (r) {
    if (gen !== loginGen || seq !== olnSeq) return;
    r = r || {};
    olnAt = Date.now();
    if (r.success) { olnData = r; olnGot = olnAt; olnState = 'ok'; if (window.FreakPapers) window.FreakPapers.mine(r.papers || null); }
    else if (/^פעולה לא מוכרת/.test(olnStr(r.error))) { olnData = null; olnState = 'off'; }
    else olnState = r.transport ? 'net' : 'err';
    olnRender();
  });
}
/** A press reached the server: what is missing may have changed. */
function olnTouched(action) {
  if (!/^(clock|task|alertSeen|hours|constraints|fixedConstraints|mgrClock|mgrRunningFix|mgrPublish|mgrBuildWeek|mgrPaper)/.test(olnStr(action)) || olnTimer) return;
  var gen = loginGen;
  olnTimer = setTimeout(function () {
    olnTimer = 0;
    if (gen !== loginGen) return;
    if (olnState !== 'off') {   // what is known stays on the screen meanwhile; a phone that was locked by now reads when it is opened (olnWake)
      olnSeq++; olnAt = 0;
      if (olnState === 'load') olnState = olnData ? 'ok' : '';
      olnLoad();
    }
    if (olnTeamAsked) olnTeamLoad();
  }, OLN_AGAIN_MS);
}
/** How many presses wait on this phone. One that is only on its way now does not count. */
function olnWaiting() {
  var n = 0, held = function (x) { return !!(x.wait || x.why || x.stuck); };
  if (typeof clockQWaiting === 'function') n += clockQWaiting().filter(held).length;
  if (typeof tskQ !== 'undefined') n += tskQ.filter(held).length;
  if (typeof tspWaiting === 'function') n += tspWaiting();
  if (typeof swapQWaiting === 'function') n += swapQWaiting().filter(function (x) { return x.tries > 0 && !swapQOnWay(x); }).length;
  if (typeof alrQueue === 'function') n += alrQueue().filter(held).length;
  if (window.FreakGuides && window.FreakGuides.waiting) n += window.FreakGuides.waiting();
  return n;
}
/** The last answer, as long as it can still be true: of today and of the last ten minutes. Otherwise null. */
function olnHeld() {
  var now = Date.now();
  return olnData && now - olnGot < OLN_TRUE_MS && new Date(now).toDateString() === new Date(olnGot).toDateString() ? olnData : null;
}
/** What is missing now: the server's list, with the reports as the guides' screen read them in the last two minutes (newer than the server's copy). */
function olnMissing() {
  var d = window.FreakGuides && window.FreakGuides.duty ? window.FreakGuides.duty() : null, held = olnHeld(), list = olnList(held && held.missing);
  list = olnRefused().concat(list);
  if (olnBoss().n) list = list.concat([{ kind: 'boss', text: olnBoss().text }]);
  if (!d) return list;
  list = list.filter(function (m) { return m.kind !== 'report'; });
  if (d.length) list.push({ kind: 'report', gid: d[0].gid, week: d[0].week,
    text: (d.length === 1 ? 'חסר דיווח מפגש: ' : 'חסרים ' + d.length + ' דיווחי מפגש. הראשון: ') + olnStr(d[0].group) + ', ' + olnStr(d[0].date) });
  return list;
}
/** Unread refusals in editable months. Older ones stay next to the read-only record. */
var OLN_NO_STORE = 'freak_no_seen';
function olnNoSeen() { try { var v = JSON.parse(localStorage.getItem(OLN_NO_STORE) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function olnRefused() {
  if (typeof clockData === 'undefined' || !clockData) return [];
  var seen = olnNoSeen(), had = {}, out = [];
  [clockData.month, clockData.prevMonth, clockData.prev].forEach(function (m) {
    olnList(m && m.pairs).forEach(function (p) {
      var a = p.answer, k = olnStr(p.pairId) + '|' + olnStr(a && a.at);
      if (!a || a.ok || a.own || had[k] || seen.indexOf(k) !== -1 || p.locked ||
          (typeof clockLocked === 'function' && clockLocked(p))) return;
      had[k] = 1;
      out.push({ kind: 'no', key: k, text: 'המנהל לא אישר את ' + olnDay(olnStr(p.date || p.start).slice(0, 10)) + (a.reason ? ': ' + olnStr(a.reason) : '') });
    });
  });
  return out;
}
function olnDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso), d = m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])).getUTCDay() : 0; return !m ? 'המשמרת' : (d === 6 ? 'שבת ' : 'יום ' + 'אבגדהו'[d] + '׳ ') + m[3] + '/' + m[2]; }
/** What waits for this manager's answer, as far as this phone read it; null = it was not read yet. */
function olnBoss() {
  if (!AppState.isManager || typeof mgrCanEdit !== 'function' || !mgrCanEdit()) return { n: 0, text: '' };
  var M = window.FreakMyMonth, fixes = (M && M.fixCount ? M.fixCount() : 0) + (typeof mgrClkWaits === 'function' ? mgrClkWaits() : 0), swaps = typeof mgrOvData !== 'undefined' && mgrOvData ? olnList((mgrOvData.swaps || {}).claimed).length : 0, t = [];
  if (fixes) t.push(fixes === 1 ? 'תיקון שעות אחד' : fixes + ' תיקוני שעות');
  if (swaps) t.push(swaps === 1 ? 'החלפה אחת' : swaps + ' החלפות');
  return { n: fixes + swaps, text: t.length ? t.join(' ו־') + (fixes + swaps === 1 ? ' מחכה' : ' מחכים') + ' לאישור שלך' : '', read: typeof mgrClk !== 'undefined' && !!mgrClk };
}
/** Does the line show the missing report now? Then the alerts' strip leaves it to the line (alerts.js). */
function olnShows(kind) { return olnHere() && !!olnHeld() && olnMissing().some(function (m) { return m.kind === kind; }); }

function olnBtn(what, text, i) {
  return '<button type="button" class="oln-b" data-oln="' + what + '"' + (i === undefined ? '' : ' data-i="' + i + '"') + '><span>' + esc(olnText(text)) + '</span><i aria-hidden="true">‹</i></button>';
}
function olnRender() {
  var box = document.getElementById('oneLine'), h = '';
  if (!box) return;
  olnStyle();
  if (olnHere()) {
    var data = olnHeld(), hm = olnStr(data && data.now).slice(11, 16), wait = olnWaiting(), list = olnMissing(), unread = olnList(data && data.unread), waits = olnList(data && data.waits);
    var n = list.length + (wait ? 1 : 0), lost = olnState === 'net' || olnState === 'err';
    var again = '<button type="button" class="oln-r" data-oln="again" aria-label="לבדוק שוב"' + (olnState === 'load' ? ' disabled' : '') + '>↻</button>';
    var head = function (cls, text, small) { return '<div class="oln-h ' + cls + '"><b>' + text + '</b>' + (small ? '<span>' + small + '</span>' : '') + again + '</div>'; };
    if (!data && !lost) h = head('', 'בודקים מה חסר…');
    else if (!data) h = head('bad', olnState === 'net' ? 'אין קליטה. לא ידוע מה חסר עכשיו.' : 'הבדיקה לא הצליחה. אפשר לנסות שוב.');
    else if (n) h = head('miss', n === 1 ? 'דבר אחד מחכה לך' : n + ' דברים מחכים לך', 'נבדק ב־' + esc(hm));
    else if (unread.length) h = head('bad', 'הבדיקה לא שלמה', 'נבדק ב־' + esc(hm));
    else if (lost) h = head('bad', 'לא ידוע מה חסר עכשיו', 'נבדק ב־' + esc(hm));
    else h = head('ok', AppState.isManager && !olnBoss().read ? '✓ אצלך הכול מעודכן' : '✓ הכול מעודכן', 'נבדק ב־' + esc(hm));
    if (wait) h += olnBtn('send', wait === 1 ? 'לחיצה אחת עוד לא נשלחה מהמכשיר הזה' : wait + ' לחיצות עוד לא נשלחו מהמכשיר הזה');
    if (data) {
      h += list.map(function (m, i) { return olnBtn('go', m.text, i); }).join('');
      if (waits.length) h += '<div class="oln-s">מחכה למנהל: ' + esc(waits.map(olnText).join(', ')) + '</div>';
      if (unread.length) h += '<div class="oln-s bad">לא נבדק כרגע: ' + esc(unread.join(', ')) + '</div>';
      if (lost) h += '<div class="oln-s bad">' + (olnState === 'net' ? 'אין קליטה' : 'הבדיקה האחרונה לא הצליחה') + '. זה מה שהיה נכון ב־' + esc(hm) + '.</div>';
    }
  }
  if (h === olnHtml) return;   // nothing changed: a finger on a button and a screen reader are left alone
  olnHtml = h;
  box.innerHTML = h;
  if (typeof alrRender === 'function') alrRender();   // the strip leaves the missing report to the line, or takes it back
}
function olnScroll(id) { var el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }
function olnGo(m) {
  if (!m) return;
  if (m.kind === 'report') {
    if (typeof openGuideReport !== 'function' || !openGuideReport(olnStr(m.gid), Number(m.week))) showToast('הלשונית של החוגים לא פתוחה אצלך. לפנות למנהל.', 'error');
  } else if (m.kind === 'no') {      // opened once: it does not wait any more
    try { localStorage.setItem(OLN_NO_STORE, JSON.stringify(olnNoSeen().concat([m.key]).slice(-40))); } catch (e) { /* it stays in the line */ }
    switchTab('tabMyShifts');
    var fold = document.getElementById('clockDetHours'); if (fold) fold.open = true;
    olnScroll('clockDetHours'); olnRender();
  }
  else if (m.kind === 'boss') mgrGoWaits();
  else if (m.kind === 'approve') mgrGoHoursOk();                 // the approver's list of the month
  else if (m.kind === 'list') tskOpenList(olnStr(m.list));   // APP-59: the opening or the closing list
  else if (m.kind === 'task') { switchTab('tabTasks'); olnScroll('tskMine'); }
  else if (m.kind === 'alert') olnScroll('alrBox');
  else if (m.kind === 'avail') switchTab('tabConstraints');
  else if (m.kind === 'paper') { if (window.FreakPapers) window.FreakPapers.go(); }
  else if (m.kind === 'hours' || m.kind === 'month') { switchTab('tabMyShifts'); olnScroll('myMonthRoot'); }
  else {
    switchTab('tabMyShifts');
    olnScroll('clockCard');
    if (m.kind === 'day' && typeof clockData !== 'undefined' && clockData) {   // the form of a shift that was not recorded, on that day
      clockOpenSheet('add');
      clockDraft.add.date = olnStr(m.date);
      renderClockSheet();
    }
  }
}
/** Send now what waits on the phone. */
function olnSend() {
  if (typeof clockFlush === 'function') clockFlush(clockQ[0] && clockQ[0].stuck ? clockQ[0].tapId : undefined);
  if (typeof tskSendNext === 'function') { tskQ.forEach(function (x) { x.nextAt = 0; }); tskSendNext(); }
  if (typeof tasksLoad === 'function' && (typeof tskData === 'undefined' || !tskData)) tasksLoad();
  if (typeof tspSend === 'function') tspSend();
  if (typeof swapQFlush === 'function') swapQFlush();
  if (typeof alrSend === 'function') { alrQueue().forEach(function (x) { if (x.nextAt) { x.nextAt = 0; alrPut(x); } }); alrSend(); }
  if (window.FreakGuides && window.FreakGuides.waiting && window.FreakGuides.waiting()) switchTab('tabGuides');   // it sends when it is opened
}
function olnStyle() {
  if (document.getElementById('olnStyle')) return;
  var st = document.createElement('style');
  st.id = 'olnStyle';
  st.textContent = '#oneLine{max-width:600px;margin:0 auto;padding:0 16px;font-size:15px;line-height:1.45}#oneLine:empty{display:none}' +
    '.oln-h{display:flex;align-items:center;gap:8px;min-height:44px;margin-top:10px}.oln-h b{flex:1 1 auto;min-width:0}.oln-h span{color:var(--text-muted);font-size:13px;white-space:nowrap}' +
    '.oln-h.ok b{color:var(--success)}.oln-h.miss b,.oln-h.bad b{color:var(--warning)}' +
    '.oln-r{flex:none;width:44px;height:44px;border-radius:10px;border:1px solid var(--border);background:var(--card-inner);color:var(--info);font:inherit;font-size:18px;cursor:pointer}.oln-r:disabled{opacity:.5}' +
    '.oln-b{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;margin-top:6px;padding:9px 14px;border-radius:10px;border:1px solid var(--warning);background:var(--card-bg);color:var(--text);font:inherit;text-align:start;cursor:pointer}' +
    '.oln-b span{flex:1;min-width:0;overflow-wrap:anywhere}.oln-b i{flex:none;font-style:normal;font-size:20px;color:var(--warning)}' +
    '.oln-s{margin-top:8px;font-size:14px;color:var(--text-muted);overflow-wrap:anywhere}.oln-s.bad{color:var(--warning)}#oneLine :focus-visible{outline:3px solid var(--info);outline-offset:2px}' +
    '#clockCard,#myMonthRoot,#tskMine,#tskLate,#tskOpening,#tskClosing,#alrBox{scroll-margin-top:70px}.oln-p .mgr-staff-rowh{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.oln-p .mgr-staff-rowh span{white-space:nowrap}';
  document.head.appendChild(st);
  document.getElementById('oneLine').addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-oln]') : null, what = b && b.getAttribute('data-oln');
    if (what === 'again') olnLoad();
    else if (what === 'send') olnSend();
    else if (what === 'go') olnGo(olnMissing()[Number(b.getAttribute('data-i'))]);
  });
}

/* ---- the team, for a manager ---- */
function olnTeamLoad() {
  if (!olnOn()) return;
  var gen = loginGen, seq = ++olnTeamSeq;
  olnTeamAsked = true; olnTeamState = 'load';
  olnTeamRender();
  api('mgrOneLine', {}, { ms: 60000 }).then(function (r) {
    if (gen !== loginGen || seq !== olnTeamSeq) return;
    r = r || {};
    olnTeamState = ''; olnTeamErr = '';
    if (r.success && Array.isArray(r.rows)) olnTeam = r;
    else if (r.transport) olnTeamErr = olnTeam ? 'לא התקבלה תשובה. זה מה שנטען קודם.' : 'לא התקבלה תשובה. אפשר לנסות שוב.';
    else { olnTeam = null; olnTeamErr = /^פעולה לא מוכרת/.test(olnStr(r.error)) ? 'המסך הזה עוד לא מחובר.' : olnStr(r.error) || 'לא התקבלה תשובה. אפשר לנסות שוב.'; }
    olnTeamRender();
  });
}
/** "היום 09:25", "אתמול 15:58", "21/12 19:20". */
function olnWhen(seen, now) {
  var d = olnStr(seen).slice(0, 10), hm = olnStr(seen).slice(11, 16), today = olnStr(now).slice(0, 10);
  if (!d) return 'אין רישום כניסה';
  if (d === today) return 'כניסה אחרונה: היום ' + hm;
  if (Date.parse(today) - Date.parse(d) === 86400000) return 'כניסה אחרונה: אתמול ' + hm;
  return 'כניסה אחרונה: ' + d.slice(8) + '/' + d.slice(5, 7) + ' ' + hm;
}
function olnTeamRow(p) {
  var miss = olnList(p.missing), waits = olnList(p.waits), unread = olnList(p.unread), b = mgrEl('button', 'mgr-cand mgr-staff-row oln-p' + (miss.length ? ' warn' : '')), chip = function (cls, t) { return '<em class="mgr-staff-b ' + cls + '">' + esc(olnText(t)) + '</em>'; };
  b.type = 'button';
  b.innerHTML = '<div class="mgr-staff-rowh"><b>' + esc(p.name) + '</b>' + (olnTeam.seen ? '<span>' + esc(olnWhen(p.seen, olnTeam.now)) + '</span>' : '') + '</div><div class="mgr-staff-badges">' +
    miss.map(function (m) { return chip('no', m.short); }).join('') +
    waits.map(function (w) { return chip('info', 'מחכה למנהל: ' + w); }).join('') +
    unread.map(function (u) { return chip('unk', 'לא נבדק: ' + u); }).join('') +
    (miss.length || waits.length || unread.length ? '' : chip('ok', 'הכול מעודכן')) + (olnTeamOpening === p.empId ? chip('info', 'נפתח…') : '') + '</div>';
  b.onclick = function () { olnPerson(p); };
  return b;
}
/** A person was pressed: the person's sheet of "נוכחות", as from that fold. Its data is read first when the fold was not opened yet. */
function olnPerson(p) {
  var open = function () { olnTeamOpening = ''; olnTeamRender(); if (mgrClk) mgrClockOpen({ mode: 'person', empId: p.empId, name: p.name, ym: olnStr(olnTeam && olnTeam.now).slice(0, 7) }); else showToast('השעות של העובד לא נטענו. אפשר לנסות שוב.', 'error'); };
  if (mgrClk) { open(); return; }
  if (olnTeamOpening) return;
  var gen = loginGen, asked = loadMgrClock();
  olnTeamOpening = p.empId;
  olnTeamRender();
  if (asked) asked.then(function () { if (gen === loginGen) open(); }); else open();
}
function olnTeamRender() {
  var box = document.getElementById('mgrLine'), d = olnTeam, load = olnTeamState === 'load';
  if (!box) return;
  box.innerHTML = '';
  if (!olnTeamAsked) return;
  var rows = olnList(d && d.rows), n = rows.filter(function (p) { return olnList(p.missing).length; }).length, w = rows.filter(function (p) { return olnList(p.waits).length; }).length, top = mgrEl('div', 'mgr-staff-top');
  top.appendChild(mgrEl('span', 'mgr-legend mgr-staff-asof', !d ? (load ? 'בודק את כל הצוות…' : '') :
    (n ? (n === 1 ? 'לאדם אחד חסר משהו' : 'ל־' + n + ' אנשים חסר משהו') + ' מתוך ' + rows.length : 'לאף אחד לא חסר כלום') +
    (w ? ' · ' + (w === 1 ? 'אחד מחכה לך' : w + ' מחכים לך') : '') + ' · נבדק ב־' + esc(olnStr(d.now).slice(11, 16))));
  var rl = mgrEl('button', 'btn btn-sm btn-secondary mgr-staff-reload', load ? '⏳' : '↻');
  rl.type = 'button'; rl.disabled = load; rl.setAttribute('aria-label', 'לבדוק שוב את כל הצוות');
  rl.onclick = olnTeamLoad;
  top.appendChild(rl);
  box.appendChild(top);
  olnList(d && d.notes).concat(olnTeamErr ? [olnTeamErr] : []).forEach(function (t) { box.appendChild(mgrEl('div', 'mgr-note', '⚠️ ' + esc(t))); });
  if (!d && load) for (var i = 0; i < 4; i++) box.appendChild(mgrEl('div', 'mgr-skel mgr-staff-skel'));
  rows.forEach(function (p) { box.appendChild(olnTeamRow(p)); });
}

/* ---- it starts itself ---- */
/** A login, a logout, another person: nothing of the one before stays. */
function olnWatch() {
  if (olnGen !== loginGen) {
    olnGen = loginGen;
    olnData = null; olnGot = 0; olnState = ''; olnAt = 0; olnSeq++;
    olnTeam = null; olnTeamState = ''; olnTeamErr = ''; olnTeamSeq++; olnTeamAsked = false; olnTeamOpening = '';
    var det = document.getElementById('mgrDetLine');
    if (det) { det.open = false; det.ontoggle = function () { if (det.open && !olnTeamAsked) olnTeamLoad(); }; }
    olnTeamRender();
    olnLoad();
  }
  olnWake();
  olnRender();
}
function olnWake() {
  if (olnOn() && !document.hidden && olnState !== 'load' && olnState !== 'off' && Date.now() - olnAt > (olnState === 'net' ? 60000 : OLN_OLD_MS)) olnLoad();
}
window.FreakOneLine = { touched: olnTouched, render: olnRender };
setInterval(olnWatch, OLN_WATCH_MS);
document.addEventListener('visibilitychange', olnWake);
window.addEventListener('online', function () { if (olnState === 'net') olnLoad(); });
olnWatch();
