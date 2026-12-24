/**
 * FREAK TLV — the schedule app · procedure cards and approvals (S-TRN v1, 15/11/2026)
 *
 * Chris, 14/11 ("תבנה" on v4/features/S-TRN/ONE_SCREEN.he.md): a short card for every important procedure, a "איך?" button on a task card
 * that opens it, and an approval — a "מוביל" in the card's skill (or a manager) saw the person do it. The server is 31_Training.gs
 * (GET trainMe / mgrTraining, POST trainApprove / mgrTrainingLevel / mgrTrainingRequest — 18_StaffApi.gs). 22/12/2026: the requests for
 * training ("בקש הכשרה") are answered here too: a date, "הוכשר" with a level, or a refusal.
 *
 * Loaded after tasks.js (index.html), and uses app.js's api(), esc(), openAppModal(), showToast(), clockTapId() and loginGen. tasks.js
 * calls trnHowHtml() beside a fixed card, trnPrefetch() / trnReset() with its own prefetch / reset; app.js calls trnOpen() when the
 * skills tab opens — each behind a typeof check, so the app works without this file.
 *
 * Rules kept here:
 * - An approval is sent only after the person confirms it on the screen ("✓ כן, לאשר"), and "saved" is said only after the server's
 *   answer. Until then the screen says in plain words that it was NOT sent yet; a "try again" or no answer keeps it, with the same tap
 *   id, until the person sends it again or drops it. Nothing is kept on the phone's storage: an approval is a deliberate act at a
 *   screen, never a background tap (unlike the tasks' and the clock's queues).
 * - Everyone sees only their own approvals; what an approver or a manager sees comes from the server (decision 2).
 * - What reaches the screen goes through esc(); nothing typed or sent by the server is ever put inside an onclick — only ids that match
 *   the patterns below, and keys of fixed lists.
 * - No alert / confirm / prompt (iron rule 4); no localStorage at all here (iron rule 5 holds trivially).
 * - The system sends nothing: no message, no mail.
 */

var TRN_STALE_MS = 60000;     // opening the tab reads again when the last answer is older than this
var TRN_PROC_RE = /^PRC-\d{2,3}$/;
var TRN_EMP_RE = /^EMP-\d{3}$/;
var TRN_TASKCARD_RE = /^[A-Z]{2,4}-\d{2,3}$/;
var TRN_SKILL_RE = /^SKL-[A-Z0-9-]+$/;
var TRN_KEY_RE = /^[a-z]{1,12}$/;
var TRN_ST = { WITH: 'בליווי', SOLO: 'עצמאי', VOID: 'בוטל', REOPEN: 'נפתח מחדש' };
// the buttons of the approval flow, by a key of this list (the Hebrew word never goes inside an onclick)
var TRN_ACT = { with: TRN_ST.WITH, solo: TRN_ST.SOLO, void: TRN_ST.VOID, reopen: TRN_ST.REOPEN };

var trnData = null;           // the last trainMe answer (memory only)
var trnAt = 0;                // when it came (Date.now())
var trnState = '';            // '' | 'loading' | 'error'
var trnErr = '';
var trnSeq = 0;               // only the latest read is drawn
var trnMsg = null;            // {ok, text} — the last answer's words
var trnFold = {};             // which folds are open: mine, approve, mgr
var trnPickEmp = '';          // the person an approver is looking at
var trnAct = null;            // the press waiting for its confirmation / answer: {emp, proc, key, reason, note, tapId, sending, wait, label}
var trnMgrData = null, trnMgrState = '', trnMgrErr = '', trnMgrSeq = 0;
var trnLvl = null;            // a level click waiting for its confirmation / answer: {emp, skill, level, tapId, sending, wait, label}

var TRN_REQ_RE = /^TRN-[A-Za-z0-9-]{1,40}$/;
var TRN_REQ_ACT = { schedule: '📅 לקבוע', done: '✓ הוכשר', decline: '✗ לדחות' };
var trnReq = null;            // the request a manager is answering: {id, act, date, trainer, level, reason, sending}

function trnEl(id) { return document.getElementById(id); }
function trnStr(v) { return String(v == null ? '' : v); }
/** "2026-12-24" or "2026-12-24 10:30" of the server as the app writes a date: "24/12", with the hour when there is one. */
function trnDay(v) { return trnStr(v).replace(/^(\d{4})-(\d{2})-(\d{2})/, function (m, y, o, d) { return d + '/' + o + (y === String(new Date().getFullYear()) ? '' : '/' + y); }); }
function trnList(a) { return Array.isArray(a) ? a.filter(function (x) { return x && typeof x === 'object'; }) : []; }
function trnN(v) { return Number(v) || 0; }

/* ---------------------------------------------------------------- loading */

/** Sign-out of a person: nothing of theirs stays in memory or on the screen. */
function trnReset() {
  trnSheetClose();   // the card sheet is on the body, not in trnRoot: it shows the person's own states and must not outlive them
  trnData = null; trnAt = 0; trnState = ''; trnErr = ''; trnSeq++; trnMsg = null; trnFold = {}; trnPickEmp = ''; trnAct = null;
  trnMgrData = null; trnMgrState = ''; trnMgrErr = ''; trnMgrSeq++; trnLvl = null; trnReq = null;
  var el = trnEl('trnRoot');
  if (el) el.innerHTML = '';
}
/** The skills tab opened: draw what is known at once, read again when it is older than a minute. */
function trnOpen() {
  trnRender();
  if (!trnData || Date.now() - trnAt > TRN_STALE_MS) trnLoad();
}
/** Right after a login, and when the tasks tab opens: the cards are read in the background (the "איך?" buttons appear when they are here). */
function trnPrefetch() {
  if (!trnData || Date.now() - trnAt > TRN_STALE_MS) trnLoad();
}
function trnLoad() {
  if (trnState === 'loading') return;
  var seq = ++trnSeq, gen = loginGen;
  trnState = 'loading';
  trnRender();
  api('trainMe').then(function (res) {
    if (seq !== trnSeq || gen !== loginGen) return;
    if (res && res.success && Array.isArray(res.cards)) { trnData = res; trnAt = Date.now(); trnState = ''; trnErr = ''; }
    else { trnState = 'error'; trnErr = res && res.transport ? 'אין חיבור לשרת' : trnStr(res && res.error) || 'שגיאה בטעינה'; }
    trnRender();
    if (typeof tasksRender === 'function') tasksRender();   // the "איך?" buttons on the task cards
  });
}
function trnMgrLoad() {
  var seq = ++trnMgrSeq, gen = loginGen;
  trnMgrState = 'loading';
  trnRender();
  api('mgrTraining').then(function (res) {
    if (seq !== trnMgrSeq || gen !== loginGen) return;
    if (res && res.success && Array.isArray(res.people)) { trnMgrData = res; trnMgrState = ''; trnMgrErr = ''; }
    else { trnMgrState = 'error'; trnMgrErr = res && res.transport ? 'אין חיבור לשרת' : trnStr(res && res.error) || 'שגיאה בטעינה'; }
    trnRender();
  });
}
function trnFoldSet(name, open) {
  trnFold[name] = !!open;
  if ((name === 'mgr' || name === 'req') && open && !trnMgrData && trnMgrState !== 'loading') trnMgrLoad();
}

/* ---------------------------------------------------------------- the "how?" button and the card sheet */

/** beside a fixed task card: "איך?" when an active procedure explains it ('' until the cards are here, or when none does). */
function trnHowHtml(taskCardId) {
  var id = trnStr(taskCardId);
  if (!trnData || !TRN_TASKCARD_RE.test(id) || !trnData.how) return '';
  var hit = trnData.how[id];
  if (!Array.isArray(hit) || !hit.length) return '';
  return '<button class="btn btn-action trn-how" type="button" onclick="trnHow(\'' + id + '\')" aria-label="איך? הנוהל של הכרטיס">איך?</button>';
}
function trnCardOf(id) {
  var hit = null;
  trnList(trnData && trnData.cards).forEach(function (c) { if (c.id === id) hit = c; });
  return hit;
}
/** One card as text for the sheet: the title, the steps, who it belongs to, what the person's own state is. */
function trnCardBody(c) {
  var h = '<div class="trn-card"><div class="trn-card-h">' + esc(c.title) + '</div>';
  h += '<ol class="trn-steps">';
  (Array.isArray(c.steps) ? c.steps : []).forEach(function (s) { h += '<li>' + esc(s) + '</li>'; });
  h += '</ol><div class="trn-meta">' + trnList(c.skills).map(function (s) { return esc(s.name); }).join(' · ') + ' · רמה ' + trnN(c.level) + '</div>';
  h += '<div class="trn-mine">' + trnMineText(c) + '</div></div>';
  return h;
}
/** "your state on this card" in words. */
function trnMineText(c) {
  var m = c.mine;
  if (!m) return 'עוד לא אושרת על הנוהל הזה.';
  if (m.valid) return '✓ ' + esc(m.state) + ' · ' + esc(trnDay(m.at)) + ' · ' + esc(m.by) + (m.stale ? ' · <b>הנוהל עודכן מאז האישור</b>' : '');
  return esc(m.state) + (m.reason ? ' · ' + esc(m.reason) : '') + (m.note ? ' · ' + esc(m.note) : '') + ' · אין אישור בתוקף.';
}
/** The "איך?" sheet of a task card: every active procedure that explains it. */
function trnHow(taskCardId) {
  var id = trnStr(taskCardId);
  if (!trnData || !TRN_TASKCARD_RE.test(id)) return;
  var ids = (trnData.how && trnData.how[id]) || [];
  var body = '';
  ids.forEach(function (pid) { var c = TRN_PROC_RE.test(trnStr(pid)) ? trnCardOf(pid) : null; if (c) body += trnCardBody(c); });
  if (!body) return;
  var host = trnEl('trnSheet');
  if (!host) {
    host = document.createElement('div');
    host.id = 'trnSheet';
    document.body.appendChild(host);
  }
  host.innerHTML = '<div class="trn-sheet-bg" onclick="trnSheetClose()"></div><div class="trn-sheet" role="dialog" aria-label="הנוהל">' +
                   '<button class="btn btn-action trn-x" type="button" onclick="trnSheetClose()" aria-label="סגור">✕</button>' + body + '</div>';
  host.style.display = 'block';
}
function trnSheetClose() {
  var host = trnEl('trnSheet');
  if (host) { host.style.display = 'none'; host.innerHTML = ''; }
}

/* ---------------------------------------------------------------- the approval flow (an approver, a manager) */

function trnPersonOf(id) {
  var hit = null;
  trnList(trnData && trnData.approve && trnData.approve.people).forEach(function (p) { if (p.id === id) hit = p; });
  return hit;
}
function trnPick(emp) {
  if (trnAct && trnAct.sending) return;   // a press is on its way: the screen does not move under it
  trnPickEmp = TRN_EMP_RE.test(trnStr(emp)) ? emp : '';
  trnAct = null;
  trnRender();
}
/** A button of a person's card: asks for the confirmation (a cancel / reopen also for its reason). */
function trnAsk(emp, proc, key) {
  if (!TRN_EMP_RE.test(trnStr(emp)) || !TRN_PROC_RE.test(trnStr(proc)) || !TRN_ACT.hasOwnProperty(key)) return;
  var p = trnPersonOf(emp), c = trnCardOf(proc);
  if (!p || !c) return;
  if (trnAct && trnAct.sending) return;   // one press at a time
  trnAct = { emp: emp, proc: proc, key: key, reason: '', note: '', tapId: clockTapId(), sending: false, wait: false,
             label: p.name + ' · ' + c.title + ' · ' + TRN_ACT[key] };
  trnMsg = null;
  trnRender();
}
function trnReason(key) {
  if (!trnAct || trnAct.sending || !TRN_KEY_RE.test(trnStr(key))) return;
  trnAct.reason = key;
  trnRender();
}
function trnNote(v) { if (trnAct) trnAct.note = trnStr(v).slice(0, 80); }
function trnDrop() {
  if (trnAct && trnAct.sending) return;
  trnAct = null;
  trnLvl = null;
  trnRender();
}
/** The confirmation: sends the press (the same tap id again after a try-again or a lost answer). */
function trnSend() {
  var a = trnAct;
  if (!a || a.sending) return;
  var cancel = a.key === 'void' || a.key === 'reopen';
  if (cancel && !a.reason) { trnMsg = { ok: false, text: 'צריך לבחור סיבה.' }; trnRender(); return; }
  var other = trnData && trnList(trnData.reasons).filter(function (r) { return r.key === a.reason && r.note; }).length > 0;
  if (other && trnStr(a.note).trim().length < 2) { trnMsg = { ok: false, text: "ב'אחר' צריך לכתוב במילה או שתיים למה." }; trnRender(); return; }
  a.sending = true;
  trnMsg = null;
  trnBlur();
  trnRender();
  var gen = loginGen;
  var body = { empId: a.emp, procId: a.proc, state: TRN_ACT[a.key], tapId: a.tapId };
  if (cancel) { body.reason = a.reason; body.note = trnStr(a.note).trim(); }
  api('trainApprove', body, { post: true }).then(function (res) {
    if (gen !== loginGen) return;
    res = res || {};
    a.sending = false;
    if (res.success) {
      if (Array.isArray(res.cards)) { trnData = res; trnAt = Date.now(); }
      trnAct = null;
      trnMsg = { ok: true, text: trnStr(res.message) || '✓ נרשם' };
      trnMgrData = null;   // the managers' matrix is read again when it is next opened
      if (trnFold.mgr && (trnData && trnData.isManager)) trnMgrLoad();
    } else if (res.transport || res.retry) {
      a.wait = true;
      trnMsg = { ok: false, text: '⏳ עוד לא נשלח: ' + (res.transport ? 'אין קליטה' : trnStr(res.error)) + '. לא נרשם. אפשר ללחוץ "שלח שוב".' };
    } else {
      trnAct = null;
      trnMsg = { ok: false, text: 'לא נרשם: ' + trnStr(res.error) };
    }
    trnRender();
    if (typeof tasksRender === 'function') tasksRender();
  });
}

/* ---------------------------------------------------------------- the level click (a manager) */

function trnAskLevel(emp, skill, level) {
  var lv = Number(level);
  if (!TRN_EMP_RE.test(trnStr(emp)) || !TRN_SKILL_RE.test(trnStr(skill)) || !(lv >= 1 && lv <= 3)) return;
  if (trnLvl && trnLvl.sending) return;
  var label = '';
  trnList(trnMgrData && trnMgrData.suggestions).forEach(function (s) {
    if (s.emp === emp && s.skillId === skill && s.level === lv) label = s.name + ' · ' + s.skillName + ' · רמה ' + lv;
  });
  if (!label) return;
  trnLvl = { emp: emp, skill: skill, level: lv, tapId: clockTapId(), sending: false, wait: false, label: label };
  trnMsg = null;
  trnRender();
}
function trnSendLevel() {
  var a = trnLvl;
  if (!a || a.sending) return;
  a.sending = true;
  trnMsg = null;
  trnBlur();
  trnRender();
  var gen = loginGen;
  api('mgrTrainingLevel', { empId: a.emp, skillId: a.skill, level: a.level, tapId: a.tapId }, { post: true }).then(function (res) {
    if (gen !== loginGen) return;
    res = res || {};
    a.sending = false;
    if (res.success) {
      trnLvl = null;
      trnMsg = { ok: true, text: trnStr(res.message) || '✓ הרמה נרשמה' };
      trnMgrLoad();
    } else if (res.transport || res.retry) {
      a.wait = true;
      trnMsg = { ok: false, text: '⏳ עוד לא נשלח: ' + (res.transport ? 'אין קליטה' : trnStr(res.error)) + '. הרמה לא עודכנה. אפשר ללחוץ "שלח שוב".' };
    } else {
      trnLvl = null;
      trnMsg = { ok: false, text: 'לא עודכן: ' + trnStr(res.error) };
      trnMgrLoad();
    }
    trnRender();
  });
}

/* ---------------------------------------------------------------- drawing */

/** A field that still has the focus keeps trnPut from drawing (it must not eat what is typed): leave it before a send (as tasks.js does). */
function trnBlur() {
  try { var a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); } catch (e) {}
}
function trnPut(html) {
  var el = trnEl('trnRoot');
  if (!el) return;
  var a = document.activeElement;
  if (a && a !== document.body && typeof el.contains === 'function' && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(trnStr(a.tagName))) return;
  el.innerHTML = html;
}
function trnRender() {
  if (!trnEl('trnRoot')) return;
  var d = trnData;
  var h = '<div class="trn-h"><span>📘 נהלים</span><button class="btn btn-action trn-reload" type="button" onclick="trnLoad()" aria-label="רענון">' +
          (trnState === 'loading' ? '⏳' : '↻') + '</button></div>';
  if (!d) {
    h += trnState === 'error' ? '<div class="tsk-err">' + esc(trnErr) + '</div>' : '<div class="loader">טוען נהלים...</div>';
    return trnPut(h);
  }
  if (trnState === 'error') h += '<div class="tsk-err">' + esc(trnErr) + '</div>';
  trnList(d.notes && d.notes.map(function (n) { return { t: n }; })).forEach(function (n) { h += '<div class="tsk-note">⚠️ ' + esc(n.t) + '</div>'; });
  if (!trnAct && !trnReq && !trnLvl) h += trnMsgHtml();   // while a question is open its answer is said under its buttons, where the eye is
  h += trnMineHtml(d);
  if (d.approve) h += trnApproveHtml(d);
  if (d.isManager) h += trnReqsHtml(d) + trnMgrHtml();
  trnPut(h);
}
function trnMineHtml(d) {
  var cards = trnList(d.cards), ok = cards.filter(function (c) { return c.mine && c.mine.valid; }).length;
  var h = '<details class="mgr-fold"' + (trnFold.mine !== false ? ' open' : '') + ' ontoggle="trnFold.mine = this.open"><summary>📘 הנהלים שלי · ' + ok + '/' + cards.length + '</summary>';
  if (!cards.length) h += '<div class="mgr-empty">עוד אין נהלים באפליקציה</div>';
  cards.forEach(function (c) {
    h += '<div class="trn-row' + (c.mine && c.mine.valid ? ' ok' : '') + '"><div class="trn-row-t">' + esc(c.title) + '</div><div class="trn-row-s">' + trnMineText(c) + '</div>' +
         '<button class="btn btn-action trn-open" type="button" onclick="trnOpenCard(\'' + (TRN_PROC_RE.test(trnStr(c.id)) ? c.id : '') + '\')">פתח את הנוהל</button></div>';
  });
  return h + '</details>';
}
/** A card opened from the list (not from a task card). */
function trnOpenCard(id) {
  var c = TRN_PROC_RE.test(trnStr(id)) ? trnCardOf(id) : null;
  if (!c) return;
  var host = trnEl('trnSheet');
  if (!host) { host = document.createElement('div'); host.id = 'trnSheet'; document.body.appendChild(host); }
  host.innerHTML = '<div class="trn-sheet-bg" onclick="trnSheetClose()"></div><div class="trn-sheet" role="dialog" aria-label="הנוהל">' +
                   '<button class="btn btn-action trn-x" type="button" onclick="trnSheetClose()" aria-label="סגור">✕</button>' + trnCardBody(c) + '</div>';
  host.style.display = 'block';
}
/** The state chip of one (person, card) in an approver's or a manager's view. */
function trnChip(s) {
  if (!s) return '<span class="trn-chip none">לא אושר</span>';
  if (s.valid) return '<span class="trn-chip ' + (s.state === TRN_ST.SOLO ? 'solo' : 'with') + '">' + esc(s.state) + (s.stale ? ' ⟳' : '') + '</span>';
  return '<span class="trn-chip none">' + esc(s.state) + '</span>';
}
function trnApproveHtml(d) {
  var ap = d.approve, people = trnList(ap.people), trainees = trnList(ap.trainees);
  var h = '<details class="mgr-fold"' + (trnFold.approve ? ' open' : '') + ' ontoggle="trnFold.approve = this.open"><summary>✅ לאשר נוהל (ראיתי במו עיניי)</summary>';
  var ready = trainees.filter(function (t) { return t.ended && TRN_EMP_RE.test(trnStr(t.emp)); });
  if (ready.length) {
    h += '<div class="tsk-sec-h">לאשר? משמרות התלמדות שהסתיימו</div>';
    ready.forEach(function (t) {
      h += '<button class="mgr-chip trn-trainee" type="button" onclick="trnPick(\'' + t.emp + '\')">' + esc(t.name) + ' · ' + esc(t.day) + (t.withYou ? ' · איתך' : '') + '</button>';
    });
  }
  h += '<label>על מי?</label><select style="margin-bottom:12px" onchange="trnPick(this.value)"><option value="">בחירת עובד</option>';
  people.forEach(function (p) {
    if (!TRN_EMP_RE.test(trnStr(p.id))) return;
    h += '<option value="' + p.id + '"' + (trnPickEmp === p.id ? ' selected' : '') + '>' + esc(p.name) + (p.trainee ? ' (בהתלמדות)' : '') + '</option>';
  });
  h += '</select>';
  var p = trnPickEmp ? trnPersonOf(trnPickEmp) : null;
  if (p) {
    var team = (ap.team && ap.team[p.id]) || {};
    trnList(d.cards).forEach(function (c) {
      if ((ap.cards || []).indexOf(c.id) === -1 || !TRN_PROC_RE.test(trnStr(c.id))) return;
      var s = team[c.id] || null, id = c.id;
      var pend = trnAct && trnAct.emp === p.id && trnAct.proc === id;
      h += '<div class="trn-row"><div class="trn-row-t">' + esc(c.title) + ' ' + trnChip(s) + '</div>';
      if (s && s.valid) h += '<div class="trn-row-s">' + esc(s.state) + ' · ' + esc(trnDay(s.at)) + ' · ' + esc(s.by) + (s.stale ? ' · הנוהל עודכן מאז' : '') + '</div>';
      else if (s) h += '<div class="trn-row-s">' + esc(s.state) + (s.reason ? ' · ' + esc(s.reason) : '') + (s.note ? ' · ' + esc(s.note) : '') + '</div>';
      if (pend) h += trnConfirmHtml(d);
      else {
        h += '<div class="tsk-acts">';
        if (!s || !s.valid) {
          h += '<button class="btn" type="button" onclick="trnAsk(\'' + p.id + '\',\'' + id + '\',\'with\')">בליווי</button>' +
               '<button class="btn tsk-yes" type="button" onclick="trnAsk(\'' + p.id + '\',\'' + id + '\',\'solo\')">עצמאי</button>';
        } else {
          if (s.state === TRN_ST.WITH) h += '<button class="btn tsk-yes" type="button" onclick="trnAsk(\'' + p.id + '\',\'' + id + '\',\'solo\')">עצמאי</button>';
          h += '<button class="btn btn-action" type="button" onclick="trnAsk(\'' + p.id + '\',\'' + id + '\',\'reopen\')">פתח מחדש</button>' +
               '<button class="btn btn-action" type="button" onclick="trnAsk(\'' + p.id + '\',\'' + id + '\',\'void\')">בטל</button>';
        }
        h += '</div>';
      }
      h += '</div>';
    });
  }
  return h + '</details>';
}
function trnMsgHtml() { return trnMsg ? '<div class="tsk-msg ' + (trnMsg.ok ? 'ok' : 'no') + '">' + esc(trnMsg.text) + '</div>' : ''; }
/** The confirmation of the press waiting: the words, the reason for a cancel / reopen, the send button. */
function trnConfirmHtml(d) {
  var a = trnAct, cancel = a.key === 'void' || a.key === 'reopen';
  var h = '<div class="trn-confirm"><div class="trn-confirm-t">' + (cancel ? 'לרשום: ' : 'לאשר: ') + esc(a.label) + '</div>';
  if (cancel) {
    h += '<div class="tsk-why-h">למה?</div><div class="tsk-chips">';
    trnList(d.reasons).forEach(function (rc) {
      if (!TRN_KEY_RE.test(trnStr(rc.key))) return;
      h += '<button class="mgr-chip' + (a.reason === rc.key ? ' on' : '') + '" type="button" onclick="trnReason(\'' + rc.key + '\')">' + esc(rc.label) + '</button>';
    });
    h += '</div><input type="text" maxlength="80" placeholder="הערה קצרה (ב&quot;אחר&quot; חובה, בלי שמות לקוחות)" value="' + esc(a.note) + '" oninput="trnNote(this.value)">';
  }
  if (a.sending) h += '<div class="tsk-card-s">⏳ נשלח… עוד לא נרשם</div>';
  else {
    if (a.wait) h += '<div class="tsk-q">⏳ עוד לא נשלח. לא נרשם</div>';
    h += '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="trnSend()">' + (a.wait ? 'שלח שוב' : '✓ כן, ' + (cancel ? 'לרשום' : 'לאשר')) + '</button>' +
         '<button class="btn btn-action" type="button" onclick="trnDrop()">ביטול</button></div>';
  }
  return h + trnMsgHtml() + '</div>';
}

/* ---------------------------------------------------------------- the requests for training (a manager, 22/12/2026) */

function trnReqOf(id) {
  var hit = null;
  trnList(trnMgrData && trnMgrData.requests).forEach(function (r) { if (r.id === id) hit = r; });
  return hit;
}
function trnReqAsk(id, act) {
  var r = TRN_REQ_RE.test(trnStr(id)) ? trnReqOf(id) : null;
  if (!r || !TRN_REQ_ACT.hasOwnProperty(act) || (trnReq && trnReq.sending)) return;
  var d = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(trnStr(r.date));
  trnReq = { id: id, act: act, date: d ? d[3] + '-' + d[2] + '-' + d[1] : '', trainer: trnStr(r.trainer), level: trnN(r.want) || 1, reason: '', sending: false };
  trnMsg = null;
  trnRender();
}
function trnReqSet(field, v) { if (trnReq && !trnReq.sending && ['date', 'trainer', 'level', 'reason'].indexOf(field) !== -1) trnReq[field] = trnStr(v).slice(0, 200); }
function trnReqDrop() { if (trnReq && trnReq.sending) return; trnReq = null; trnBlur(); trnRender(); }
/** ONE POST. No answer from the server: it may have been written, so the list is read again and the manager looks before trying again. */
function trnReqSend() {
  var a = trnReq;
  if (!a || a.sending) return;
  trnBlur();
  if (a.act === 'schedule' && !a.date) { trnMsg = { ok: false, text: 'צריך לבחור תאריך.' }; trnRender(); return; }
  a.sending = true; trnMsg = null;
  trnRender();
  var body = { id: a.id, act: a.act }, gen = loginGen;
  if (a.act !== 'decline') body.trainer = a.trainer;
  if (a.act === 'schedule') { body.date = a.date; body.was = trnStr((trnReqOf(a.id) || {}).date).trim(); }   // was: the date on this screen, the server refuses when it changed
  if (a.act === 'done') body.level = Number(a.level);
  if (a.act === 'decline') body.reason = trnStr(a.reason).trim();
  api('mgrTrainingRequest', body, { post: true }).then(function (res) {
    if (gen !== loginGen) return;
    res = res || {};
    a.sending = false;
    if (res.success || res.transport) trnReq = null;
    trnMsg = res.success ? { ok: true, text: trnStr(res.message) || '✓ נרשם' }
      : { ok: false, text: res.transport ? 'לא התקבלה תשובה מהשרת. ייתכן שנשמר. בדקו ברשימה לפני שמנסים שוב.' : 'לא נרשם: ' + trnStr(res.error) };
    trnMgrLoad();
    trnLoad();
  });
}
function trnReqsHtml(d) {
  var m = trnMgrData, list = trnList(m && m.requests), n = m ? list.filter(function (r) { return !r.set; }).length : trnN(d.requestsOpen);
  var h = '<details class="mgr-fold"' + (trnFold.req ? ' open' : '') + ' ontoggle="trnFoldSet(\'req\', this.open)"><summary>🎓 בקשות הכשרה' + (n === 1 ? ' · חדשה אחת' : n ? ' · ' + n + ' חדשות' : '') + '</summary>';
  if (!m) return h + (trnMgrState === 'error' ? '<div class="tsk-err">' + esc(trnMgrErr) + '</div>' : '<div class="loader">טוען בקשות...</div>') + '</details>';
  if (!list.length) h += '<div class="mgr-empty">אין בקשות פתוחות</div>';
  list.forEach(function (r) {
    if (!TRN_REQ_RE.test(trnStr(r.id))) return;
    var lv = Array.isArray(r.levels) ? r.levels : [];
    h += '<div class="trn-row"><div class="trn-row-t">' + esc(r.name) + ' · ' + esc(r.skill) + ' ' +
         (r.set ? '<span class="trn-chip with">נקבעה' + (r.date ? ' ' + esc(typeof yearOff === 'function' ? yearOff(r.date) : r.date) : '') + '</span>' : '<span class="trn-chip none">חדשה</span>') + '</div>' +
         '<div class="trn-row-s">' + [r.at ? 'ביקשו ב-' + esc(r.at) : '', 'רמה ' + trnN(r.have) + ' ← ' + trnN(r.want), r.set && r.trainer ? 'עם ' + esc(r.trainer) : '', esc(r.reason)].filter(Boolean).join(' · ') + '</div>';
    if (trnReq && trnReq.id === r.id) h += trnReqFormHtml(r, lv);
    else {
      h += '<div class="tsk-acts"><button class="btn" type="button" onclick="trnReqAsk(\'' + r.id + '\',\'schedule\')">' + (r.set ? '📅 לשנות' : TRN_REQ_ACT.schedule) + '</button>' +
           (r.known ? '<button class="btn tsk-yes" type="button" onclick="trnReqAsk(\'' + r.id + '\',\'done\')">' + TRN_REQ_ACT.done + '</button>' : '') +
           '<button class="btn btn-action" type="button" onclick="trnReqAsk(\'' + r.id + '\',\'decline\')">' + TRN_REQ_ACT.decline + '</button></div>';
    }
    h += '</div>';
  });
  return h + '</details>';
}
function trnReqFormHtml(r, lv) {
  var a = trnReq, h = '<div class="trn-confirm">';
  if (a.sending) return h + '<div class="tsk-card-s">⏳ נשלח… עוד לא נרשם</div></div>';
  if (a.act === 'decline') {
    h += '<label for="trnReqWhy">למה? (לא חובה)</label><input id="trnReqWhy" type="text" maxlength="200" value="' + esc(a.reason) + '" oninput="trnReqSet(\'reason\', this.value)">';
  } else {
    if (a.act === 'schedule') h += '<label for="trnReqDate">באיזה תאריך?</label><input id="trnReqDate" type="date" value="' + esc(a.date) + '" onchange="trnReqSet(\'date\', this.value)">';
    else {
      h += '<label for="trnReqLevel">לאיזו רמה הגיעו?</label><select id="trnReqLevel" onchange="trnReqSet(\'level\', this.value)">';
      [1, 2, 3].forEach(function (n) { h += '<option value="' + n + '"' + (Number(a.level) === n ? ' selected' : '') + '>' + n + (lv[n] ? ' · ' + esc(lv[n]) : '') + '</option>'; });
      h += '</select>';
    }
    var names = (Array.isArray(r.trainers) ? r.trainers : []).map(trnStr);
    if (a.trainer && names.indexOf(a.trainer) === -1) names.unshift(a.trainer);
    h += '<label for="trnReqWho">מי מכשיר?</label><select id="trnReqWho" onchange="trnReqSet(\'trainer\', this.value)"><option value="">עוד לא נקבע</option>';
    names.forEach(function (n) { h += '<option value="' + esc(n) + '"' + (n === a.trainer ? ' selected' : '') + '>' + esc(n) + '</option>'; });
    h += '</select>';
    if (!names.length) h += '<div class="tsk-card-s">אין עדיין מי שברמה 3 בכישור הזה.</div>';
  }
  return h + '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="trnReqSend()">' + (a.act === 'schedule' ? 'לשמור תאריך' : a.act === 'done' ? 'לרשום הכשרה' : 'לדחות את הבקשה') + '</button>' +
         '<button class="btn btn-action" type="button" onclick="trnReqDrop()">ביטול</button></div>' + trnMsgHtml() + '</div>';
}

/* ---------------------------------------------------------------- the managers' matrix */

function trnMgrHtml() {
  var h = '<details class="mgr-fold"' + (trnFold.mgr ? ' open' : '') + ' ontoggle="trnFoldSet(\'mgr\', this.open)"><summary>🛠 נהלים: מסך מנהלים</summary>';
  h += '<button class="btn btn-action fold-reload" type="button" onclick="trnMgrLoad()">' + (trnMgrState === 'loading' ? '⏳ טוען…' : '↻ רענון') + '</button>';
  if (trnMgrState === 'error') h += '<div class="tsk-err">' + esc(trnMgrErr) + '</div>';
  var m = trnMgrData;
  if (!m) return h + '</details>';
  (m.notes || []).forEach(function (n) { h += '<div class="tsk-note">⚠️ ' + esc(n) + '</div>'; });
  var w = m.week;
  if (w) {
    h += '<div class="tsk-sec-h">' + (w.state === 'draft' ? 'הטיוטה של השבוע' : 'השבוע שפורסם') + ' מול האישורים</div><div class="tsk-card-s">אזהרה בלבד. לא חוסם ולא משנה שיבוץ.</div>' +
         '<div class="tsk-mark">משמרות פתיחה וסגירה: ' + trnN(w.total) + ' · עם אדם שמאושר עליהן: ' + trnN(w.covered) + ' · בלי אדם: ' + trnN(w.empty) + '</div>';
    var titleOf = {};
    trnList(m.cards).forEach(function (c) { titleOf[c.id] = c.title; });
    // one line per person and missing card, with every day they are on such a shift (a person on five openings is one line, not five)
    var groups = [], at = {};
    trnList(w.gaps).forEach(function (g) {
      var miss = Array.isArray(g.missing) ? g.missing.map(function (id) { return titleOf[id] || id; }).join(', ') : '';
      var key = trnStr(g.emp) + '|' + miss;
      if (at[key] === undefined) { at[key] = groups.length; groups.push({ name: g.name, miss: miss, days: [] }); }
      groups[at[key]].days.push(trnStr(g.day));
    });
    groups.forEach(function (g) {
      h += '<div class="tsk-mark late">' + esc(g.name) + ' · ' + g.days.map(esc).join(', ') + ': חסר אישור: ' + esc(g.miss) + '</div>';
    });
    if (!trnList(w.gaps).length && trnN(w.total)) h += '<div class="tsk-ok">✓ כל מי שמשובץ מאושר</div>';
  }
  if (trnList(m.suggestions).length) {
    h += '<div class="tsk-sec-h">💡 הצעות לעדכון רמה (לחיצה שלך כותבת)</div>';
    trnList(m.suggestions).forEach(function (s) {
      var ok = TRN_EMP_RE.test(trnStr(s.emp)) && TRN_SKILL_RE.test(trnStr(s.skillId)) && trnN(s.level) >= 1 && trnN(s.level) <= 3;
      var pend = trnLvl && trnLvl.emp === s.emp && trnLvl.skill === s.skillId;
      h += '<div class="trn-row"><div class="trn-row-t">' + esc(s.name) + ' · ' + esc(s.skillName) + ': רמה ' + trnN(s.have) + ' ← ' + trnN(s.level) + '</div>' +
           '<div class="trn-row-s">לפי: ' + (Array.isArray(s.procs) ? s.procs.map(esc).join(', ') : '') + '</div>';
      if (pend) {
        h += '<div class="trn-confirm"><div class="trn-confirm-t">לעדכן: ' + esc(trnLvl.label) + '</div>';
        if (trnLvl.sending) h += '<div class="tsk-card-s">⏳ נשלח… עוד לא נרשם</div>';
        else h += (trnLvl.wait ? '<div class="tsk-q">⏳ עוד לא נשלח. הרמה לא עודכנה</div>' : '') +
                  '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="trnSendLevel()">' + (trnLvl.wait ? 'שלח שוב' : '✓ כן, לעדכן') + '</button>' +
                  '<button class="btn btn-action" type="button" onclick="trnDrop()">ביטול</button></div>';
        h += trnMsgHtml() + '</div>';
      } else if (ok) {
        h += '<div class="tsk-acts"><button class="btn" type="button" onclick="trnAskLevel(\'' + s.emp + '\',\'' + s.skillId + '\',' + trnN(s.level) + ')">עדכן רמה</button></div>';
      }
      h += '</div>';
    });
  }
  if (trnList(m.cards).length) {
    h += '<div class="tsk-sec-h">מי יודע מה</div><div class="trn-scroll"><table class="trn-table"><tr><th></th>';
    trnList(m.cards).forEach(function (c) { h += '<th>' + esc(c.title) + '</th>'; });
    h += '</tr>';
    trnList(m.people).forEach(function (p) {
      var row = (m.cells && m.cells[p.id]) || {};
      h += '<tr><td class="trn-name">' + esc(p.name) + '</td>';
      trnList(m.cards).forEach(function (c) { h += '<td>' + trnChip(row[c.id] || null) + '</td>'; });
      h += '</tr>';
    });
    h += '</table></div>';
  }
  var due = Array.isArray(m.reviewDue) ? m.reviewDue : [];
  if (due.length) {
    var t2 = {};
    trnList(m.cards).forEach(function (c) { t2[c.id] = c; });
    h += '<div class="tsk-sec-h">כרטיסים שלא נבדקו (יותר מ-90 יום, או בכלל לא)</div>';
    due.forEach(function (id) { var c = t2[id]; if (c) h += '<div class="tsk-mark">' + esc(c.title) + ' · ' + (c.reviewDays < 0 ? 'טרם נבדק' : 'לפני ' + trnN(c.reviewDays) + ' ימים') + '</div>'; });
  }
  var off = trnList(m.off);
  if (off.length) h += '<div class="tsk-sec-h">כרטיסים כבויים (הצוות לא רואה)</div><div class="tsk-mark">' + off.map(function (o) { return esc(o.title); }).join(' · ') + '</div>';
  return h + '</details>';
}
