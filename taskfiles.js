/**
 * FREAK TLV — the schedule app · a video or a file as the answer to a task (APP-112, APP-113, 28/12/2026). Loaded after taskpics.js, whose storage it uses.
 *
 * A task may ask for a video or a file (t.wantFile), and the giver may add one example file. The file goes as it is, in parts, to a small server of its own
 * (taskfiles) that puts it in Drive, with a pass from the schedule's server. That server signs a receipt when the WHOLE file is there; the task is handed in
 * (taskSet, through the queue of tasks.js) with the receipts, and the schedule's server closes it only with them.
 *
 * Rules kept here:
 * - Nothing of it shows while tskData.taskFiles is missing (the server's address is not set, or the server is older).
 * - The file is sent only after "להגיש": what is in the folder is what was handed in.
 * - The file is in the phone's storage before it leaves and until the task was recorded. How much arrived is asked from the server every time, never guessed:
 *   after a cut, a closed app or a new sign-in it goes on from there by itself (every minute, when the network is back, when the screen is back).
 * - A part starts small, grows while the network is good and shrinks after a cut.
 * - The player is a sheet of its own: the lists are redrawn every minute and a video inside them would start over. A file is opened as a video, a picture or a
 *   PDF by a closed list of types; anything else can only be saved, so a page that somebody sent never runs here.
 */
var TSF_STEP = 262144, TSF_PART = 4194304;   // Drive takes parts in multiples of 256 KB; 4 MB is the most the server takes
var TSF_API_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,120}\/exec$/;
var TSF_VIDEO_RE = /\.(mp4|m4v|mov|webm|3gp|3g2|mkv|avi|mpe?g|hevc)$/i;
var TSF_TRIES = 5;                           // after so many troubles in a row it waits for the timer

var tsfItems = {};    // upload number → {up, taskId, tap, what: 'hand' | 'example', name, size, mime, file, at, sent, receipt, why, said}
var tsfHands = {};    // task id → {taskId, text, answer, files: [{up, name}], at}: handed in, waits for ALL the files that were chosen to arrive
var tsfPasses = {};   // upload number, or task|place → {pass, size, until}; in memory only
var tsfNotes = {};    // task id → the words under its button
var tsfTarget = null, tsfSending = false, tsfTimer = 0, tsfLock = null, tsfOpenNow = null, tsfList = { state: '', tasks: null };

function tsfOn() { var f = tskData && tskData.taskFiles; return f && TSF_API_RE.test(tskStr(f.api)) ? f : null; }
function tsfOf(id) { return Object.keys(tsfItems).map(function (k) { return tsfItems[k]; }).filter(function (x) { return x.what === 'hand' && x.taskId === id; }).sort(function (a, b) { return a.at - b.at; }); }
function tsfMb(n) { return n < 104858 ? 'פחות מ-0.1 מגה' : (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' מגה'; }
/** loose = the phone's storage did not take it: it lives only until the app is closed, and the form says so. */
function tsfSave(it) { return tspPut('f', it.up, it).then(function (ok) { if (it.loose === !ok) return; it.loose = !ok; tasksRender(); }); }
function tsfForget(up) { delete tsfItems[up]; delete tsfPasses[up]; tspPut('f', up, null); }
function tsfName(n) { return '<bdi>' + esc(n) + '</bdi>'; }   // a name in English never turns the words beside it around
function tsfWord(t) { return t.wantFile === 'video' ? 'סרטון' : 'קובץ'; }

/** At a login: this person's files that wait come back and go on. */
function tsfLoad() {
  var owner = clockOwner(), gen = loginGen;
  if (!owner) return Promise.resolve();
  return tspAll().then(function (all) {
    if (gen !== loginGen) return;
    all.forEach(function (x) {
      var k = x[0].split('|'), v = x[1], id = k.slice(2).join('|');
      if (k[1] !== owner || !v || (k[0] !== 'f' && k[0] !== 'g')) return;
      if (Date.now() - v.at > TSP_KEEP_MS) { tspPut(k[0], id, null); return; }
      if (k[0] === 'g' && !tsfHands[id]) tsfHands[id] = v;
      if (k[0] === 'f' && !tsfItems[id]) {
        // the app closed between the answer to a new task and this file learning its number
        if (v.tap && !tskQ.some(function (q) { return q.tapId === v.tap; })) { tspPut('f', id, null); tskMsg = { ok: false, text: 'הקובץ לדוגמה לא צורף למשימה: ' + tskStr(v.name) }; return; }
        tsfItems[id] = v;
      }
    });
    tasksRender();
    tsfSend();
  }, function () {});
}
function tsfReset() {
  tsfClose();
  tsfItems = {}; tsfHands = {}; tsfPasses = {}; tsfNotes = {}; tsfTarget = null; tsfSending = false; tsfList = { state: '', tasks: null };
  if (tsfTimer) { clearInterval(tsfTimer); tsfTimer = 0; }
  tsfAwake(false);
  var el = tskEl('tskFiles');
  if (el) el.innerHTML = '';
}
/** For the warning before signing out: what did not leave the phone yet. */
function tsfWaiting() { return Object.keys(tsfHands).length + Object.keys(tsfItems).filter(function (k) { return !tsfItems[k].receipt; }).length; }

/* ---- choosing or filming ---- */
/** target: {taskId} for a task, {example: true} for the form of a new task. film = the phone's camera. */
function tsfTake(id, film) {
  var t = id ? tskTaskOf(id) : null, input = tskEl(film ? 'tsfFilm' : 'tsfPick');
  if (!input || (id && !t)) return;
  tspBlur();
  tsfTarget = id ? { taskId: id } : { example: true };
  if (!film) { input.accept = t && t.wantFile === 'video' ? 'video/*' : ''; input.multiple = !!id; }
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
  var to = tsfTarget, files = Array.prototype.slice.call(input.files || []);
  tsfTarget = null;
  if (!to || !files.length) return;
  if (to.example) {
    var bad = tsfBad(files[0], false);
    if (bad) tskMsg = { ok: false, text: bad }; else tskDraft.add.example = files[0];
    tasksRender();
    return;
  }
  var t = tskTaskOf(to.taskId), said = '';
  if (!t || !t.wantFile || tsfHands[t.id]) return;
  files.forEach(function (f) {
    var no = tsfBad(f, t.wantFile === 'video') || (tsfOf(t.id).length >= tsfOn().maxFiles ? 'אפשר לצרף עד ' + tsfOn().maxFiles + ' קבצים.' : '');
    if (no) said = no; else tsfKeep(f, { taskId: t.id, what: 'hand' });
  });
  tsfNotes[t.id] = said;
  tasksRender();
}
function tsfKeep(f, o) {
  var it = { up: tspRef(), taskId: o.taskId || '', tap: o.tap || '', what: o.what, name: tskStr(f.name).slice(0, 80), size: f.size, mime: tskStr(f.type).slice(0, 80), file: f, at: Date.now() + Object.keys(tsfItems).length / 100,
             sent: 0, receipt: '', why: '', said: '', loose: false };
  tsfItems[it.up] = it;
  return tsfSave(it);
}
function tsfDrop(up) { tspBlur(); if (tsfItems[up] && !tsfItems[up].receipt && !tsfHands[tsfItems[up].taskId]) tsfForget(up); tasksRender(); }
function tsfExampleDrop() { tspBlur(); delete tskDraft.add.example; tasksRender(); }
/** A new task was pressed: its example waits for the task's number (tsfAnswered). */
function tsfExampleKeep(f, tap) { tsfKeep(f, { tap: tap, what: 'example' }); }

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
function tsfAsk(key, ask, body) {
  var on = tsfOn();
  if (!on) return Promise.resolve({ ok: false, error: 'RETRY' });
  return tsfPass(key, ask).then(function (p) {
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
async function tsfRun(it) {
  var gen = loginGen, n = TSF_STEP * 4, trouble = 0;
  var ask = { what: it.what, taskId: it.taskId, up: it.up, name: it.name, size: it.size, mime: it.mime };
  var on = function () { return gen === loginGen && tsfItems[it.up] === it; };
  var r = await tsfAsk(it.up, ask, { a: 'open' });
  while (on()) {
    if (r.ok && r.done) { it.receipt = tskStr(r.receipt); it.sent = it.size; it.why = ''; tsfSave(it); return; }   // not waited for: a storage that hangs never holds back a file that arrived
    if (r.ok) {
      it.sent = r.at; it.why = '';
      tasksRender();
      var from = r.at, t0 = Date.now(), d;
      try { d = await tsfRead(it.file, from, n); } catch (e) { it.why = 'bad'; it.said = 'הקובץ כבר לא נמצא במכשיר. לבחור אותו שוב.'; return; }
      r = await tsfAsk(it.up, ask, { a: 'part', at: from, d: d });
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
      if (on()) r = await tsfAsk(it.up, ask, { a: 'open' });   // the true place, also when the part did arrive and only its answer was lost
    }
  }
}
/** Send what waits, one file at a time, then hand in the tasks that waited for them. */
function tsfSend() {
  tsfPrune();
  tsfReady();
  var wait = Object.keys(tsfItems).map(function (k) { return tsfItems[k]; }).filter(function (x) { return !x.receipt && x.why !== 'bad' && x.taskId && (x.what === 'example' || tsfHands[x.taskId]); }).sort(function (a, b) { return a.at - b.at; });
  if (!wait.length) { if (tsfTimer) { clearInterval(tsfTimer); tsfTimer = 0; } if (!tsfSending) tsfAwake(false); return Promise.resolve(); }
  if (!tsfTimer) tsfTimer = setInterval(tsfSend, TSK_RESEND_MS);
  if (tsfSending || !tsfOn()) return Promise.resolve();
  var it = wait[0], gen = loginGen;
  tsfSending = true;
  tsfAwake(true);
  return tsfRun(it).catch(function () { it.why = 'retry'; }).then(function () {
    if (gen !== loginGen) return;
    tsfSending = false;
    if (it.why === 'bad' && it.what === 'hand') tsfBack(it.taskId);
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
/** Only a fresh list can say that a task was closed: its files leave the phone. */
function tsfPrune() {
  if (!tskData || !tskData.tasks) return;
  var closed = function (id) { var t = tskTaskOf(id); return !t || t.state !== TSK_ST.OPEN; };
  Object.keys(tsfHands).forEach(function (id) { if (closed(id)) { delete tsfHands[id]; tspPut('g', id, null); } });
  Object.keys(tsfItems).forEach(function (up) { if (tsfItems[up].taskId && closed(tsfItems[up].taskId)) tsfForget(up); });
}
function tsfHandIn(id) {
  tskReportBlur();
  var t = TSK_TASK_RE.test(tskStr(id)) ? tskTaskOf(id) : null, items = tsfOf(id);
  if (!t || !t.wantFile || tsfHands[id] || tskPendingOf('task', '', id)) return;
  if (!items.length) { tsfNotes[id] = 'צריך לצרף ' + tsfWord(t) + ' לפני ההגשה.'; tasksRender(); return; }
  tsfNotes[id] = '';
  items.forEach(function (x) { if (x.why === 'bad') { x.why = ''; x.said = ''; } });
  tsfHands[id] = { taskId: id, text: t.text, answer: tskStr(tspAnswers[id]).replace(/\s+/g, ' ').trim(), files: items.map(function (x) { return { up: x.up, name: x.name }; }), at: Date.now() };
  tspPut('g', id, tsfHands[id]);
  tsfSend();
  tasksRender();
}
/** Before it was recorded: the form is open again, the files and the answer stay. */
function tsfBack(id) {
  if (!tsfHands[id]) return;
  tspAnswers[id] = tsfHands[id].answer;
  delete tsfHands[id];
  tspPut('g', id, null);
  tasksRender();
}
function tsfReady() {
  Object.keys(tsfHands).forEach(function (id) {
    var h = tsfHands[id], gone = h.files.filter(function (f) { return !tsfItems[f.up]; }), items = h.files.map(function (f) { return tsfItems[f.up]; });
    if (gone.length) {   // the storage did not take it and the app was closed: never handed in with less than what was chosen
      tsfBack(id);
      tsfNotes[id] = { lost: gone.map(function (f) { return f.name; }) };
      tasksRender();
      return;
    }
    if (!items.every(function (x) { return x.receipt; })) return;
    delete tsfHands[id];
    tspAnswers[id] = h.answer;
    tskPress('taskSet', { taskId: id, state: TSK_ST.DONE, files: items.map(function (x) { return x.receipt; }), ups: h.files.map(function (f) { return f.up; }), answer: h.answer }, '✓ הוגש: ' + h.text);   // in the tasks' own queue first
    tspPut('g', id, null);
  });
  Object.keys(tsfItems).forEach(function (up) {
    var x = tsfItems[up];
    if (x.what !== 'example' || !x.receipt || tskQ.some(function (q) { return q.action === 'taskExample' && q.params.taskId === x.taskId; })) return;
    tskPress('taskExample', { taskId: x.taskId, file: x.receipt }, 'קובץ לדוגמה: ' + x.name);
  });
}
/** The server answered a press (tasks.js). */
function tsfAnswered(it, res) {
  var p = it.params || {}, id = p.taskId;
  if (it.action === 'taskAdd') {
    Object.keys(tsfItems).forEach(function (up) {
      var x = tsfItems[up];
      if (x.tap !== it.tapId) return;
      if (res.success && TSK_TASK_RE.test(tskStr(res.newTaskId))) { x.tap = ''; x.taskId = res.newTaskId; tsfSave(x); return; }
      if (!res.success && tskDraft.add.text === tskStr(p.text)) tskDraft.add.example = x.file;   // the text went back to the form, and its file with it
      tsfForget(up);
    });
  } else if (it.action === 'taskExample') {
    Object.keys(tsfItems).forEach(function (up) { if (tsfItems[up].what === 'example' && tsfItems[up].taskId === id) tsfForget(up); });
  } else if (it.action === 'taskSet' && Array.isArray(p.files)) {
    var gone = res.success || /כבר סגורה/.test(tskStr(res.error));
    tsfOf(id).forEach(function (x) { if (gone) tsfForget(x.up); else { x.receipt = ''; tsfSave(x); } });   // refused: a new receipt is asked for at the next press, the file is not sent again
    if (gone) delete tspAnswers[id]; else if (!tspAnswers[id]) tspAnswers[id] = tskStr(p.answer);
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
/** at = the place of a file that was handed in, or 'example'. */
async function tsfShow(id, at) {
  if (!TSK_TASK_RE.test(tskStr(id)) || !tsfOn()) return;
  var f = tsfFind(id).map(function (t) { return at === 'example' ? t.example : (t.files || [])[at]; }).filter(Boolean)[0];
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
  if (it.receipt) return '<div class="tsk-task-s">✓ נשמר · ' + tsfMb(it.size) + '</div>';
  if (it.why === 'bad') return '<div class="tsk-task-s no">' + esc(it.said) + '</div>';
  if (it.what === 'hand' && !tsfHands[it.taskId]) return '<div class="tsk-task-s">' + tsfMb(it.size) + (it.sent ? ' · חלק כבר נשלח' : '') + '</div>';
  var why = { net: 'אין קליטה. הקובץ שמור במכשיר וימשיך לבד מאותו מקום.', retry: 'השליחה נעצרה. ננסה שוב בעוד דקה.', FULL: 'אין מקום בדרייב של החנות. לפנות למנהלים. הקובץ מחכה במכשיר.' }[it.why];
  return tsfBar(it.sent, it.size, 'נשלח') + (why ? '<div class="tsk-task-s no">' + why + '</div>' : '');
}
/** One line for a list: what the task asks for. */
function tsfNeedHtml(t) { return '<div class="tsk-task-s">' + (t.wantFile === 'video' ? '🎬 צריך סרטון' : '📎 צריך קובץ') + (t.canStep && !t.canDone ? '. קודם מסמנים את כל השלבים' : '') + '</div>'; }
/** The giver's example, for whoever may see it; and on the giver's phone, its way there. */
function tsfExampleHtml(t) {
  if (!tsfOn()) return '';
  var h = t.example ? '<button class="btn btn-action tsp-see tsf-b" type="button" onclick="tsfShow(\'' + t.id + '\',\'example\')">📎 קובץ לדוגמה: ' + tsfName(t.example.name) + '</button>' : '';
  Object.keys(tsfItems).forEach(function (up) { var x = tsfItems[up]; if (x.what === 'example' && x.taskId === t.id) h += '<div class="tsp-t"><b>📎 קובץ לדוגמה: ' + tsfName(x.name) + '</b>' + tsfState(x) + '</div>'; });
  return h;
}
/** The form inside an open task that asks for a video or a file; '' when this person cannot hand it in. */
function tsfFormHtml(t) {
  if (!t.canDone) return '';
  if (!t.mine && tspOpenId !== t.id) return '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="tspOpenForm(\'' + t.id + '\')">להגיש ' + tsfWord(t) + '</button></div>';
  var hand = tsfHands[t.id], items = tsfOf(t.id), h = '<div class="tsp">';
  items.forEach(function (x) {
    h += '<div class="tsp-row"><div class="tsp-t"><b>' + tsfName(x.name || tsfWord(t)) + '</b>' + tsfState(x) + '</div>' +
         (hand || x.receipt ? '' : '<button class="btn btn-action" type="button" onclick="tsfDrop(\'' + x.up + '\')">להוריד</button>') + '</div>';
  });
  if (items.some(function (x) { return x.loose; })) h += '<div class="tsk-q no">הטלפון לא שומר את הקובץ. לא לסגור את האפליקציה עד שהמשימה מוגשת.</div>';
  if (hand) return h + '<div class="tsk-task-s">⏳ המשימה תוגש לבד אחרי שהכול יישמר. עדיף להשאיר את המסך פתוח. אם הוא נסגר, השליחה תמשיך מאותו מקום בפתיחה הבאה.</div><button class="btn btn-action" type="button" onclick="tsfBack(\'' + t.id + '\')">לחזור ולתקן</button></div>';
  h += '<div class="tsk-acts">' + (t.wantFile === 'video' ? '<button class="btn btn-action" type="button" onclick="tsfTake(\'' + t.id + '\',true)">🎥 לצלם</button>' : '') +
       '<button class="btn btn-action" type="button" onclick="tsfTake(\'' + t.id + '\')">📎 ' + (items.length ? 'לבחור עוד' : 'לבחור מהמכשיר') + '</button></div>';
  h += '<label>תשובה (לא חובה)</label><textarea rows="2" maxlength="300" oninput="tspAnswer(\'' + t.id + '\', this.value)">' + esc(tskStr(tspAnswers[t.id])) + '</textarea>' +
       '<button class="btn tsk-yes" type="button" onclick="tsfHandIn(\'' + t.id + '\')">להגיש את המשימה</button>';
  var note = tsfNotes[t.id];
  if (note) h += '<div class="tsk-msg no" role="alert">' + (note.lost ? 'לא נשאר במכשיר: ' + note.lost.map(tsfName).join(', ') + '. לבחור שוב ואז להגיש.' : esc(note)) + '</div>';
  return h + '</div>';
}
/** A task that was handed in: the answer and a button for each file. '' when this phone may not see them. */
function tsfClosedHtml(t) {
  if (!Array.isArray(t.files) || !tsfOn()) return '';
  return (t.answer ? '<div class="tsp-ans">תשובה: ' + esc(t.answer) + '</div>' : '') + t.files.map(function (f, i) {
    return '<button class="btn btn-action tsp-see tsf-b" type="button" onclick="tsfShow(\'' + t.id + '\',' + i + ')">' + (tsfType(f.mime, f.name).indexOf('video') === 0 ? '🎬' : '📎') + ' לפתוח: ' + tsfName(f.name) + ' · ' + tsfMb(Number(f.size) || 0) + '</button>';
  }).join('');
}
/** In the form of a new task. */
function tsfAddHtml(a) {
  if (!tsfOn()) return '';
  return '<label>קובץ לדוגמה (לא חובה)</label>' + (a.example ? '<div class="tsp-row"><div class="tsp-t"><b>' + tsfName(a.example.name) + '</b><div class="tsk-task-s">' + tsfMb(a.example.size) + '</div></div><button class="btn btn-action" type="button" onclick="tsfExampleDrop()">להוריד</button></div>'
    : '<button class="btn btn-action" type="button" onclick="tsfTake()">📎 לצרף קובץ</button>');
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
    h += '<div class="tsk-mark"><b>' + esc(t.dayLabel) + ' · ' + esc(t.text) + '</b><br>הוגש על ידי ' + esc(t.stateBy) + ' · ' + esc(t.stateAt) + ' · ' + (tskN(t.files) === 1 ? 'קובץ אחד' : tskN(t.files) + ' קבצים') +
         '<br><a class="tsf-link" target="_blank" rel="noopener" href="https://drive.google.com/drive/folders/' + t.dir + '">📁 לפתוח את התיקייה בדרייב</a></div>';
  });
  return h + '</details>';
}

// a sign-in that finished before this file was here (it is loaded after app.js)
try { if (typeof AppState !== 'undefined' && AppState.currentUserId) tsfLoad(); } catch (e) {}
