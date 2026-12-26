/**
 * FREAK TLV: the schedule app, the yearly papers (26/12/2026, APP-94)
 *
 * The worker: a card on "שלי" with the three papers of the year and one button. The button asks the server for a ticket (papersOpen) and goes to the page of the
 * forms with it; the papers are filled and signed there. What is missing also stands in the line at the top (oneline.js), and that line opens the same page.
 * Form 101 (APP-95) and the police's form 5 (APP-102) are signed by pen: "הטופס החתום התקבל" goes to the forms' page, which takes a photo of the paper (mgrPaperScan).
 * The manager: the fold "טפסים שנתיים" on "ניהול": who is missing what, what a worker wrote about the contract, "לבקש למלא", "התקבל" and "לבטל את הסימון" (mgrPapers, mgrPaperSet).
 * Loaded after oneline.js. The card is drawn from the answer of oneLineMe, so it costs no request. A server that says nothing of papers: no card and no fold.
 * No number of a person and no wage is here: the server does not send them; the filled form is linked only for whoever may open the folders.
 */
(function () {
  'use strict';
  var NAMES = [['101', 'טופס 101 וחשבון בנק'], ['police', 'אישור משטרה'], ['contract', 'הסכם עבודה']];
  // [what the worker reads, what a manager reads, kind]. ok = nothing is asked of the worker; act = a manager has something to do
  var SAY = { '': ['עוד לא מולא', 'עוד לא מולא', 'no'], done: ['הושלם', 'הושלם', 'ok'], print: ['להדפיס ולחתום', 'מולא, לחתום בעט', 'no'], sent: ['נחתם, החנות מבקשת', 'טופס 5 חתום אצלנו, לבקש מהמשטרה', 'act'], none: ['לא צריך', 'לא עובדים עם קטינים', 'ok'], has: ['מנהל בודק', 'כבר נמסר, לבדוק', 'act'], received: ['התקבל', 'התקבל', 'ok'],
    later: ['לטפל מאוחר יותר', 'העובד יטפל בזה מאוחר יותר', 'no'], self: ['מחכה לאישור שתביאו', 'העובד יביא אישור', 'no'], talk: ['מחכה לשיחה עם מנהל', 'רוצה לדבר עם מנהל', 'act'], asked: ['התבקש למלא', 'התבקש למלא', 'no'] };
  var team = null, state = '', err = '', asked = false, gen = -1, open = '', busy = false, going = false, mineHtml = null;
  function $(id) { return document.getElementById(id); }
  function say(s) { return SAY[Object.prototype.hasOwnProperty.call(SAY, s) ? s : '']; }
  function kindOf(p, x) { return x === 'contract' && p.state === 'done' && p.note ? 'act' : say(p.state)[2]; }

  /* ---- the worker ---- */
  function go() {
    if (going) return;
    going = true; mine();
    api('papersOpen', {}, { post: true, ms: 60000 }).then(function (r) {
      going = false; r = r || {};
      if (r.success && /^https?:\/\//.test(String(r.url))) { window.location.assign(r.url); return; }
      mine(); showToast(r.transport ? 'אין קליטה. הטפסים נפתחים רק עם אינטרנט.' : (r.error || 'הטפסים לא נפתחו. לנסות שוב.'), 'error');
    });
  }
  function mine(d) {
    var box = $('papersRoot'), p = d === undefined ? mine.d : d, h = '';
    mine.d = p;
    if (!box) return;
    if (p && p.year) {
      var left = NAMES.filter(function (n) { return say(p[n[0]])[2] === 'no'; }).length;
      h = '<div class="card pp-card"><h3>הטפסים שלך ל-' + esc(p.year) + '</h3><ul>' + NAMES.map(function (n) { var s = say(p[n[0]]), ok = s[2] !== 'no'; return '<li><span>' + n[1] + '</span><em class="pp-t ' + (ok ? 'ok' : 'no') + '">' + s[0] + '</em></li>'; }).join('') + '</ul>' +
        '<button type="button" class="btn ' + (left ? '' : 'btn-secondary ') + 'pp-go"' + (going ? ' disabled' : '') + '>' + (going ? 'נפתח…' : left ? 'למלא את הטפסים' : 'לפתוח את הטפסים') + '</button></div>';
    }
    if (h === mineHtml) return;
    mineHtml = h; style(); box.innerHTML = h;
    var b = box.querySelector('.pp-go'); if (b) b.onclick = go;
  }

  /* ---- the managers ---- */
  function load() {
    var g = loginGen; asked = true; state = 'load'; draw();
    return api('mgrPapers', {}, { ms: 60000 }).then(function (r) { if (g === loginGen) take(r, 'לא התקבלה תשובה. אפשר לנסות שוב.'); });
  }
  function take(r, lost) {
    r = r || {}; state = ''; busy = false; err = '';
    if (r.success) team = r; else err = r.transport ? lost : (r.error || lost);
    draw(); sheet();
  }
  function set(p, paper, st) {
    if (busy) return;
    var g = loginGen, note = $('ppNote'); busy = true; sheet();
    api('mgrPaperSet', { empId: p.empId, paper: paper, state: st, note: note ? note.value : '', mark: (p.papers[paper] || {}).undo }, { post: true, ms: 60000 }).then(function (r) {
      if (g !== loginGen) return; take(r, 'לא התקבלה תשובה. לרענן ולבדוק אם זה נרשם.');
      if (r && r.success) showToast(st === 'undo' ? 'בוטל. הטופס חזר למצב הקודם.' : st === 'sent' ? 'נרשם שטופס 5 החתום אצלנו.' : st === 'asked' ? 'נרשם. התזכורת מופיעה אצל העובד באפליקציה.' : 'נרשם שהתקבל.', 'success');
    });
  }
  function scan(p, paper) {
    if (busy) return;
    var g = loginGen; busy = true; sheet();
    api('mgrPaperScan', { empId: p.empId, paper: paper }, { post: true, ms: 60000 }).then(function (r) {
      if (g !== loginGen) return; r = r || {}; busy = false;
      if (r.success && /^https?:\/\//.test(String(r.url))) { window.location.assign(r.url); return; }
      err = r.transport ? 'אין קליטה. לנסות שוב.' : (r.error || 'לא נפתח. לנסות שוב.'); sheet();
    });
  }
  function works(p) { return NAMES.filter(function (n) { return kindOf(p.papers[n[0]] || {}, n[0]) === 'act'; }).length; }
  function lacks(p) { return NAMES.filter(function (n) { return kindOf(p.papers[n[0]] || {}, n[0]) === 'no'; }).length; }
  function draw() {
    var box = $('mgrPapers'), d = team && team.on ? team : null;
    if (!box) return;
    style(); box.innerHTML = '';
    var top = mgrEl('div', 'mgr-staff-top'), rows = d ? d.rows.slice().sort(function (a, b) { return works(b) - works(a) || lacks(b) - lacks(a) || a.name.localeCompare(b.name, 'he'); }) : [];
    var act = rows.filter(works).length, no = rows.filter(function (p) { return lacks(p); }).length, one = function (n, a, b) { return n === 1 ? a : n + b; };
    top.appendChild(mgrEl('span', 'mgr-legend mgr-staff-asof', d ? (act ? one(act, 'עובד אחד מחכה לך', ' עובדים מחכים לך') + ' · ' : '') + (no ? one(no, 'לעובד אחד חסר טופס', ' עובדים עוד לא סיימו') : 'כולם סיימו') + ' · נבדק ב־' + esc(String(d.now).slice(11, 16)) : state === 'load' ? 'טוען…' : ''));
    var rl = mgrEl('button', 'btn btn-sm btn-secondary mgr-staff-reload', state === 'load' ? '⏳' : '↻'); rl.type = 'button'; rl.disabled = state === 'load'; rl.setAttribute('aria-label', 'לרענן את הטפסים'); rl.onclick = load; top.appendChild(rl);
    box.appendChild(top);
    if (err) box.appendChild(mgrEl('div', 'mgr-note', '⚠️ ' + esc(err)));
    rows.forEach(function (p) {
      var b = mgrEl('button', 'mgr-cand mgr-staff-row' + (works(p) ? ' warn' : '')); b.type = 'button';
      b.innerHTML = '<div class="mgr-staff-rowh"><b>' + esc(p.name) + '</b></div><div class="mgr-staff-badges">' + (NAMES.every(function (n) { return kindOf(p.papers[n[0]] || {}, n[0]) === 'ok'; }) ? '<em class="mgr-staff-b ok">הכול אצלנו</em>' :
        NAMES.map(function (n) { var x = p.papers[n[0]] || {}, k = kindOf(x, n[0]); return k === 'ok' ? '' : '<em class="mgr-staff-b ' + (k === 'act' ? 'info' : 'no') + '">' + (n[0] === '101' ? 'טופס 101' : n[1]) + ': ' + (n[0] === 'contract' && x.state === 'done' ? 'נחתם, לבדוק' : say(x.state)[1]) + '</em>'; }).join('')) + '</div>';
      b.onclick = function () { open = p.empId; sheet(); };
      box.appendChild(b);
    });
  }
  function shut() { open = ''; sheet(); }
  function sheet() {
    var box = $('mgrPapersSheet'), p = open && team && team.on ? team.rows.filter(function (x) { return x.empId === open; })[0] : null;
    if (!box) return;
    var kept = $('ppNote') ? $('ppNote').value : '';
    box.innerHTML = '';
    if (!p) { open = ''; box.style.display = 'none'; return; }
    box.style.display = 'flex'; box.onclick = function (e) { if (e.target === box) shut(); };
    var s = mgrEl('div', 'mgr-sheet mgr-staffsheet'), head = mgrEl('div', 'mgr-sheet-h', '<b>' + esc(p.name) + ': הטפסים ל-' + esc(team.year) + '</b>'), x = mgrEl('button', 'mgr-x mgr-staff-x', '✕');
    s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', 'הטפסים של ' + p.name);
    x.type = 'button'; x.setAttribute('aria-label', 'סגור'); x.onclick = shut; head.appendChild(x); s.appendChild(head);
    if (err) s.appendChild(mgrEl('div', 'mgr-note', '⚠️ ' + esc(err)));
    NAMES.forEach(function (n) {
      var q = p.papers[n[0]] || {}, k = kindOf(q, n[0]), sec = mgrEl('div', 'mgr-staff-sec pp-sec'), row = mgrEl('div', 'pp-b');
      sec.appendChild(mgrEl('div', 'mgr-sub', n[1] + ' <em class="mgr-staff-b ' + (k === 'ok' ? 'ok' : k === 'act' ? 'info' : 'no') + '">' + say(q.state)[1] + '</em>'));
      if (q.note) sec.appendChild(mgrEl('div', 'pp-n', (q.state === 'talk' ? 'העובד כתב: ' : '') + esc(q.note)));
      if (q.at) sec.appendChild(mgrEl('div', 'mgr-legend', esc(q.at) + ' · ' + esc(q.by)));
      var btn = function (t, st, main) { var b = mgrEl('button', 'btn btn-sm ' + (main ? '' : 'btn-secondary'), t); b.type = 'button'; b.disabled = busy; b.onclick = function () { set(p, n[0], st); }; row.appendChild(b); };
      if (q.state === 'print') {
        if (/^https:\/\/drive\.google\.com\//.test(q.print || '')) { var pa = mgrEl('a', 'btn btn-sm btn-secondary pp-a', 'לפתוח להדפסה'); pa.href = q.print; pa.target = '_blank'; pa.rel = 'noopener noreferrer'; row.appendChild(pa); }
        var sb = mgrEl('button', 'btn btn-sm', n[0] === 'police' ? 'טופס 5 החתום התקבל' : 'הטופס החתום התקבל'); sb.type = 'button'; sb.disabled = busy; sb.onclick = function () { scan(p, n[0]); }; row.appendChild(sb);
      }
      if (n[0] !== '101' && q.state !== 'received' && q.state !== 'none') btn(n[0] === 'police' ? 'האישור התקבל' : q.state === 'done' ? 'נבדק' : 'נחתם בדרך אחרת', 'received', k === 'act' && q.state !== 'talk');
      if (n[0] === 'police' && q.state !== 'print' && k === 'no') btn('טופס 5 חתום אצלנו', 'sent');
      if (q.undo) btn(q.state === 'asked' ? 'לבטל את הבקשה' : 'לבטל את הסימון', 'undo');
      if (q.state !== 'asked') btn(q.state === 'talk' ? 'דיברנו, לשלוח לחתימה' : !q.state || k === 'no' ? 'לבקש למלא' : 'לבקש למלא שוב', 'asked', q.state === 'talk');
      if (row.childNodes.length) sec.appendChild(row);
      s.appendChild(sec);
    });
    s.appendChild(mgrEl('div', 'pp-l', '<label for="ppNote">הערה לרישום <span>(לא חובה)</span></label><input id="ppNote" type="text" maxlength="300" placeholder="למשל: האישור בתיקייה במשרד">'));
    box.appendChild(s); $('ppNote').value = kept && busy ? kept : '';
  }
  function style() {
    if ($('ppStyle')) return;
    var st = document.createElement('style'); st.id = 'ppStyle';
    st.textContent = '.pp-card{margin-top:12px}.pp-card h3{font-size:16px;margin-bottom:6px}.pp-card ul{list-style:none;margin:0 0 12px;padding:0}.pp-card li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--border);font-size:15px}.pp-card li:first-child{border-top:0}' +
      '.pp-t{font-style:normal;font-size:13.5px;font-weight:600;white-space:nowrap}.pp-t.ok{color:#34d399}.pp-t.no{color:#fbbf24}.pp-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.pp-b .btn{width:auto;min-height:44px;margin:0;display:inline-grid;place-items:center;text-decoration:none}.pp-n{background:var(--card-inner);border-radius:8px;padding:9px 12px;margin:6px 0;font-size:14.5px;overflow-wrap:anywhere}' +
      '.pp-sec .mgr-sub{display:flex;justify-content:space-between;align-items:center;gap:8px}.pp-l{margin-top:14px}.pp-l label{font-size:14px;color:var(--text)}.pp-l label span{color:var(--text-muted)}.pp-l input{width:100%;min-height:44px;padding:9px 12px;border-radius:8px;border:1px solid var(--border);background:#0b0f19;color:var(--text);font-size:16px}#papersRoot,#mgrDetPapers{scroll-margin-top:70px}';
    document.head.appendChild(st);
  }

  /** Every second, no network: a login, a logout or another person leaves nothing of the one before. */
  function watch() {
    var fold = $('mgrDetPapers'), year = mine.d && mine.d.year;
    if (gen !== loginGen) { gen = loginGen; team = null; state = err = open = ''; asked = busy = going = false; mine(null); if (fold) { fold.open = false; fold.ontoggle = function () { if (fold.open && !asked) load(); }; } draw(); sheet(); }
    if (fold) { var show = !!(year && AppState.isManager && typeof mgrCanEdit === 'function' && mgrCanEdit()); if (fold.hidden === show) fold.hidden = !show; if (show && fold.classList.contains('dk-on') && !asked) load(); }
  }
  window.FreakPapers = { mine: mine, go: go };
  setInterval(watch, 1000); watch();
}());
