/**
 * FREAK TLV — the schedule app · a video or a file as the answer to a task (APP-112, APP-113, 28/12/2026). Loaded after taskpics.js, whose storage it uses.
 *
 * A task may ask for a video or a file (t.wantFile), and the giver may add one example file. The file goes as it is, in parts, to a small server of its own
 * (taskfiles) that puts it in Drive, with a pass from the schedule's server. That server signs a receipt when the WHOLE file is there; the task is handed in
 * (taskSet, through the queue of tasks.js) with the receipts, and the schedule's server closes it only with them.
 *
 * Rules kept here:
 * - One task, one file. More than one is more than one task.
 * - Everything that is drawn asks tsfOn() first: nothing of it shows while tskData.taskFiles is missing (switched off, or an older server). What was already on the
 *   screen (a player, a line in the queue) goes at the next refresh.
 * - The file is sent only after "להגיש": what is in the folder is what was handed in.
 * - The file is in the phone's storage before it can be handed in, and until the task was recorded. A phone that does not store it says so at once. How much arrived is asked from the server every time, never guessed:
 *   after a cut, a closed app or a new sign-in it goes on from there by itself (every minute, when the network is back, when the screen is back).
 * - A part starts small, grows while the network is good and shrinks after a cut.
 * - The player is a sheet of its own: the lists are redrawn every minute and a video inside them would start over. A file is opened as a video, a picture or a
 *   PDF by a closed list of types; anything else can only be saved, so a page that somebody sent never runs here.
 */
var TSF_STEP = 262144, TSF_PART = 4194304;   // Drive takes parts in multiples of 256 KB; 4 MB is the most the server takes
var TSF_API_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,120}\/exec$/;
var TSF_VIDEO_RE = /\.(mp4|m4v|mov|webm|3gp|3g2|mkv|avi|mpe?g|hevc)$/i;
var TSF_TRIES = 5;                           // after so many troubles in a row it waits for the timer
var TSF_STORE_MS = 60000;                    // a storage that did not answer by then is a storage that refused

var tsfItems = {};    // upload number → {up, taskId, tap, what: 'hand' | 'example', name, size, mime, file, at, kept, sent, receipt, why, said}; kept = in the phone's storage; tap 'draft' = the example of a task that is still being written
var tsfHands = {};    // task id → {taskId, up, text, answer, at}: handed in, waits for its file to arrive
var tsfPasses = {};   // upload number, or task|answer, task|example → {pass, size, until}; in memory only
var tsfNotes = {};    // task id → the words under its button
var tsfLoading = false, tsfUnread = false;
var tsfTarget = null, tsfSending = false, tsfTimer = 0, tsfLock = null, tsfOpenNow = null, tsfList = { state: '', tasks: null };

function tsfOn() { var f = tskData && tskData.taskFiles; return f && TSF_API_RE.test(tskStr(f.api)) ? f : null; }
/** A line of the queue that is only about a file. */
function tsfHidden(action, file) { return !tsfOn() && (action === 'taskExample' || !!file); }
function tsfAll() { return Object.keys(tsfItems).map(function (k) { return tsfItems[k]; }); }
/** The file that was chosen for a task; the example of the task that is being written. */
function tsfOf(id) { return tsfAll().filter(function (x) { return x.what === 'hand' && x.taskId === id; })[0] || null; }
function tsfDraft() { return tsfAll().filter(function (x) { return x.tap === 'draft'; })[0] || null; }
function tsfMb(n) { return n < 104858 ? 'פחות מ-0.1 מגה' : (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' מגה'; }
/** The phone's storage: true, or false when it refused or did not answer. Beside the pictures (taskpics.js), and not their word about it. */
function tsfPut(kind, id, v) {
  var key = kind + '|' + clockOwner() + '|' + id;
  return Promise.race([
    Promise.resolve().then(function () { return tspDb('readwrite', function (s) { return v ? s.put(v, key) : s.delete(key); }); }).then(function () { return true; }, function () { return false; }),
    tsfWait(TSF_STORE_MS).then(function () { return false; })
  ]);
}
function tsfForget(up) { delete tsfItems[up]; delete tsfPasses[up]; tsfPut('f', up, null); }
function tsfName(n) { return '<bdi>' + esc(n) + '</bdi>'; }   // a name in English never turns the words beside it around
function tsfWord(t) { return t.wantFile === 'video' ? 'סרטון' : 'קובץ'; }

/** At a login: this person's files that wait come back and go on. */
// A small, private draft survives even if the larger upload queue is full.
function tsfAnswerKey(id) { return 'taskAnswer|' + clockOwner() + '|' + id; }
function tsfSaveAnswer(id, answer) {
  try {
    var store = window.localStorage, key = tsfAnswerKey(id);
    if (!answer) { store.removeItem(key); return true; }
    store.setItem(key, answer);
    return store.getItem(key) === answer;
  } catch (e) { return false; }
}
function tsfLoad() {
  var owner = clockOwner(), gen = loginGen;
  if (!owner) return Promise.resolve();
  tsfLoading = true;
  return tspAll().then(function (all) {
    if (gen !== loginGen) return;
    all.forEach(function (x) {
      var k = x[0].split('|'), v = x[1], id = k.slice(2).join('|');
      if (k[1] !== owner || !v || (k[0] !== 'f' && k[0] !== 'g')) return;
      if (Date.now() - v.at > TSP_KEEP_MS) { tsfPut(k[0], id, null); return; }
      if (k[0] === 'g' && !tsfHands[id]) { delete v.saving; tsfHands[id] = v; }
      if (k[0] === 'f' && !tsfItems[id]) {
        var queued = tskQ.find(function (q) { return q.action === 'taskAdd' && q.exampleUp === id; });
        if (queued) v.tap = queued.tapId;
        if (v.tap && !tskQ.some(function (q) { return q.tapId === v.tap; })) {
          if (v.tap === 'draft' || Date.now() - v.at > 600000) tsfPut('f', id, null);   // another window may be answering a young one right now
          if (v.tap !== 'draft' && tsfOn()) tsfSay('', 'הקובץ לדוגמה לא צורף למשימה.');
          return;
        }
        v.kept = true;
        tsfItems[id] = v;
        if (v.what === 'hand' && !tspAnswers[v.taskId]) {
          try { tspAnswers[v.taskId] = window.localStorage.getItem(tsfAnswerKey(v.taskId)) || ''; } catch (e) {}
        }
      }
    });
    tsfLoading = false;
    tasksRender();
    tsfSend();
    tskSendNext();
  }, function () {
    if (gen !== loginGen) return;
    tsfLoading = false;
    tsfUnread = true;   // said when it is known that files are on (tsfPrune)
    tasksRender();
    tskSendNext();
  });
}

/**
 * Does this press wait for its example. While the phone still stores it, or still reads at a login, it waits quietly; only an example that could not be
 * read is asked about, and the presses behind it go on (tskSendNext).
 */
function tsfWaitForExample(it) {
  var x = tsfItems[it.exampleUp];
  if (x && x.tap === it.tapId) {
    if (x.kept) it.exampleChoice = false;
    return !x.kept;   // tsfKeep goes on when the storage answered, or gives up after TSF_STORE_MS
  }
  if (it.exampleChoice || it.exampleReading) return true;
  if (!tsfLoading) tsfAskAbout(it);
  else if (!it.exampleWaiting) {
    it.exampleWaiting = true;
    tsfWait(10000).then(function () {
      if (tskQ.indexOf(it) === -1 || tskSending === it.tapId || !it.exampleWaiting) return;
      it.exampleWaiting = false;
      if (tsfWaitForExample(it) && tsfLoading) tsfAskAbout(it);
      tskSendNext();
    });
  }
  return !!it.exampleUp;
}
/** The question itself: in the queue's lines and in the form of a new task, and once as a short message, wherever the giver stands. */
function tsfAskAbout(it) {
  it.exampleWaiting = false;
  tskDropAnswered();
  if (tskQ.indexOf(it) === -1) return tasksRender();   // another window sent it meanwhile: there is nothing to ask
  if (tskData && !tsfOn()) return tsfWithout(it);   // switched off meanwhile: nothing of files is said or asked
  it.exampleChoice = true;
  if (typeof showToast === 'function') showToast('המשימה עוד לא נשלחה: לא הצלחנו לקרוא את הקובץ לדוגמה. הבחירה מחכה בלשונית המשימות.', 'error');
  tasksRender();
}
function tsfAskHtml(it) {
  return esc(it.label) + ' · לא הצלחנו לקרוא את הקובץ לדוגמה.<div class="tsf-ask">' +
    '<button class="btn btn-action" type="button" onclick="tsfExampleChoice(\'' + it.tapId + '\',false)">לנסות שוב</button>' +
    '<button class="btn btn-action" type="button" onclick="tsfExampleChoice(\'' + it.tapId + '\',true)">לשלוח בלי הדוגמה</button></div>';
}
/** The press goes without its example, and the file does not stay on the phone. */
function tsfWithout(it) {
  var up = it.exampleUp;
  delete it.exampleUp;
  it.exampleChoice = it.exampleWaiting = false;
  tsfForget(up);
  tskQSave();
}
/**
 * "לנסות שוב" reads this one example and nothing else: what was taken back meanwhile stays taken back. It asks again after ten seconds, also beside a reading of
 * the opening that never answered; an answer that comes later still counts for as long as the press waits.
 */
function tsfReadAgain(it) {
  var up = it.exampleUp, key = 'f|' + clockOwner() + '|' + up, gen = loginGen, turn = it.exampleReading = tspRef();
  var ours = function () { return gen === loginGen && tskQ.indexOf(it) !== -1 && it.exampleUp === up; };
  var go = function () { tasksRender(); tskSendNext(); };
  var ask = function () {
    if (!ours() || it.exampleReading !== turn) return;
    it.exampleReading = '';
    if (!tsfItems[up]) tsfAskAbout(it);
    go();
  };
  tspAll().then(function (all) {
    var v = (all.filter(function (x) { return x[0] === key; })[0] || [])[1];
    if (!v) return ask();
    if (!ours() || tsfItems[up]) return;
    v.tap = it.tapId;
    v.kept = true;
    tsfItems[up] = v;
    it.exampleReading = '';
    it.exampleChoice = false;
    go();
  }, ask);
  tsfWait(10000).then(ask);
}
function tsfExampleChoice(tap, without) {
  var it = tskQ.filter(function (q) { return q.tapId === tap; })[0];
  if (!it || !it.exampleChoice || tskSending === tap) return tasksRender();
  tskDropAnswered();
  if (tskQ.indexOf(it) !== -1) {   // another window of the phone may have sent it meanwhile: then its film is that window's
    it.exampleChoice = it.exampleWaiting = false;
    if (without) tsfWithout(it); else tsfReadAgain(it);
  }
  tasksRender();
  tskSendNext();
}
function tsfReset() {
  tsfLoading = tsfUnread = false;
  tsfClose();
  tsfItems = {}; tsfHands = {}; tsfPasses = {}; tsfNotes = {}; tsfTarget = null; tsfSending = false; tsfList = { state: '', tasks: null };
  if (tsfTimer) { clearInterval(tsfTimer); tsfTimer = 0; }
  tsfAwake(false);
  var el = tskEl('tskFiles');
  if (el) el.innerHTML = '';
}
/** For the warning before signing out: what did not leave the phone yet. */
function tsfWaiting() { return tsfAll().filter(function (x) { return !x.receipt; }).length; }

/* ---- choosing or filming ---- */
/** target: {taskId} for a task, {example: true} for the form of a new task. film = the phone's camera. */
function tsfTake(id, film) {
  var t = id ? tskTaskOf(id) : null, input = tskEl(film ? 'tsfFilm' : 'tsfPick');
  if (!tsfOn() || !input || (id && !t)) return;
  tspBlur();
  tsfTarget = id ? { taskId: id } : { example: true };
  if (!film) input.accept = t && t.wantFile === 'video' ? 'video/*' : '';
  input.value = '';
  input.click();
}
/** What is wrong with a chosen file, in words, or ''. The server checks the same again. */
function tsfBad(f, video) {
  var on = tsfOn();
  if (!on) return 'השליחה של קבצים כבויה כרגע.';
  if (!f.size) return 'הקובץ ריק. לבחור קובץ אחר.';
  if (video && !/^video\//.test(tskStr(f.type)) && !TSF_VIDEO_RE.test(tskStr(f.name))) return 'המשימה מבקשת סרטון. לבחור קובץ של סרטון.';
  if (f.size > on.maxMb * 1048576) return 'הקובץ גדול מדי: ' + tsfMb(f.size) + '. אפשר לשלוח עד ' + on.maxMb + ' מגה.' + (video ? ' לצלם קצר יותר או באיכות 1080p.' : '');
  return '';
}
function tsfFile(input) {
  var to = tsfTarget, f = input.files && input.files[0], t = to && to.taskId ? tskTaskOf(to.taskId) : null;
  tsfTarget = null;
  if (!tsfOn() || !to || !f || (to.taskId && (!t || !t.wantFile || tsfHands[t.id]))) return;
  var bad = tsfBad(f, !!t && t.wantFile === 'video'), old = t ? tsfOf(t.id) : tsfDraft();
  tsfSay(to.taskId, bad);
  if (!bad) {
    if (old) tsfForget(old.up);   // chosen again: in place of the one before
    tsfKeep(f, t ? { taskId: t.id, what: 'hand' } : { tap: 'draft', what: 'example' });
  }
  tasksRender();
}
/** Under the button of the task, or at the head for an example. */
function tsfSay(id, text) { if (id) tsfNotes[id] = text; else if (text) tskMsg = { ok: false, text: text, file: true }; }
/** Into the phone's storage first. What it does not take is not kept: it is said at once, and there is nothing to hand in. */
function tsfKeep(f, o) {
  var it = { up: tspRef(), taskId: o.taskId || '', tap: o.tap || '', what: o.what, name: tskStr(f.name).slice(0, 80), size: f.size, mime: tskStr(f.type).slice(0, 80), file: f, at: Date.now(),
             kept: false, sent: 0, receipt: '', why: '', said: '' };
  tsfItems[it.up] = it;
  return tsfPut('f', it.up, it).then(function (ok) {
    if (tsfItems[it.up] !== it) return;
    it.kept = ok;
    if (!ok) { tsfForget(it.up); tsfSay(it.taskId, 'הקובץ לא נשמר במכשיר. לפנות בו מקום ולבחור שוב.'); }
    tasksRender();
    if (it.what === 'example' && it.tap !== 'draft') tskSendNext();
  });
}
function tsfDrop(up) { tspBlur(); if (tsfItems[up] && !tsfHands[tsfItems[up].taskId]) tsfForget(up); tasksRender(); }
function tsfExampleDrop() { var x = tsfDraft(); if (x) tsfDrop(x.up); }
/** A new task was pressed: its example waits for the task's number (tsfAnswered). */
function tsfExampleSent(tap) {
  var x = tsfDraft();
  if (!x) return;
  if (!tsfOn()) return tsfForget(x.up);
  x.tap = tap;
  tsfPut('f', x.up, x);
  return x.up;
}

/* ---- the taskfiles server ---- */
/** A pass for one file: {pass, size} or {why, said}. Asked again a minute before it ends, by the time that passed here and not by the phone's clock. */
function tsfPass(key, ask) {
  var held = tsfPasses[key];
  if (held && held.until > Date.now()) return Promise.resolve(held);
  return api('taskFilePass', ask, { post: true }).then(function (r) {
    if (r && r.success && typeof r.pass === 'string') return (tsfPasses[key] = { pass: r.pass, size: Number(r.size) || 0, until: Date.now() + 240000 });
    if (!r || r.transport) return { why: 'net' };
    return r.retry || /^פעולה לא מוכרת/.test(tskStr(r.error)) ? { why: 'RETRY' } : { why: 'bad', said: tskStr(r.error) };
  });
}
function tsfAsk(key, ask, body, current) {
  var on = tsfOn();
  if (!on) return Promise.resolve({ ok: false, error: 'RETRY' });
  return tsfPass(key, ask).then(function (p) {
    if (!tsfOn() || (current && !current())) return { ok: false, error: 'RETRY' };
    if (!p.pass) return { ok: false, error: p.why, said: p.said };
    return fetchT(on.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ p: p.pass }, body)) }, 120000)
      .then(function (r) { return r.json(); })
      .then(function (a) { if (a && a.error === 'NO_PASS') delete tsfPasses[key]; return a && typeof a === 'object' ? a : { ok: false, error: 'RETRY' }; })
      .catch(function () { return { ok: false, error: 'net' }; });
  });
}
function tsfRead(file, at, n) {
  return new Promise(function (ok, no) {
    var r = new FileReader();
    r.onload = function () { ok(tskStr(r.result).replace(/^[^,]*,/, '')); };
    r.onerror = function () { no(r.error); };
    r.readAsDataURL(file.slice(at, at + n));
  });
}
function tsfWait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
/** The screen stays on while a file is on its way, where the phone allows it: a phone that sleeps stops sending. */
function tsfAwake(on) {
  try {
    if (on && !tsfLock && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (tsfSending) tsfLock = l; else l.release(); }, function () {});
    if (!on && tsfLock) { tsfLock.release(); tsfLock = null; }
  } catch (e) {}
}

/** One file to its end, or to a trouble that waits. */
async function tsfRun(it, hand) {
  var gen = loginGen, n = TSF_STEP * 4, trouble = 0;
  var ask = { what: it.what, taskId: it.taskId, up: it.up, name: it.name, size: it.size, mime: it.mime };
  var on = function () { return gen === loginGen && tsfItems[it.up] === it && !!tsfOn() &&
    (it.what !== 'hand' || (hand && hand.up === it.up && tsfHands[it.taskId] === hand)); };
  var r = await tsfAsk(it.up, ask, { a: 'open' }, on);
  while (on()) {
    if (r.ok && r.done) { it.receipt = tskStr(r.receipt); it.sent = it.size; it.why = ''; return; }   // not stored: whoever asks again gets the same receipt
    if (r.ok) {
      it.sent = r.at; it.why = '';
      tasksRender();
      var from = r.at, t0 = Date.now(), d;
      try { d = await tsfRead(it.file, from, n); } catch (e) { it.why = 'bad'; it.said = 'הקובץ כבר לא נמצא במכשיר. לבחור אותו שוב.'; return; }
      if (!on()) return;
      r = await tsfAsk(it.up, ask, { a: 'part', at: from, d: d }, on);
      if (r.ok && (r.done || r.at > from)) {
        var ms = Date.now() - t0;
        trouble = 0;
        n = ms < 8000 ? Math.min(TSF_PART, n * 2) : ms > 25000 ? Math.max(TSF_STEP, n / 2) : n;
        continue;
      }
      if (r.ok) trouble++;   // the place did not move: seldom, and never for ever
    }
    if (!on()) return;
    if (!r.ok && ['bad', 'OTHER_PERSON', 'WRONG_SIZE'].indexOf(r.error) !== -1) { it.why = 'bad'; it.said = r.said || 'הקובץ לא התקבל. לבחור אותו שוב.'; return; }
    if (!r.ok) { it.why = r.error === 'net' || r.error === 'FULL' ? r.error : 'retry'; trouble++; }
    if (trouble > TSF_TRIES || it.why === 'FULL') return;
    if (!r.ok) {
      tasksRender();
      n = TSF_STEP;
      await tsfWait(1500 * trouble);
      if (on()) r = await tsfAsk(it.up, ask, { a: 'open' }, on);   // the true place, also when the part did arrive and only its answer was lost
    }
  }
}
/** Send what waits, one file at a time, then hand in the tasks that waited for them. */
function tsfSend() {
  tsfPrune();
  tsfReady();
  var wait = tsfAll().filter(function (x) {
    var hand = tsfHands[x.taskId];
    return !x.receipt && x.why !== 'bad' && x.taskId && (x.what === 'example' ? !tsfPressed(x) : hand && !hand.saving && hand.up === x.up);
  }).sort(function (a, b) { return a.at - b.at; });
  if (!wait.length) { if (tsfTimer) { clearInterval(tsfTimer); tsfTimer = 0; } if (!tsfSending) tsfAwake(false); return Promise.resolve(); }
  if (!tsfTimer) tsfTimer = setInterval(tsfSend, TSK_RESEND_MS);
  if (tsfSending || !tsfOn()) return Promise.resolve();
  var it = wait[0], gen = loginGen, hand = tsfHands[it.taskId];
  tsfSending = true;
  tsfAwake(true);
  return tsfRun(it, hand).catch(function () { it.why = 'retry'; }).then(function () {
    if (gen !== loginGen) return;
    tsfSending = false;
    if (tsfItems[it.up] !== it || (it.what === 'hand' && tsfHands[it.taskId] !== hand)) return tsfSend();
    if (it.why === 'bad') { if (it.what === 'hand') tsfBack(it.taskId); else { tsfForget(it.up); if (tsfOn()) tsfSay('', 'הקובץ לדוגמה לא צורף. ' + it.said); } }
    tasksRender();
    if (it.receipt || it.why === 'bad' || tsfItems[it.up] !== it) return tsfSend();   // the rest wait for the timer: the same trouble would meet them too
    tsfAwake(false);
  });
}
try {
  window.addEventListener('online', function () { tsfSend(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { tsfLock = null; if (tsfSending) tsfAwake(true); tsfSend(); } });
} catch (e) {}

/* ---- handing in ---- */
/** Only a fresh list can say that a task was closed: its file leaves the phone. And that the switch is off: what is open closes. */
function tsfPrune() {
  if (!tsfOn()) {
    if (tsfOpenNow) tsfClose();
    tsfTarget = null;
    if (tskMsg && tskMsg.file) tskMsg = null;
    var asked = tskData ? tskQ.filter(function (q) { return q.exampleChoice; }) : [];
    asked.forEach(tsfWithout);
    if (asked.length) Promise.resolve().then(tskSendNext);   // after this drawing
  }
  if (!tskData || !tskData.tasks) return;
  if (tsfUnread && tsfOn()) { tsfUnread = false; tsfSay('', 'לא הצלחנו לקרוא את מה שנשמר. פתחו את האפליקציה מחדש.'); }
  var closed = function (id) { var t = tskTaskOf(id); return !t || t.state !== TSK_ST.OPEN; };
  Object.keys(tsfHands).forEach(function (id) { if (closed(id)) { delete tsfHands[id]; tsfPut('g', id, null); } });
  tsfAll().forEach(function (x) {
    if (x.taskId && closed(x.taskId)) {
      if (x.what === 'hand') tsfSaveAnswer(x.taskId, '');
      tsfForget(x.up);
    }
  });
}
function tsfHandIn(id) {
  tskReportBlur();
  var t = TSK_TASK_RE.test(tskStr(id)) ? tskTaskOf(id) : null, it = tsfOf(id);
  if (!tsfOn() || !t || !t.wantFile || tsfHands[id] || tskPendingOf('task', '', id)) return;
  tsfNotes[id] = !it ? 'צריך לצרף ' + tsfWord(t) + ' לפני ההגשה.' : !it.kept ? 'הקובץ עוד נשמר במכשיר. ללחוץ שוב בעוד רגע.' : '';
  if (tsfNotes[id]) { tasksRender(); return; }
  it.why = it.said = '';
  var hand = { taskId: id, up: it.up, text: t.text, answer: tskStr(tspAnswers[id]).replace(/\s+/g, ' ').trim(), at: Date.now() };
  var saved = tsfSaveAnswer(id, tskStr(tspAnswers[id]));
  hand.saving = true;
  tsfHands[id] = hand;
  tsfPut('g', id, hand).then(function (ok) {
    if (tsfHands[id] !== hand) return;
    delete hand.saving;
    if (ok) tsfSend();
    else {
      delete tsfHands[id];
      tsfNotes[id] = saved ? 'ההגשה לא נשמרה. פנו מקום ונסו שוב.' : 'ההגשה והתשובה לא נשמרו. פנו מקום ונסו שוב.';
    }
    tasksRender();
  });
  tasksRender();
}
/** Before it was recorded: the form is open again, the file and the answer stay. */
function tsfBack(id) {
  if (!tsfHands[id]) return;
  tspAnswers[id] = tsfHands[id].answer;
  delete tsfHands[id];
  tsfPut('g', id, null);
  tasksRender();
}
/** Is this example already in the tasks' queue. */
function tsfPressed(x) { return tskQ.some(function (q) { return q.action === 'taskExample' && q.params.taskId === x.taskId; }); }
function tsfReady() {
  if (!tsfOn()) return;
  Object.keys(tsfHands).forEach(function (id) {
    var h = tsfHands[id], it = tsfItems[h.up];
    if (h.saving) return;
    if (!it) return tsfBack(id);
    if (!it.receipt) return;
    delete tsfHands[id];
    tspAnswers[id] = h.answer;
    tskPress('taskSet', { taskId: id, state: TSK_ST.DONE, file: it.receipt, answer: h.answer }, '✓ הוגש: ' + h.text);   // in the tasks' own queue first
    tsfPut('g', id, null);
  });
  tsfAll().forEach(function (x) { if (x.what === 'example' && x.receipt && !tsfPressed(x)) tskPress('taskExample', { taskId: x.taskId, file: x.receipt }, 'קובץ לדוגמה'); });
}
/** The server answered a press (tasks.js). */
function tsfAnswered(it, res) {
  var p = it.params || {}, id = p.taskId;
  if (it.action === 'taskAdd') {
    if (!res.success && it.exampleUp) it.exampleLost = true;
    tsfAll().forEach(function (x) {
      if (x.tap !== it.tapId || x.up !== it.exampleUp) return;
      if (res.success && TSK_TASK_RE.test(tskStr(res.newTaskId))) { x.tap = ''; x.taskId = res.newTaskId; }
      else if (!res.success && it.restoredTo && !tsfDraft()) {
        x.tap = 'draft';
        it.exampleLost = false;
      }
      else return tsfForget(x.up);
      tsfPut('f', x.up, x);
    });
  } else if (it.action === 'taskExample') {
    tsfAll().forEach(function (x) { if (x.what === 'example' && x.taskId === id) tsfForget(x.up); });
  } else if (it.action === 'taskSet' && p.file) {
    var gone = res.success || /כבר סגורה/.test(tskStr(res.error)), x = tsfOf(id);
    if (x && gone) tsfForget(x.up); else if (x) x.receipt = '';   // refused: a new receipt is asked for at the next press, the file is not sent again
    if (gone) { delete tspAnswers[id]; tsfSaveAnswer(id, ''); } else if (!tspAnswers[id]) tspAnswers[id] = tskStr(p.answer);
  } else return;
  tsfSend();
}

/* ---- opening a file ---- */
/** The type it may be opened with here; '' = it can only be saved. An iPhone's .mov is opened as mp4: some phones refuse the other name of the same thing. */
function tsfType(mime, name) {
  mime = tskStr(mime).toLowerCase();
  if (mime === 'video/quicktime' || (!mime && TSF_VIDEO_RE.test(tskStr(name)))) return 'video/mp4';
  return /^(video\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+|image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(mime) ? mime : '';
}
function tsfFind(id) {
  var d = tskData && tskData.tasks, all = d ? tskList(d.mine).concat(tskList(d.given), tskList(d.team), tskList(d.opening), tskList(d.closing), tskList(tskMgrData && tskMgrData.done)) : [];
  return all.filter(function (t) { return t.id === id; });
}
/** at = 'answer' (what was handed in) or 'example'. */
async function tsfShow(id, at) {
  if (!TSK_TASK_RE.test(tskStr(id)) || !tsfOn()) return;
  var f = tsfFind(id).map(function (t) { return at === 'example' ? t.example : t.file; }).filter(Boolean)[0];
  if (!f) return;
  tspBlur();
  tsfClose();
  var me = tsfOpenNow = { name: tskStr(f.name), got: 0, size: Number(f.size) || 0, state: 'loading', url: '' }, parts = [], trouble = 0, key = id + '|' + at;
  tsfPlayer();
  while (tsfOpenNow === me && me.got < me.size) {
    var r = await tsfAsk(key, { what: 'see', taskId: id, at: at }, { a: 'get', at: me.got });
    if (tsfOpenNow !== me) return;
    if (r.ok && r.at > me.got) {
      var raw = atob(tskStr(r.d)), b = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
      parts.push(new Blob([b])); me.got = r.at; trouble = 0;
      tsfPlayer();
      continue;
    }
    if (r.error === 'bad' || r.error === 'NOT_FOUND' || ++trouble > 3) { me.state = 'no'; me.said = r.error === 'bad' ? r.said : r.error === 'NOT_FOUND' ? 'הקובץ כבר לא נמצא בדרייב.' : 'הקובץ לא נטען. לבדוק את הקליטה ולנסות שוב.'; tsfPlayer(); return; }
    await tsfWait(1500 * trouble);
  }
  if (tsfOpenNow !== me) return;
  me.type = tsfType(f.mime, f.name);
  me.url = URL.createObjectURL(new Blob(parts, { type: me.type || 'application/octet-stream' }));
  me.state = 'ok';
  tsfPlayer();
}
function tsfClose() {
  if (tsfOpenNow && tsfOpenNow.url) URL.revokeObjectURL(tsfOpenNow.url);
  tsfOpenNow = null;
  tsfPlayer();
}
function tsfPlayer() {
  var el = tskEl('tsfPlayer'), o = tsfOpenNow, h = '';
  if (!el) return;
  if (o) {
    h = '<div class="trn-sheet-bg" onclick="tsfClose()"></div><div class="trn-sheet tsf-sheet" role="dialog" aria-label="' + esc(o.name) + '"><button class="btn btn-action trn-x" type="button" onclick="tsfClose()" aria-label="סגירה">✕</button>' +
        '<div class="trn-card-h">' + tsfName(o.name) + '</div>';
    if (o.state === 'loading') h += tsfBar(o.got, o.size, 'נטען');
    if (o.state === 'no') h += '<div class="tsk-msg no" role="alert">' + esc(o.said) + '</div>';
    if (o.state === 'ok') {
      h += /^video/.test(o.type) ? '<video controls playsinline src="' + o.url + '"></video>' : /^audio/.test(o.type) ? '<audio controls src="' + o.url + '"></audio>' : /^image/.test(o.type) ? '<img alt="' + esc(o.name) + '" src="' + o.url + '">'
         : o.type ? '<a class="btn btn-action" target="_blank" rel="noopener" href="' + o.url + '">לפתוח את הקובץ</a>' : '';
      h += '<a class="btn btn-action" download="' + esc(o.name) + '" href="' + o.url + '">לשמור במכשיר</a>' + (/^video/.test(o.type) ? '<div class="tsk-card-s">אם הסרטון לא מתנגן כאן, לשמור אותו ולפתוח מהמכשיר.</div>' : '');
    }
    h += '</div>';
  }
  el.innerHTML = h;
}

/* ---- drawing ---- */
function tsfBar(got, all, word) {
  return '<div class="tsk-task-s">' + word + ' · ' + tsfMb(got) + ' מתוך ' + tsfMb(all) + '</div><progress class="tsf-bar" max="100" value="' + Math.floor(100 * got / Math.max(all, 1)) + '"></progress>';
}
function tsfState(it) {
  if (!it.kept) return '<div class="tsk-task-s">נשמר במכשיר…</div>';
  if (it.receipt) return '<div class="tsk-task-s">✓ נשמר · ' + tsfMb(it.size) + '</div>';
  if (it.why === 'bad') return '<div class="tsk-task-s no">' + esc(it.said) + '</div>';
  if (it.tap === 'draft' || (it.what === 'hand' && !tsfHands[it.taskId])) return '<div class="tsk-task-s">' + tsfMb(it.size) + (it.sent ? ' · חלק כבר נשלח' : '') + '</div>';
  var why = { net: 'אין קליטה. הקובץ שמור במכשיר וימשיך לבד מאותו מקום.', retry: 'השליחה נעצרה. ננסה שוב בעוד דקה.', FULL: 'אין מקום בדרייב של החנות. לפנות למנהלים. הקובץ מחכה במכשיר.' }[it.why];
  return tsfBar(it.sent, it.size, 'נשלח') + (why ? '<div class="tsk-task-s no">' + why + '</div>' : '');
}
/** One line for a list: what the task asks for. */
function tsfNeedHtml(t) { return '<div class="tsk-task-s">' + (t.wantFile === 'video' ? '🎬 צריך סרטון' : '📎 צריך קובץ') + (t.canStep && !t.canDone ? '. קודם מסמנים את כל השלבים' : '') + '</div>'; }
/** The giver's example, for whoever may see it; and on the giver's phone, its way there. */
function tsfExampleHtml(t) {
  if (!tsfOn()) return '';
  var h = t.example ? '<button class="btn btn-action tsp-see tsf-b" type="button" onclick="tsfShow(\'' + t.id + '\',\'example\')">📎 קובץ לדוגמה: ' + tsfName(t.example.name) + '</button>' : '';
  tsfAll().forEach(function (x) { if (x.what === 'example' && x.taskId === t.id) h += '<div class="tsp-t"><b>📎 קובץ לדוגמה: ' + tsfName(x.name) + '</b>' + tsfState(x) + '</div>'; });
  return h;
}
function tsfRow(x, locked) {
  return '<div class="tsp-row"><div class="tsp-t"><b>' + tsfName(x.name) + '</b>' + tsfState(x) + '</div>' +
         (locked ? '' : '<button class="btn btn-action" type="button" onclick="tsfDrop(\'' + x.up + '\')">להוריד</button>') + '</div>';
}
/** The form inside an open task that asks for a video or a file; '' when this person cannot hand it in. */
function tsfFormHtml(t) {
  if (!t.canDone) return '';
  if (!t.mine && tspOpenId !== t.id) return '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="tspOpenForm(\'' + t.id + '\')">להגיש ' + tsfWord(t) + '</button></div>';
  var hand = tsfHands[t.id], x = tsfOf(t.id), h = '<div class="tsp">' + (x ? tsfRow(x, hand) : '');
  if (hand && hand.saving) return h + '<div class="tsk-task-s">שומרים את ההגשה…</div></div>';
  if (hand) return h + '<div class="tsk-task-s">⏳ המשימה תוגש לבד אחרי שהקובץ יישמר. עדיף להשאיר את המסך פתוח. אם הוא נסגר, השליחה תמשיך מאותו מקום בפתיחה הבאה.</div><button class="btn btn-action" type="button" onclick="tsfBack(\'' + t.id + '\')">לחזור ולתקן</button></div>';
  h += '<div class="tsk-acts">' + (t.wantFile === 'video' ? '<button class="btn btn-action" type="button" onclick="tsfTake(\'' + t.id + '\',true)">🎥 לצלם</button>' : '') +
       '<button class="btn btn-action" type="button" onclick="tsfTake(\'' + t.id + '\')">📎 ' + (x ? 'לבחור אחר' : 'לבחור מהמכשיר') + '</button></div>';
  h += '<label>תשובה (לא חובה)</label><textarea rows="2" maxlength="300" oninput="tspAnswer(\'' + t.id + '\', this.value)">' + esc(tskStr(tspAnswers[t.id])) + '</textarea>' +
       '<button class="btn tsk-yes" type="button" onclick="tsfHandIn(\'' + t.id + '\')">להגיש את המשימה</button>';
  if (tsfNotes[t.id]) h += '<div class="tsk-msg no" role="alert">' + esc(tsfNotes[t.id]) + '</div>';
  return h + '</div>';
}
/** A task that was handed in: the answer, and a button for the file. '' when this phone may not see them. */
function tsfClosedHtml(t) {
  if (!t.file || !tsfOn()) return '';
  return (t.answer ? '<div class="tsp-ans">תשובה: ' + esc(t.answer) + '</div>' : '') + '<button class="btn btn-action tsp-see tsf-b" type="button" onclick="tsfShow(\'' + t.id + '\',\'answer\')">' +
         (tsfType(t.file.mime, t.file.name).indexOf('video') === 0 ? '🎬' : '📎') + ' לפתוח: ' + tsfName(t.file.name) + ' · ' + tsfMb(Number(t.file.size) || 0) + '</button>';
}
/** In the form of a new task. */
function tsfAddHtml() {
  if (!tsfOn()) return '';
  var x = tsfDraft();
  return tskQ.filter(function (q) { return q.exampleChoice; }).map(function (q) { return '<div class="tsk-q no">' + tsfAskHtml(q) + '</div>'; }).join('') +
    '<label>קובץ לדוגמה (לא חובה)</label>' + (x ? tsfRow(x) : '<button class="btn btn-action" type="button" onclick="tsfTake()">📎 לצרף קובץ</button>');
}

/* ---- the tasks of the main folder, the newest first ---- */
function tsfListLoad() {
  if (tsfList.state === 'loading') return;
  var gen = loginGen;
  tsfList.state = 'loading';
  tasksRender();
  api('taskFilesList', {}).then(function (r) {
    if (gen !== loginGen) return;
    tsfList = r && r.success ? { state: 'ok', tasks: tskList(r.tasks) } : { state: 'no', tasks: tsfList.tasks, said: tskStr(r && r.error) };
    tasksRender();
  });
}
function tsfFold(open) { tskFoldSet('files', open); if (open && !tsfList.state) tsfListLoad(); }
function tsfListHtml() {
  var on = tsfOn();
  if (!on || !on.list) return '';
  var h = '<details class="mgr-fold"' + (tskFold.files ? ' open' : '') + ' ontoggle="tsfFold(this.open)"><summary>🎬 סרטונים ממשימות</summary>' +
          '<button class="btn btn-action fold-reload" type="button" onclick="tsfListLoad()">' + (tsfList.state === 'loading' ? '⏳ טוען…' : '↻ רענון') + '</button>';
  if (tsfList.state === 'no') h += '<div class="tsk-err">' + esc(tsfList.said) + '</div>';
  if (tsfList.tasks && !tsfList.tasks.length) h += '<div class="mgr-empty">עוד לא הוגשו סרטונים</div>';
  tskList(tsfList.tasks).forEach(function (t) {
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(tskStr(t.dir))) return;
    h += '<div class="tsk-mark"><b>' + esc(t.dayLabel) + ' · ' + esc(t.text) + '</b><br>הוגש על ידי ' + esc(t.stateBy) + ' · ' + esc(t.stateAt) +
         '<br><a class="tsf-link" target="_blank" rel="noopener" href="https://drive.google.com/drive/folders/' + t.dir + '">📁 לפתוח את התיקייה בדרייב</a></div>';
  });
  return h + '</details>';
}

// a sign-in that finished before this file was here (it is loaded after app.js)
try { if (typeof AppState !== 'undefined' && AppState.currentUserId) tsfLoad(); } catch (e) {}
