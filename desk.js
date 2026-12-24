/*
 * FREAK סידור עבודה: the computer view, the part that styles alone cannot do (24/12/2026, APP-67). Loaded last, beside wide.css.
 *  1. "ניהול": its folds become one row of parts, as in "חוגים". The state is still "which <details> is open", so whatever opens a fold in app.js also
 *     changes the part here. On a phone nothing changes: the folds stay folds.
 *  2. A picture that only decorates a word (a button, a title) is wrapped, so that wide.css can leave it out. The word itself stays as it was written.
 * If this file does not load, the screen is the one with the folds.
 */
(function () {
  'use strict';
  var WIDE = window.matchMedia('(min-width: 1000px)');
  var DECOR = /^\s*(?![▶⏹⏸⚠⏳🟢🟡🔴⚪🔵✔❌🔁])\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s*|^\s*[＋➕]\s*/u;
  var HOSTS = 'button, summary, h3, h4, .card > b:first-child, .mgr-sub, .mgr-rowh > b, .mgr-pill, .mgr-legend, #userHeaderPill, #mainScreen .container > p:last-child > a';

  /* ---- a picture before a word ---- */
  function wrap(e) {
    var t = e.firstChild;
    while (t && t.nodeType === 3 && !t.data.trim()) t = t.nextSibling;
    if (t && t.nodeType === 1 && t.tagName === 'SPAN' && t.className === '' && e.tagName === 'BUTTON') t = t.firstChild;
    if (!t || t.nodeType !== 3) return;
    var m = DECOR.exec(t.data);
    if (!m || m[0].length === t.data.length) return;   // a button that is only a picture keeps it
    var i = document.createElement('span');
    i.className = 'dk-em'; i.setAttribute('aria-hidden', 'true'); i.textContent = m[0];
    t.data = t.data.slice(m[0].length);
    t.parentNode.insertBefore(i, t);
  }
  function wrapAll(root) {
    if (root.nodeType !== 1) return;
    if (root.matches(HOSTS)) wrap(root);
    [].forEach.call(root.querySelectorAll(HOSTS), wrap);
  }

  /* ---- the parts of "ניהול" ---- */
  var tab = document.getElementById('tabManager'), bar = document.createElement('div'), shown = '';
  var NAMES = [[/^זמינות לשבוע.*/, 'זמינות'], [/^בדיקת השבוע$/, 'בדיקת השבוע']];
  function folds() { return [].slice.call(document.querySelectorAll('#tabManager > details, #mgrContainer > details')); }
  function title(d) {
    var s = d.querySelector('summary'), out = '';
    [].forEach.call(s ? s.childNodes : [], function (n) { if (n.nodeType === 3) out += n.data; });
    return out.replace(DECOR, '').trim();
  }
  function pinned(d) { return !!d.querySelector('#mgrSubmit') || /^החלפות/.test(title(d)); }   // short and looked at every day: two cards under the week
  function parts() {
    if (!tab) return;
    var on = WIDE.matches, open = null, list = folds();
    tab.classList.toggle('dk', on);
    if (!on) { list.forEach(function (d) { d.classList.remove('dk-pin', 'dk-on'); }); return; }
    list.forEach(function (d) {
      var pin = pinned(d);
      d.classList.toggle('dk-pin', pin);
      if (pin) { if (!d.open) d.open = true; } else if (d.open && !d.hidden && (!open || title(d) !== shown)) open = d;
    });
    list.forEach(function (d) { if (!d.classList.contains('dk-pin')) { d.classList.toggle('dk-on', d === open); if (d !== open && d.open) d.open = false; } });
    shown = open ? title(open) : '';
    tab.classList.toggle('dk-part', !!open);
    draw(list, open);
  }
  function draw(list, open) {
    var items = [{ t: 'הלוח', d: null }].concat(list.filter(function (d) { return !d.hidden && !d.classList.contains('dk-pin'); }).map(function (d) { return { t: title(d), d: d }; }));
    var key = items.map(function (x) { return x.t; }).join('|');
    if (bar.getAttribute('data-k') !== key) {
      bar.setAttribute('data-k', key); bar.textContent = '';
      items.forEach(function (x) {
        var b = document.createElement('button'), n = /\((\d+)[^)]*\)\s*$/.exec(x.t), t = x.t.replace(/\s*\([^)]*\)\s*$/, '');
        NAMES.forEach(function (p) { t = t.replace(p[0], p[1]); });
        b.type = 'button'; b.textContent = t;
        if (n) { var i = document.createElement('i'); i.textContent = n[1]; b.appendChild(i); }
        b.addEventListener('click', function () { pick(x.d ? x.t : ''); });
        bar.appendChild(b);
      });
    }
    [].forEach.call(bar.children, function (b, i) { b.setAttribute('aria-pressed', String(items[i].d === open)); });
  }
  function pick(t) {
    folds().forEach(function (d) { if (!d.classList.contains('dk-pin')) d.open = !!t && title(d) === t; });
    parts();
    window.scrollTo(0, 0);
  }

  if (tab) {
    bar.className = 'dk-tabs'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'חלקי הניהול');
    tab.insertBefore(bar, tab.children[1] || null);
    tab.addEventListener('toggle', function (e) { if (e.target.tagName === 'DETAILS' && folds().indexOf(e.target) >= 0) parts(); }, true);
    var box = document.getElementById('mgrContainer'), hrs = document.getElementById('mgrDetHoursOk');
    if (box) new MutationObserver(parts).observe(box, { childList: true });
    if (hrs) new MutationObserver(parts).observe(hrs, { attributes: true, attributeFilter: ['hidden'] });
    if (WIDE.addEventListener) WIDE.addEventListener('change', parts);
    parts();
  }
  wrapAll(document.body);
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.target.nodeType === 1 && m.target.matches(HOSTS)) wrap(m.target);
      [].forEach.call(m.addedNodes, wrapAll);
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
