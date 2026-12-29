/**
 * FREAK TLV — the schedule app · the "📋 משימות" tab (S-TSK v1, 20/10/2026)
 *
 * The manager, 19/10 ("תבנה (מומלץ)"): whoever opens and whoever closes ticks on the phone what was done; the shift summary is written here
 * instead of the form; every task gets a person and a time; managers see on one screen what opened, what closed and what is still
 * open. The server is 29_Tasks.gs (GET tasksMe / mgrTasks, POST taskTick / taskSummary / taskAdd / taskSet / taskStep — 18_StaffApi.gs).
 *
 * Loaded after app.js (index.html), and uses its api(), esc(), openAppModal(), showToast(), clockTapId(), clockOwner(), clockNowText(),
 * AppState and loginGen. app.js calls tasksOpen() when the tab opens, tasksReset() + tskQLoad() + tasksPrefetch() at a login, and
 * tskQWaitingCount() before a logout — each behind a typeof check, so the app works without this file.
 *
 * Rules kept here:
 * - A press is written to the phone's storage BEFORE it is sent (freak_tasks_queue, per person — an identity hash, never the key), and
 *   leaves the phone only when the server recorded it (or says it already did: the same tap id is answered once), or when the server
 *   refused it for good — then it is said on the tab with the server's words until "✕ הבנתי". Nothing is deleted at logout.
 * - "Try again" and "no answer" keep the press: it goes again by itself (every minute while the app is open, and when the network comes
 *   back), with the same tap id. One press at a time, in the order pressed.
 * - A task marked done waits 5 seconds on the phone ("ביטול" sends nothing — as in the count app).
 * - What reaches the screen goes through esc(); nothing typed is ever put inside an onclick (only ids the server's own patterns allow).
 * - Every localStorage access is inside try/catch (iron rule 5); no alert / confirm / prompt (iron rule 4).
 * - The system sends nothing to WhatsApp: "📤 לשלוח לקבוצה" opens the phone's share sheet with the text; the person sends it.
 */

var TSK_Q_KEY = 'freak_tasks_queue';
var TSK_RESEND_MS = 60000;    // a press that waits is sent again this often while the app is open
var TSK_HOLD_MS = 5000;       // a task marked done waits this long: "ביטול" within it sends nothing
var TSK_ANSWERED = 100;       // the tap ids answered lately, kept in the store (another window's copy never comes back)
var TSK_STALE_MS = 60000;     // opening the tab reads again when the last answer is older than this
var TSK_LIST = { OPEN: 'פתיחה', CLOSE: 'סגירה', LATE: 'אתמול' };   // LATE: yesterday's closing list, for whoever closed and did not finish it (APP-59)
var TSK_ST = { DONE: 'בוצע', NOT_DONE: 'לא בוצע', NOT_NEEDED: 'לא צריך', CANCELLED: 'בוטל', OPEN: 'פתוחה', NOT_FOUND: 'לא נמצא' };
var TSK_SOCIAL = 'SOC';       // the server's word on a social media or graphics task (MGT-30)
var TSK_POLL_MS = 60000;      // an open tasks tab reads again this often (a new order task must show without a tap)
var TSK_SOUND_KEY = 'freak_tasks_sound';   // '1' = a sound when a new order task appears on an open screen
var TSK_CARD_RE = /^[A-Z]{2,4}-\d{2,3}$/;
var TSK_TASK_RE = /^TSK-\d{14}-[0-9a-f]{4}$/;
var TSK_KEY_RE = /^[a-z]{1,12}$/;
var TSK_EMP_RE = /^EMP-\d{3}$/;
var TSK_USE_RE = /^USE-\d{2,3}$/;   // B-TSK-1: a use-the-system card
var TSK_USE_ST = { DONE: 'בוצע', FAILED: 'לא הצלחתי', NOT_MINE: 'לא שלי' };
var TSK_URL_RE = /^https:\/\/[^\s"'<>\\]{4,290}$/;

var tskData = null;       // the last tasksMe answer (memory only)
var tskCollection = null;
var tskShop = null;       // STF-14: a shop worker's collection list while it is open: {loading, err, data}. Memory only: parents' names and phones never stay on the phone
var tskAt = 0;            // when it came (Date.now())
var tskState = '';        // '' | 'loading' | 'error'
var tskErr = '';
var tskSeq = 0;           // only the latest read is drawn
var tskQ = [];            // this person's presses the server has not answered, in order: {tapId, action, params, label, deviceAt, holdUntil, wait, tries, why}
var tskRefused = [];      // presses refused for good: {tapId, label, error}
var tskSending = '';      // the tap id on its way ('' = none)
var tskSaid = null;       // the words that were already said beside the press
var tskMsg = null;        // {ok, text} — the last answer's words
var tskFold = {};         // which folds are open: opening, closing, late, add, team, mgr; report = the sheet of a report
var tskWant = '';         // the list an alert led to: scrolled to when it is drawn
var tskPick = '';         // the card whose "not done" reasons are open: "<list>|<id>"
var tskNf = '';           // the order task whose "לא מצאתי" reasons are open (a task id)
var tskNfItems = [];
var tskPollT = 0;         // the timer of the silent re-read while the tab is open (0 = off)
var tskSeenOrders = null; // the ids of the order tasks the last answer held ({id: true}); null = no answer yet (the first read never beeps)
var tskAudio = null;      // the Web Audio context, made on the tap that switches the sound on
var tskDraft = tskDraftNew();
var tskMgrData = null, tskMgrState = '', tskMgrErr = '', tskMgrSeq = 0;
var tskResendT = 0;       // the resend timer (0 = off)
var tskHoldT = 0;         // the timer of a held press

function tskDraftNew() {
  return { notes: {}, add: { text: '', to: 'next', due: 'none', time: '', pic: 'none', names: ['', ''] }, report: { system: '', text: '', screen: '', pic: null }, item: { name: '', why: '', where: '' },
           sum: { calls: '', inc: [], note: '', open: [{ text: '', to: 'next' }] } };
}
function tskEl(id) { return document.getElementById(id); }
function tskList(a) { return Array.isArray(a) ? a.filter(function (x) { return x && typeof x === 'object'; }) : []; }
function tskStr(v) { return String(v == null ? '' : v); }
function tskN(v) { return Number(v) || 0; }
function tskCut(s, n) { s = tskStr(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

/* ---- the queue on the phone ---- */
function tskStoreRead() {
  var o = null;
  try { var raw = window.localStorage.getItem(TSK_Q_KEY); o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
  if (!o || typeof o !== 'object' || o.v !== 1) o = { v: 1, byOwner: {}, refused: {}, answered: [] };
  if (!o.byOwner || typeof o.byOwner !== 'object') o.byOwner = {};
  if (!o.refused || typeof o.refused !== 'object') o.refused = {};
  if (!Array.isArray(o.answered)) o.answered = [];
  if (!Array.isArray(o.dismissed)) o.dismissed = [];
  return o;
}
function tskStoreWrite(o) {
  try {
    var raw = JSON.stringify(o);
    window.localStorage.setItem(TSK_Q_KEY, raw);
    return window.localStorage.getItem(TSK_Q_KEY) === raw;
  } catch (e) { return false; }
}
/** A stored press as the queue keeps it, or null. */
function tskQItem(it) {
  if (!it || typeof it !== 'object' || !/^[A-Za-z0-9-]{8,40}$/.test(tskStr(it.tapId))) return null;
  if (['taskTick', 'taskSummary', 'taskAdd', 'taskSet', 'taskStep', 'taskExample', 'taskUse', 'taskReport', 'itemPropose', 'itemAnswer'].indexOf(it.action) === -1 || !it.params || typeof it.params !== 'object') return null;
  return { tapId: it.tapId, action: it.action, params: it.params, exampleUp: it.exampleUp, label: tskStr(it.label).slice(0, 140), deviceAt: tskStr(it.deviceAt),
           holdUntil: Number(it.holdUntil) || 0, wait: !!it.wait, tries: Number(it.tries) || 0, why: tskStr(it.why) };
}
/**
 * Write this person's queue: the store is read again and merged by tap id (memory ∪ stored, minus what was answered), so two windows
 * of the app never erase each other's presses. Returns false when the phone's storage did not keep it (said on the tab).
 */
var tskNoStore = false;
function tskQSave(answeredId, refusedItem, dropId) {
  var owner = typeof clockOwner === 'function' ? clockOwner() : '';
  if (!owner) return false;
  var o = tskStoreRead();
  if (answeredId) { o.answered.push(answeredId); o.answered = o.answered.slice(-TSK_ANSWERED); }
  var gone = {};
  o.answered.forEach(function (id) { gone[id] = true; });
  if (dropId) gone[dropId] = true;
  var merged = [], seen = {};
  tskQ.concat(tskList(o.byOwner[owner]).map(tskQItem).filter(Boolean)).forEach(function (it) {
    if (gone[it.tapId] || seen[it.tapId]) return;
    seen[it.tapId] = true;
    merged.push(it);
  });
  // the order pressed: memory first (this window's order), then what only the store had
  tskQ = merged;
  if (merged.length) o.byOwner[owner] = merged; else delete o.byOwner[owner];
  Object.keys(tskGone).forEach(function (id) { if (o.dismissed.indexOf(id) === -1) o.dismissed.push(id); });
  o.dismissed = o.dismissed.slice(-TSK_ANSWERED);
  o.dismissed.forEach(function (id) { tskGone[id] = true; });
  var ref = tskRefused.concat(tskList(o.refused[owner]));
  if (refusedItem) ref.push(refusedItem);
  var refSeen = {};
  // review SF5 / N3: the lines of this window and of the store, merged by tap id (a storage that refuses writes never makes one vanish);
  // a tap id that is not of our own pattern is dropped (it would reach an onclick)
  tskRefused = ref.filter(function (r) {
    if (!r || !/^[A-Za-z0-9-]{8,40}$/.test(tskStr(r.tapId)) || refSeen[r.tapId] || tskGone[r.tapId]) return false;
    refSeen[r.tapId] = true; return true;
  }).slice(-20);
  if (tskRefused.length) o.refused[owner] = tskRefused; else delete o.refused[owner];
  tskNoStore = !tskStoreWrite(o);
  return !tskNoStore;
}
/** At a login: this person's stored presses and refusals come back; they are sent at once. */
function tskQLoad() {
  var owner = typeof clockOwner === 'function' ? clockOwner() : '';
  var o = tskStoreRead();
  tskQ = owner ? tskList(o.byOwner[owner]).map(tskQItem).filter(Boolean) : [];
  tskReportBtn(!!owner);
  tskRefused = owner ? tskList(o.refused[owner]).filter(function (r) { return /^[A-Za-z0-9-]{8,40}$/.test(tskStr(r.tapId)); }) : [];
  if (typeof tsfLoad === 'function') tsfLoad();   // load the examples before sending a queued task
  if (tskQ.length) { tskQ.forEach(function (it) { it.why = 'net'; }); tskSendNext(); }
  if (typeof tspLoad === 'function') tspLoad();   // APP-53 (taskpics.js): this person's pictures that wait
}
/** The presses of this person still on the phone (for the logout warning). */
function tskQWaitingCount() { return tskQ.length + (typeof tspWaiting === 'function' ? tspWaiting() : 0) + (typeof tsfWaiting === 'function' ? tsfWaiting() : 0); }
/** Review SF5: did the phone's storage refuse the last write? Then the presses are NOT kept after a logout (the warning says so). */
function tskQLost() { return tskNoStore || (typeof tspNoStore !== 'undefined' && tspNoStore); }

/** A press: kept on the phone first, drawn at once, then sent. hold: wait TSK_HOLD_MS before sending (the task's undo). */
function tskPress(action, params, label, hold) {
  tskReportBlur();
  var it = { tapId: typeof clockTapId === 'function' ? clockTapId() : String(Date.now()) + 'tsk0000', action: action, params: params,
             label: tskStr(label).slice(0, 140), deviceAt: typeof clockNowText === 'function' ? clockNowText() : '',
             holdUntil: hold ? Date.now() + TSK_HOLD_MS : 0, wait: false, tries: 0, why: '' };
  if (action === 'taskAdd' && typeof tsfExampleSent === 'function') it.exampleUp = tsfExampleSent(it.tapId);
  tskQ.push(it);
  tskQSave();
  tskMsg = null;
  tasksRender();
  tskSendNext();
  return it.tapId;
}
/** "ביטול" of a held press: it never left the phone, so it is simply removed. Too late: it is said. */
var tskUndone = '';       // the last press that was taken back: a second tap on its "ביטול" is not "too late"
function tskUndo(tapId) {
  tskReportBlur();        // a form with the focus in it is not drawn again
  var it = tskQ.filter(function (x) { return x.tapId === tapId; })[0];
  if (!it || tskSending === tapId || !(it.holdUntil > Date.now())) {
    if (tapId !== tskUndone && !tskRefused.some(function (r) { return r.tapId === tapId; })) {   // a refusal says more than that
      tskMsg = { ok: false, text: it && it.wait ? 'מאוחר מדי לבטל. זה שמור במכשיר ויישלח לבד.' : 'כבר נשלח. אי אפשר לבטל.' };
      if (tskFold.report) tskReportErr = tskMsg.text;
    }
    tasksRender();
    return false;
  }
  tskUndone = tapId;
  tskQ = tskQ.filter(function (x) { return x.tapId !== tapId; });
  tskQSave(tapId);   // review N2: kept among the answered ids — another window of the phone drops its copy too
  tskMsg = { ok: true, text: 'בוטל — לא נשלח כלום' };
  tasksRender();
  return true;
}
/** "✕ הבנתי" on a refused press. */
var tskGone = {};   // the refusal lines dismissed in this window (merged copies never bring them back)
function tskDismiss(tapId) {
  tskGone[tapId] = true;   // R2-N1: through the merge, so another window's line is never erased and this one never comes back
  tskRefused = tskRefused.filter(function (r) { return r.tapId !== tapId; });
  tskQSave();
  tasksRender();
}

/** What was answered or undone in another window of the phone leaves this window's queue. True when something left. */
function tskDropAnswered() {
  var done = tskStoreRead().answered, n = tskQ.length;
  tskQ = tskQ.filter(function (q) { return done.indexOf(q.tapId) === -1; });
  return tskQ.length < n;
}
/** Send the first press that may go now — one at a time, in order. */
function tskSendNext() {
  if (tskSending) return;
  tskDropAnswered();   // R2-N2, and before a press is asked about
  // a new task that waits for its example steps behind the presses after it: they do not need it
  var waits = function (q) { return q.action === 'taskAdd' && !!q.exampleUp && typeof tsfWaitForExample === 'function' && tsfWaitForExample(q); };
  var left = tskQ.length;
  while (left && waits(tskQ[0])) { tskQ.push(tskQ.shift()); left--; }
  if (tskQ.length && !left) return;
  var now = Date.now(), it = tskQ[0];
  if (!it) { tskTimers(); return; }
  if (it.holdUntil > now) {
    if (!tskHoldT) tskHoldT = setTimeout(function () { tskHoldT = 0; tskSendNext(); }, it.holdUntil - now + 20);
    return;
  }
  if (it.wait && it.nextAt && it.nextAt > now) { tskTimers(); return; }
  var gen = loginGen;
  tskSending = it.tapId;
  var body = {};
  Object.keys(it.params).forEach(function (k) { body[k] = it.params[k]; });
  if (it.action === 'taskAdd' && it.exampleUp) body.hasExample = true;
  body.tapId = it.tapId;
  body.deviceAt = it.deviceAt;
  api(it.action, body, { post: true }).then(function (res) {
    if (gen !== loginGen) return;   // a logout in the meantime: the press stays stored, under its person
    tskSending = '';
    tskAnswer(it, res || {});
  });
}
function tskAnswer(it, res) {
  if (res.success) {
    if (typeof tspAnswered === 'function') tspAnswered(it, res);
    tskQ = tskQ.filter(function (x) { return x.tapId !== it.tapId; });
    tskQSave(it.tapId);
    if (res.lists) { tskData = res; tskAt = Date.now(); tskState = ''; tskSeq++; tskSeenOrders = tskOrderIds(res); }   // a poll already on its way is now older than this answer: dropped
    if (typeof tsfAnswered === 'function') tsfAnswered(it, res);
    if (it.action === 'taskReport' && typeof tspSend === 'function') tspSend();   // its picture goes after it, and needs to know who I am (tskData)
    if (it.action === 'taskTick' && !tskQ.some(function (x) { return x.action === 'taskTick'; }) && typeof alrAgain === 'function') alrAgain();   // the alert of a list that was finished goes now
    if (it.action === 'itemAnswer' && typeof alrAgain === 'function') alrAgain();   // and so does the managers' alert of the proposals
    tskMsg = it.action === 'taskTick' || it.action === 'taskStep' ? null : { ok: true, text: tskStr(res.message) || '✓ נשמר' };   // a tick is seen in its own line: a message above the list would move it from under the finger
    if (tskMsg && (it.action === 'taskExample' || it.params.file)) tskMsg.file = true;
    tasksRender();
    tskSendNext();
    return;
  }
  // review SF6: an action this server does not know is not a refusal of the press — the server is older than this phone (an undo of a
  // release): the press waits on the phone until the server that knows it is back
  var unknown = /^פעולה לא מוכרת/.test(tskStr(res.error));
  if (res.transport || res.retry || unknown) {
    it.wait = true;
    it.tries++;
    it.why = res.transport ? 'net' : 'retry';
    it.nextAt = Date.now() + TSK_RESEND_MS;
    tskQSave();
    tskMsg = { ok: false, text: res.transport ? '⏳ אין קליטה — הסימון שמור במכשיר ויישלח לבד'
                               : unknown ? '⏳ השרת עוד לא מכיר את המשימות — הסימון שמור במכשיר ויישלח כשיחזור'
                               : '⏳ ' + tskStr(res.error) + ' — יישלח שוב בעוד דקה' };
    if (it.action === 'taskExample' || it.params.file) tskMsg.file = true;
    tasksRender();
    tskTimers();
    return;
  }
  // refused for good: off the queue, said with the server's words until "✕ הבנתי"
  if (typeof tspAnswered === 'function') tspAnswered(it, res);
  tskQ = tskQ.filter(function (x) { return x.tapId !== it.tapId; });
  it.why2 = res.error;
  var back = tskDraftBack(it);
  if (typeof tsfAnswered === 'function') tsfAnswered(it, res);
  // review SF7 / R2-SF2: what was typed in a refused summary / task goes back into its form, or onto this line
  tskQSave(it.tapId, { tapId: it.tapId, label: tskCut(it.label + (back ? ' · ' + back : ''), 600), error: tskStr(res.error).slice(0, 200), act: it.action, file: !!it.params.file, exampleLost: it.exampleLost });
  tskMsg = null;
  tasksRender();
  tskSendNext();
  if (it.action === 'taskStep' || it.action === 'taskSet' || it.action === 'itemAnswer') tasksLoad();   // refused because somebody else was first: the list as it is now, not the one from a minute ago
}
/**
 * Review SF7: a summary or a new task the server refused for good is typed text that was never recorded — it goes back into its form
 * (only when that form is empty: nothing typed since is written over), so it can be fixed and sent again. Returns true when it did.
 */
function tskDraftBack(it) {
  var p = it.params || {}, gone = [];
  // a "to" the form can show: next, opener, or a person still on the list; else "next", and who it was is said (R2-SF2 b)
  var toOf = function (to) {
    to = tskStr(to);
    if (!to || to === 'next' || to === 'opener') return to || 'next';
    if (to === 'shop' || to.indexOf('shift:') === 0) return to === 'shop' ? to : 'shift';
    if (!tskData || !Array.isArray(tskData.people)) return to;   // R3-SF1: the list is not loaded yet — never "gone" by a guess
    if (tskList(tskData.people).some(function (x) { return x.id === to; })) return to;
    gone.push(to);
    return 'next';
  };
  var said = function (open, note) {   // the texts themselves, when they cannot go back into the form (R2-SF2 a, c)
    var t = [];
    if (note) t.push('הערה: ' + note);
    tskList(open).forEach(function (x) { if (tskStr(x.text).trim()) t.push('נשאר פתוח: ' + tskStr(x.text)); });
    return t.length ? 'מה שהוקלד: ' + t.join(' · ') : '';
  };
  var blur = function () { try { var a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (e) {} };   // R2-N8
  if (it.action === 'taskSummary') {
    var s = tskDraft.sum;
    var busy = s.calls || s.note || s.inc.length || s.open.some(function (x) { return tskStr(x.text).trim(); });
    var later = tskQ.some(function (x) { return x.action === 'taskSummary' && x.tapId !== it.tapId && tskStr(x.params.day) === tskStr(p.day); });
    // another day's summary never comes back re-dated (a); nor over a later save of the same day still on its way (R3 nit)
    if (busy || later || tskStr(p.day) !== tskDay()) return said(p.open, p.note);
    var open = tskList(p.open).map(function (x) { return { text: tskStr(x.text), to: toOf(x.to) }; });
    tskDraft.sum = { calls: tskStr(p.calls), inc: Array.isArray(p.incidents) ? p.incidents.slice() : [], note: tskStr(p.note),
                     open: open.length ? open : [{ text: '', to: 'next' }] };
    tskFold.closing = true;
    blur();
    return 'מה שהוקלד חזר לטופס' + (gone.length ? ' (מי שנבחר כבר לא ברשימה — חזר כ"המשמרת הבאה")' : '');
  }
  if (it.action === 'taskReport') {
    if (tskStr(tskDraft.report.text).trim()) {   // the form already holds something newer: the refused text stays on this line
      tskReportOldErr('הדיווח הקודם לא נרשם. ', it, ' מה שכתבת בו נמצא בלשונית "משימות".');
      return 'הדיווח שלא נרשם: ' + tskCut(tskStr(p.text), 300);
    }
    tskDraft.report = { system: tskStr(p.system).slice(0, 12), text: tskStr(p.text).slice(0, 300), screen: tskStr(p.screen).slice(0, 60), pic: typeof tspReportBack === 'function' ? tspReportBack(p.pic) : null };
    tskReportErr = 'הדיווח לא נרשם: ' + tskStr(it.why2);
    if (!tskFold.report && typeof showToast === 'function') showToast('הדיווח לא נרשם. מה שכתבת מחכה בכפתור "דיווח תקלה".', 'error');
    blur();
    return 'הטקסט חזר לטופס הדיווח';
  }
  if (it.action === 'itemPropose') {
    var held = tskItemTyped(), was = { name: tskStr(p.name), why: tskStr(p.why), where: tskStr(p.where) };
    if (held) {
      tskReportOldErr('ההצעה הקודמת לא נרשמה. ', it, ' מה שכתבת בה נמצא בלשונית "משימות".');
      return 'ההצעה שלא נרשמה: ' + [was.name, was.why, was.where].filter(Boolean).join(' · ');
    }
    tskDraft.item = was;
    tskReportErr = 'ההצעה לא נרשמה: ' + tskStr(it.why2);
    if (!tskFold.report && typeof showToast === 'function') showToast('ההצעה לא נרשמה. מה שכתבת מחכה בכפתור "דיווח תקלה".', 'error');
    blur();
    return 'הטקסט חזר לטופס ההצעה';
  }
  if (it.action === 'itemAnswer') {
    tskReportErr = 'התשובה לא נרשמה. ' + tskStr(it.why2);
    if (!tskFold.report && typeof showToast === 'function') showToast(tskReportErr, 'error');
    blur();
    return p.note ? 'ההערה: ' + p.note : '';
  }
  if (it.action === 'taskAdd') {
    if (tskStr(tskDraft.add.text).trim()) return said([{ text: p.text }], '');
    var need = Array.isArray(p.need) ? p.need : [], one = need.length === 1;
    var recipient = tskStr(p.to).replace(/^steps:/, '').replace(/^file:/, '');
    tskDraft.add = { text: tskStr(p.text), to: toOf(recipient), due: 'none', time: '', pic: p.file || (!need.length ? 'none' : one ? 'one' : 'many'), names: need.length > 1 ? need.map(tskStr) : ['', ''] };
    tskDraft.add.steps = Array.isArray(p.steps) ? p.steps.join('\n') : '';
    if (p.social) tskDraft.add.kind = TSK_SOCIAL;
    if (tskDraft.add.to === 'shift') {
      tskDraft.add.day = recipient.slice(6, 16);
      tskDraft.add.slot = recipient;
    }
    var restored = tskDraft.add.to === 'shift' ? tskDraft.add.slot : tskDraft.add.to;
    if (restored === recipient) it.restoredTo = recipient;
    tskFold.add = true;
    blur();
    return 'מה שהוקלד חזר לטופס' + (gone.length ? ' (מי שנבחר כבר לא ברשימה — חזר כ"המשמרת הבאה")' : '');
  }
  return '';
}
/** The resend timer runs only while something waits. */
function tskTimers() {
  var waiting = tskQ.some(function (x) { return x.wait; });
  if (waiting && !tskResendT) tskResendT = setInterval(function () { tskQ.forEach(function (x) { x.nextAt = 0; }); tskSendNext(); }, TSK_RESEND_MS);
  if (!waiting && tskResendT) { clearInterval(tskResendT); tskResendT = 0; }
}
try { window.addEventListener('online', function () { tskQ.forEach(function (x) { x.nextAt = 0; }); tskSendNext(); }); } catch (e) {}

/* ---- reading ---- */
function tasksReset() {
  tskCollection = null;
  tskShopClose();
  if (typeof tspReset === 'function') tspReset();
  if (typeof tsfReset === 'function') tsfReset();
  tskWho = {};
  tskData = null; tskAt = 0; tskState = ''; tskErr = ''; tskSeq++; tskQ = []; tskRefused = []; tskSending = ''; tskMsg = null;
  tskReportBtn(false); tskReportErr = ''; tskReportTap = ''; tskReportKind = '';
  tskFold = {}; tskWant = ''; tskPick = ''; tskEdit = ''; tskSumErr = false; tskNf = ''; tskSeenOrders = null; tskDraft = tskDraftNew(); tskMgrData = null; tskMgrState = ''; tskMgrErr = ''; tskMgrSeq++;
  if (tskPollT) { clearInterval(tskPollT); tskPollT = 0; }
  if (tskResendT) { clearInterval(tskResendT); tskResendT = 0; }
  if (tskHoldT) { clearTimeout(tskHoldT); tskHoldT = 0; }
  tskReportDraw();
  ['tskHead', 'tskQueue', 'tskUse', 'tskMine', 'tskLate', 'tskOpening', 'tskClosing', 'tskAdd', 'tskReport', 'tskTeam', 'tskMgr'].forEach(function (id) { var el = tskEl(id); if (el) el.innerHTML = ''; });
  tskBadge();
}
/** The tab opened: draw what is known at once, read again when it is older than a minute. */
function tasksOpen() {
  tasksRender();
  if (typeof trnPrefetch === 'function') trnPrefetch();   // S-TRN: the procedure cards for the "איך?" buttons
  if (!tskData || Date.now() - tskAt > TSK_STALE_MS) tasksLoad();
  tskSendNext();
  if (!tskPollT) tskPollT = setInterval(tasksPoll, TSK_POLL_MS);   // runs until the logout (tasksReset); a hidden page does not read
}
// Older servers still put the whole pre-order in the regular lists.
function tskWaiting(t) {
  if (t.waiting !== undefined) return t.waiting;
  return t.state === TSK_ST.OPEN && t.src === 'ORD' && /^🛒 הזמנה מהאתר [A-Za-z0-9_.-]+ · הזמנה מראש, הסחורה עוד לא הגיעה\. לשמור ללקוח כשהיא מגיעה: /.test(t.text);
}
function tskActive(list) {
  return tskList(list).filter(function (t) { return !tskWaiting(t); });
}

/** The open orders in an answer: {task id: true} for the open tasks of a source (the order tasks), mine or the team's. */
function tskOrderIds(d) {
  var out = {};
  if (!d || !d.tasks) return out;
  tskList(d.tasks.mine).concat(tskList(d.tasks.team)).forEach(function (t) { if (!tskWaiting(t) && t.state === TSK_ST.OPEN && tskStr(t.src) === 'ORD') out[t.id] = true; });
  return out;
}
/** A silent re-read (no "loading" flash): the screen is redrawn, and a NEW order task makes the sound when the person switched it on. */
function tasksPoll() {
  try { if (document.visibilityState === 'hidden') return; } catch (e) {}
  var tabEl = tskEl('tabTasks'), inView = !!tabEl && tabEl.style.display !== 'none';
  if (!inView && !tskFold.report) return;   // only while the tasks tab, or the form of the reports, is in view
  if (inView && window.FreakMyMonth) window.FreakMyMonth.openFixes();   // the corrections of hours are read again with the tasks (23/12)
  if (tskState === 'loading' || tskSending) return;
  var seq = ++tskSeq, gen = loginGen;
  api('tasksMe').then(function (res) {
    if (seq !== tskSeq || gen !== loginGen) return;
    if (!res || !res.success) return;   // a failed poll is not an error on the screen: the next one tries again
    var before = tskSeenOrders, now = tskOrderIds(res), fresh = false;
    Object.keys(now).forEach(function (id) { if (before && !before[id]) fresh = true; });
    tskSeenOrders = now;
    tskData = res; tskAt = Date.now(); tskState = ''; tskErr = '';
    tasksRender();
    if (fresh && inView && tskSoundOn()) tskBeep();
  });
}
function tskSoundOn() { try { return window.localStorage.getItem(TSK_SOUND_KEY) === '1'; } catch (e) { return false; } }
/** Two short beeps. Never throws: a browser that refuses audio just stays silent. */
function tskBeep() {
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!tskAudio) tskAudio = new AC();
    if (tskAudio.state === 'suspended' && tskAudio.resume) tskAudio.resume();
    [0, 0.3].forEach(function (at) {
      var o = tskAudio.createOscillator(), g = tskAudio.createGain();
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, tskAudio.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.4, tskAudio.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, tskAudio.currentTime + at + 0.22);
      o.connect(g); g.connect(tskAudio.destination);
      o.start(tskAudio.currentTime + at); o.stop(tskAudio.currentTime + at + 0.25);
    });
  } catch (e) {}
}
/** The button in the head: the tap itself lets the browser play sound later; it beeps once so the person hears what it will be. */
function tskSoundToggle() {
  var on = !tskSoundOn();
  try { window.localStorage.setItem(TSK_SOUND_KEY, on ? '1' : '0'); } catch (e) {}
  if (on) tskBeep();
  tasksRender();
}
/** Right after a login: the screen is read in the background (the badge on the tab). */
function tasksPrefetch() { tasksLoad(); }
/** The round button at the top of the tab: the tasks and the corrections of hours. */
function tasksReload() { tasksLoad(); if (window.FreakMyMonth) window.FreakMyMonth.openFixes(); }
function tasksLoad() {
  var seq = ++tskSeq, gen = loginGen;
  tskState = 'loading';
  tasksRender();
  api('tasksMe').then(function (res) {
    if (seq !== tskSeq || gen !== loginGen) return;
    if (res && res.success) { tskData = res; tskAt = Date.now(); tskState = ''; tskErr = ''; tskSeenOrders = tskOrderIds(res); if (typeof tspSend === 'function') tspSend(); if (typeof tsfSend === 'function') tsfSend(); }
    else { tskState = 'error'; tskErr = res && res.transport ? 'אין חיבור לשרת — מה שמסומן נשמר במכשיר' : tskStr(res && res.error) || 'שגיאה בטעינה'; }
    tasksRender();
  });
}

/* ---- presses ---- */
function tskDay() { return tskData ? tskStr(tskData.today) : ''; }
function tskListOf(d, list) {
  if (list === TSK_LIST.LATE) return d && d.late ? d.late.list : null;
  return d && d.lists ? (list === TSK_LIST.OPEN ? d.lists.opening : d.lists.closing) : null;
}
/** The day and the list as the server knows them. */
function tskListAt(list) { return list === TSK_LIST.LATE ? { day: tskStr(tskData && tskData.late && tskData.late.day), list: TSK_LIST.CLOSE } : { day: tskDay(), list: list }; }
function tskCardOf(list, id) {
  var l = tskListOf(tskData, list);
  return l ? tskList(l.cards).filter(function (c) { return c.id === id; })[0] || null : null;
}
var tskEdit = '', tskSumErr = false;   // the done line whose buttons were asked back · the summary was pressed with something missing
/** ✓ on a card (found: what the walk-round found, among the card's choices). */
function tskTick(list, id, state, reason, found) {
  if (!tskData || !TSK_CARD_RE.test(tskStr(id)) || !tskListOf(tskData, list)) return;
  var pend = tskPendingOf('card', list, id);
  if (pend && pend.params.state === state && tskStr(pend.params.found) === tskStr(found)) return;
  var card = tskCardOf(list, id), at = tskListAt(list);
  var p = { day: at.day, list: at.list, cardId: id, state: state };
  var note = tskStr(tskDraft.notes[list + '|' + id]).trim();
  if (state === TSK_ST.NOT_DONE) { p.reason = reason; if (note) p.note = note; }
  if (found) p.found = found;
  tskPick = ''; tskEdit = '';
  tskPress('taskTick', p, (state === TSK_ST.DONE ? '✓ ' : '✗ ') + (card ? card.text : id) + (found ? ' · נמצא: ' + found : ''));
}
/** From an alert, the line at the top or a closed phone: the tasks tab, on that list, open. */
function tskOpenList(key) {
  if (key === 'items') { tskItemsOpen(); return; }
  if (['opening', 'closing', 'late'].indexOf(key) === -1) return;
  tskFold[key] = true;
  tskWant = key;
  switchTab('tabTasks');
}
/** ✗ on a card: the reasons open under it (one more tap sends). */
function tskNotDone(list, id) {
  tskReportBlur();
  tskPick = tskPick === list + '|' + id ? '' : list + '|' + id;
  tasksRender();
}
function tskNote(list, id, v) { tskDraft.notes[list + '|' + id] = tskStr(v).slice(0, 80); }
/** A reason chip: "other" needs a few words first (the server checks too). */
function tskReason(list, id, key) {
  tskReportBlur();
  var chip = tskList(tskData && tskData.reasons).filter(function (c) { return c.key === key; })[0];
  if (!chip) return;
  if (chip.note && tskStr(tskDraft.notes[list + '|' + id]).trim().length < 2) {
    tskMsg = { ok: false, text: 'ב"אחר" צריך לכתוב במילה או שתיים למה' };
    tasksRender();
    return;
  }
  tskTick(list, id, TSK_ST.NOT_DONE, key);
}
/** A task: done (held 5 s — "ביטול"), not needed, cancelled (a confirm first). */
function tskTaskSet(id, state) {
  if (tskPendingOf('task', '', id)) return;
  tskReportBlur();
  if (!TSK_TASK_RE.test(tskStr(id))) return;
  var t = tskTaskOf(id);
  if (t && tskWaiting(t) && !tskData.isManager) return;
  var label = (state === TSK_ST.DONE ? '✓ ' : '· ') + state + ': ' + (t ? t.text : '');
  if (state === TSK_ST.CANCELLED) {
    openAppModal('לבטל את המשימה?', (t ? t.text + '\n' : '') + 'המשימה תיסגר לכולם, ויירשם שביטלת אותה.', false, 'לבטל', function () {
      tskPress('taskSet', { taskId: id, state: state }, label);
    });
    return;
  }
  tskPress('taskSet', { taskId: id, state: state }, label, state === TSK_ST.DONE);
}
/** "לא מצאתי" on an order task: the reasons open under it (one more tap sends). */
function tskNfOpen(id) {
  tskReportBlur();
  if (!TSK_TASK_RE.test(tskStr(id))) return;
  tskNf = tskNf === id ? '' : id;
  tskNfItems = [];
  tasksRender();
}
function tskNfItem(id, position, checked) {
  if (tskNf !== id) return;
  tskNfItems[position] = checked;
}
/** A reason of "לא מצאתי": kept on the phone first like every press; "אחר" needs a few words (the server checks too). */
function tskNfPress(id, key) {
  if (tskPendingOf('task', '', id)) return;
  tskReportBlur();
  if (!TSK_TASK_RE.test(tskStr(id)) || !TSK_KEY_RE.test(tskStr(key))) return;
  var chip = tskList(tskData && tskData.notFoundReasons).filter(function (c) { return c.key === key; })[0], t = tskTaskOf(id);
  if (!chip || !t || (tskWaiting(t) && !tskData.isManager)) return;
  var p = { taskId: id, state: TSK_ST.NOT_FOUND, reason: key };
  if (Array.isArray(t.items) && t.items.length > 1) {
    if (tskNf !== id) return;
    p.missingItems = [];
    t.items.forEach(function (s, i) {
      if (tskNfItems[i + 1]) p.missingItems.push(i + 1);
    });
    if (!p.missingItems.length) {
      tskMsg = { ok: false, text: 'צריך לבחור איזה מוצר לא מצאת' };
      tasksRender();
      return;
    }
  }
  var note = tskStr(tskDraft.notes['nf|' + id]).trim();
  if (chip.note && note.length < 2) { tskMsg = { ok: false, text: 'ב"אחר" צריך לכתוב במילה או שתיים למה' }; tasksRender(); return; }
  if (note) p.note = note;
  tskNf = '';
  tskPress('taskSet', p, '🔍 לא נמצא · ' + chip.label + ': ' + t.text);
}
function tskTaskOf(id) {
  if (!tskData || !tskData.tasks) return null;
  var all = tskList(tskData.tasks.mine).concat(tskList(tskData.tasks.team), tskList(tskData.tasks.opening), tskList(tskData.tasks.closing), tskList(tskData.tasks.waiting));
  return all.filter(function (t) { return t.id === id; })[0] || null;
}
/** The drafts: what is typed survives every redraw. */
function tskDraftSet(path, v) {
  var p = tskStr(path).split('.');
  if (path === 'add.steps') tskDraft.add.steps = tskStr(v);
  else if (p[0] === 'add' && ['text', 'to', 'due', 'time', 'pic', 'day', 'slot', 'kind'].indexOf(p[1]) !== -1) {
    tskDraft.add[p[1]] = tskStr(v).slice(0, 120);
    if (p[1] === 'day') tskDraft.add.slot = '';
    if (p[1] === 'slot' && v) tskDraft.add.day = v.slice(6, 16);
  }
  else if (p[0] === 'pic' && /^\d+$/.test(p[1]) && +p[1] < tskDraft.add.names.length) tskDraft.add.names[+p[1]] = tskStr(v).slice(0, 40);
  else if (p[0] === 'sum' && p[1] === 'calls') tskDraft.sum.calls = tskStr(v);
  else if (p[0] === 'sum' && p[1] === 'note') tskDraft.sum.note = tskStr(v).slice(0, 80);
  else if (p[0] === 'report' && (p[1] === 'system' || p[1] === 'text')) tskDraft.report[p[1]] = tskStr(v).slice(0, p[1] === 'text' ? 300 : 12);
  else if (p[0] === 'item' && ['name', 'why', 'where'].indexOf(p[1]) !== -1) tskDraft.item[p[1]] = tskStr(v).slice(0, 200);
  else if (p[0] === 'open' && /^\d+$/.test(p[1]) && tskDraft.sum.open[+p[1]] && (p[2] === 'text' || p[2] === 'to')) tskDraft.sum.open[+p[1]][p[2]] = tskStr(v).slice(0, 120);
}
function tskCalls(d) {
  tskReportBlur();
  var n = parseInt(tskDraft.sum.calls, 10);
  n = (isNaN(n) ? 0 : n) + d;
  tskDraft.sum.calls = String(Math.max(0, Math.min(999, n)));
  tasksRender();
}
function tskInc(key) {
  tskReportBlur();
  if (!TSK_KEY_RE.test(tskStr(key))) return;
  var inc = tskDraft.sum.inc;
  if (key === 'none') tskDraft.sum.inc = inc.indexOf('none') !== -1 ? [] : ['none'];
  else {
    inc = inc.filter(function (k) { return k !== 'none'; });
    tskDraft.sum.inc = inc.indexOf(key) !== -1 ? inc.filter(function (k) { return k !== key; }) : inc.concat([key]);
  }
  tasksRender();
}
function tskOpenLine() {
  tskReportBlur();
  tskDraft.sum.open.push({ text: '', to: 'next' });
  tasksRender();
}
/** 💾 the summary: checked on the phone first (the server checks again), then one press. */
function tskSaveSummary() {
  tskReportBlur();
  var s = tskDraft.sum, err = '';
  var askCalls = tskData.askCalls !== false;
  if (askCalls && !/^\d{1,3}$/.test(tskStr(s.calls).trim())) err = 'כמה שיחות גבייה — מספר (0 אם לא היו)';
  else if (!s.inc.length) err = 'לסמן אם היה אירוע חריג (או "לא היה")';
  if (err) { tskSumErr = true; tasksRender(); var bad = document.querySelector('.tsk-sum .tsk-miss'); if (bad && bad.scrollIntoView) bad.scrollIntoView({ block: 'center' }); return; }   // said beside each field that is missing, all of them at once
  tskSumErr = false;
  var open = s.open.filter(function (x) { return tskStr(x.text).trim().length >= 2; })
    .map(function (x) { return { text: tskStr(x.text).trim(), to: x.to === 'opener' || TSK_EMP_RE.test(tskStr(x.to)) ? x.to : 'next' }; });
  var p = { day: tskDay(), calls: tskStr(s.calls).trim(), incidents: s.inc.slice(), note: tskStr(s.note).trim(), open: open };
  if (!askCalls) delete p.calls;
  tskDraft.sum = { calls: askCalls ? '' : s.calls, inc: [], note: '', open: [{ text: '', to: 'next' }] };
  tskPress('taskSummary', p, '📝 סיכום משמרת' + (open.length ? ' + ' + open.length + ' משימות' : ''));
}
/** What the new task asks to photograph: {need} or {err}. One picture has no name of its own; several are named, so the worker knows what each one is. */
function tskNeedOf(a) {
  if (a.pic === 'one') return { need: ['תמונה'] };
  if (a.pic !== 'many') return { need: [] };
  var names = a.names.map(function (n) { return tskStr(n).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  if (names.length < 2) return { err: 'לכתוב מה יש בכל תמונה, לפחות שתיים' };
  if (names.some(function (n, i) { return names.indexOf(n) !== i; })) return { err: 'שתי תמונות עם אותו שם. לכתוב שם אחר לכל אחת' };
  return { need: names };
}
function tskPicLine() { tskReportBlur(); tskDraft.add.names.push(''); tasksRender(); }
/** ＋ a new task. */
function tskAddTask() {
  tskReportBlur();
  var a = tskDraft.add, text = tskStr(a.text).trim();
  if (text.length < 2) { tskMsg = { ok: false, text: 'לכתוב מה המשימה' }; tasksRender(); return; }
  var to = a.to === 'opener' || a.to === 'next' || TSK_EMP_RE.test(tskStr(a.to)) ? a.to : 'next';
  var due = '';
  if (a.to === 'shift' || a.to === 'shop') {
    var choices = tskData && tskData.shiftChoices;
    to = a.to === 'shop' ? 'shop' : a.slot;
    if (!choices || !to || (to === 'shop' && !choices.now)) {
      tskMsg = { ok: false, text: 'צריך לבחור משמרת' };
      tasksRender();
      return;
    }
  } else if (a.due === 'today' || a.due === 'tomorrow') {
    due = a.due === 'today' ? tskDay() : tskNextDay(tskDay());
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(tskStr(a.time))) due += ' ' + a.time;
  }
  var pic = tskNeedOf(a), p = { text: text, to: to, due: due };
  if (pic.err) { tskMsg = { ok: false, text: pic.err }; tasksRender(); return; }
  if (pic.need.length) p.need = pic.need;
  var file = a.pic === 'video' || a.pic === 'file' ? a.pic : '';
  if (file && typeof tsfOn === 'function' && !tsfOn()) {
    tskMsg = { ok: false, text: 'אי אפשר לשלוח את המשימה כרגע. נסו שוב בהמשך.' };
    tasksRender();
    return;
  }
  if (file) {   // "file:" before the recipient: a server that does not know files refuses the task instead of forgetting what was asked
    p.file = file;
    p.to = 'file:' + to;
  }
  var steps = tskStr(a.steps).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  if (steps.length) {
    if (!tskData || !tskData.taskSteps) { tskMsg = { ok: false, text: 'צריך לרענן את הדף' }; tasksRender(); return; }
    p.steps = steps;
    p.to = 'steps:' + p.to;
  }
  if (tskSocialOk(tskData, a) && a.kind === TSK_SOCIAL) p.social = true;
  tskDraft.add = { text: '', to: a.to, day: a.day, slot: a.slot, due: a.due, time: '', pic: 'none', names: ['', ''] };
  tskPress('taskAdd', p, '＋ ' + text + (pic.need.length ? ' · 📷 ' + pic.need.length : ''));
}
/** MGT-30: may this form mark a social task? The server says so to a manager only, and the task is for one person. */
function tskSocialOk(d, a) { return !!(d && d.socialMark && TSK_EMP_RE.test(tskStr(a.to))); }
function tskNextDay(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tskStr(iso));
  if (!m) return '';
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
function tskFoldSet(name, open) { if (tskMsg && !!tskFold[name] !== !!open && !tskMsg.ok) { tskMsg = null; var old = document.querySelector('#tskHead .tsk-msg'); if (old) old.remove(); } tskFold[name] = !!open; if (name === 'mgr' && open && !tskMgrData && tskMgrState !== 'loading') tskMgrLoad(); }

/* ---- the share text (the person sends it; the system sends nothing) ---- */
function tskCallsText(s) { return tskStr(s.calls) || 'לא נשאל'; }
function tskShareText() {
  if (!tskData) return '';
  var d = tskData, s = d.summary, out = ['סיכום משמרת · ' + tskStr(d.todayLabel) + (s && s.by ? ' · ' + s.by : '')];
  if (s) {
    out.push('שיחות גבייה: ' + tskCallsText(s));
    out.push('אירוע חריג: ' + (Array.isArray(s.incidents) ? s.incidents.join(', ') : ''));
    if (s.note) out.push('הערה: ' + s.note);
  }
  var cl = d.lists && d.lists.closing ? d.lists.closing : { cards: [], done: 0, total: 0 };
  out.push('רשימת סגירה: ' + tskN(cl.done) + ' מתוך ' + tskN(cl.total));
  tskList(cl.cards).forEach(function (c) { if (c.state === TSK_ST.NOT_DONE) out.push('לא בוצע: ' + c.text + (c.reason ? ' (' + c.reason + ')' : '')); });
  // the open lines of this work day's summaries (the task's day is its summary's day — also after midnight)
  tskList(d.tasks && d.tasks.team).forEach(function (t) { if (t.fromSummary && t.day === d.today) out.push('נשאר פתוח: ' + t.text + ' → ' + t.toLabel); });
  return out.join('\n');
}
function tskShare() {
  var text = tskShareText();
  if (!text) return;
  try {
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
  } catch (e) {}
  try { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); } catch (e2) {}
}

/* ---- the managers' fold ---- */
function tskMgrLoad() {
  var seq = ++tskMgrSeq, gen = loginGen;
  tskMgrState = 'loading';
  tasksRender();
  api('mgrTasks').then(function (res) {
    if (seq !== tskMgrSeq || gen !== loginGen) return;
    if (res && res.success) { tskMgrData = res; tskMgrState = ''; tskMgrErr = ''; }
    else { tskMgrState = 'error'; tskMgrErr = res && res.transport ? 'אין חיבור לשרת' : tskStr(res && res.error) || 'שגיאה'; }
    tasksRender();
  });
}

/* ---- drawing ---- */
/** The nav badge: my open tasks + the cards left on my list today. */
function tskBadge() {
  var b = tskEl('tasksBadge');
  if (!b) return;
  var n = 0;
  if (tskData) {
    n += tskActive(tskData.tasks && tskData.tasks.mine).filter(function (t) { return t.state === TSK_ST.OPEN; }).length;
    n += tskN(tskData.use && tskData.use.open);   // B-TSK-1: the use-the-system cards not yet done
    if (tskData.roles && tskData.roles.opening && tskData.lists) n += tskData.lists.opening.left || 0;
    if (tskData.roles && tskData.roles.closing && tskData.lists) n += tskData.lists.closing.left || 0;
    n += tskN(tskData.late && tskData.late.list && tskData.late.list.left);
  }
  if (window.FreakMyMonth) n += window.FreakMyMonth.fixCount();   // corrections of hours that wait for this approver
  b.textContent = n ? String(n) : '';
  b.style.display = n ? 'inline-block' : 'none';
}
/** A section is drawn unless the person is typing in it (the typed text and the cursor stay). */
function tskPut(id, html) {
  var el = tskEl(id);
  if (!el) return;
  var files = typeof tsfOn === 'function' && !!tsfOn();
  var switched = el.tskFilesOn !== files;
  el.tskFilesOn = files;
  var a = document.activeElement;
  if (!switched && a && a !== document.body && typeof el.contains === 'function' && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(tskStr(a.tagName)) && a.type !== 'checkbox') {
    // A closed order must show the stop instruction. The reason is already in tskDraft.
    var orderId = a.dataset && a.dataset.order;
    var order = orderId && tskTaskOf(orderId);
    if (!orderId || (order && order.state === TSK_ST.OPEN)) return;
  }
  el.innerHTML = html;
}
/** The pending press of a card / a task (drawn over the server's state until answered). */
function tskPendingOf(kind, list, id) {
  var hit = null, at = kind === 'card' ? tskListAt(list) : null;
  tskQ.forEach(function (it) {
    if (kind === 'card' && it.action === 'taskTick' && it.params.list === at.list && it.params.cardId === id && it.params.day === at.day) hit = it;
    if (kind === 'task' && it.action === 'taskSet' && it.params.taskId === id) hit = it;
    if (kind === 'use' && it.action === 'taskUse' && it.params.cardId === id) hit = it;
    if (kind === 'item' && it.action === 'itemAnswer' && it.params.id === id) hit = it;
  });
  return hit;
}
function tasksRender() {
  if (typeof tspPrune === 'function') tspPrune();
  if (typeof tsfPrune === 'function') tsfPrune();
  var order = tskNf && tskTaskOf(tskNf);
  if (tskNf && (!order || order.state !== TSK_ST.OPEN)) {
    if (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.order === tskNf) tskReportBlur();
    tskNf = '';
  }
  Object.keys(tskWho).forEach(function (id) {
    var t = tskTaskOf(id), w = tskWho[id];
    if (!t || t.state !== TSK_ST.OPEN || (t.text !== w.text && !tskWhoReady(t.text))) tskWhoRemove(id);
  });
  tskBadge();
  tskReportDraw();
  if (!tskEl('tskHead')) return;
  var d = tskData;
  // the head: the day, the roles, today's events, the sources not read, the last words
  var h = '<div class="tsk-h"><span>📋 ' + esc(d ? d.todayLabel : 'משימות') + '</span>' +
          '<button class="btn btn-action tsk-reload" type="button" onclick="tasksReload()" aria-label="רענון">' + (tskState === 'loading' ? '⏳' : '↻') + '</button></div>';
  if (!d) {
    h += tskState === 'error' ? '<div class="tsk-err">' + esc(tskErr) + '</div>' : '<div class="loader">טוען משימות...</div>';
  } else {
    var r = d.roles || {};
    h += '<div class="tsk-role">' + (r.opening && r.closing ? 'בסידור היום: פתיחה וגם סגירה (שישי — משמרת הבוקר סוגרת)'
         : r.opening ? 'בסידור היום: פתיחה ☀️' : r.closing ? 'בסידור היום: סגירה 🌙'
         : 'היום אין לך פתיחה או סגירה בסידור — אפשר לסמן בשתי הרשימות') + '</div>';
    if (tskList([]).concat(d.events || []).length) h += '<div class="tsk-ev">📅 היום: ' + esc((d.events || []).join(' · ')) + '</div>';
    if (tskState === 'error') h += '<div class="tsk-err">' + esc(tskErr) + '</div>';
    (d.notes || []).forEach(function (n) { h += '<div class="tsk-note">⚠️ ' + esc(n) + '</div>'; });
    h += '<div class="tsk-snd"><button class="btn btn-action" type="button" onclick="tskSoundToggle()">' + (tskSoundOn() ? '🔔 צליל להזמנות מהאתר: דלוק' : '🔕 צליל להזמנות מהאתר: כבוי') + '</button>' +
         '<span class="tsk-card-s"> המסך מתרענן לבד כל דקה כשהוא פתוח</span></div>';
  }
  if (tskMsg) h += '<div class="tsk-msg ' + (tskMsg.ok ? 'ok' : 'no') + '">' + esc(tskMsg.text) + '</div>';
  tskPut('tskHead', h);
  // an answer to a press far down the screen is also said where the eye is (the head may be 1,600 px above)
  if (tskMsg && tskMsg !== tskSaid) {
    var head = tskEl('tskHead'), at = head && head.getBoundingClientRect ? head.getBoundingClientRect() : null;
    if (at && at.bottom < 0 && typeof showToast === 'function') showToast(tskMsg.text, tskMsg.ok ? 'success' : 'error');
  }
  tskSaid = tskMsg;
  tskPut('tskQueue', tskQueueHtml());
  if (!d) { ['tskUse', 'tskMine', 'tskLate', 'tskOpening', 'tskClosing', 'tskAdd', 'tskReport', 'tskTeam', 'tskMgr'].forEach(function (id) { tskPut(id, ''); }); return; }
  tskReadCollection(d);
  tskPut('tskUse', tskUseHtml(d));
  tskPut('tskMine', tskMineHtml(d));
  var r2 = d.roles || {};
  var hm = tskStr(d.now).slice(11, 16);
  var openFirst = r2.opening || (!r2.closing && hm < '16:00');
  if (tskFold.opening === undefined) tskFold.opening = !!openFirst;
  if (tskFold.closing === undefined) tskFold.closing = !!r2.closing || (!r2.opening && hm >= '16:00');
  if (tskFold.late === undefined) tskFold.late = true;
  tskPut('tskLate', d.late && d.late.list ? tskListHtml(d, TSK_LIST.LATE) : '');
  tskPut('tskOpening', tskListHtml(d, TSK_LIST.OPEN));
  tskPut('tskClosing', tskListHtml(d, TSK_LIST.CLOSE) );
  tskPut('tskAdd', tskAddHtml(d));
  tskPut('tskReport', tskList(d.report && d.report.systems).length ? '<button class="btn btn-action tsk-report-b" type="button" onclick="tskReportOpen()">📝 דיווח: תקלה' + (d.items ? ', שיפור או מוצר חדש' : ' או שיפור') + '</button>' : '');
  tskPut('tskTeam', tskTeamHtml(d) + tskGivenHtml(d));
  tskPut('tskFiles', typeof tsfListHtml === 'function' ? tsfListHtml() : '');
  tskPut('tskMgr', (d.isManager || (typeof AppState !== 'undefined' && AppState.isViewer)) ? tskMgrHtml() : '');   // 23/11/2026: a viewer sees the managers' table too (read only)
  if (tskWant) {   // an alert led here
    var to = tskEl({ opening: 'tskOpening', closing: 'tskClosing', late: 'tskLate' }[tskWant]);
    tskWant = '';
    if (to && to.scrollIntoView) to.scrollIntoView({ block: 'start' });
  }
}
function tskQueueHtml() {
  var h = '';
  tskQ.forEach(function (it) {
    if (it.exampleChoice) {
      h += '<div class="tsk-q no" role="alert">' + tsfAskHtml(it) + '</div>';
      return;
    }
    if (typeof tsfHidden === 'function' && tsfHidden(it.action, it.params.file)) return;
    var held = it.holdUntil > Date.now() && tskSending !== it.tapId;
    h += '<div class="tsk-q">' + (held ? '' : '⏳ ') + esc(it.label) +
         (held ? ' <button class="btn btn-action tsk-undo" type="button" onclick="tskUndo(\'' + it.tapId + '\')">↩︎ ביטול</button>'
               : it.wait ? ' · ' + (it.why === 'retry' ? 'יישלח שוב בעוד דקה' : 'ממתין לקליטה — שמור במכשיר') : ' · נשלח…') + '</div>';
  });
  if (tskNoStore && tskQ.length) h += '<div class="tsk-q no">⚠️ הטלפון לא שומר את הסימון — לא לסגור את האפליקציה עד שהוא נשלח</div>';
  tskRefused.forEach(function (r) {
    if (typeof tsfHidden === 'function' && tsfHidden(r.act, r.file)) return;
    h += '<div class="tsk-q no">⚠️ לא נרשם: ' + esc(r.label) + ' — ' + esc(r.error) +
         (r.exampleLost && typeof tsfOn === 'function' && tsfOn() ? ' הקובץ לדוגמה לא חזר לטופס.' : '') +
         ' <button class="btn btn-action" type="button" onclick="tskDismiss(\'' + r.tapId + '\')">✕ הבנתי</button></div>';
  });
  return h;
}
/* ---- A10: the customer of a site order, at a press only. In memory of the open page, never stored on the phone; gone after TEN minutes, at a sign-out and with the task. ---- */
const TSK_WHO_DOOR = 'https://script.google.com/macros/s/AKfycbwaPesMvNhcVo7B4NXsboUhtA5P-8ZMZVkKVmWnm16o_s_S28Vz9MQ06ollCUasQ0Y/exec', TSK_WHO_KEEP = 600000;
const TSK_WHO_ON = false;   // true only once the site orders' script with 15_WhoDoor is live: the live one refuses this question (28/12/2026)
let tskWho = {};
async function tskWhoGet(id) {
  tskReportBlur();
  if (!TSK_TASK_RE.test(tskStr(id)) || (tskWho[id] && tskWho[id].busy)) return;
  const task = tskTaskOf(id);
  if (!task || task.state !== TSK_ST.OPEN) return;
  const pending = { busy: true, text: task.text };
  const put = x => {
    if (tskWho[id] !== pending) return;
    tskWho[id] = Object.assign(x, { text: pending.text });
    tasksRender();
  };
  tskWho[id] = pending;
  tasksRender();
  try {
    const a = await api('orderWho', { id: id }, { post: true });
    if (!a || !a.success) return put({ err: tskStr(a && a.error) || 'פרטי הלקוח לא נטענו. ללחוץ שוב.' });
    if (tskWho[id] !== pending) return;
    const r = await fetchT(TSK_WHO_DOOR, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'who', t: a.ticket }) }, 45000);
    const j = r.ok ? await r.json() : null;
    if (tskWho[id] !== pending) return;
    if (!j || !j.ok) return put({ err: j && j.error === 'NO_ORDER' ? 'ההזמנה לא נמצאה באתר. לפנות למנהל.' : 'פרטי הלקוח לא נטענו. ללחוץ שוב.' });
    put({ name: tskStr(j.name), phone: tskStr(j.phone), wa: /^\d{9,15}$/.test(tskStr(j.wa)) ? j.wa : '', pickup: j.pickup === true });
    const mine = tskWho[id]; setTimeout(() => { if (tskWho[id] === mine) tskWhoHide(id); }, TSK_WHO_KEEP);
  } catch (e) { put({ err: 'אין קליטה. ללחוץ שוב כשיש.' }); }
}
/** out of the memory and off the screen at once: a redraw waits while somebody types in the same part */
function tskWhoRemove(id) {
  delete tskWho[id];
  document.querySelectorAll('.tsk-who').forEach(e => { if (e.dataset.id === id) e.remove(); });
}
function tskWhoHide(id) {
  tskWhoRemove(id);
  tasksRender();
}
/** "it is ready" is said only on the two ordinary tasks of a pick-up, by their own words (05_OrderTasks.js of the site orders): never on a cancelled order, a task for the managers or goods that did not all arrive */
function tskWhoReady(text) { return /^🛒 הזמנה מהאתר \d{3,10} · (להוריד מהמדף|למסור ללקוח): /.test(tskStr(text)) && !/מראש|לא הגיע|בוטל| · משלוח$/.test(tskStr(text)); }
/** the words the person sends by hand, for a pick-up only (SIT-32, SIT-41); the person reads and presses Send in WhatsApp */
function tskWhoText(name, n) {
  const first = tskStr(name).split(' ')[0];
  return 'היי' + (first ? ' ' + first : '') + ', ההזמנה שלך מהאתר (מספר ' + n + ') מוכנה ומחכה לך ב-FREAK TLV בדיזנגוף סנטר. כשמגיעים לאסוף, מראים את מספר ההזמנה או את הקבלה.';
}
function tskWhoHtml(t) {
  const n = (/הזמנה מהאתר (\d{3,10})(?!\d)/.exec(tskStr(t.text)) || [])[1], w = tskWho[t.id];
  if (!TSK_WHO_ON || t.src !== 'ORD' || !n || !(t.canWho || t.canDone || t.canStep) || !TSK_TASK_RE.test(tskStr(t.id))) return '';
  if (!w || w.err) return (w ? '<div class="tsk-mark late" role="alert">' + esc(w.err) + '</div>' : '') + '<div class="tsk-acts"><button class="btn btn-action" type="button" onclick="tskWhoGet(\'' + t.id + '\')">פרטי הלקוח</button></div>';
  if (w.busy) return '<div class="tsk-acts"><button class="btn btn-action" type="button" disabled>פרטי הלקוח נטענים…</button></div>';
  const tel = w.phone.replace(/[^\d+]/g, '');
  return '<div class="tsk-who" data-id="' + t.id + '"><div class="tsk-items-h">הלקוח:</div><div>' + (esc(w.name) || 'אין שם בהזמנה') + '</div><div>' + (tel ? '<a href="tel:' + esc(tel) + '"><bdi dir="ltr">' + esc(w.phone) + '</bdi></a>' : 'אין טלפון בהזמנה') + '</div>' +
    '<div class="tsk-acts">' + (w.pickup && w.wa && tskWhoReady(t.text) ? '<a class="btn tsk-yes" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + w.wa + '?text=' + encodeURIComponent(tskWhoText(w.name, n)) + '">לכתוב ללקוח בוואטסאפ</a>' : '') +
    '<button class="btn btn-action" type="button" onclick="tskWhoHide(\'' + t.id + '\')">להסתיר</button></div></div>';
}
// Overlay just the positions waiting on this phone, even after a fresh read.
function tskStepPending(id) {
  var pending = {};
  tskQ.forEach(function (it) {
    if (it.action === 'taskStep' && it.params.taskId === id) pending[it.params.step] = it.params;
  });
  return pending;
}

function tskStep(id, step, checked) {
  var t = tskTaskOf(id);
  if (!TSK_TASK_RE.test(id) || !t || !t.canStep || (tskWaiting(t) && !tskData.isManager) || !t.stepTicks || tskPendingOf('task', '', id)) return;
  var tick = t.stepTicks[step];
  if (tick === undefined || tskStepPending(id)[step] || checked === !!tick || (tick && !tick.canUndo)) return;
  tskPress('taskStep', { taskId: id, step: step, checked: checked }, (checked ? 'סימון' : 'הסרת סימון') + ' · ' + step + ' · ' + t.text);
}

function tskStepsHtml(t, pending, locked) {
  return '<ol class="tsk-steps">' + t.steps.map(function (s, i) {
    var n = i + 1, tick = t.stepTicks ? t.stepTicks[n] : undefined, wait = pending[n];
    if (tick === undefined || (t.waiting && !t.canStep) || !TSK_TASK_RE.test(t.id)) return '<li>' + esc(s) + '</li>';
    var checked = wait ? wait.checked : !!tick;
    var by = wait ? tskData.me.name : tick && tick.by;
    var disabled = locked || wait || !t.canStep || (tick && !tick.canUndo);
    return '<li><label><input type="checkbox"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') +
      ' onchange="tskStep(\'' + t.id + '\',' + n + ',this.checked)"><span>' + esc(s) +
      (checked && by ? ' · ' + esc(by) : '') + (wait ? ' ⏳' : '') + '</span></label></li>';
  }).join('') + '</ol>';
}

function tskTaskHtml(t, opt) {
  opt = opt || {};
  if (tskWaiting(t) && !t.waiting) {
    t = Object.assign({}, t, { waiting: true, overdue: false, dueLabel: '',
      canWho: t.mine || !!(tskData && tskData.isManager), canDone: false, canStep: false, canNotFound: false });
  }
  var pend = tskPendingOf('task', '', t.id), closed = t.state !== TSK_ST.OPEN;
  var h = '<div class="tsk-task' + (closed ? ' closed' : '') + (t.overdue ? ' late' : '') + '">' +
          '<div class="tsk-task-t">' + esc(t.text) + '</div>' +
          '<div class="tsk-task-s">' + (opt.showTo ? 'ל' + esc(t.toLabel) + ' · ' : '') + 'מאת ' + esc(t.by) +
          (t.dueLabel ? ' · ' + esc(t.dueLabel) : '') + (t.overdue ? ' · <b>' + (t.shiftTask ? 'לא בוצע' : 'באיחור') + '</b>' : '') + '</div>';
  if (!closed && Array.isArray(t.items) && t.items.length) {
    var choose = t.canNotFound && tskNf === t.id && t.items.length > 1;
    h += '<div class="tsk-items-h">' + (choose ? 'מה לא מצאת? צריך לבחור לפחות מוצר אחד' : 'המוצרים בהזמנה:') + '</div>';
    h += '<ul class="tsk-items' + (choose ? ' tsk-steps' : '') + '">' + t.items.map(function (s, i) {
      if (!choose) return '<li>' + esc(s) + '</li>';
      var n = i + 1;
      return '<li><label><input type="checkbox"' + (tskNfItems[n] ? ' checked' : '') +
        ' onchange="tskNfItem(\'' + t.id + '\',' + n + ',this.checked)"><span>' + esc(s) + '</span></label></li>';
    }).join('') + '</ul>';
  }
  var pendingSteps = t.stepTicks ? tskStepPending(t.id) : {};
  if (!closed && Array.isArray(t.steps) && t.steps.length && !(t.canNotFound && tskNf === t.id)) h += tskStepsHtml(t, pendingSteps, !!pend);
  if (!closed) h += tskWhoHtml(t);   // A10: who ordered
  var pics = Array.isArray(t.need) && (t.need.length || t.ask) && typeof tspFormHtml === 'function';   // APP-53: a task that asks for pictures (taskpics.js)
  if (pics && !closed && (opt.noPics || !(t.canDone && t.mine))) h += tspNeedHtml(t);
  var file = t.wantFile && typeof tsfOn === 'function' && !!tsfOn();   // APP-112: a task that asks for a video or a file (taskfiles.js)
  if (file && !closed && (opt.noPics || !(t.canDone && t.mine))) h += tsfNeedHtml(t);
  if (!closed && typeof tsfExampleHtml === 'function' && TSK_TASK_RE.test(tskStr(t.id))) h += tsfExampleHtml(t);
  if (closed) h += '<div class="tsk-task-s">' + esc(t.state) + (t.stateBy ? ' · ' + esc(t.stateBy) : '') + (t.stateAt ? ' · ' + esc(t.stateAt) : '') + '</div>' +
    (t.state === TSK_ST.CANCELLED && t.stateNote ? '<div class="tsk-mark late">⛔ ' + esc(t.stateNote) + '</div>' : '') + (pics ? tspClosedHtml(t) : '') + (file ? tsfClosedHtml(t) : '');   // CST-44: an order cancelled on the site says so
  else if (pend) h += '<div class="tsk-task-s">⏳ ' + esc(pend.params.state) + '…</div>';
  else if (TSK_TASK_RE.test(tskStr(t.id))) {
    var b = '';
    if (pics && !opt.noPics) h += tspFormHtml(t);
    if (file && !opt.noPics) h += tsfFormHtml(t);
    if (t.canDone && !pics && !file && !Object.keys(pendingSteps).length) b += '<button class="btn tsk-yes" type="button" onclick="tskTaskSet(\'' + t.id + '\',\'' + TSK_ST.DONE + '\')">✓ בוצע</button>';
    if (t.canNotNeeded && !(t.canCancel && opt.cancel)) b += '<button class="btn btn-action" type="button" onclick="tskTaskSet(\'' + t.id + '\',\'' + TSK_ST.NOT_NEEDED + '\')">לא צריך</button>';
    if (t.canCancel && opt.cancel) b += '<button class="btn btn-action" type="button" onclick="tskTaskSet(\'' + t.id + '\',\'' + TSK_ST.CANCELLED + '\')">לבטל את המשימה</button>';
    if (t.canNotFound) b += '<button class="btn btn-action tsk-no" type="button" onclick="tskNfOpen(\'' + t.id + '\')">🔍 לא מצאתי</button>';
    if (b) h += '<div class="tsk-acts">' + b + '</div>';
    if (t.canNotFound && tskNf === t.id) {   // the four reasons; "אחר" needs a few words first
      h += '<div class="tsk-chips">';
      tskList(tskData && tskData.notFoundReasons).forEach(function (c) {
        if (!TSK_KEY_RE.test(tskStr(c.key))) return;
        h += '<button class="mgr-chip" type="button" onclick="tskNfPress(\'' + t.id + '\',\'' + c.key + '\')">' + esc(c.label) + '</button>';
      });
    h += '</div><input type="text" data-order="' + t.id + '" maxlength="80" placeholder="במילה או שתיים (חובה ב\'אחר\')" value="' + esc(tskDraft.notes['nf|' + t.id] || '') + '" oninput="tskNote(\'nf\',\'' + t.id + '\', this.value)">';
    }
  }
  return h + '</div>';
}
/* ---- B-TSK-1: "use the system" cards ---- */
/** A press on a use card: done / could not / not mine. Kept on the phone first, like every press here (a card the server no longer shows is not sent). */
function tskUsePress(id, state) {
  if (!tskData || !TSK_USE_RE.test(tskStr(id))) return;
  if (state !== TSK_USE_ST.DONE && state !== TSK_USE_ST.FAILED && state !== TSK_USE_ST.NOT_MINE) return;
  var card = tskList(tskData.use && tskData.use.cards).filter(function (c) { return c.id === id; })[0];
  if (!card || tskPendingOf('use', '', id)) return;
  tskPress('taskUse', { cardId: id, state: state }, '🧭 ' + tskCut(card.title, 60) + ' · ' + state, false);
  if (state === TSK_USE_ST.FAILED && tskReportSystemOk(card.system) && !tskStr(tskDraft.report.text).trim()) {   // "could not" opens the report, the system already chosen
    tskReportOpen(card.system);
  }
}
/** The use cards of this person: the open ones as cards with a link and three buttons, the handled ones as one folded list. */
function tskUseHtml(d) {
  var u = d.use, cards = tskList(u && u.cards).filter(function (c) { return TSK_USE_RE.test(tskStr(c.id)); });   // a card whose id is not the pattern is not drawn
  if (!cards.length) return '';
  var open = cards.filter(function (c) { return !c.state || c.state === TSK_USE_ST.FAILED; });
  // a done card leaves the list at once (a standing decision on every task list); only "not mine" stays, folded, so a mistake can be corrected
  var rest = cards.filter(function (c) { return c.state === TSK_USE_ST.NOT_MINE; });
  var h = '<div class="tsk-sec-h">🧭 לנסות במערכת' + (open.length ? ' · ' + open.length : '') + '</div>';
  if (!open.length) h += '<div class="mgr-empty">אין עכשיו מה לנסות. תודה.</div>';
  open.forEach(function (c) {
    var pend = tskPendingOf('use', '', c.id);
    h += '<div class="tsk-card use' + (pend ? ' pend' : '') + '"><div class="tsk-card-t">' + esc(c.systemLabel) + ' · ' + esc(c.title) + '</div>';
    if (c.how) h += '<div class="tsk-card-s">' + esc(c.how) + '</div>';
    if (c.url && TSK_URL_RE.test(tskStr(c.url))) h += '<a class="btn btn-action" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">פתח ↗</a>';
    if (pend) h += '<div class="tsk-card-s">⏳ ' + esc(pend.params.state) + ' · נשמר במכשיר, נשלח…</div>';
    else if (TSK_USE_RE.test(tskStr(c.id))) {
      if (c.state === TSK_USE_ST.FAILED) h += '<div class="tsk-card-s">✗ לא הצלחת (' + esc(c.at) + ') — אפשר לנסות שוב</div>';
      h += '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="tskUsePress(\'' + c.id + '\',\'' + TSK_USE_ST.DONE + '\')">✓ עשיתי</button>' +
           (c.state === TSK_USE_ST.FAILED ? '' : '<button class="btn tsk-no" type="button" onclick="tskUsePress(\'' + c.id + '\',\'' + TSK_USE_ST.FAILED + '\')">לא הצלחתי</button>') +
           '<button class="btn btn-action" type="button" onclick="tskUsePress(\'' + c.id + '\',\'' + TSK_USE_ST.NOT_MINE + '\')">לא שלי</button></div>';
    }
    h += '</div>';
  });
  if (rest.length) {
    h += '<details class="mgr-fold"><summary>סימנת "לא שלי" · ' + rest.length + '</summary>';
    rest.forEach(function (c) {
      h += '<div class="tsk-use-done">· ' + esc(c.title) + ' · ' + esc(c.state) + ' · ' + esc(c.at) +
           (!tskPendingOf('use', '', c.id) ? ' <button class="btn btn-action" type="button" onclick="tskUsePress(\'' + c.id + '\',\'' + TSK_USE_ST.DONE + '\')">✓ עשיתי בכל זאת</button>' : '') + '</div>';
    });
    h += '</details>';
  }
  return h;
}
/** The managers' view of the same cards: per system, per card, per person (names are in the app as in the rest of this tab; no reasons). */
function tskUseMgrHtml(m) {
  var u = m && m.use;
  if (!u) return '';
  if (tskList(u.cards).length && !tskList(u.cards).some(function (c) { return tskN(c.meant); }) && !(u.notes || []).length) return '';   // cards that are meant for nobody: nothing to say
  var h = '<div class="tsk-sec-h">🧭 שימוש במערכות</div>';
  (u.notes || []).forEach(function (n) { h += '<div class="tsk-note">⚠️ ' + esc(n) + '</div>'; });
  if (!tskList(u.cards).length) return h + '<div class="mgr-empty">אין כרטיסי שימוש פעילים</div>';
  tskList(u.systems).forEach(function (s) { if (tskN(s.meant)) h += '<div class="tsk-card-s"><b>' + esc(s.label) + '</b> · ' + tskN(s.done) + ' מתוך ' + tskN(s.meant) + ' עשו</div>'; });
  var num = {};   // a card is called by its place in the list, in its own line and beside a person
  tskList(u.cards).forEach(function (c, i) {
    num[c.id] = i + 1;
    if (!tskN(c.meant)) return;   // a card that is meant for nobody says nothing
    h += '<div class="tsk-mark"><b>' + (i + 1) + '. ' + esc(c.title) + '</b> · עשו ' + tskN(c.done) + '/' + tskN(c.meant) + (tskN(c.seen) ? ' (נראו במערכת: ' + tskN(c.seen) + ')' : c.check ? '' : ' (סימון עצמי)') +
         (tskN(c.failed) ? ' · לא הצליחו ' + tskN(c.failed) : '') + (tskN(c.notMine) ? ' · לא שלהם ' + tskN(c.notMine) : '') + '</div>';
  });
  var order = [];
  tskList(u.cards).forEach(function (c) { order.push(c.id); });
  tskList(u.people).forEach(function (p) {
    var cells = p.cells || {}, parts = [];
    order.forEach(function (id) {
      var x = cells[id];
      if (!x) return;
      parts.push((x.state === TSK_USE_ST.DONE ? '✓' : x.state === TSK_USE_ST.FAILED ? '✗' : x.state === TSK_USE_ST.NOT_MINE ? '·' : '○') + ' ' + num[id] +
                 (x.state === TSK_USE_ST.DONE && x.seen ? ' (נראה)' : ''));
    });
    h += '<div class="tsk-mark"><b>' + esc(p.name) + '</b> · ' + parts.join(' · ') + '</div>';
  });
  return h;
}
function tskReadCollection(d) {
  if (d.askCalls !== true) { tskCollection = null; return; }
  var guides = window.FreakGuides, tab = tskEl('tabTasks');
  if (!guides || !guides.collectionLink || !tab || tab.style.display === 'none') return;
  if (tskCollection && (tskCollection.loading || tskCollection.url || tskCollection.data === d)) return;
  var request = tskCollection = { data: d, loading: true, url: '' };
  guides.collectionLink().then(function (url) {
    if (tskCollection !== request) return;
    request.loading = false;
    request.url = url;
    if (url) tasksRender();
  });
}

function tskCollectionHtml(d) {
  if (d.shopCollect === true) return '<button class="btn btn-secondary" type="button" onclick="tskShopOpen()">לרשימת הגבייה</button>';
  if (d.askCalls !== true || !tskCollection || !tskCollection.url) return '';
  return '<a class="btn btn-secondary" target="_blank" rel="noopener" href="' + esc(tskCollection.url) + '">לרשימת הגבייה</a>';
}

/* ---- STF-14 (29/12/2026, ACT-57): the collection list of a shop worker, to read only. The schedule's server gives a pass of five minutes, the groups' server
   gives the list. A manager keeps the link to the placement app (tskReadCollection). ---- */
var TSK_SHOP_MS = 60000;
var TSK_SHOP_AGE = 10 * 60 * 1000;
function tskShopNow() {
  return typeof performance === 'undefined' ? 0 : performance.now();
}
function tskShopElapsed(s) {
  return Math.max(tskShopNow() - s.started, Date.now() - s.wall);
}
function tskShopValid(d) {
  function matches(lines, amount) {
    return lines.reduce(function (sum, line) { return sum + Math.round(line.owe * 100); }, 0) === Math.round(amount * 100);
  }
  function kids(list, total) {
    return Array.isArray(list) && list.length > 0 && list.every(function (k) {
      return k && typeof k.name === 'string' && k.name.trim() && Number.isFinite(k.owe) && k.owe !== 0 &&
        typeof k.group === 'string' && Array.isArray(k.months) && k.months.every(function (m) {
          return m && typeof m.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m.month) &&
            Number.isFinite(m.owe) && m.owe > 0 && typeof m.group === 'string';
        }) && (!k.months.length || matches(k.months, k.owe));
    }) && matches(list, total);
  }
  function family(f) {
    return f && typeof f.name === 'string' && f.name.trim() && typeof f.phone === 'string' &&
      Number.isFinite(f.total) && f.total > 0 && kids(f.kids, f.total);
  }
  function old(p) {
    return p && Number.isFinite(p.total) && p.total > 0 && kids(p.kids, p.total) &&
      typeof p.left === 'string' && typeof p.check === 'boolean';
  }
  return d && d.ok === true && typeof d.pastOk === 'boolean' && typeof d.month === 'string' && d.month.trim() &&
    typeof d.readAt === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]) ([01]\d|2[0-3]):[0-5]\d$/.test(d.readAt) &&
    Array.isArray(d.past) && d.past.every(function (p) { return family(p) && old(p); }) &&
    Array.isArray(d.fams) && d.fams.every(function (f) {
      return family(f) && (f.possibleDuplicate === undefined || f.possibleDuplicate === true) && [1,2,3,4].indexOf(f.state) >= 0 && typeof f.until === 'string' &&
        (f.state !== 3 || f.until.trim()) && typeof f.time === 'string' && typeof f.store === 'boolean' &&
        (f.past === null || old(f.past));
    });
}
function tskShopOpen() {
  if (tskShop) clearTimeout(tskShop.timer);
  var my = tskShop = { loading: true, err: '', data: null };
  tskShopDraw();
  var fail = function (text) {
    if (tskShop !== my || !my.loading) return;
    clearTimeout(my.timer);
    my.loading = false;
    my.err = text;
    tskShopDraw();
  };
  var noAnswer = 'אין תשובה. לבדוק את האינטרנט ולנסות שוב.';
  var refused = 'הרשימה לא פתוחה למשתמש שלך. לשאול מנהל.';
  var broken = 'הרשימה לא נטענה. לנסות שוב בעוד רגע.';
  my.timer = setTimeout(function () { fail(noAnswer); }, TSK_SHOP_MS);
  return Promise.resolve().then(function () {
    if (tskShop === my && my.loading) return api('collectPass', {}, { post: true });
  }).then(function (r) {
    if (tskShop !== my || !my.loading) return;
    if (r && r.transport) return fail(noAnswer);
    if (r && r.success && r.none) return fail(refused);
    if (!r || !r.success || !r.pass || !TSK_URL_RE.test(tskStr(r.api))) return fail(broken);
    return fetchT(r.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'guides', a: 'shopCollect', p: r.pass }) }, TSK_SHOP_MS)
      .then(function (x) { return x.json(); }).then(function (o) {
        if (tskShop !== my || !my.loading) return;
        if (!tskShopValid(o)) return fail(o && o.code === 'NO_ACCESS' ? refused : broken);
        clearTimeout(my.timer);
        my.loading = false;
        my.data = o;
        my.started = tskShopNow();
        my.wall = Date.now();
        my.timer = setTimeout(tskShopAge, TSK_SHOP_AGE);
        tskShopDraw();
      });
  }).catch(function () { fail(noAnswer); });
}
function tskShopAge() {
  if (!tskShop || !tskShop.data) return;
  var line = tskEl('tskShopTime');
  if (line) line.innerHTML = tskShopTime(tskShop);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', tskShopAge);
function tskShopTime(s) {
  var stamp = s.data.readAt;
  var text = 'עודכן ב-' + stamp.slice(8, 10) + '/' + stamp.slice(5, 7) + ' ' + stamp.slice(11);
  if (tskShopElapsed(s) >= TSK_SHOP_AGE)
    text += ' · עברו 10 דקות מאז העדכון. <button class="btn" type="button" onclick="tskShopOpen()">לטעון שוב</button>';
  return text;
}
function tskShopClose() {
  if (tskShop) clearTimeout(tskShop.timer);
  tskShop = null;
  tskShopDraw();
}
function tskShopDraw() {
  var box = tskEl('tskShopSheet');
  if (!box) return;
  box.innerHTML = tskShop ? tskShopHtml(tskShop) : '';
  box.style.display = tskShop ? 'flex' : 'none';
}
function tskShopHtml(s) {
  var h = '<div class="mgr-sheet"><div class="mgr-sheet-h"><b id="tskShopT">רשימת הגבייה</b><button class="mgr-x" type="button" aria-label="סגור" onclick="tskShopClose()">✕</button></div>';
  if (s.loading) return h + '<div class="loader" role="status">טוען את הרשימה…</div></div>';
  if (s.err) return h + '<div class="tsk-err" role="alert">' + esc(s.err) + '</div><button class="btn" type="button" onclick="tskShopOpen()">לנסות שוב</button></div>';
  var d = s.data;
  h += '<div id="tskShopTime" role="status">' + tskShopTime(s) + '</div>';
  if (!d.pastOk) h += '<div class="tsk-note" role="alert">חוב ישן אחד או יותר לא נקרא. לבדוק עם מנהל.</div>';
  if (d.pastOk && !d.fams.length && !d.past.length) h += '<div class="mgr-empty">אין חובות פתוחים כרגע</div>';
  d.fams.forEach(function (f) { h += tskShopRow(f, tskShopWhen(f)); });
  if (d.past.length) h += '<div class="tsk-sec-h">עזבו את החוג ונשאר חוב</div>';
  d.past.forEach(function (p) { h += tskShopRow(p, (p.left ? 'עזבו ב־' + tskStr(p.left) : '') + (p.check ? (p.left ? '. ' : '') + TSK_SHOP_CHECK : '')); });
  return h + '</div>';
}
var TSK_SHOP_CHECK = 'נרשם תשלום אחרי העזיבה. לבדוק עם מנהל לפני שמתקשרים';
function tskShopWhen(f) {
  var at = f.time ? ' בשעה ' + tskStr(f.time) : '';
  return f.state === 4 ? 'כבר טופל היום' : f.state === 3 ? 'לא להתקשר לפני ' + tskStr(f.until) + at : f.state === 1 ? (f.store ? 'אמרו שיבואו לשלם היום' : 'לחזור אליהם היום') + at : '';
}
function tskShopKids(list, past) {
  return list.map(function (k) {
    var lines = k.months.length ? k.months : [k];
    return lines.map(function (m) {
      var period = m.month ? m.month.slice(5) + '/' + m.month.slice(0, 4) : (past ? 'חוב ישן, החודש לא רשום' : 'החודש לא רשום');
      var sum = m.owe < 0 ? 'זכות ₪' + Math.abs(m.owe) : '₪' + m.owe;
      return esc(k.name) + ' · ' + esc(m.group || 'הקבוצה לא רשומה') + ' · ' + (m.owe < 0 ? '' : period + ' · ') + sum;
    }).join('<br>');
  }).join('<br>');
}
/** One family: who, how much, the phone as a button that dials, whose debt it is. */
function tskShopRow(f, note) {
  var tel = /^0\d{7,9}$/.test(tskStr(f.phone)) ? tskStr(f.phone) : '';
  return '<div class="tsk-card"><div class="tsk-card-t">' + esc(f.name) + ' · ₪' + tskN(f.total) + '</div>' +
    (f.possibleDuplicate ? '<div class="tsk-card-s"><b>ייתכן שזו אותה משפחה</b></div>' : '') +
    (note ? '<div class="tsk-card-s"><b>' + esc(note) + '</b></div>' : '') + '<div class="tsk-card-s">' + tskShopKids(f.kids, f.check !== undefined) + '</div>' +
    (f.past ? '<div class="tsk-card-s">חוב ישן בנפרד<br>' + tskShopKids(f.past.kids, true) + (f.past.check ? '<br>' + TSK_SHOP_CHECK : '') + '</div>' : '') +
    (tel ? '<a class="btn btn-action" href="tel:' + tel + '">📞 <span dir="ltr">' + tel + '</span></a>' : '<div class="tsk-card-s">אין מספר טלפון' + (f.phone ? ' תקין: <span dir="ltr">' + esc(f.phone) + '</span>' : '') + '</div>') + '</div>';
}

function tskMineHtml(d) {
  var mine = tskActive(d.tasks && d.tasks.mine);
  var link = tskCollectionHtml(d);
  var h = '<div class="tsk-sec-h">המשימות שלי</div>' + link;
  if (!mine.length && !link) return h + '<div class="mgr-empty">אין משימות בשבילך כרגע</div>';
  var one = function (t) { return tskTaskHtml(t, { cancel: true, showTo: t.earlierShift }); };
  var social = mine.filter(function (t) { return t.src === TSK_SOCIAL; });   // MGT-30, MGR-31: one list, and these in a box of their own in it
  h += mine.filter(function (t) { return t.src !== TSK_SOCIAL; }).map(one).join('');
  if (social.length) h += '<div class="tsk-soc"><div class="tsk-sec-h">סושיאל וגרפיקה</div>' + social.map(one).join('') + '</div>';
  return h;
}
function tskCardHtml(d, list, c, n) {
  var pend = tskPendingOf('card', list, c.id);
  var state = pend ? pend.params.state : c.state;
  var cls = state === TSK_ST.DONE ? ' done' : state === TSK_ST.NOT_DONE ? ' notdone' : '';
  // 25/12 (APP-79): a line that is done is one row with who and when; "לשנות" brings its buttons back. One that still asks "what was found" stays open
  var key = list + '|' + c.id, asks = (c.choices || []).length && !(pend ? pend.params.found : /נמצא/.test(tskStr(c.note) + tskStr(c.found)));
  if (state === TSK_ST.DONE && tskEdit !== key && tskPick !== key && !asks && !(list === TSK_LIST.OPEN && /^OPN-0[79]$/.test(c.id)))
    return '<div class="tsk-card done slim' + (pend ? ' pend' : '') + '"><span class="tsk-slim-t">✓ ' + n + '. ' + esc(c.text) + '</span><span class="tsk-card-s">' + (pend ? (pend.wait ? 'שמור במכשיר, יישלח' : 'נשמר…') : esc(c.by) + ' ' + esc(c.at)) + '</span>' +
      (pend || c.retired || !TSK_CARD_RE.test(tskStr(c.id)) ? '' : '<button class="link-btn" type="button" onclick="tskReportBlur();tskEdit=\'' + list + '|' + c.id + '\';tasksRender()">לשנות</button>') + '</div>';
  var h = '<div class="tsk-card' + cls + (pend ? ' pend' : '') + '"><div class="tsk-card-t">' + n + '. ' + esc(c.text) + '</div>';
  // S-TRN (15/11, training.js): "איך?" opens the procedure card that explains this task card (nothing when none does, or until the cards are here)
  if (typeof trnHowHtml === 'function' && !c.retired) h += trnHowHtml(c.id);
  if (pend) h += '<div class="tsk-card-s">⏳ ' + esc(state) + ' · נשמר במכשיר, נשלח…</div>';
  else if (c.state) h += '<div class="tsk-card-s">' + (c.state === TSK_ST.DONE ? '✓ ' : '✗ ') + esc(c.state) + (c.reason ? ' · ' + esc(c.reason) : '') +
                         (c.note ? ' · ' + esc(c.note) : '') + ' · ' + esc(c.by) + ' ' + esc(c.at) + '</div>';
  if (TSK_CARD_RE.test(tskStr(c.id)) && !c.retired) {
    h += '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="tskTick(\'' + list + '\',\'' + c.id + '\',\'' + TSK_ST.DONE + '\')">✓ בוצע</button>' +
         '<button class="btn tsk-no" type="button" onclick="tskNotDone(\'' + list + '\',\'' + c.id + '\')">✗ לא בוצע</button></div>';
    if (tskPick === list + '|' + c.id) {
      h += '<div class="tsk-why"><div class="tsk-why-h">למה לא בוצע?</div><div class="tsk-chips">';
      tskList(d.reasons).forEach(function (rc) {
        if (!TSK_KEY_RE.test(tskStr(rc.key))) return;
        h += '<button class="mgr-chip" type="button" onclick="tskReason(\'' + list + '\',\'' + c.id + '\',\'' + rc.key + '\')">' + esc(rc.label) + '</button>';
      });
      h += '</div><input type="text" maxlength="80" placeholder="הערה קצרה (לא חובה; ב&quot;אחר&quot; — חובה)" value="' + esc(tskDraft.notes[list + '|' + c.id] || '') +
           '" oninput="tskNote(\'' + list + '\',\'' + c.id + '\', this.value)"></div>';
    }
    if ((c.choices || []).length && state === TSK_ST.DONE) {
      h += '<div class="tsk-found">נמצא משהו? ';
      c.choices.forEach(function (ch, i) {
        h += '<button class="mgr-chip" type="button" onclick="tskTick(\'' + list + '\',\'' + c.id + '\',\'' + TSK_ST.DONE + '\',\'\',tskChoice(\'' + list + '\',\'' + c.id + '\',' + i + '))">' + esc(ch) + '</button>';
      });
      h += '</div>';
    }
  }
  // card 7 of the opening: the tasks given to whoever opens; card 9: last evening's summary and today's events
  if (list === TSK_LIST.OPEN && c.id === 'OPN-07') {
    var forOpen = tskActive(d.tasks && d.tasks.opening);
    h += forOpen.length ? '<div class="tsk-inline">' + forOpen.map(function (t) { return tskTaskHtml(t); }).join('') + '</div>'
                        : '<div class="tsk-card-s">אין עוד משימות לפתיחה היום</div>';
  }
  if (list === TSK_LIST.OPEN && c.id === 'OPN-09') {
    var ls = d.lastSummary;
    h += '<div class="tsk-card-s">' + (ls ? 'מהסגירה האחרונה (' + esc(ls.by) + ' ' + esc(ls.at) + '): ' + esc((ls.incidents || []).join(', ')) +
         (ls.note ? ' · ' + esc(ls.note) : '') : 'אין סיכום מהסגירה האחרונה באפליקציה') + '</div>';
  }
  return h + '</div>';
}
/** The choice of a card by its place (the text itself never goes inside an onclick). */
function tskChoice(list, id, i) {
  var c = tskCardOf(list, id);
  return c && c.choices ? tskStr(c.choices[i]) : '';
}
function tskListHtml(d, list) {
  var l = tskListOf(d, list), key = list === TSK_LIST.OPEN ? 'opening' : list === TSK_LIST.LATE ? 'late' : 'closing';
  var cards = tskList(l.cards);
  var done = cards.filter(function (c) { var p = tskPendingOf('card', list, c.id); return (p ? p.params.state : c.state) === TSK_ST.DONE; }).length;
  var h = '<details class="mgr-fold tsk-list"' + (tskFold[key] ? ' open' : '') + ' ontoggle="tskFoldSet(\'' + key + '\', this.open)">' +
          '<summary>' + (list === TSK_LIST.OPEN ? '☀️ רשימת פתיחה' : list === TSK_LIST.LATE ? '🌙 רשימת הסגירה של אתמול' : '🌙 רשימת סגירה') + ' · ' + done + '/' + cards.length + '</summary>';
  if (list === TSK_LIST.CLOSE) {
    var forClose = tskActive(d.tasks && d.tasks.closing);
    if (forClose.length) h += '<div class="tsk-sec-h">משימות למי שסוגר היום</div>' + forClose.map(function (t) { return tskTaskHtml(t); }).join('');
  }
  cards.forEach(function (c, i) { h += tskCardHtml(d, list, c, i + 1); });
  if (list === TSK_LIST.CLOSE) h += tskSummaryHtml(d);
  return h + '</details>';
}
function tskToOptions(d, sel) {
  var h = '<option value="next"' + (sel === 'next' ? ' selected' : '') + '>המשמרת הבאה (' + esc(d.nextShift) + ')</option>' +
          '<option value="opener"' + (sel === 'opener' ? ' selected' : '') + '>' + esc(d.openerNext) + '</option>';
  var shown = false;
  tskList(d.people).forEach(function (p) {
    if (!TSK_EMP_RE.test(tskStr(p.id))) return;
    if (sel === p.id) shown = true;
    h += '<option value="' + p.id + '"' + (sel === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
  });
  // R3-SF1: a chosen person the list does not hold (not loaded, or left) is still shown, selected — what is sent is what is seen
  if (TSK_EMP_RE.test(tskStr(sel)) && !shown) h += '<option value="' + sel + '" selected>' + sel + ' (לא ברשימה)</option>';
  return h;
}
function tskSummaryHtml(d) {
  var s = d.summary, sd = tskDraft.sum;
  var pend = tskQ.some(function (it) { return it.action === 'taskSummary' && it.params.day === tskDay(); });
  var h = '<div class="card tsk-sum"><div class="tsk-sec-h">📝 סיכום משמרת</div>';
  if (pend) h += '<div class="tsk-card-s">⏳ הסיכום נשמר במכשיר ונשלח…</div>';
  if (s) {
    h += '<div class="tsk-ok">✓ נשמר ' + esc(s.at) + ' · ' + esc(s.by) + ' · שיחות גבייה: ' + esc(tskCallsText(s)) + ' · ' + esc((s.incidents || []).join(', ')) +
         (s.note ? ' · ' + esc(s.note) : '') + '</div>' +
         '<button class="btn tsk-share" type="button" onclick="tskShare()">📤 לשלוח לקבוצה</button>' +
         '<div class="tsk-card-s">שמירה נוספת למטה מתקנת את הסיכום (האחרון קובע). המשימות שכבר נפתחו ממנו נשארות — לא לכתוב אותן שוב.</div>';
  }
  if (d.askCalls !== false) {
    var calls = tskStr(sd.calls).trim();
    var error = calls ? 'כתבת מספר לא תקין. יש לכתוב מספר שלם בין 0 ל 999.' : 'חסר מספר. לא היו? כותבים 0.';
    h += '<label>כמה שיחות גבייה?</label>' + tskCollectionHtml(d) + (tskSumErr && !/^\d{1,3}$/.test(calls) ? '<div class="tsk-miss">' + error + '</div>' : '') + '<div class="tsk-num">' +
       '<button class="btn btn-action" type="button" onclick="tskCalls(-1)">−</button>' +
       '<input type="text" inputmode="numeric" value="' + esc(sd.calls) + '" oninput="tskDraftSet(\'sum.calls\', this.value)">' +
       '<button class="btn btn-action" type="button" onclick="tskCalls(1)">＋</button></div>';
  }
  h += '<label>היה אירוע חריג?</label>' + (tskSumErr && !sd.inc.length ? '<div class="tsk-miss">לסמן מה היה, או "לא היה".</div>' : '') + '<div class="tsk-chips">';
  tskList(d.incidents).forEach(function (c) {
    if (!TSK_KEY_RE.test(tskStr(c.key))) return;
    h += '<button class="mgr-chip' + (sd.inc.indexOf(c.key) !== -1 ? ' on' : '') + '" type="button" onclick="tskInc(\'' + c.key + '\')">' + esc(c.label) + '</button>';
  });
  h += '</div><label>הערה קצרה — בלי שמות של לקוחות</label><input type="text" maxlength="80" value="' + esc(sd.note) + '" oninput="tskDraftSet(\'sum.note\', this.value)">';
  h += '<label>מה נשאר פתוח? כל שורה תהיה משימה</label>';
  sd.open.forEach(function (o, i) {
    h += '<div class="tsk-open"><input type="text" maxlength="120" placeholder="מה נשאר" value="' + esc(o.text) + '" oninput="tskDraftSet(\'open.' + i + '.text\', this.value)">' +
         '<select onchange="tskDraftSet(\'open.' + i + '.to\', this.value)">' + tskToOptions(d, o.to) + '</select></div>';
  });
  h += '<button class="link-btn" type="button" onclick="tskOpenLine()">＋ עוד שורה</button>';
  h += '<button class="btn" type="button" onclick="tskSaveSummary()">💾 שמור סיכום</button>';
  return h + '</div>';
}
function tskShiftHtml(choices, a) {
  if (!choices) return '<div class="tsk-err">צריך לרענן את הדף</div>';
  if (a.to === 'shop') {
    if (choices.now) return '';
    var next = choices.next;
    return '<div class="tsk-card-s">אין צוות בחנות עכשיו</div>' + (next ?
      '<button type="button" class="mgr-chip" onclick="tskReportBlur();tskDraftSet(\'add.to\',\'shift\');tskDraftSet(\'add.slot\',\'' + esc(next.to) + '\');tasksRender()">המשמרת הבאה · ' +
      esc(next.label) + ' · ' + esc(next.start) + '</button>' : '');
  }
  var day = choices.days.filter(function (x) { return x.day === a.day; })[0] || choices.days[0];
  var h = '<label>יום</label><select onchange="tskReportBlur();tskDraftSet(\'add.day\',this.value);tasksRender()">' +
    choices.days.map(function (x) {
      return '<option value="' + x.day + '"' + (day === x ? ' selected' : '') + '>' + esc(x.label) + '</option>';
    }).join('') + '</select>';
  var slots = day.slots;
  if (!day.published) {
    h += '<div class="tsk-card-s">הסידור עוד לא פורסם</div>';
    slots = [{ to: 'shift:' + day.day + ':all', label: 'כל המשמרות ביום הזה' }];
  }
  if (!slots.length) return h + '<div class="tsk-card-s">אין משמרות ביום הזה</div>';
  h += '<label>משמרת</label><select onchange="tskReportBlur();tskDraftSet(\'add.slot\',this.value);tasksRender()"><option value="">לבחור משמרת</option>';
  return h + slots.map(function (s) {
    return '<option value="' + esc(s.to) + '"' + (a.slot === s.to ? ' selected' : '') + '>' +
      esc(s.label) + (s.empty ? ' · אין שיבוץ' : '') + '</option>';
  }).join('') + '</select>';
}

function tskAddHtml(d) {
  var a = tskDraft.add;
  var h = '<details class="mgr-fold"' + (tskFold.add ? ' open' : '') + ' ontoggle="tskFoldSet(\'add\', this.open)"><summary>＋ משימה חדשה</summary>' +
          '<label>מה צריך לעשות?</label><input type="text" maxlength="120" value="' + esc(a.text) + '" oninput="tskDraftSet(\'add.text\', this.value)">' +
          '<label>למי?</label><select onchange="tskReportBlur();tskDraftSet(\'add.to\', this.value);tasksRender()">' + tskToOptions(d, a.to) +
          (d.shiftChoices ? '<option value="shift"' + (a.to === 'shift' ? ' selected' : '') + '>משמרת ביום שנבחר</option>' +
           '<option value="shop"' + (a.to === 'shop' ? ' selected' : '') + '>מי שבחנות עכשיו</option>' : '') + '</select>';
  if (tskSocialOk(d, a)) h += '<label>סוג המשימה</label><div class="tsk-chips">' + [['', 'רגילה'], [TSK_SOCIAL, 'סושיאל וגרפיקה']].map(function (x) {
    return '<button class="mgr-chip' + (tskStr(a.kind) === x[0] ? ' on' : '') + '" type="button" onclick="tskReportBlur();tskDraftSet(\'add.kind\',\'' + x[0] + '\');tasksRender()">' + x[1] + '</button>';
  }).join('') + '</div>';
  var shift = a.to === 'shift' || a.to === 'shop';
  if (shift) h += tskShiftHtml(d.shiftChoices, a);
  else h += '<label>עד מתי?</label><div class="tsk-chips">';
  var late = tskStr(d.now).slice(0, 10) !== tskStr(d.today);   // after midnight the work day has ended: no "היום" (R3 nit)
  if (late && a.due === 'today') a.due = 'none';
  if (!shift) [['today', 'היום'], ['tomorrow', 'מחר'], ['none', 'בלי תאריך']].filter(function (x) { return !(late && x[0] === 'today'); }).forEach(function (x) {
    h += '<button class="mgr-chip' + (a.due === x[0] ? ' on' : '') + '" type="button" onclick="tskReportBlur();tskDraftSet(\'add.due\',\'' + x[0] + '\');tasksRender()">' + x[1] + '</button>';
  });
  if (!shift) h += '</div>' + (a.due === 'none' ? '' : '<label>שעה (לא חובה)</label><input type="time" value="' + esc(a.time) + '" oninput="tskDraftSet(\'add.time\', this.value)">');
  if (d.taskSteps) h += '<label>שלבים (לא חובה)</label><textarea rows="3" placeholder="שלב בכל שורה" oninput="tskDraftSet(\'add.steps\',this.value)">' + esc(tskStr(a.steps)) + '</textarea>';
  var files = typeof tsfOn === 'function' && !!tsfOn();
  var pic = !files && (a.pic === 'video' || a.pic === 'file') ? 'none' : a.pic;
  h += '<label>' + (files ? 'מה צריך לקבל בחזרה?' : 'צריך תמונה?') + '</label><div class="tsk-chips">' + [['none', files ? 'כלום' : 'בלי תמונה'], ['one', 'תמונה אחת'], ['many', 'כמה תמונות']].concat(files ? [['video', 'סרטון'], ['file', 'קובץ']] : []).map(function (x) {
         return '<button class="mgr-chip' + (pic === x[0] ? ' on' : '') + '" type="button" onclick="tskReportBlur();tskDraftSet(\'add.pic\',\'' + x[0] + '\');tasksRender()">' + x[1] + '</button>';
       }).join('') + '</div>' +
       (a.pic === 'many' ? '<label>מה יש בכל תמונה?</label>' + a.names.map(function (n, i) {
         return '<input type="text" class="tsp-name" maxlength="40" aria-label="תמונה ' + (i + 1) + '" placeholder="' + (['למשל: צד קדמי', 'למשל: צד אחורי'][i] || 'עוד תמונה') + '" value="' + esc(n) + '" oninput="tskDraftSet(\'pic.' + i + '\', this.value)">';
       }).join('') + '<button class="link-btn" type="button" onclick="tskPicLine()">＋ עוד תמונה</button>' : '') +
       (pic === 'none' ? '' : '<div class="tsk-card-s">אי אפשר לסגור את המשימה כבוצעה בלי ' + ({ one: 'התמונה', many: 'כל התמונות', video: 'הסרטון', file: 'הקובץ' }[pic]) + '. מי שמגיש יכול גם לכתוב תשובה.</div>') +
       (files ? tsfAddHtml() : '') +
       '<button class="btn" type="button" onclick="tskAddTask()">שלח משימה</button>' +
       '<div class="tsk-card-s">כולם רואים מי נתן את המשימה; מי שנתן אותה ומנהלים יכולים לבטל אותה.</div></details>';
  return h;
}
/* ---- B-TSK-1 slice 2: "דיווח: תקלה או שיפור" ---- */
/** Is this system one the server offered? (the id is never typed: a list) */
function tskReportSystemOk(id) {
  return !!tskData && !!tskData.report && tskList(tskData.report.systems).some(function (s) { return s.id === id; });
}
/** The screen that is open now, by its name in the bottom bar. */
function tskScreenNow() {
  var nav = [].slice.call(document.querySelectorAll('.nav-item')).filter(function (n) { return n.classList.contains('active'); })[0];
  var i = nav && nav.querySelector ? nav.querySelector('i') : null, name = i ? tskStr(i.parentNode.textContent).replace(i.textContent, '').trim() : '';
  var week = tskEl('mgrBuildSheet');
  return { tab: nav ? nav.getAttribute('data-tab') : '', name: week && week.style.display === 'flex' ? name + ' · אירועי השבוע' : name };
}
var tskReportErr = '', tskReportTap = '', tskReportHtmlNow = '';
var tskReportKind = '';   // which kind of the form is open: '' = a fault or an idea, 'item' = a new item for the shop (BUY-04), once the server knows it (tskData.items)
/** The button in the top bar, on every screen of whoever is signed in. */
function tskReportBtn(on) { var b = tskEl('btnReport'); if (b) b.style.display = on ? '' : 'none'; }
/** Where the report is about. A text that was already started keeps the screen it was started on. */
function tskReportFrom(system, screen) {
  var r = tskDraft.report, at = tskScreenNow();
  if (tskStr(r.text).trim() || r.pic) return;
  r.screen = screen || at.name;
  r.system = system || { tabTasks: 'S-TSK', tabSkills: 'S-TRN', tabGuides: 'S-GRP' }[at.tab] || 'S-WS';
  if (tskData && tskData.report && !tskReportSystemOk(r.system)) r.system = 'OTHER';
}
/** The one form of a report (APP-59), over any screen. */
function tskReportOpen(system, screen) {
  var r = tskDraft.report;
  tskReportFrom(system, screen);
  tskReportErr = ''; tskReportTap = '';
  tskReportKind = !system && !tskStr(r.text).trim() && !r.pic && tskItemTyped() ? 'item' : '';   // what was already started
  tskFold.report = true;
  tasksRender();
  tskReportRead();
}
/** The form tells what was answered and what waits: an answer older than a minute is read again when it opens, and while it is open like the tasks tab. */
function tskReportRead(now) {
  if (!tskPollT) tskPollT = setInterval(tasksPoll, TSK_POLL_MS);
  if (tskState !== 'loading' && (now || !tskData || Date.now() - tskAt > TSK_STALE_MS)) tasksLoad();
}
/** A press was refused after the person began to write the next one: that one stays in the form, and the refusal is said over it. */
function tskReportOldErr(what, it, where) {
  tskReportErr = what + tskStr(it.why2).replace(/\.?$/, '.') + where;
  if (!tskFold.report && typeof showToast === 'function') showToast(tskReportErr, 'error');
}
function tskReportClose() { tskReportBlur(); tskFold.report = false; tasksRender(); }
function tskReportBlur() { try { var a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (e) {} }
/** The send: kept on the phone first like every press; the form is emptied at once and the text comes back if the server refuses for good. */
function tskReportSend() {
  var r = tskDraft.report, rep = tskData && tskData.report || {}, text = tskStr(r.text).trim(), min = tskN(rep.min) || 5;
  tskReportBlur();
  if (tskReportTap && !text && !r.pic) return;   // the second tap of a double press: it was sent, and it is said
  tskReportErr = tskList(rep.systems).length && !tskReportSystemOk(r.system) ? 'צריך לבחור על איזו מערכת הדיווח' :
                 text.length < min ? 'צריך לכתוב במילה או שתיים מה קרה (לפחות ' + min + ' תווים)' : '';
  if (tskReportErr) { tasksRender(); return; }
  var p = { system: r.system, text: text.slice(0, 300) };
  if (r.screen) p.screen = tskStr(r.screen).slice(0, 60);
  if (r.pic) p.pic = tspReportKeep(r.pic, p.screen);
  tskDraft.report = { system: r.system, text: '', screen: r.screen, pic: null };
  tskReportTap = tskPress('taskReport', p, '📝 דיווח · ' + (p.screen || p.system), false);
  tasksRender();
}
/* ---- BUY-04 (28/12/2026): the second kind of the form, "הצעה למוצר חדש" (33_Reports.gs, 2). Any staff member proposes; a manager also sees here what waits and answers. ---- */
var TSK_ITEM = { ORDER: 'נזמין', LATER: 'לא עכשיו' };
function tskItemTyped() { var i = tskDraft.item; return !!(i.name + i.why + i.where).trim(); }
function tskReportKindSet(kind) { tskReportBlur(); tskReportKind = kind; tskReportErr = ''; tskReportTap = ''; tasksRender(); }
/** From the managers' alert or a closed phone: the form, on what waits, read now (the alert may be newer than the last read). */
function tskItemsOpen() {
  tskReportKind = 'item'; tskReportErr = ''; tskReportTap = '';
  tskReportFrom();
  tskFold.report = true;
  tasksRender();
  tskReportRead(true);
}
function tskItemSend() {
  var i = tskDraft.item, p = { name: i.name.trim() };
  tskReportBlur();
  if (tskReportTap && !tskItemTyped()) return;   // the second tap of a double press: it was sent, and it is said
  tskReportErr = p.name.length < 2 ? 'צריך לכתוב את שם המוצר' : '';
  if (tskReportErr) { tasksRender(); return; }
  if (i.why.trim()) p.why = i.why.trim();
  if (i.where.trim()) p.where = i.where.trim();
  tskDraft.item = { name: '', why: '', where: '' };
  tskReportTap = tskPress('itemPropose', p, '💡 הצעה למוצר · ' + p.name, false);
  tasksRender();
}
/** A manager's answer. It is final, so it waits five seconds on the phone like a task that was marked done. */
function tskItemSay(id, word) {
  var x = tskList(tskData && tskData.items && tskData.items.waiting).filter(function (y) { return y.id === id; })[0];
  if (!TSK_TASK_RE.test(id) || (word !== TSK_ITEM.ORDER && word !== TSK_ITEM.LATER) || tskPendingOf('item', '', id)) return;
  if (!x) {   // it was answered while a note was typed here
    tskReportBlur();
    tskReportErr = 'כבר יש תשובה להצעה הזאת.';
    tasksRender();
    return;
  }
  var p = { id: id, answer: word }, note = tskStr(tskDraft.notes['item|' + id]).trim();
  if (note) p.note = note;
  tskReportErr = '';
  tskReportTap = tskPress('itemAnswer', p, 'תשובה להצעה · ' + tskCut(x.name, 60) + ': ' + word, true);
  tasksRender();
}
/** What waits for a manager's answer, the oldest first. */
function tskItemWaiting(items) {
  var list = tskList(items.waiting);
  if (!Array.isArray(items.waiting)) return '';
  return '<div class="tsk-sec-h">מחכות לתשובה שלך' + (list.length ? ' · ' + list.length : '') + '</div>' + (list.length ? '' : '<div class="tsk-card-s">אין הצעות שמחכות.</div>') + list.map(function (x) {
    if (!TSK_TASK_RE.test(tskStr(x.id))) return '';
    var it = tskPendingOf('item', '', x.id), held = it && it.holdUntil > Date.now() && tskSending !== it.tapId;
    return '<div class="tsk-rep" data-k="' + x.id + '"><b>' + esc(x.name) + '</b> · ' + esc(x.by) + ' · ' + esc(x.at) + (x.why ? '<div>' + esc(x.why) + '</div>' : '') + (x.where ? '<div>איפה יש: ' + esc(x.where) + '</div>' : '') +
      (it ? '<div class="tsk-msg ok">' + esc(it.params.answer) + ' · ' + (held ? 'נשלח עוד רגע <button class="btn btn-action tsk-undo" type="button" onclick="tskUndo(\'' + it.tapId + '\')">↩︎ ביטול</button>' : it.wait ? 'שמור במכשיר ויישלח לבד' : 'נשלח…') + '</div>'
          : '<input type="text" maxlength="' + (tskN(items.noteMax) || 80) + '" aria-label="הערה" placeholder="הערה קצרה (לא חובה)" value="' + esc(tskDraft.notes['item|' + x.id] || '') + '" oninput="tskNote(\'item\',\'' + x.id + '\',this.value)">' +
            '<div class="tsk-item-acts">' + [TSK_ITEM.ORDER, TSK_ITEM.LATER].map(function (w) { return '<button class="btn' + (w === TSK_ITEM.LATER ? ' btn-secondary' : '') + '" type="button" onclick="tskItemSay(\'' + x.id + '\',\'' + w + '\')">' + w + '</button>'; }).join('') + '</div>') + '</div>';
  }).join('');
}
function tskItemForm(items) {
  var i = tskDraft.item, field = function (key, label, max, hint) {
    return '<label for="tskItem_' + key + '">' + label + '</label><input type="text" id="tskItem_' + key + '" maxlength="' + max + '" placeholder="' + hint + '" value="' + esc(i[key]) + '" oninput="tskDraftSet(\'item.' + key + '\', this.value)">';
  };
  return field('name', 'איזה מוצר?', tskN(items.nameMax) || 80, 'שם המוצר') + field('why', 'למה כדאי? (לא חובה)', tskN(items.whyMax) || 160, 'למשל: ביקשו אותו השבוע') +
         field('where', 'ספק או קישור (לא חובה)', tskN(items.whereMax) || 200, 'איפה ראית אותו') + '<div class="tsk-card-s">לא כותבים שם או טלפון של לקוח.</div><button class="btn" type="button" onclick="tskItemSend()">לשלוח הצעה</button>';
}
/** My proposals and what was answered. */
function tskItemMine() {
  var h = '';
  tskQ.filter(function (x) { return x.action === 'itemPropose'; }).reverse().forEach(function (it) {
    h += '<div class="tsk-rep"><b>' + (it.wait ? '⏳ שמור במכשיר ויישלח לבד' : '⏳ נשלח…') + '</b><div>' + esc(it.params.name) + '</div></div>';
  });
  tskList(tskData && tskData.items && tskData.items.mine).forEach(function (x) {
    var order = x.answer === TSK_ITEM.ORDER;
    h += '<div class="tsk-rep' + (order ? ' done' : '') + '"><b>' + (order ? '✓ ' : '') + esc(x.answer || 'מחכה לתשובה') + (x.note ? ': ' + esc(x.note) : '') + '</b> · ' + esc(x.at) + '<div>' + esc(x.name) + '</div></div>';
  });
  return h ? '<div class="tsk-sec-h">ההצעות שלי</div>' + h : '';
}
/** Where a press of this kind is now, or "" while a held answer says it in its own line. */
function tskItemWay() {
  var it = tskQ.filter(function (x) { return x.tapId === tskReportTap; })[0], stuck = tskQ[0] && tskQ[0].wait;
  if (!it) return tskMsg && tskMsg.ok ? tskMsg.text : '✓ נשמר';
  if (it.action === 'itemAnswer') return '';
  return (stuck ? 'ההצעה עוד לא נשלחה. היא תישלח לבד. ' : 'ההצעה נשלחת. ') + (tskNoStore ? 'לא לסגור את האפליקציה עד שהיא מתקבלת.' : 'שמור במכשיר.');
}
/** My reports: what waits on this phone, then what the server holds, the newest first. */
function tskReportMine() {
  var h = '', mine = tskList(tskData && tskData.report && tskData.report.mine);
  tskQ.filter(function (x) { return x.action === 'taskReport'; }).reverse().forEach(function (it) {
    h += '<div class="tsk-rep"><b>' + (it.wait ? '⏳ שמור במכשיר ויישלח לבד' : '⏳ נשלח…') + '</b><div>' + esc(tskCut(it.params.text, 90)) + '</div></div>';
  });
  mine.forEach(function (x) {
    var done = tskStr(x.handled);
    h += '<div class="tsk-rep' + (done ? ' done' : '') + '"><b>' + (done ? '✓ טופל' + (/^(כן|v|V|✓|x|X)$/.test(done) ? '' : ': ' + esc(done)) : 'התקבל') + '</b> · ' + esc(x.at) + (x.screen ? ' · ' + esc(x.screen) : '') +
         '<div>' + esc(tskCut(x.text, 90)) + '</div></div>';
  });
  return h ? '<div class="tsk-sec-h">הדיווחים שלי</div>' + h : '';
}
/** Where a report that was pressed is now. It is sent only when there is a connection, and after what was pressed before it. */
function tskReportWay() {
  var stuck = tskQ[0] && tskQ[0].wait ? tskQ[0].why : '', off = false;
  try { off = navigator.onLine === false; } catch (e) {}
  if (off || stuck === 'net') return tskNoStore ? 'אין חיבור, והדיווח עוד לא נשלח. לא לסגור את האפליקציה עד שהוא מתקבל.' : 'הדיווח שמור במכשיר ויישלח כשיהיה חיבור.';
  if (stuck) return tskNoStore ? 'הדיווח עוד לא נשלח. לא לסגור את האפליקציה עד שהוא מתקבל.' : 'הדיווח שמור במכשיר ויישלח לבד.';
  return tskNoStore ? 'הדיווח נשלח. לא לסגור את האפליקציה עד שהוא מתקבל.' : 'הדיווח שמור במכשיר ונשלח.';
}
/** What is said at the top of the sheet: a refusal, or where the last press is. */
function tskReportSaid() {
  var item = tskReportKind === 'item' && !!(tskData && tskData.items), way = '';
  if (tskReportErr) return '<div class="tsk-msg no" role="alert">' + esc(tskReportErr) + '</div>';
  if (tskReportTap && !tskRefused.some(function (r) { return r.tapId === tskReportTap; })) way = item ? tskItemWay() : tskQ.some(function (x) { return x.tapId === tskReportTap; }) ? tskReportWay() : '✓ הדיווח התקבל. תודה!';
  return way ? '<div class="tsk-msg ok" role="status">' + esc(way) + '</div>' : '';
}
/** The sheet itself. */
function tskReportHtml() {
  var rep = tskData && tskData.report || {}, r = tskDraft.report, max = tskN(rep.max) || 300, items = tskData && tskData.items, item = tskReportKind === 'item' && (!tskData || !!items);
  var h = '<div class="mgr-sheet tsk-report"><div class="mgr-sheet-h"><b id="tskReportT">' + (items || item ? 'דיווח או הצעה' : 'דיווח תקלה או שיפור') + '</b><button class="mgr-x" type="button" aria-label="סגור" onclick="tskReportClose()">✕</button></div>';
  if (items) h += '<div class="tsk-chips" role="group" aria-label="מה לשלוח?">' + [['', 'תקלה או שיפור'], ['item', 'הצעה למוצר חדש']].map(function (k) {
    return '<button class="mgr-chip' + (tskReportKind === k[0] ? ' on' : '') + '" type="button" aria-pressed="' + (tskReportKind === k[0]) + '" onclick="tskReportKindSet(\'' + k[0] + '\')">' + k[1] + '</button>';
  }).join('') + '</div>';
  h += '<div id="tskReportMsg">' + tskReportSaid() + '</div>';
  if (item) {
    if (!items) h += '<div class="tsk-card-s">' + (tskState === 'error' ? esc(tskErr) : 'ההצעות נטענות…') + '</div>';
    else h += tskItemWaiting(items) + tskItemForm(items) + tskItemMine() + tskReportMine();
    return h + '</div>';
  }
  if (r.screen) h += '<div class="tsk-card-s">המסך: <b>' + esc(r.screen) + '</b></div>';
  if (tskList(rep.systems).length) {
    h += '<label for="tskReportSys">על איזו מערכת?</label><select id="tskReportSys" onchange="tskDraftSet(\'report.system\', this.value)"><option value="">לבחור מערכת…</option>';
    tskList(rep.systems).forEach(function (s) {
      if (!/^[A-Za-z0-9-]{1,12}$/.test(tskStr(s.id))) return;
      h += '<option value="' + esc(s.id) + '"' + (r.system === s.id ? ' selected' : '') + '>' + esc(s.label) + '</option>';
    });
    h += '</select>';
  }
  h += '<label for="tskReportText">מה קרה או מה כדאי לשפר?</label>' +
       '<textarea id="tskReportText" maxlength="' + max + '" placeholder="בלי שמות של לקוחות" oninput="tskDraftSet(\'report.text\', this.value)">' + esc(r.text) + '</textarea>' +
       (typeof tspReportPicHtml === 'function' ? tspReportPicHtml(r.pic) : '') +
       '<button class="btn" type="button" onclick="tskReportSend()">לשלוח</button>' + tskReportMine() + (items ? tskItemMine() : '');
  return h + '</div>';
}
/**
 * Drawn over everything, also before the tasks were read. A sheet that did not change is left alone. While a field has the focus only what is said at the top is
 * drawn, and the rest when the field is left; while a finger is down nothing is, so that a tap never loses its button. The place on the screen stays.
 */
var tskReportDown = false, tskReportT = 0, tskReportKindWas = '', tskReportLast = '';
function tskReportDraw() {
  var box = tskEl('tskReportSheet'), h = tskFold.report ? tskReportHtml() : '';
  if (!box) return;
  tskReportWatch(box);
  box.style.display = h ? 'flex' : 'none';
  if (h === tskReportHtmlNow && (h === '' || box.innerHTML)) return;
  if (h && tskReportHtmlNow && tskReportDown) return;
  var a = document.activeElement, mine = !!h && !!a && a !== document.body && typeof box.contains === 'function' && box.contains(a);
  var said = typeof box.querySelector === 'function' ? box.querySelector('#tskReportMsg') : null, place = h && said && tskReportKindWas === tskReportKind ? tskReportPlace(box) : null;
  if (mine && (/^(TEXTAREA|SELECT)$/.test(tskStr(a.tagName)) || (a.tagName === 'INPUT' && a.type === 'text'))) {
    if (said && said.dataset.now !== tskReportSaid()) { said.dataset.now = said.innerHTML = tskReportSaid(); if (place) place(true); }
    return;
  }
  var press = mine && a.getAttribute('onclick');
  tskReportHtmlNow = h;
  tskReportKindWas = tskReportKind;
  box.innerHTML = h;
  said = h && typeof box.querySelector === 'function' ? box.querySelector('#tskReportMsg') : null;
  if (said) said.dataset.now = tskReportSaid();
  if (place) place();
  if (press) [].forEach.call(box.querySelectorAll('button'), function (b) { if (b.getAttribute('onclick') === press) b.focus({ preventScroll: true }); });   // a keyboard stays on its button
}
/** Remembers what is seen now in the sheet; the function it returns, called after the drawing, brings that back to the same height. */
function tskReportPlace(box) {
  var sheet = box.firstElementChild, all = function () { return [].slice.call(box.querySelectorAll('[data-k], input, textarea, select')); };
  var key = function (e) { return e.id || e.getAttribute('data-k') || ''; }, top = sheet.scrollTop, from = sheet.getBoundingClientRect().top;
  var seen = all().filter(function (e) { return key(e) && e.getBoundingClientRect().bottom > from + 60; }).map(function (e) { return { key: key(e), y: e.getBoundingClientRect().top }; });
  return function (typing) {
    var now = {};
    sheet = box.firstElementChild;
    if (sheet.scrollTop !== top) sheet.scrollTop = top;
    all().forEach(function (e) { now[key(e)] = e; });
    var here = seen.filter(function (x) { return now[x.key]; }), at = here.filter(function (x) { return x.key === tskReportLast; })[0] || here[0];   // where the person was last, else the first that is seen
    if ((top || typing) && at) sheet.scrollTop += now[at.key].getBoundingClientRect().top - at.y;
  };
}
function tskReportWatch(box) {
  if (box.tskWatched) return;
  box.tskWatched = true;
  var later = function () { clearTimeout(tskReportT); tskReportT = setTimeout(tskReportDraw, 100); };   // after the click that made the field lose the focus
  box.addEventListener('focusout', later);
  box.addEventListener('focusin', function (e) { var row = e.target.closest('[data-k]'); tskReportLast = row ? row.getAttribute('data-k') : e.target.id; });
  box.addEventListener('pointerdown', function () { tskReportDown = true; });
  ['pointerup', 'pointercancel'].forEach(function (e) { document.addEventListener(e, function () { if (tskReportDown) { tskReportDown = false; later(); } }, true); });
}
function tskTeamHtml(d) {
  var tasks = d.tasks || {}, team = tskActive(tasks.team);
  var waiting = tasks.waiting || tskList(tasks.team).filter(tskWaiting);
  var h = '';
  if (waiting.length) {
    h += '<details class="mgr-fold"' + (tskFold.waiting ? ' open' : '') + ' ontoggle="tskFoldSet(\'waiting\', this.open)"><summary>מחכות לסחורה · ' + waiting.length + '</summary>';
    waiting.forEach(function (t) { h += tskTaskHtml(t, { showTo: true }); });
    h += '</details>';
  }
  // 28/12/2026 (Chris): a worker does not see other people's tasks. Here only the shift's that stand nowhere else on the screen; a manager sees every one.
  if (!d.isManager) {
    var listed = tskList(tasks.opening).concat(tskList(tasks.closing)).map(function (t) { return t.id; });
    team = team.filter(function (t) { return t.forRole && !t.mine && listed.indexOf(t.id) === -1; });
    if (!team.length) return h;
  }
  h += '<details class="mgr-fold"' + (tskFold.team ? ' open' : '') + ' ontoggle="tskFoldSet(\'team\', this.open)"><summary>📋 ' + (d.isManager ? 'כל המשימות הפתוחות' : 'משימות של המשמרת') + ' · ' +
          team.length + '</summary>';
  if (!team.length) h += '<div class="mgr-empty">אין משימות פתוחות</div>';
  team.forEach(function (t) { h += tskTaskHtml(t, { showTo: true, cancel: true, noPics: t.mine }); });   // the pictures of my own task are taken in "mine"
  return h + '</details>';
}
/** Review SF8: the tasks I gave — open, and closed in the last week with how (done / not needed / cancelled) and by whom. */
function tskGivenHtml(d) {
  var given = tskActive(d.tasks && d.tasks.given);
  if (!given.length) return '';
  var h = '<details class="mgr-fold"' + (tskFold.given ? ' open' : '') + ' ontoggle="tskFoldSet(\'given\', this.open)"><summary>📤 משימות שנתתי · ' +
          given.length + '</summary>';
  given.forEach(function (t) { h += tskTaskHtml(t, { showTo: true, cancel: true, noPics: true }); });   // it is handed in from "mine" or from the list of the open tasks
  return h + '</details>';
}
function tskMgrHtml() {
  var h = '<details class="mgr-fold"' + (tskFold.mgr ? ' open' : '') + ' ontoggle="tskFoldSet(\'mgr\', this.open)"><summary>🛠 מסך מנהלים — היום ו-7 ימים</summary>';
  h += '<button class="btn btn-action fold-reload" type="button" onclick="tskMgrLoad()">' + (tskMgrState === 'loading' ? '⏳ טוען…' : '↻ רענון') + '</button>';
  if (tskMgrState === 'error') h += '<div class="tsk-err">' + esc(tskMgrErr) + '</div>';
  var m = tskMgrData;
  if (!m) return h + '</details>';
  (m.notes || []).forEach(function (n) { h += '<div class="tsk-note">⚠️ ' + esc(n) + '</div>'; });
  var miss = [];   // APP-59: the lists nobody finished, in one place, and who was in that shift
  tskList(m.days).forEach(function (x) {
    [['opening', 'פתיחה'], ['closing', 'סגירה']].forEach(function (k) {
      var l = x[k[0]] || {};
      if (l.missing) miss.push(x.label + ' · ' + k[1] + ' · סומנו ' + (tskN(l.total) - tskN(l.left)) + ' מתוך ' + tskN(l.total) + ' · ' + (l.nobody ? 'אף אחד לא היה משובץ' : 'במשמרת: ' + (l.who || []).join(', ')));
    });
  });
  if (miss.length) h += '<div class="tsk-sec-h">רשימות שלא הושלמו · ' + miss.length + '</div>' + miss.map(function (t) { return '<div class="tsk-mark late">' + esc(t) + '</div>'; }).join('');
  h += tskUseMgrHtml(m);
  tskList(m.days).forEach(function (x) {
    var cls = x.red ? ' red' : x.empty ? ' empty' : x.waiting ? ' wait' : ' ok';
    var sum = x.summary ? '📝 ' + esc(x.summary.at) + ' · ' + esc(x.summary.by) : x.red ? '🔴 בלי סיכום' : x.waiting ? '⏳ עוד אין סיכום (אדום מ-' + esc(m.redAt) + ')' :
              x.saturday ? 'שבת' : x.empty ? 'אין סימונים' : '';
    h += '<div class="tsk-day' + cls + '"><div class="tsk-day-h"><b>' + esc(x.label) + '</b> · ' + sum + '</div>' +
         '<div class="tsk-card-s">☀️ פתיחה ' + tskN(x.opening.done) + '/' + tskN(x.opening.total) + (x.opening.by.length ? ' · ' + esc(x.opening.by.join(', ')) + ' ' + esc(x.opening.first) : '') +
         ' · 🌙 סגירה ' + tskN(x.closing.done) + '/' + tskN(x.closing.total) + (x.closing.by.length ? ' · ' + esc(x.closing.by.join(', ')) + ' ' + esc(x.closing.last) : '') + '</div>';
    tskList(x.opening.marks).concat(tskList(x.closing.marks)).forEach(function (k) {
      h += '<div class="tsk-mark">' + (k.state === TSK_ST.NOT_DONE ? '✗ ' : '⚠️ ') + esc(k.text) + ' · ' + esc(k.reason) + (k.note ? ' · ' + esc(k.note) : '') + ' · ' + esc(k.by) + '</div>';
    });
    if (x.summary) h += '<div class="tsk-mark">' + ['שיחות גבייה: ' + tskCallsText(x.summary), (x.summary.incidents || []).join(', '), tskStr(x.summary.note)].filter(Boolean).map(esc).join(' · ') + '</div>';
    h += '</div>';
  });
  var dn = tskList(m.done);
  if (dn.length) {   // 17/11: a done task leaves every list at once; this is where a manager sees what was done, for whom and by whom
    h += '<div class="tsk-sec-h">✓ בוצעו לאחרונה · ' + tskN(m.doneCount != null ? m.doneCount : dn.length) + '</div>';
    dn.forEach(function (t) {
      h += '<div class="tsk-mark">' + esc(t.text) + ' · ל' + esc(t.toLabel) + ' · מאת ' + esc(t.by) + ' · סומן ' + esc(t.stateBy) +
           ' ' + esc(t.stateAt) + (t.stateNote ? ' · ' + esc(t.stateNote) : '') + (Array.isArray(t.pics) && typeof tspClosedHtml === 'function' ? tspClosedHtml(t) : '') + (typeof tsfClosedHtml === 'function' ? tsfClosedHtml(t) : '') + '</div>';
    });
  }
  var ca = tskList(m.closedAlerts);
  if (ca.length) {   // APP-122: an alert that was closed is on nobody's screen; what, who closed it and when is here only, folded
    h += '<details class="mgr-fold"' + (tskFold.closed ? ' open' : '') + ' ontoggle="tskFoldSet(\'closed\', this.open)"><summary>🔔 התראות שנסגרו · ' + ca.length + '</summary>' +
      ca.map(function (a) { return '<div class="tsk-mark">' + esc(a.title) + ' · ' + (a.by ? 'סגירה: ' + esc(a.by) + ' · ' : '') + esc(a.at) + '</div>'; }).join('') + '</details>';
  }
  var nf = tskList(m.notFound);
  if (nf.length) {   // an order task whose product was not on the shelf: its own line, with the reason (a decision for the owner of the order)
    h += '<div class="tsk-sec-h">🔍 לא נמצא השבוע · ' + nf.length + '</div>';
    nf.forEach(function (t) {
      var products = Array.isArray(t.missingItems) && Array.isArray(t.items) ? t.missingItems.map(function (n) { return t.items[n - 1]; }) : [];
      h += '<div class="tsk-mark">' + esc(t.text) + (products.length ? ' · ' + esc(products.join(' · ')) : '') + ' · ' + esc(t.stateReason) + (t.stateNote ? ' · ' + esc(t.stateNote) : '') + ' · ' + esc(t.stateBy) + ' ' + esc(t.stateAt) + '</div>';
    });
  }
  var off = tskList(m.wavedOff);
  if (off.length) {
    h += '<div class="tsk-sec-h">נסגרו בלי ביצוע השבוע · ' + off.length + '</div>';
    off.forEach(function (t) {
      h += '<div class="tsk-mark">' + esc(t.text) + ' · ל' + esc(t.toLabel) + ' · מאת ' + esc(t.by) + ' · ' + esc(t.state) + ' · ' + esc(t.stateBy) +
           ' ' + esc(t.stateAt) + (t.stateNote ? ' · ' + esc(t.stateNote) : '') + '</div>';
    });
  }
  var waiting = tskList(m.waiting), count = 0, groups = [];
  tskList(m.openByPerson).forEach(function (g) {
    var items = tskActive(g.items);
    waiting = waiting.concat(tskList(g.items).filter(tskWaiting));
    if (items.length) groups.push({ label: g.label, items: items });
    count += items.length;
  });
  if (waiting.length) {
    h += '<div class="tsk-sec-h">מחכות לסחורה · ' + waiting.length + '</div>';
    waiting.forEach(function (t) {
      h += '<div class="tsk-mark">' + esc(t.text) + ' · ל' + esc(t.toLabel) + '</div>';
    });
  }
  h += '<div class="tsk-sec-h">משימות פתוחות לפי אדם · ' + count + '</div>';
  if (!groups.length) h += '<div class="mgr-empty">אין משימות פתוחות</div>';
  groups.forEach(function (g) {
    h += '<div class="mgr-sub">' + esc(g.label) + '</div>';
    tskList(g.items).forEach(function (t) {
      h += '<div class="tsk-mark' + (t.overdue ? ' late' : '') + '">' + esc(t.text) + ' · מאת ' + esc(t.by) + (t.dueLabel ? ' · ' + esc(t.dueLabel) : '') + (t.overdue ? ' · <b>באיחור</b>' : '') + '</div>';
    });
  });
  return h + '</details>';
}
