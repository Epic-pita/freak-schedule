/*
 * FREAK סידור עבודה: the keyboard on a computer (24/12/2026, GOL-26). Loaded last.
 * The menu items and the cells of the week table are reached with Tab and pressed with Enter or Space. Escape closes the pop-up on top through its own
 * close button, and the focus goes back to what opened it, also when the screen was drawn again in between. Tab stays inside an open pop-up.
 * A phone: nothing here moves the focus or answers a touch. Only a key that was really pressed starts it, and a touch or a click ends it.
 */
(function () {
  'use strict';
  var PRESS = '.nav-item, #mgrAssign .tap';                                                       // pressed like a button, and not a <button>
  var CLOSE = { portalModal: '#modalBtnCancel', settingsOverlay: 'button[onclick="closeSettings()"]', moreSheet: '#moreX', mgrBuildSheet: '.mgr-bs-x', trnSheet: '.trn-x', hqOverlay: '#hqClose' };
  var POPS = '.modal-overlay, .mgr-picker, .mgr-full, #trnSheet > .trn-sheet, #hqOverlay, .gd-help';
  var FOCUS = 'a[href], button, input, select, textarea, summary, [tabindex]';
  var keys = false, spot = null, stack = [];   // a key was the last thing used · the last place of the focus on the page · the open pop-ups, each with the place it was opened from

  function shown(e) { return !!e && e.isConnected && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true }) : e.getClientRects().length > 0); }
  function controls(root) { return [].filter.call(root.querySelectorAll(FOCUS), function (e) { return !e.disabled && e.tabIndex >= 0 && shown(e); }); }
  /** The open pop-up that is on top: the highest z-index, and of two the later one. */
  function top() {
    var best = null, z = -1;
    [].forEach.call(document.querySelectorAll(POPS), function (p) { var n = parseInt(getComputedStyle(p).zIndex, 10) || 0; if (shown(p) && n >= z) { best = p; z = n; } });
    return best;
  }
  function words(e) { return (e.textContent || '').trim() || e.getAttribute('aria-label') || ''; }
  /** A place that can be found again after a redraw: the nearest box with an id, and inside it the cell, or the same words nearest to where it was. */
  function place(e) {
    var host = e.parentElement && e.parentElement.closest('[id]'), cell = e.closest('td, th');
    if (!host) return { el: e };
    return { el: e, id: e.id, host: host.id, at: controls(host).indexOf(e), tag: e.tagName, words: words(e), row: cell === e ? e.parentElement.rowIndex : -1, col: cell === e ? e.cellIndex : -1 };
  }
  function find(s) {
    if (!s) return null;
    if (shown(s.el)) return s.el;
    var host = s.host && document.getElementById(s.host), t, all, same;
    if (s.id && shown(t = document.getElementById(s.id))) return t;
    if (!host || !(shown(host) || getComputedStyle(host).display === 'contents')) return null;   // a box that lends its children to the grid of the screen has no place of its own
    if (s.row >= 0) { t = host.querySelector('table'); t = t && t.rows[s.row] && t.rows[s.row].cells[s.col]; return t && t.tabIndex >= 0 ? t : null; }
    all = controls(host);
    same = all.filter(function (e) { return e.tagName === s.tag && words(e) === s.words; }).sort(function (a, b) { return Math.abs(all.indexOf(a) - s.at) - Math.abs(all.indexOf(b) - s.at); })[0];
    return same || all[Math.min(Math.max(s.at, 0), all.length - 1)] || null;
  }
  function go(e) { if (e) { e.focus(); if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); } }

  /** The cells are drawn again and again: each new one gets its place in the Tab order. */
  function mark() {
    [].forEach.call(document.querySelectorAll(PRESS), function (e) {
      if (e.hasAttribute('tabindex')) return;
      e.setAttribute('tabindex', '0');
      if (e.classList.contains('nav-item')) e.setAttribute('role', 'button'); else e.setAttribute('aria-haspopup', 'dialog');
    });
  }
  /** What opened or closed since the last look, and where the focus belongs now. It moves the focus only when a key was the last thing used. */
  function look() {
    var p = top(), back = null, a = document.activeElement;
    while (stack.length && (!shown(stack[stack.length - 1].el) || (p !== stack[stack.length - 1].el && stack.some(function (s) { return s.el === p; })))) back = stack.pop().from;
    if (p && !stack.some(function (s) { return s.el === p; })) stack.push({ el: p, from: back || spot, last: null });
    if (!keys) return;
    if (p) {
      if (p.contains(a) && a !== p) return;
      var s = stack[stack.length - 1];
      go(find(back && p.contains(back.el) ? back : s.last) || controls(p)[0]);
    } else if (!a || a === document.body || !shown(a)) go(find(back || spot));
  }
  function soon() { setTimeout(look, 0); }

  document.addEventListener('focusin', function (e) {
    if (e.target === document.body || !e.target.closest) return;
    var p = e.target.closest(POPS), s = stack.filter(function (x) { return x.el === p; })[0];
    if (s) s.last = place(e.target); else if (!p) spot = place(e.target);
  });
  document.addEventListener('pointerdown', function () { keys = false; }, true);
  document.addEventListener('click', soon, true);
  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;   // a phone's keyboard while a word is typed
    var t = e.target, press = e.key === 'Enter' || e.key === ' ', p, b, all, i, own;
    if (!press && e.key !== 'Escape' && e.key !== 'Tab') return;
    keys = true;
    if (press) {
      own = t.matches && t.matches(PRESS);
      if (e.repeat && (own || t.tagName === 'BUTTON')) e.preventDefault();   // a key that is held down does not answer the question it has just opened
      else if (own) { e.preventDefault(); t.click(); }
      return soon();
    }
    p = top();
    if (p && !stack.some(function (s) { return s.el === p; })) stack.push({ el: p, from: spot, last: null });
    if (e.key === 'Escape') {
      if (!p) return;
      e.preventDefault(); e.stopPropagation();
      b = closer(p);
      if (b && !b.disabled) b.click();
      return soon();
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!p) { look(); return; }
    all = controls(p); i = all.indexOf(document.activeElement);
    if (!all.length) return e.preventDefault();
    if (i < 0) { e.preventDefault(); return go(find(stack[stack.length - 1].last) || all[0]); }
    if (e.shiftKey ? i === 0 : i === all.length - 1) { e.preventDefault(); go(all[e.shiftKey ? all.length - 1 : 0]); }
  }, true);

  /** The button that closes a pop-up: its own. */
  function closer(p) { return p.querySelector(CLOSE[p.id] || (p.classList.contains('trn-sheet') ? CLOSE.trnSheet : p.classList.contains('gd-help') ? '[data-h="x"]' : '.mgr-sheet-h .mgr-x')); }

  /* ---- the Back key of a phone (25/12, APP-79): with a pop-up open it closes the pop-up, and does not leave the app. An open pop-up is one step in the history; closed by its
     own button, the step is taken back quietly. The history of the groups (guides.js) is not touched: a step of a pop-up is never told to it. ---- */
  var step = false, quiet = false;
  function trail() {
    if (!matchMedia('(pointer: coarse)').matches) return;
    var p = top();
    if (p && !step) { step = true; try { history.pushState({ freakPop: 1 }, ''); } catch (e) { step = false; } }
    else if (!p && step) { step = false; if (history.state && history.state.freakPop) { quiet = true; history.back(); } }
  }
  window.addEventListener('popstate', function (e) {
    if (quiet) { quiet = false; e.stopImmediatePropagation(); return; }
    if (!step) return;
    step = false;
    var p = top(), b = p && closer(p);
    if (!p) return;
    e.stopImmediatePropagation();
    if (b && !b.disabled) b.click();
    setTimeout(trail, 60);        // one more is open under it, or it did not close: the next Back is for it
  }, true);
  document.addEventListener('click', function () { setTimeout(trail, 0); setTimeout(trail, 500); });

  mark();
  var box = document.getElementById('mgrAssign');
  if (box && window.MutationObserver) new MutationObserver(mark).observe(box, { childList: true, subtree: true });
})();
