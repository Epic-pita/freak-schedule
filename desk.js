/*
 * FREAK סידור עבודה: the computer view, the part that styles alone cannot do (24/12/2026, APP-67). Loaded last, beside wide.css.
 *  1. "ניהול", "משימות" and "כישורים": the folds become one row of parts, as in "חוגים". The state is still "which <details> is open", so whatever opens a
 *     fold in app.js also changes the part here. On a phone nothing changes: the folds stay folds.
 *  2. The coloured pictures of the keyboard look different on every device. One that only decorates a word (a button, a title) is left out; one that says something
 *     (a warning, waiting, "from the fixed constraints") is drawn as a line icon of the same set as the menu. The written text stays in the page as it was, so
 *     nothing that reads it changes. The same on a phone and on a computer. The picture for WhatsApp and the lists of a form are left alone.
 *  3. "עוד" of the bottom bar on a phone, when there are more than six buttons.
 * If this file does not load, the screen is the one with the folds and the old pictures.
 */
(function () {
  'use strict';
  var WIDE = window.matchMedia('(min-width: 880px)');
  var DECOR = /^\s*(?![▶⏹⏸⚠⏳⌛🟢🟡🔴⚪🔵✔❌🔁🚫🛑])\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s*|^\s*[＋➕]\s*/u;
  var TAIL = /\s*(?![▶⏹⏸⚠⏳⌛🟢🟡🔴⚪🔵✔❌🔁🚫🛑])\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s*$/u;
  var HOSTS = 'button, a.btn, summary, .mgr-sheet-h b, h2, h3, h4, label, .card > b:first-child, .mgr-sub, .mgr-rowh > b, .mgr-pill, .mgr-legend, .mm-rh, .gd-card > b, .clock-h, .clock-h > b, .tsk-h, .tsk-sec-h, .trn-h, .hq-body b, .trn-row-t, #userHeaderPill, #mainScreen .container > p:last-child > a';
  var NOT = 'script, style, textarea, select, svg, .dk-ic, .dk-em, .wa-capture, .wk-paper';
  var DOT = '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>', TRI = '<path d="M12 4 2.8 19.5h18.4L12 4ZM12 10v4.500M12 17v.1"/>', CLK = '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.300 2"/>';
  var ICONS = {   // sign: [class, drawing in a box of 24]
    '⚠': ['warn', TRI], '⏳': ['', CLK], '⌛': ['', CLK], '⏰': ['', CLK], '⏱': ['', CLK],
    '🟢': ['ok', DOT], '🟡': ['warn', DOT], '🔴': ['bad', DOT], '⚪': ['mute', '<circle cx="12" cy="12" r="6"/>'],
    '☀': ['warn', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>'],
    '🌙': ['', '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z"/>'],
    '🔁': ['', '<path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H20M17 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H4M7 21l-3-3 3-3"/>'],
    '▶': ['', '<path d="M8 5.500v13l10.500-6.500L8 5.500Z" fill="currentColor"/>'], '⏹': ['', '<rect x="6.500" y="6.500" width="11" height="11" rx="1.500" fill="currentColor"/>'],
    '✅': ['ok', '<circle cx="12" cy="12" r="8.500"/><path d="m8.300 12.300 2.500 2.500 5-5.300"/>'], '❌': ['bad', '<circle cx="12" cy="12" r="8.500"/><path d="m9 9 6 6M15 9l-6 6"/>'],
    '🚫': ['bad', '<circle cx="12" cy="12" r="8.500"/><path d="m6 6 12 12"/>'], '🛑': ['bad', '<circle cx="12" cy="12" r="8.500"/><path d="M8 12h8"/>'],
    '📅': ['', '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 2.800v4M16 2.800v4"/>'],
    '📁': ['', '<path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7Z"/>'],
    '📄': ['', '<path d="M13.500 3.500H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-5.500-5.500ZM13.500 3.500V9H19M8.500 13h7M8.500 16.500h5"/>'],
    '🧾': ['', '<path d="M6 3.500h12v17l-2.400-1.500-1.800 1.500-1.800-1.500-1.800 1.500-1.800-1.500L6 20.500v-17ZM9 8.500h6M9 12.500h6"/>'],
    '🎲': ['', '<path d="M12 2.800 20 7.400v9.200l-8 4.600-8-4.600V7.400l8-4.600ZM12 8.200l4.500 7.300h-9L12 8.200Z"/>'],
    '💰': ['', '<circle cx="12" cy="12" r="8.500"/><path d="M9 15.500v-7h3.500a2.300 2.300 0 0 1 2.300 2.300v4.700"/>'], '💎': ['', '<path d="M7 4.500h10l4 5-9 10.500L3 9.500l4-5ZM3 9.500h18"/>'],
    '📷': ['', '<path d="M4 8.500a2 2 0 0 1 2-2h2l1.500-2.200h5L16 6.500h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.500Z"/><circle cx="12" cy="12.700" r="3.300"/>'],
    '🔗': ['', '<path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>'],
    '✏': ['', '<path d="m4.500 19.500.9-4L16 4.900a1.900 1.900 0 0 1 2.700 0l.4.400a1.900 1.900 0 0 1 0 2.700L8.500 18.600l-4 .9Z"/>'],
    '🎓': ['', '<path d="M12 4.500 2.500 9.200 12 14l9.500-4.800L12 4.500ZM6.500 11.300v4.900c1.400 1.400 3.300 2.100 5.500 2.100s4.100-.7 5.500-2.100v-4.900"/>'],
    '👤': ['', '<circle cx="12" cy="8" r="3.800"/><path d="M4.800 20a7.200 7.200 0 0 1 14.400 0"/>'], '👥': ['', '<circle cx="9.500" cy="8.500" r="3.300"/><path d="M3.500 19.500a6 6 0 0 1 12 0M15.500 5.400a3.300 3.300 0 0 1 0 6.200M17.500 14.300a6 6 0 0 1 3 5.200"/>'],
    '🏖': ['', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>'],
    '🔔': ['', '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15L6 16.500ZM10 20.500h4"/>'], '📌': ['', '<path d="M9 3.500h6l-.8 6 3.300 3.500h-11l3.300-3.500L9 3.500ZM12 13v7.500"/>'],
    '📍': ['', '<path d="M12 21c-4.500-5-6.800-8.300-6.800-11.200a6.800 6.800 0 0 1 13.600 0C18.800 12.700 16.500 16 12 21Z"/><circle cx="12" cy="9.800" r="2.300"/>'],
    '📋': ['', '<rect x="5" y="4.500" width="14" height="16.500" rx="2.500"/><path d="M9 4.500a3 3 0 0 1 6 0M8.700 13.200l2.300 2.300 4.400-4.800"/>'],
    '🔎': ['', '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>'], '🔍': ['', '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>'], 'ℹ': ['', '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.800v.1"/>'], '↩': ['', '<path d="M9 5 4.500 9.500 9 14M5 9.500h9a5 5 0 0 1 0 10h-3"/>'],
    '📝': ['', '<path d="m4.500 19.500.9-4L16 4.900a1.900 1.900 0 0 1 2.700 0l.4.400a1.900 1.900 0 0 1 0 2.700L8.500 18.600l-4 .9Z"/>'], '🔄': ['', '<path d="M4 8.500h14.500M15 4.800l3.700 3.700L15 12.200M20 15.500H5.500M9 11.800l-3.700 3.700L9 19.200"/>'],
    '💡': ['', '<path d="M9 17.500h6M10 20.500h4M8.700 14.500a6 6 0 1 1 6.600 0V17h-6.600v-2.500Z"/>']
  };
  var SIGN = new RegExp('(' + Object.keys(ICONS).join('|') + ')\\uFE0F?', 'gu');

  /* ---- the signs ---- */
  function span(cls, text) { var i = document.createElement('span'); i.className = cls; i.textContent = text; return i; }
  function wrap(e) {
    var l = e.lastChild, z = l && l.nodeType === 3 && (e.tagName === 'BUTTON' || e.tagName === 'B') && !e.closest(NOT) && TAIL.exec(l.data);
    if (z && z[0].length < l.data.length) {   // "to ask for a swap 🔄"
      var q = span('dk-em', z[0]);
      q.setAttribute('aria-hidden', 'true'); l.data = l.data.slice(0, -z[0].length); e.appendChild(q);
    }
    var t = e.firstChild;
    while (t && t.nodeType === 3 && !t.data.trim()) t = t.nextSibling;
    if (t && t.nodeType === 1 && t.tagName === 'SPAN' && t.className === '') t = t.firstChild;
    if (!t || t.nodeType !== 3 || e.closest(NOT)) return;
    var m = DECOR.exec(t.data);
    if (!m || m[0].length === t.data.length && !t.nextSibling) return;   // a button that is only a picture keeps it
    var i = span('dk-em', m[0]);
    i.setAttribute('aria-hidden', 'true');
    t.data = t.data.slice(m[0].length);
    t.parentNode.insertBefore(i, t);
  }
  function draw1(t) {
    if (!t.parentNode || t.parentNode.closest(NOT)) return;
    SIGN.lastIndex = 0;
    if (!SIGN.test(t.data)) return;
    var out = document.createDocumentFragment(), at = 0;
    t.data.replace(SIGN, function (all, k, i) {
      var s = span('dk-ic' + (ICONS[k][0] ? ' ' + ICONS[k][0] : ''), all);
      s.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k][1] + '</svg>');
      out.appendChild(document.createTextNode(t.data.slice(at, i))); out.appendChild(s); at = i + all.length;
    });
    out.appendChild(document.createTextNode(t.data.slice(at)));
    t.parentNode.replaceChild(out, t);
  }
  function wrapAll(root) {
    if (root.nodeType === 3) { if (root.parentNode && root.parentNode.nodeType === 1 && root.parentNode.matches(HOSTS)) wrap(root.parentNode); return draw1(root); }
    if (root.nodeType !== 1 || root.closest(NOT)) return;
    if (root.matches(HOSTS)) wrap(root);
    [].forEach.call(root.querySelectorAll(HOSTS), wrap);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (w.nextNode()) list.push(w.currentNode);
    list.forEach(draw1);
  }

  /* ---- the parts of a screen ---- */
  var NAMES = [[/^זמינות לשבוע.*/, 'זמינות'], [/^מה חסר לצוות.*/, 'מה חסר'], [/^דיווח:.*/, 'דיווח תקלה'], [/^כל המשימות.*/, 'כל המשימות'], [/^משימות שנתתי.*/, 'שנתתי'], [/^מסך מנהלים.*/, 'מעקב'], [/^נהלים: מסך מנהלים/, 'מעקב נהלים'], [/^הנהלים שלי/, 'נהלים']];
  function words(d) {
    var s = d.querySelector('summary'), out = '';
    [].forEach.call(s ? s.childNodes : [], function (n) { if (n.nodeType === 3) out += n.data; });
    return out.replace(DECOR, '').trim();
  }
  function base(t) { return t.replace(/\s*(\([^)]*\)|·.*)\s*$/, '').trim(); }
  /** o: tab, folds (a selector), first (the name of what is seen before a fold is picked), after (the bar stands behind it), pin (a fold that stays open as a card), picked (only a press opens a part) */
  function Parts(o) {
    var tab = document.getElementById(o.tab), bar = document.createElement('div'), shown = '';
    if (!tab) return;
    function folds() { return [].slice.call(tab.querySelectorAll(o.folds)); }
    function parts() {
      var on = WIDE.matches, open = null, list = folds();
      tab.classList.toggle('dk', on);
      if (!on) { tab.classList.remove('dk-part'); list.forEach(function (d) { d.classList.remove('dk-pin', 'dk-on'); }); return; }
      list.forEach(function (d) {
        var pin = !!o.pin && o.pin(d), t = base(words(d));
        d.classList.toggle('dk-pin', pin);
        if (pin) { if (!d.open) d.open = true; }
        else if (o.picked ? t === shown : d.open && !d.hidden && (!open || t !== shown)) open = d;
      });
      list.forEach(function (d) { if (!d.classList.contains('dk-pin')) { d.classList.toggle('dk-on', d === open); if (d.open !== (d === open)) d.open = d === open; } });
      shown = open ? base(words(open)) : '';
      tab.classList.toggle('dk-part', !!open);
      draw(list, open);
    }
    function draw(list, open) {
      var items = [{ t: o.first, d: null }].concat(list.filter(function (d) { return !d.hidden && !d.classList.contains('dk-pin'); }).map(function (d) { return { t: words(d), d: d }; }));
      var key = items.map(function (x) { return x.t; }).join('|');
      if (bar.getAttribute('data-k') !== key) {
        bar.setAttribute('data-k', key); bar.textContent = '';
        items.forEach(function (x) {
          var b = document.createElement('button'), n = /(?:\(|·\s*)(\d+)(?!\d*\/)/.exec(x.t), t = base(x.t);
          NAMES.forEach(function (p) { t = t.replace(p[0], p[1]); });
          b.type = 'button'; b.textContent = t;
          if (n && +n[1]) { var i = document.createElement('i'); i.textContent = n[1]; b.appendChild(i); }
          b.addEventListener('click', function () { pick(x.d ? base(x.t) : ''); });
          bar.appendChild(b);
        });
        bar.hidden = items.length < 2;
      }
      [].forEach.call(bar.children, function (b, i) { b.setAttribute('aria-pressed', String(items[i].d === open)); });
    }
    function pick(t) {
      shown = t;
      if (!o.picked) folds().forEach(function (d) { if (!d.classList.contains('dk-pin')) d.open = !!t && base(words(d)) === t; });
      parts();
      window.scrollTo(0, 0);
    }
    bar.className = 'dk-tabs'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'חלקי המסך');
    tab.insertBefore(bar, tab.querySelector(o.after).nextSibling);
    tab.addEventListener('toggle', function (e) { if (e.target.tagName === 'DETAILS' && folds().indexOf(e.target) >= 0) parts(); }, true);
    new MutationObserver(function (list) { if (list.some(function (m) { return m.type === 'attributes' ? m.target.tagName === 'DETAILS' : !bar.contains(m.target) && m.target.id; })) parts(); })
      .observe(tab, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    if (WIDE.addEventListener) WIDE.addEventListener('change', parts);
    parts();
  }
  Parts({ tab: 'tabManager', folds: ':scope > details, #mgrContainer > details', first: 'הלוח', after: '.scr-h',
    pin: function (d) { return !!d.querySelector('#mgrSubmit') || /^החלפות/.test(words(d)); } });   // short and looked at every day: two cards under the week
  Parts({ tab: 'tabTasks', folds: '#tskAdd > details, #tskReport > details, #tskTeam > details, #tskMgr > details', first: 'היום', after: '#tskHead' });
  Parts({ tab: 'tabSkills', folds: '#trnRoot > details', first: 'הכישורים שלי', after: '.scr-h', picked: true });

  wrapAll(document.body);
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      [].forEach.call(m.addedNodes, wrapAll);
    });
  }).observe(document.body, { childList: true, subtree: true });

  /* ---- "עוד" (25/12, APP-80): on a phone more than six buttons are four and "עוד". The buttons stay in the page as they were: the sheet is drawn from them at every
     opening, with their pictures and numbers, and a press in it is a press on the button itself. The first four of FRONT that the person has stay below. For a manager
     the week and the swaps are inside "ניהול" as well. ---- */
  var nav = document.querySelector('.nav-tabs'), more = document.getElementById('navMore'), sheet = document.getElementById('moreSheet');
  var FRONT = ['tabMyShifts', 'tabTasks', 'tabManager', 'tabGuides', 'tabWeek', 'tabSwaps', 'tabSkills', 'tabConstraints'];
  if (nav && more && sheet) {
    var items = [].filter.call(nav.children, function (n) { return n !== more; });
    var there = function (n) { return n.style.display !== 'none'; }, front = function () { return items.filter(there).sort(function (a, b) { return FRONT.indexOf(a.getAttribute('data-tab')) - FRONT.indexOf(b.getAttribute('data-tab')); }).slice(0, 4); };
    var behind = function (n) { return there(n) && front().indexOf(n) === -1; };
    var num = function (n) { var b = n.querySelector('.badge'); return b && b.style.display !== 'none' && b.style.display ? b.textContent.trim() : ''; };
    var put = function (e, k, v) { if (e.classList.contains(k) !== v) e.classList.toggle(k, v); };
    var bar = function () {   // writes only what changed: the watcher below looks at the same bar
      var many = items.filter(there).length > 6, n = 0, b = document.getElementById('moreBadge'), t;
      put(nav, 'has-more', many);
      items.forEach(function (x) { put(x, 'in-more', many && behind(x)); if (behind(x)) n += parseInt(num(x), 10) || 0; });
      put(more, 'on', items.some(function (x) { return behind(x) && x.classList.contains('active'); }));
      t = n ? String(n) : ''; if (b.textContent !== t) b.textContent = t;
      t = n ? 'inline-block' : 'none'; if (b.style.display !== t) b.style.display = t;
      if (!many) shut();
    };
    var shut = function () { if (sheet.style.display === 'flex') sheet.style.display = 'none'; };
    more.addEventListener('click', function () {
      var list = document.getElementById('moreList'); list.textContent = '';
      items.filter(behind).forEach(function (x) {
        var b = document.createElement('button'), i = x.querySelector('i'), v = num(x);
        b.type = 'button'; b.className = 'more-b' + (x.classList.contains('active') ? ' on' : '');
        b.appendChild(i.firstElementChild.cloneNode(true)); b.appendChild(document.createTextNode(i.parentNode.textContent.trim()));
        if (v) b.appendChild(span('n', v));
        b.addEventListener('click', function () { shut(); x.click(); });
        list.appendChild(b);
      });
      sheet.style.display = 'flex';
    });
    sheet.addEventListener('click', function (e) { if (e.target === sheet || e.target.id === 'moreX') shut(); });
    WIDE.addEventListener('change', shut);
    new MutationObserver(bar).observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    bar();
  }
})();
