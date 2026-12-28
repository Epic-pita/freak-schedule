/**
 * FREAK TLV — the schedule app · the pictures of a task (APP-53, 23/12/2026). Loaded after tasks.js, which calls it behind typeof checks.
 *
 * A task may ask for pictures (t.need = what is in each one). The worker takes them inside the task, may write an answer and hands it in. The picture goes
 * to the count's server (TaskPhotos.gs there), which already holds the permission to keep files, with a pass of the staff app's sign-in; the task keeps only
 * the picture's reference. The task is handed in (taskSet, through the queue of tasks.js) after every picture arrived there.
 *
 * Rules kept here:
 * - A picture is in the phone's storage (IndexedDB: it is too big for localStorage) before it is sent, under a hash of its person, and leaves it only when
 *   the task was recorded. No signal, or no sign-in yet: it waits and goes by itself (every minute, when the network is back, at the next opening).
 * - The same picture sent again is the same picture (its reference is the request's id).
 * - What is shown comes from the server by the pass, never from a public address. It is kept in memory only.
 * - What reaches the screen goes through esc(); only ids the server's own patterns allow and plain numbers are put inside an onclick.
 */
var TSP_API = 'https://script.google.com/macros/s/AKfycbzZcnV-OvyDUbwJXpraSAaQrqLbF5FYgtoONr6XCfLIWxg8ifenqzvDAVjALKwzBCr1/exec';
var TSP_REF_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var TSP_IMG_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
var TSP_KEEP_MS = 30 * 86400000;   // a picture of a task that was never handed in leaves the phone after this long

var tspPics = {};      // "<task id>|<name>" → {ref, taskId, name, giver, data, at, up, why}
var tspHands = {};     // task id → {taskId, answer, at}: handed in, waits for its pictures to arrive
var tspAnswers = {};   // task id → what is typed
var tspNotes = {};     // task id → the words under its button
var tspViews = {};     // reference → {state: 'loading' | 'ok' | 'no' | 'wait' | 'signin', data}
var tspOpenId = '';    // a task that is not mine whose form is open
var tspTarget = null;  // what the file chooser was opened for
var tspNoStore = false, tspSending = false, tspTimer = 0, tspHeld = null;

/* ---- the phone's storage ---- */
function tspDb(mode, fn) {
  return new Promise(function (ok, no) {
    var o = window.indexedDB.open('freak-task-pics', 1);
    o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
    o.onerror = function () { no(o.error); };
    o.onsuccess = function () {
      var t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv'));
      t.oncomplete = function () { o.result.close(); ok(r && r.result); };
      t.onerror = t.onabort = function () { o.result.close(); no(t.error); };
    };
  });
}
function tspPut(kind, id, v) {
  var key = kind + '|' + clockOwner() + '|' + id;
  return Promise.resolve().then(function () { return tspDb('readwrite', function (s) { return v ? s.put(v, key) : s.delete(key); }); })
    .then(function () { if (v) tspNoStore = false; return true; }, function () { if (v) { tspNoStore = true; tasksRender(); } return false; });
}
/** Everything in the storage: [[key, value]]. Also for taskfiles.js, whose files are kept beside the pictures. */
function tspAll() {
  return Promise.resolve().then(function () {
    return tspDb('readonly', function (s) {
      var out = { result: [] };
      s.openCursor().onsuccess = function (e) { var c = e.target.result; if (c) { out.result.push([String(c.key), c.value]); c.continue(); } };
      return out;
    });
  });
}
/** At a login: this person's pictures that wait come back and go on. */
function tspLoad() {
  var owner = clockOwner(), gen = loginGen;
  if (!owner) return Promise.resolve();
  return tspAll().then(function (all) {
    if (gen !== loginGen) return;
    all.forEach(function (x) {
      var k = x[0].split('|'), v = x[1], id = k.slice(2).join('|');
      if (k[1] !== owner || !v || !TSK_TASK_RE.test(tskStr(v.taskId))) return;
      if (Date.now() - v.at > TSP_KEEP_MS) { tspPut(k[0], id, null); return; }
      if (k[0] === 'p' && !tspPics[id]) tspPics[id] = v;
      if (k[0] === 'h' && !tspHands[id]) tspHands[id] = v;
    });
    tasksRender();
    tspSend();
  }, function () {});
}
function tspReset() {
  tspPics = {}; tspHands = {}; tspAnswers = {}; tspNotes = {}; tspViews = {}; tspOpenId = ''; tspTarget = null; tspSending = false; tspHeld = null; tspNoStore = false;
  if (tspTimer) { clearInterval(tspTimer); tspTimer = 0; }
}
/** For the warning before signing out: what did not leave the phone yet. */
function tspWaiting() {
  return Object.keys(tspHands).length + Object.keys(tspPics).filter(function (k) { return !tspPics[k].up && tspPics[k].why !== 'bad'; }).length;
}

/* ---- taking a picture ---- */
function tspBlur() { try { var a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (e) {} }   // a section with the cursor in it is not redrawn
function tspTake(id, i) {
  var t = TSK_TASK_RE.test(tskStr(id)) ? tskTaskOf(id) : null, name = t && Array.isArray(t.need) ? t.need[i] : '', input = tskEl('tspFile');
  if (!name || !input) return;
  tspBlur();
  tspTarget = { taskId: id, name: name, giver: TSK_EMP_RE.test(tskStr(t.byId)) ? t.byId : '' };
  input.value = '';
  input.click();
}
/** The longer side 1600 at most: the small print on a box stays readable, and the file stays a few hundred KB. */
function tspShrink(file) {
  return new Promise(function (ok, no) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var sc = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      ok(cv.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = function () { URL.revokeObjectURL(url); no(new Error('not a picture')); };
    img.src = url;
  });
}
function tspFile(input) {
  var f = input.files && input.files[0], to = tspTarget, gen = loginGen;
  tspTarget = null;
  if (!f || !to) return Promise.resolve();
  return tspShrink(f).then(function (data) {
    if (gen !== loginGen) return;
    if (to.report) { tskDraft.report.pic = { id: tspReportId(), data: data }; tasksRender(); }
    else tspKeep(to, data);
  }, function () {
    if (to.report) tskReportErr = 'הקובץ הזה הוא לא תמונה. לבחור תמונה אחרת.';
    else tskMsg = { ok: false, text: 'הקובץ הזה הוא לא תמונה. לצלם שוב.' };
    tasksRender();
  });
}
/** A uuid, also on a phone whose browser cannot make one itself. */
function tspRef() {
  var h = clockTapId().replace(/-/g, "");
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20, 32);
}
/** A new picture has a new reference, so one that is already there is never written over. */
function tspKeep(to, data) {
  var key = to.taskId + '|' + to.name;
  tspPics[key] = { ref: tspRef(), taskId: to.taskId, name: to.name, giver: to.giver, data: data, at: Date.now(), up: false, why: '' };
  tspPut('p', key, tspPics[key]).then(tspSend);
  tasksRender();
}

/* ---- the picture of a report (APP-59): the same way, with a number of its own in place of a task's ---- */
function tspReportId() {
  var d = new Date(), two = function (n) { return ('0' + n).slice(-2); };
  return 'TSK-' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + '-' + tspRef().slice(0, 4);
}
function tspReportTake() {
  var input = tskEl('tspFile');
  if (!input) return;
  tspBlur();
  tspTarget = { report: true };
  input.value = '';
  input.click();
}
function tspReportDrop() { tspBlur(); tskDraft.report.pic = null; tasksRender(); }
/** The report was sent: its picture is in the phone's storage before the report leaves, and goes after the server recorded the report. */
function tspReportKeep(pic, screen) {
  var name = ('תקלה · ' + tskStr(screen)).slice(0, 40), key = pic.id + '|' + name;
  tspPics[key] = { ref: tspRef(), taskId: pic.id, name: name, giver: '', data: pic.data, at: Date.now(), up: false, why: '', solo: true };
  tspPut('p', key, tspPics[key]);
  return pic.id + ' ' + tspPics[key].ref;   // the server keeps both: the name, and the number the picture is opened by
}
function tspReportHeld(it) { return !!it.solo && tskQ.some(function (x) { return x.action === 'taskReport' && tskStr(x.params.pic).split(' ')[0] === it.taskId; }); }
/** The server refused the report for good: the picture goes back to the form with the text. */
function tspReportBack(pic) {
  var id = tskStr(pic).split(' ')[0];
  var key = Object.keys(tspPics).filter(function (k) { return tspPics[k].solo && tspPics[k].taskId === id; })[0];
  if (!key) return null;
  var data = tspPics[key].data;
  delete tspPics[key];
  tspPut('p', key, null);
  return { id: id, data: data };
}
/** In the form: the picture that was chosen, or the button; and what became of the pictures that were sent. */
function tspReportPicHtml(pic) {
  var h = pic && TSP_IMG_RE.test(pic.data) ? '<div class="tsp tsp-row"><img class="tsp-th" alt="התמונה של הדיווח" src="' + pic.data + '"><div class="tsp-t"></div><button class="btn btn-action" type="button" onclick="tspReportDrop()">להוריד</button></div>'
    : '<button class="btn btn-action tsk-rep-pic" type="button" onclick="tspReportTake()">📷 לצרף תמונה (לא חובה)</button>';
  Object.keys(tspPics).forEach(function (k) {
    var it = tspPics[k];
    if (it.solo) h += '<div class="tsk-card-s">📷 ' + (it.why === 'bad' ? 'התמונה לא התקבלה. אפשר לשלוח דיווח נוסף עם תמונה אחרת.' : tspReportHeld(it) ? 'התמונה תישלח אחרי הדיווח.' : tspWhy(it)) + '</div>';
  });
  if (tspNoStore) h += '<div class="tsk-q no">הטלפון לא שומר את התמונה. לא לסגור את האפליקציה עד שהיא נשלחת.</div>';
  return h;
}

/* ---- the count's server ---- */
/** A pass of the staff app's sign-in for the count's server: {pass} or {code}. In memory only. */
function tspPass(again) {
  var sid = appSid();
  if (!sid) return Promise.resolve({ code: 'signin' });
  if (tspHeld && tspHeld.sid === sid && tspHeld.exp - Date.now() > 60000) return Promise.resolve(tspHeld);
  return fetchT(APP_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'pass', sid: sid, aud: 'freak-count' }) }, APP_PASS_MS)
    .then(function (r) { return r.json(); }).then(function (a) {
      if (a && a.ok === true && typeof a.pass === 'string') { tspHeld = { sid: sid, pass: a.pass, exp: Number(a.exp) || 0 }; return tspHeld; }
      if (a && (a.code === 'GET_NOT_POST' || a.error === 'GET_NOT_POST') && !again) return tspPass(true);   // Google handed the POST over as a GET: once more
      return { code: a && (a.code === 'signed_out' || a.code === 'not_active') ? 'signin' : 'retry' };
    }).catch(function () { return { code: 'net' }; });
}
function tspAsk(body) {
  return tspPass().then(function (p) {
    if (!p.pass) return { ok: false, why: p.code };
    return fetchT(TSP_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ p: p.pass }, body)) }, 60000)
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false, why: 'net' }; });
  });
}
/** Only a fresh task list can tell us that a task has gone away. Report photos have no task. */
function tspPrune() {
  if (!tskData || !tskData.tasks) return;
  function closed(id) {
    var t = tskTaskOf(id);
    return !t || t.state !== TSK_ST.OPEN;
  }
  Object.keys(tspHands).forEach(function (id) {
    if (!closed(id)) return;
    tspAnswers[id] = tspHands[id].answer;
    delete tspHands[id];
    tspPut('h', id, null);
  });
  Object.keys(tspPics).forEach(function (key) {
    var pic = tspPics[key];
    if (pic.solo || !closed(pic.taskId)) return;
    delete tspPics[key];
    tspPut('p', key, null);
  });
}
/** Send the pictures that wait, one at a time, then hand in the tasks that waited for them. */
function tspSend() {
  tspPrune();
  tspHandReady();
  var key = Object.keys(tspPics).filter(function (k) { return !tspPics[k].up && tspPics[k].why !== 'bad' && !tspReportHeld(tspPics[k]); })[0];
  if (!key) { if (tspTimer) { clearInterval(tspTimer); tspTimer = 0; } return; }
  if (!tspTimer) tspTimer = setInterval(tspSend, TSK_RESEND_MS);
  var it = tspPics[key], gen = loginGen, me = tskData && tskData.me ? tskData.me.id : (typeof AppState !== 'undefined' && AppState.currentUserId || '');
  if (tspSending || !me) return;   // who I am comes with the first read; the timer tries again
  tspSending = true;
  tspAsk({ action: 'taskPhoto', uuid: it.ref, taskId: it.taskId, name: it.name, giver: it.giver, me: me, imageBase64: it.data }).then(function (a) {
    if (gen !== loginGen) return;
    tspSending = false;
    var now = tspPics[key] === it;   // else it was taken again meanwhile
    if (a && a.ok) { it.up = true; it.why = ''; }
    else it.why = a && a.why || { NO_PASS: 'pass', OTHER_PERSON: 'other', BAD_IMAGE: 'bad', BAD_TASK: 'bad' }[a && a.error] || 'retry';
    if (it.why === 'pass') tspHeld = null;
    if (now && it.up && it.solo) { delete tspPics[key]; tspPut('p', key, null); }   // a report's picture has no task to wait for
    else if (now) tspPut('p', key, it);
    tasksRender();
    if (it.up || it.why === 'bad' || !now) tspSend();   // the rest wait for the timer: the same trouble would meet them too
  });
}
try { window.addEventListener('online', function () { tspSend(); }); } catch (e) {}

/* ---- handing in ---- */
function tspOf(t) { return t.need.map(function (n) { return tspPics[t.id + '|' + n] || null; }); }
function tspAnswer(id, v) { tspAnswers[id] = tskStr(v).slice(0, 300); }
function tspHandIn(id) {
  tskReportBlur();
  var t = TSK_TASK_RE.test(tskStr(id)) ? tskTaskOf(id) : null;
  if (!t || !t.need || tspHands[id] || tskPendingOf('task', '', id)) return;
  tspBlur();
  var miss = t.need.filter(function (n) {
    var pic = tspPics[id + '|' + n];
    return !pic || pic.why === 'bad';
  });
  if (t.ask && tskStr(tspAnswers[id]).trim().length < 2) { tspNote(id, 'צריך לכתוב תשובה לפני ההגשה.'); return; }
  if (miss.length) { tspNote(id, 'אי אפשר להגיש בלי תמונה. חסר: ' + miss.join(', ')); return; }
  tspNote(id, '');
  tspHands[id] = { taskId: id, text: t.text, need: t.need.slice(), answer: tskStr(tspAnswers[id]).replace(/\s+/g, ' ').trim(), at: Date.now() };
  tspPut('h', id, tspHands[id]);
  tspSend();
  tasksRender();
}
function tspNote(id, text) { tspNotes[id] = text; tasksRender(); }
/** Before it left: the task is open again on this phone, the pictures and the answer stay. */
function tspBack(id) {
  if (!tspHands[id]) return;
  tspAnswers[id] = tspHands[id].answer;
  delete tspHands[id];
  tspPut('h', id, null);
  tasksRender();
}
function tspHandReady() {
  Object.keys(tspHands).forEach(function (id) {
    var h = tspHands[id], pics = h.need.map(function (n) { return tspPics[id + '|' + n]; });
    if (pics.some(function (p) { return p && p.why === 'bad'; })) return tspBack(id);
    if (!pics.every(function (p) { return p && p.up; })) return;
    delete tspHands[id];
    tspAnswers[id] = h.answer;
    tskPress('taskSet', { taskId: id, state: TSK_ST.DONE, pics: pics.map(function (p) { return p.ref; }), answer: h.answer }, '✓ הוגש: ' + h.text);   // in the tasks' own queue first
    tspPut('h', id, null);
  });
}
/** The server answered a task that was handed in (tasks.js): recorded, or closed by somebody else meanwhile = the pictures leave the phone. */
function tspAnswered(it, res) {
  var id = it.params && it.params.taskId;
  if (it.action !== 'taskSet' || !Array.isArray(it.params.pics)) return;
  if (!res.success && !/כבר סגורה/.test(tskStr(res.error))) {   // refused for another reason: all is still in the form, also after the app was closed meanwhile
    if (!tspAnswers[id]) tspAnswers[id] = tskStr(it.params.answer);
    return;
  }
  it.params.pics.forEach(function (ref) {
    Object.keys(tspPics).forEach(function (k) {
      if (tspPics[k].ref !== ref) return;
      if (res.success) tspViews[ref] = { state: 'ok', data: tspPics[k].data };
      delete tspPics[k];
      tspPut('p', k, null);
    });
  });
  delete tspAnswers[id];
}

/* ---- looking at pictures that were handed in ---- */
function tspShow(id) {
  if (!TSK_TASK_RE.test(tskStr(id))) return;
  var t = tspClosedOf(id);
  tspBlur();
  (t && t.pics || []).forEach(function (ref) {
    var v = tspViews[ref];
    if (!TSP_REF_RE.test(ref) || (v && (v.state === 'ok' || v.state === 'loading'))) return;
    tspViews[ref] = { state: 'loading' };
    var gen = loginGen;
    tspAsk({ action: 'taskPhotoGet', ref: ref }).then(function (a) {
      if (gen !== loginGen) return;
      tspViews[ref] = a && a.ok && TSP_IMG_RE.test(a.imageBase64) ? { state: 'ok', data: a.imageBase64 }
                    : { state: a && a.error === 'NOT_ALLOWED' ? 'no' : a && a.why === 'signin' ? 'signin' : 'wait' };
      tasksRender();
    });
  });
  tasksRender();
}
function tspClosedOf(id) {
  var d = tskData && tskData.tasks, all = tskList(d && d.mine).concat(tskList(d && d.given), tskList(tskMgrData && tskMgrData.done));
  return all.filter(function (t) { return t.id === id && Array.isArray(t.pics); })[0] || null;
}

/* ---- drawing ---- */
var TSP_APP_LINK = '<a href="' + APP_PAGE + '">לפתוח את FREAK צוות</a>';
function tspWhy(it) {
  if (it.up) return '✓ נשמרה';
  return { '': 'נשלחת…', net: 'אין קליטה. התמונה שמורה במכשיר ותישלח לבד.', retry: 'עוד לא נשלחה. ננסה שוב בעוד דקה.', pass: 'השמירה של התמונות עוד לא מחוברת. התמונה מחכה במכשיר.',
           bad: 'התמונה לא התקבלה. לצלם שוב.', signin: 'כדי לשלוח את התמונה נכנסים פעם אחת בטלפון הזה. ' + TSP_APP_LINK,
           other: 'ב-FREAK צוות מחובר כאן מישהו אחר. להיכנס שם בשם שלך ולחזור לכאן. ' + TSP_APP_LINK }[it.why] || 'נשלחת…';
}
function tspCount(n) { return n === 1 ? 'תמונה אחת' : n + ' תמונות'; }
/** One line for a list: what the task asks for. */
function tspNeedHtml(t) { return !t.need.length ? '<div class="tsk-task-s">✍️ צריך תשובה בכתב</div>' : '<div class="tsk-task-s">📷 צריך ' + tspCount(t.need.length) + (t.need.length > 1 || t.need[0] !== 'תמונה' ? ': ' + esc(t.need.join(', ')) : '') + '</div>'; }
/** The form inside an open task that asks for pictures; '' when this person cannot hand it in. */
function tspFormHtml(t) {
  if (!t.canDone) return '';
  if (!t.mine && tspOpenId !== t.id) return '<div class="tsk-acts"><button class="btn tsk-yes" type="button" onclick="tspOpenForm(\'' + t.id + '\')">' + (t.need.length ? '📷 להגיש עם תמונות' : '✍️ לענות') + '</button></div>';
  var hand = tspHands[t.id], pics = tspOf(t), h = '<div class="tsp">';
  t.need.forEach(function (n, i) {
    var it = pics[i];
    h += '<div class="tsp-row">' + (it && TSP_IMG_RE.test(it.data) ? '<img class="tsp-th" alt="' + esc(n) + '" src="' + it.data + '">' : '<div class="tsp-th none">📷</div>') +
         '<div class="tsp-t"><b>' + esc(n) + '</b>' + (it ? '<div class="tsk-task-s' + (it.up || !it.why ? '' : ' no') + '">' + tspWhy(it) + '</div>' : '') + '</div>' +
         (hand ? '' : '<button class="btn btn-action" type="button" onclick="tspTake(\'' + t.id + '\',' + i + ')">' + (it ? 'לצלם שוב' : 'לצלם') + '</button>') + '</div>';
  });
  if (tspNoStore) h += '<div class="tsk-q no">הטלפון לא שומר את התמונות. לא לסגור את האפליקציה עד שהמשימה מוגשת.</div>';
  if (hand) return h + '<div class="tsk-task-s">⏳ המשימה תוגש לבד אחרי שכל התמונות יישמרו.</div><button class="btn btn-action" type="button" onclick="tspBack(\'' + t.id + '\')">לחזור ולתקן</button></div>';
  h += '<label>' + (t.ask ? 'התשובה שלך' : 'תשובה (לא חובה)') + '</label><textarea rows="2" maxlength="300" oninput="tspAnswer(\'' + t.id + '\', this.value)">' + esc(tskStr(tspAnswers[t.id])) + '</textarea>' +
       '<button class="btn tsk-yes" type="button" onclick="tspHandIn(\'' + t.id + '\')">' + (t.need.length ? 'להגיש את המשימה' : 'לשלוח את התשובה') + '</button>';
  if (tspNotes[t.id]) h += '<div class="tsk-msg no" role="alert">' + esc(tspNotes[t.id]) + '</div>';
  return h + '</div>';
}
function tspOpenForm(id) { tspOpenId = TSK_TASK_RE.test(tskStr(id)) ? id : ''; tasksRender(); }
/** A task that was handed in: the answer, and the pictures after a press. '' when this phone may not see them. */
function tspClosedHtml(t) {
  if (!Array.isArray(t.pics) || (!t.pics.length && !t.answer)) return '';
  var h = t.answer ? '<div class="tsp-ans">תשובה: ' + esc(t.answer) + '</div>' : '', asked = t.pics.every(function (r) { return tspViews[r] && tspViews[r].state !== 'wait' && tspViews[r].state !== 'signin'; });
  if (!t.pics.length) return h;
  if (!asked) h += '<button class="btn btn-action tsp-see" type="button" onclick="tspShow(\'' + t.id + '\')">📷 לראות ' + tspCount(t.pics.length) + '</button>';
  h += '<div class="tsp-pics">';
  t.pics.forEach(function (ref, i) {
    var v = tspViews[ref];
    if (!v) return;
    h += '<figure>' + (v.state === 'ok' ? '<img alt="' + esc(t.need[i]) + '" src="' + v.data + '">' : '') + '<figcaption>' + esc(t.need[i]) +
         ({ loading: ' · נטענת…', no: ' · אין לך גישה לתמונה הזו', wait: ' · לא נטענה. ללחוץ שוב.', signin: ' · כדי לראות נכנסים פעם אחת בטלפון הזה. ' + TSP_APP_LINK }[v.state] || '') + '</figcaption></figure>';
  });
  return h + '</div>';
}

// a sign-in that finished before this file was here (it is loaded after app.js)
try { if (typeof AppState !== 'undefined' && AppState.currentUserId) tspLoad(); } catch (e) {}
