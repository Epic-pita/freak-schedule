/**
 * FREAK TLV — the schedule app · the managers' groups screen (21/12/2026, ACT-46)
 *
 * Plugs into guides.js (FreakGuides.part) and lives in the same tab. A person with the manager's mark lands here; the owner's mark alone sees the same and
 * has no buttons that change anything (the server refuses them too). The server is 13_ManagerApi.gs of the groups system: every action calls the
 * placement app's own function.
 *
 * Rules kept here:
 * - One answer (mHome) feeds all the parts, so moving between them waits for nothing. It is read again on opening, after every action and on waking.
 * - Names of children and families are in memory only. What the phone stores, so the next opening shows something at once: the groups with their hours,
 *   places, sessions and counts. It is erased at log-out. Nothing typed goes into it.
 * - What is typed stays while the screen is redrawn (M.f) and is let go only when the server says it was saved, and only if it was not typed over meanwhile.
 * - An answer may come after the person moved on. It never moves the screen they are on, and what is left to send waits as a card until it is sent or closed.
 * - The server sends no sums. Collection, payments, prices and the month close are one button away, in the placement app.
 * - A message to a family or a guide is only opened in WhatsApp; a person sends it.
 */
(function (root) {
  'use strict';
  if (!root.FreakGuides || !root.FreakGuides.part) return;
  root.FreakGuides.part(function (K) {
    var KEEP = 'freak_groups_view', OLD_MS = 60000, NAMES_MS = 30 * 60000, WIDE = root.matchMedia('(min-width: 880px)');
    var TABS = [['today', 'היום'], ['groups', 'קבוצות'], ['place', 'שיבוץ'], ['players', 'שחקנים'], ['guides', 'מנחים'], ['gigs', 'גיגים'], ['links', 'קישורים']];
    var FIRST = 4;                       // a phone shows the first four and "עוד"
    var OUTCOMES = ['נשלחה הודעה', 'דיברנו - לחזור ביום', 'לא ענה', 'מספר לא תקין', 'אחר'], BACK = OUTCOMES[1];
    var FILTERS = [['all', 'הכול'], ['room', 'יש מקום'], ['thin', 'כמעט ריקות'], ['miss', 'חסר דיווח']];
    var STS = [['', 'כולם'], ['פעיל', 'פעילים'], ['ניסיון', 'בניסיון'], ['מוקפא', 'בהקפאה']];
    var esc = K.esc, str = K.str, M = fresh();

    function fresh() {
      return { tab: 'today', d: null, state: '', more: false, err: '', at: 0, old: '', guide: false, day: -1, open: {}, page: '', trail: [], filter: 'all', seg: 'wait', pst: '', f: {}, hist: {}, done: null, cards: [], notes: [], nav: 0, started: false,
               fold: {}, parts: {}, perr: {} };
    }

    /* ---------- small things ---------- */
    function may() { return !!M.d && M.d.act && !M.old; }
    function wide() { return WIDE.matches; }
    function by(list, key, v) { return (list || []).filter(function (x) { return x[key] === v; })[0]; }
    function grp(gid) { return M.d && by(M.d.groups, 'gid', gid); }
    function dm(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
    function bare(d) { return str(d).replace(/\b0/g, ''); }                          // "06.12" → "6.12"
    function noon(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
    function isoOf(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function days(iso) { return iso ? Math.round((noon(M.d.today) - noon(iso)) / 86400000) : 0; }
    function many(n, one, more) { return n === 1 ? one : n + ' ' + more; }
    /** "רון אלמוג - ימי ה' ילדים" → "רון אלמוג · ילדים": the day is said by where it stands. Anything else in the name stays. */
    function short(g) { return g.name.replace(/ - ימי [א-ש]['׳]? ?/, ' · ').replace(/ · $/, ''); }
    function dayName(l) { return K.letters[str(l).trim()] ? 'יום ' + K.letters[str(l).trim()] : str(l); }
    function dayWords(s) { return str(s).split(',').map(function (x) { return K.letters[x.trim()] || x.trim(); }).filter(Boolean).join(', '); }
    function dot(list) { return list.filter(Boolean).join(' · '); }
    function wa(ph, text) { return 'https://wa.me/972' + str(ph).replace(/\D/g, '') + (text ? '?text=' + encodeURIComponent(text) : ''); }
    function waLink(ph, text, label, cls, a, id) {
      return ph ? '<a class="' + (cls || 'gd-b2') + '" target="_blank" rel="noopener" href="' + esc(wa(ph, text)) + '"' + (a ? ' data-a="' + a + '" data-id="' + esc(id) + '"' : '') + '>' + label + '</a>' : '';
    }
    function tel(p) { var d = str(p).split(/[\/,;]/)[0].replace(/[^\d+]/g, ''); return d ? '<a class="gm-tel" href="tel:' + esc(d) + '" dir="ltr">' + esc(p) + '</a>' : ''; }
    function ph9(p) { var d = str(p).split(/[\/,;]/)[0].replace(/\D/g, '').replace(/^972/, '').replace(/^0/, ''); return d.length === 9 ? d : ''; }
    function link(address, text, cls) { return K.url(address) ? '<a class="' + (cls || 'gd-b2') + '" target="_blank" rel="noopener" href="' + esc(address) + '">' + text + '</a>' : ''; }
    function btn(a, id, text, cls) { return '<button type="button" class="' + (cls || 'gd-b2') + '" data-a="' + a + '" data-id="' + esc(id) + '"' + K.off() + '>' + text + '</button>'; }
    function val(name, was) { return K.has(M.f, name) ? M.f[name] : was; }
    function field(label, name, was, more) { return '<label>' + label + '<input data-f="m:' + esc(name) + '" value="' + esc(val(name, was)) + '" ' + (more || 'type="text"') + '></label>'; }
    function area(label, name, was, more) { return '<label>' + label + '<textarea data-f="m:' + esc(name) + '" rows="2" ' + (more || '') + '>' + esc(val(name, was)) + '</textarea></label>'; }
    function pick(label, name, was, list) { var v = val(name, was); return '<label>' + label + '<select data-f="m:' + esc(name) + '">' + list.map(function (x) { return K.opt(x[0], x[1], v); }).join('') + '</select></label>'; }
    function check(name, was, label, cls) { return '<label class="gd-ck' + (cls ? ' ' + cls : '') + '"><input type="checkbox" data-f="m:' + esc(name) + '"' + (val(name, was) ? ' checked' : '') + '>' + esc(label) + '</label>'; }
    function empty(t) { return '<p class="gm-empty">' + t + '</p>'; }
    function card(title, inner, side) { return '<section class="gd-card">' + (title ? '<div class="gd-hd"><h4>' + title + '</h4>' + (side ? '<span>' + side + '</span>' : '') + '</div>' : '') + inner + '</section>'; }
    function fold(id, title, inner) {
      var on = !!M.fold[id];
      return '<button type="button" class="gd-fold" data-a="mFold" data-id="' + esc(id) + '" aria-expanded="' + on + '">' + title + '</button>' + (on ? inner() : '');
    }

    /* ---------- the server ---------- */
    /** One reading at a time. Asked again while one runs (an action was saved meanwhile): that answer is thrown away and a new one is read. */
    function load(quiet) {
      if (!M.started) { M.err = ''; K.start(); return; }                          // no pass yet: from the beginning
      if (M.state === 'loading') { M.more = true; return; }
      M.state = 'loading'; M.more = false;
      if (!quiet) M.err = '';
      K.draw();
      K.call('mHome', {}, 45000).then(function (r) {
        if (r.code === 'GONE') return;
        M.state = '';
        if (M.more) { load(true); return; }
        if (r.ok) { M.d = r; M.old = ''; M.err = ''; M.at = Date.now(); keepView(); }
        else M.err = K.words(r);
        K.draw();
      });
      if (M.tab === 'guides' || M.tab === 'gigs') part(M.tab);
    }
    function part(name) {
      M.perr[name] = '';
      K.call(name === 'guides' ? 'mGuides' : 'mGigs', {}, 30000).then(function (r) {
        if (r.code === 'GONE') return;
        if (r.ok) M.parts[name] = r; else M.perr[name] = K.words(r);
        K.draw();
      });
    }
    /** The groups as they were, with no child and no family: the next opening is not an empty page. */
    function keepView() {
      try {
        var d = M.d, groups = d.groups.map(function (g) { return Object.assign({}, g, { wa: '', miss: g.miss.map(function (m) { return { w: m.w, date: m.date }; }) }); });
        root.localStorage.setItem(KEEP, JSON.stringify({ who: K.owner(), d: { today: d.today, day: d.day, at: d.at, month: d.month, monthName: d.monthName, late: d.late, groups: groups } }));
      } catch (e) {}
    }
    function oldView() {
      var o = null;
      try { o = JSON.parse(root.localStorage.getItem(KEEP) || 'null'); } catch (e) { o = null; }
      if (!o || !o.d || !o.who || o.who !== K.owner() || !Array.isArray(o.d.groups)) return;
      M.d = Object.assign({ act: false, players: [], waiting: [], places: [], trials: { ready: [], watch: [] }, gigs: { open: 0, urgent: 0 }, shifts: [], guides: [], sheet: '', app: '', bad: [] }, o.d);
      M.old = dm(o.d.today) + ' בשעה ' + o.d.at;
    }
    /**
     * After an answer. what = the typed fields it was made of (the beginning of their names, or a list): they go, unless typed over since the press. then(r, here):
     * here = the person is still where the button was pressed. A refusal that means "it moved meanwhile" reads again too.
     */
    function done(what, then) {
      var nav = M.nav, typed = {};
      Object.keys(M.f).forEach(function (k) { if (typeof what === 'string' ? k.indexOf(what) === 0 : what && what.indexOf(k) >= 0) typed[k] = M.f[k]; });
      return function (r) {
        if (r.ok) {
          Object.keys(typed).forEach(function (k) { if (M.f[k] === typed[k]) delete M.f[k]; });
          if (then) then(r, M.nav === nav);
          load(true);
        } else if (r.code === 'CONFLICT' || r.code === 'REFUSED' || r.code === 'NO_GROUP') load(true);
      };
    }
    /** A placement was saved: on the spot where it was pressed, or as a card in "שיבוץ" when the person is elsewhere by now, and said there. */
    function placed(r, here) {
      if (here) { M.done = r; K.say(); return; }
      M.cards.push(r);
      K.say(true, r.text + (r.phone || r.dmPhone ? ' ההודעות למשפחה ולמנחה מחכות בלשונית "שיבוץ".' : ''));
    }
    function unsent(r) { return !!(r.phone && !r.sentF) || !!(r.dmPhone && !r.sentG); }
    /** Moving on: a message that was not opened yet stays as a card, one that was opened has nothing left to do. */
    function moved() {
      M.nav++;
      if (M.done && unsent(M.done)) M.cards.push(M.done);
      M.done = null;
      M.notes = M.notes.filter(unsent);
      M.cards = M.cards.filter(function (r) { return unsent(r) || !(r.phone || r.dmPhone); });
    }

    /* ---------- moving ---------- */
    /** What is open beside the list; on a wide screen something always is. */
    function sel(tab, list, key) {
      var id = M.open[tab];
      if (id && list.some(function (x) { return x[key] === id; })) return id;
      return wide() && list.length ? list[0][key] : '';
    }
    /** To a thing (id) or to a part. On a phone the way back is kept, step by step, and the phone's own back button walks it. */
    function go(tab, id) {
      K.say(); moved();
      if (id && !wide()) {
        M.trail.push({ tab: M.tab, page: M.page, id: M.open[M.tab], seg: M.seg, y: root.scrollY });
        try { root.history.pushState({ freakGuides: 1 }, ''); } catch (e) {}
      }
      M.tab = tab; M.page = id ? 'item' : '';
      if (id) M.open[tab] = id;
      if ((tab === 'guides' || tab === 'gigs') && !M.parts[tab]) part(tab);
      if (tab === 'links') K.loadPart('links');
      K.draw();
      if (wide()) return;
      K.scrollUp();
      var b = id && K.el().querySelector('.gm-back');
      if (b) b.focus({ preventScroll: true });
    }
    function pop() {
      var t = M.trail.pop();
      moved(); M.page = '';
      if (t) { M.tab = t.tab; M.page = t.page; M.open[t.tab] = t.id; M.seg = t.seg; }
      K.draw();
      if (t) root.scrollTo(0, t.y);
    }
    /** The thing that was open is gone (placed, left, cancelled): a phone goes back to where it came from. */
    function shut() { if (M.trail.length && !wide()) { K.leave(1); pop(); } }
    /** A list beside its detail on a wide screen; on a phone one of the two. */
    function split(list, detail) {
      if (wide()) return '<div class="gm-split"><div class="gm-list" data-roll="' + M.tab + M.seg + '">' + list + '</div><div class="gm-item">' + detail + '</div></div>';
      return M.page ? '<button type="button" class="gd-back gm-back" data-a="mBack">→ חזרה</button>' + detail : list;
    }

    /* ---------- the drawing: shared parts ---------- */
    /** The places at the table: a full one per player, a half one per trial, an empty one per free place. */
    function seats(g) {
      var n = g.active + g.trial, cap = g.cap || n, h = '', i;
      if (cap <= 10) for (i = 0; i < Math.max(cap, n); i++) h += '<i class="' + (i < g.active ? 'on' : i < n ? 'try' : '') + '"></i>';
      return '<span class="gm-seats"><span aria-hidden="true">' + h + '</span><span>' + dot([g.cap ? g.active + ' מתוך ' + g.cap : many(g.active, 'שחקן אחד', 'שחקנים'), g.trial ? g.trial + ' בניסיון' : '', g.ice ? g.ice + ' בהקפאה' : '']) + '</span></span>';
    }
    function tag(g) { return g.status !== 'פעילה' ? ' <em class="gm-tag">' + esc(g.status) + '</em>' : ''; }
    function stTag(p) { return p.st !== 'פעיל' ? ' <em class="gm-tag">' + esc(p.st === 'מוקפא' ? 'בהקפאה' : p.st) + '</em>' : ''; }
    /** End hour of a group's time range ("17:00-19:00" -> "19:00"), or '' when none is written. */
    function endHour(h) {
      var m = /[-–—]\s*(\d{1,2}):(\d{2})/.exec(str(h));
      return m && +m[1] <= 24 && +m[2] < 60 ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
    }
    /** Current HH:mm (the server's clock when present, else this device's). */
    function nowHm() {
      var m = /^(\d{1,2}):(\d{2})/.exec(str(M.d && M.d.at));
      if (m) return ('0' + m[1]).slice(-2) + ':' + m[2];
      var n = new Date();
      return ('0' + n.getHours()).slice(-2) + ':' + ('0' + n.getMinutes()).slice(-2);
    }
    /** One session of a group on a date: {k: ok | bad | now | next | off, t}. */
    function session(g, iso) {
      var w = g.dates.indexOf(iso), s = w >= 0 ? g.st[w] : '';
      if (g.status !== 'פעילה') return { k: 'off', t: g.status };
      if (w < 0) return { k: 'off', t: iso.slice(0, 7) <= M.d.month ? 'אין מפגש' : iso === M.d.today ? 'היום. ' + M.d.monthName + ' עוד לא נסגר' : 'בחודש הבא' };
      if (s === 'התקיים') return { k: 'ok', t: 'דווח' };
      if (s) return { k: 'off', t: s === 'חופשה' ? s : 'בוטל' };
      if (g.miss.some(function (m) { return m.w === w + 1; })) return { k: 'bad', t: 'חסר דיווח' };
      if (iso === M.d.today) {
        var end = endHour(g.hour);
        return end && nowHm() < end ? { k: 'next', t: 'היום, עוד לא היה' } : { k: 'now', t: 'עוד לא דווח' };
      }
      return iso > M.d.today ? { k: 'next', t: 'עוד לא היה' } : { k: 'off', t: 'אין מפגש' };
    }
    function chip(s) { return '<span class="gm-s ' + s.k + '">' + ({ ok: '✓ ', bad: '! ' }[s.k] || '') + esc(s.t) + '</span>'; }
    function missDays(g) { return g.miss.map(function (m) { return esc(bare(m.date)); }).join(', '); }
    function missText(g) { return g.miss.length ? '<span class="gm-s bad">! חסר ' + missDays(g) + '</span>' : ''; }
    /** The server's reminder names one session; with more than one missing it names them all. */
    function remind(g, label) {
      var m = g.miss[0], all = g.miss.map(function (x) { return x.date; }).join(', ');
      return waLink(m.phone, g.miss.length > 1 ? str(m.wa).replace('מהמפגש בתאריך ' + m.date, 'מהמפגשים בתאריכים ' + all) : m.wa, label) || '<span class="gd-dim">אין טלפון למנחה</span>';
    }
    function row(a, id, on, title, sub, side) {
      return '<button type="button" class="gm-row" data-a="' + a + '" data-id="' + esc(id) + '"' + (on ? ' aria-current="true"' : '') + '><span class="gm-row-t"><b>' + title + '</b>' + sub + '</span>' + (side ? '<span class="gm-row-s">' + side + '</span>' : '') + '</button>';
    }
    function dim(t) { return '<span>' + t + '</span>'; }
    function chips(label, a, list, on) {
      return '<div class="gm-chips" role="group" aria-label="' + label + '">' + list.map(function (x) {
        return '<button type="button" class="gm-chip" aria-pressed="' + (on === x[0]) + '" data-a="' + a + '" data-id="' + esc(x[2] || x[0]) + '">' + esc(x[1]) + (x[3] === undefined ? '' : ' <span>' + x[3] + '</span>') + '</button>';
      }).join('') + '</div>';
    }

    function html() {
      var s = K.state(), d = M.d, h = '<div class="gm-top"><h3>🎲 חוגים</h3>' + (M.guide ? '<button type="button" class="gd-b2" data-a="mMine">הקבוצות שלי</button>' : '') +
        '<button type="button" class="gm-fresh" data-a="mReload">' + (M.state === 'loading' || (!M.started && !M.err) ? 'מתעדכן…' : '↻ רענון' + (d && !M.old ? ' · ' + esc(d.at) : '')) + '</button>' +
        (K.qBtn ? K.qBtn(M.tab === 'more' ? 'today' : M.tab, 'המסך הזה').replace('data-a="help"', 'data-a="mHelp"') : '') + '</div>';
      if (!d) return h + (M.err ? K.failed(M.err, 'mReload') : '<div class="gm-skel"></div><div class="gm-skel tall"></div><div class="gm-skel"></div><p class="gd-dim" role="status">טוען את החוגים…</p>');
      h += '<div class="gd-tabs gm-tabs" role="tablist" aria-label="חוגים">' + TABS.map(function (t, i) {
        var n = t[0] === 'place' ? d.waiting.length : t[0] === 'gigs' ? d.gigs.open : 0;
        return '<button type="button" role="tab" class="' + (i >= FIRST ? 'gm-far' : '') + '" aria-selected="' + (M.tab === t[0]) + '" data-a="mTab" data-id="' + t[0] + '">' + t[1] + (n ? ' <i>' + n + '</i>' : '') + '</button>';
      }).join('') + '<button type="button" role="tab" class="gm-more" aria-selected="' + (M.tab === 'more' || TABS.slice(FIRST).some(function (t) { return t[0] === M.tab; })) + '" data-a="mTab" data-id="more">מנחים, גיגים</button></div>';
      if (M.err) h += '<div class="gd-stuck" role="alert"><b>לא התעדכן</b><span>' + esc(M.err) + ' מה שכתוב כאן נכון ל-' + esc(M.old || d.at) + '.</span></div>';
      else if (M.old) h += '<p class="gd-dim" role="status">מתעדכן. מה שכתוב כאן נכון ל-' + esc(M.old) + '.</p>';
      if (d.bad.length) h += '<div class="gd-stuck" role="alert"><b>לא הצלחנו לקרוא: ' + esc(d.bad.join(', ')) + '</b><span>שאר המסך מעודכן.</span></div>';
      if (!M.old && !d.act) h += '<p class="gd-dim">צפייה בלבד.</p>';
      M.notes.forEach(function (r, i) { h += '<section class="gd-card gm-done" role="status"><h4>✓ ' + esc(r.text) + '</h4><div class="gd-row">' + waLink(r.dmPhone, r.dmWa, 'לעדכן את המנחה בוואטסאפ', '', 'mSent', 'notes|' + i + '|sentG') + btn('mNoted', i, 'לסגור') + '</div></section>'; });
      if (M.tab === 'today') return h + todayHtml();
      if (M.tab === 'more') return h + moreHtml();
      if (M.tab === 'links') return h + backMore() + '<div class="gm-narrow gm-stack">' + K.links() + '</div>';
      if (M.old && M.tab !== 'groups') return h + '<div class="gm-skel"></div><div class="gm-skel tall"></div>';
      if (M.tab === 'groups') return h + (s.gid && !wide() ? K.group() : groupsHtml());
      if (M.tab === 'place') return h + placeHtml();
      if (M.tab === 'players') return h + playersHtml();
      return h + (M.page ? '' : backMore()) + (M.tab === 'guides' ? guidesHtml() : gigsHtml());
    }
    function backMore() { return wide() ? '' : '<button type="button" class="gd-back" data-a="mTab" data-id="more">→ חזרה</button>'; }
    function moreHtml() {
      var d = M.d, sub = { guides: 'קבוצות, שעות החודש ושעון פתוח', gigs: many(d.gigs.open, 'גיג פתוח אחד', 'גיגים פתוחים') + (d.gigs.urgent ? ' · ' + d.gigs.urgent + ' דחוף' : ''), links: 'קבצים וקישורים לכל המנחים' };
      return '<div class="gm-stack">' + TABS.slice(FIRST).map(function (t) { return row('mTab', t[0], false, t[1], dim(sub[t[0]])); }).join('') + outLinks() + '</div>';
    }
    function outLinks() {
      return link(M.d.sheet, '<b>גיליון החוגים ↗</b><span>כל הנתונים. נוח יותר במחשב</span>', 'gm-out') + link(M.d.app, '<b>אפליקציית השיבוץ ↗</b><span>גבייה, תשלומים, מחירים, קבוצה חדשה, מנחה חדש</span>', 'gm-out');
    }

    /* ---------- today ---------- */
    function week() {
      var t = noon(M.d.today), s = new Date(t);
      s.setDate(t.getDate() - t.getDay());
      return [0, 1, 2, 3, 4, 5].map(function (i) { var d = new Date(s); d.setDate(s.getDate() + i); return { i: i, l: 'אבגדהו'[i], iso: isoOf(d) }; });
    }
    function hourSort(a, b) { return str(a.hour) < str(b.hour) ? -1 : 1; }
    function ofDay(x) { return M.d.groups.filter(function (g) { return g.day.trim() === x.l; }).sort(hourSort); }
    function weekWide(w) {
      return '<div class="gm-week">' + w.map(function (x) {
        var l = ofDay(x), today = x.iso === M.d.today;
        return '<div class="' + (today ? 'today' : '') + '"><h4>' + K.letters[x.l] + ' <span>' + dm(x.iso) + (today ? ', היום' : '') + '</span></h4>' + (l.map(function (g) {
          var s = session(g, x.iso);
          return '<button type="button" class="gm-cell ' + s.k + '" data-a="mOpen" data-id="groups|' + esc(g.gid) + '"><b>' + esc(g.hour || 'בלי שעה') + '</b><span>' + esc(short(g)) + '</span>' + chip(s) + '</button>';
        }).join('') || '<p class="gd-dim">אין קבוצות</p>') + '</div>';
      }).join('') + '</div>';
    }
    function weekPhone(w) {
      var cur = M.day >= 0 ? M.day : Math.min(noon(M.d.today).getDay(), 5), d = w[cur], list = ofDay(d);
      return '<div class="gm-days">' + w.map(function (x) {
        var all = ofDay(x).map(function (g) { return session(g, x.iso).k; }), bad = all.filter(function (k) { return k === 'bad'; }).length, ok = all.indexOf('ok') >= 0 && all.every(function (k) { return k === 'ok' || k === 'off'; });
        var say = bad ? many(bad, 'דיווח אחד חסר', 'דיווחים חסרים') : ok ? 'הכול דווח' : many(all.length, 'קבוצה אחת', 'קבוצות');
        return '<button type="button" data-a="mDay" data-id="' + x.i + '" aria-pressed="' + (x.i === cur) + '" class="' + (x.iso === M.d.today ? 'today' : '') + '" aria-label="' + K.letters[x.l] + ' ' + dm(x.iso) + ', ' + say + '"><b>' + x.l + '׳</b><span>' + dm(x.iso) + '</span>' +
          (bad ? '<i class="bad">' + (bad > 1 ? bad + ' ' : '') + 'חסר</i>' : ok ? '<i class="ok">✓</i>' : '<i>' + (all.length ? many(all.length, 'חוג אחד', 'חוגים') : '–') + '</i>') + '</button>';
      }).join('') + '</div><div class="gm-stack">' + (list.map(function (g) {
        return row('mOpen', 'groups|' + g.gid, false, esc(dot([g.hour || 'בלי שעה', short(g)])), dim(esc(g.loc)), chip(session(g, d.iso)));
      }).join('') || empty('אין קבוצות ב' + dayName(d.l) + '.')) + '</div>';
    }
    /** A line that waits for someone: about whom, why (the coloured word), and what can be done about it from here. */
    function todo(title, why, sub, act, open) {
      return '<div class="gm-todo"><div>' + (open ? '<button type="button" class="gm-link" data-a="mOpen" data-id="' + esc(open) + '">' + title + '</button>' : '<b>' + title + '</b>') + '<span>' + dot([why, sub]) + '</span></div>' + (act ? '<div class="gm-acts">' + act + '</div>' : '') + '</div>';
    }
    function mark(k, t) { return '<em class="gm-s ' + k + '">' + t + '</em>'; }
    /** A first session today that was not reported yet. */
    function firsts() { return M.d.trials.watch.filter(function (t) { var g = grp(t.gid); return t.today && !(g && g.st[g.dates.indexOf(M.d.today)]); }); }
    function waitSub(x) {
      var n = days(x.since);
      return dot([x.age ? 'גיל ' + esc(x.age) : esc(x.tier || 'בלי גיל'), x.since ? (n < 1 ? 'נרשמו היום' : many(n, 'יום אחד בתור', 'ימים בתור')) : '']);
    }
    function thin(g) { return g.status === 'פעילה' && g.cap > 0 && g.active * 2 <= g.cap; }        // half of the places or less
    function full(g) { return g.cap > 0 && g.active >= g.cap; }
    function todoHtml() {
      var d = M.d, act = may(), a = '', miss = d.groups.filter(function (g) { return g.miss.length; }), due = d.waiting.filter(function (x) { return x.due; }), rest = d.waiting.filter(function (x) { return !x.due; });
      miss.slice(0, 6).forEach(function (g) { a += todo(esc(g.name), mark('bad', 'חסר דיווח של ' + missDays(g)), '', act ? remind(g, 'לתזכר') + btn('mReport', g.gid, 'לדווח') : '', 'groups|' + g.gid); });
      d.groups.forEach(function (g) { (g.odd || []).forEach(function (m) { a += todo(esc(g.name), mark('bad', 'לבדוק את הדיווח של ' + esc(bare(m.date))), esc(m.text), act ? btn('mFix', g.gid + '.' + m.w, 'לפתוח את הדיווח') : '', 'groups|' + g.gid); }); });
      if (miss.length > 6) a += '<div class="gd-row"><button type="button" class="gd-b2" data-a="mMissing" data-id="">לכל הדיווחים החסרים (' + miss.length + ' קבוצות)</button></div>';
      (d.makeups || []).forEach(function (m) {
        a += todo(esc(m.group), m.state === 'late' ? mark('bad', 'חסר דיווח על השלמה') : m.state === 'closed' && m.due ? mark('bad', 'השלמה של חודש שנסגר') : mark(m.state === 'closed' ? 'bad' : 'now', 'חסר תאריך להשלמה'),
          dot(['המפגש שבוטל: ' + esc(m.date), m.due && 'ההשלמה נקבעה ל-' + esc(m.due), m.state === 'closed' && 'החודש נסגר. לברר עם המנחה אם ההשלמה התקיימה', m.group.indexOf(m.dm) < 0 && esc(m.dm)]), '', 'groups|' + m.gid);
      });
      if ((d.notes || []).length) a += '<span data-seek="notes"></span>';
      (d.notes || []).forEach(function (x) { a += todo(esc(x.name), mark('now', 'הערה של מנחה'), dot([esc(x.note), esc(x.group), x.group.indexOf(x.dm) < 0 && esc(x.dm), x.since && (days(x.since) < 1 ? 'היום' : esc(x.since.slice(8) + '/' + x.since.slice(5, 7)))]), act ? K.two('mNoteDone', x.id, 'טופל', 'להוריד מהרשימה?') : '', x.gid ? 'groups|' + x.gid : ''); });
      if ((d.applies || []).length) a += '<span data-seek="applies"></span>';
      (d.applies || []).forEach(function (x) { a += todo(esc(x.name), mark('now', 'נרשם להנחיה'), dot([x.since && (days(x.since) < 1 ? 'היום' : esc(x.since.slice(8) + '/' + x.since.slice(5, 7))), tel(x.phone), esc(x.mail)]), act ? K.two('mApplyDone', x.id, 'טופל', 'להוריד מהרשימה?') : '', ''); });
      (d.guests || []).forEach(function (x) { a += todo(esc(x.name), mark('now', 'הגיע ולא ברשימה'), dot([esc(x.group), esc(x.days), esc(x.note), esc(x.dm)]), act ? K.two('mGuestDone', x.id, 'טופל', 'להוריד מהרשימה?') : '', x.gid ? 'groups|' + x.gid : ''); });
      firsts().forEach(function (t) { var g = grp(t.gid); a += todo(esc(t.name), mark('now', 'מפגש ראשון היום'), esc(dot([g && g.hour, g ? short(g) : t.group])), act ? waLink(t.phone, t.wa, 'להזכיר למשפחה') : '', 'trial|' + t.pid); });
      due.forEach(function (x) { a += todo(esc(x.name), mark('now', 'לחזור היום'), dot([waitSub(x), x.last && esc(x.last.note)]), '', 'place|' + x.wid); });
      d.trials.ready.forEach(function (t) { a += todo(esc(t.name), mark('now', 'ניסיון, צריך להחליט'), t.n + ' מפגשים · ' + esc(t.group), '', 'trial|' + t.pid); });
      d.shifts.forEach(function (s) { if (s.h === null || s.h >= 8) a += todo(esc(s.dm), mark('now', 'שעון פתוח'), since(s), '', 'guides|' + s.dm); });
      if (d.gigs.urgent) a += todo(many(d.gigs.urgent, 'גיג דחוף', 'גיגים דחופים'), mark('now', 'חסר מנחה'), '', '', 'gigs|');
      if (rest.length) a += '<h5>' + (due.length ? 'עוד ' : '') + 'ממתינים לשיבוץ (' + rest.length + ')</h5>' + rest.slice(0, 4).map(function (x) { return todo(esc(x.name), waitSub(x), x.fit.length ? many(x.fit.length, 'קבוצה אחת מתאימה', 'קבוצות מתאימות') : 'אין קבוצה מתאימה', '', 'place|' + x.wid); }).join('') +
        (rest.length > 4 ? '<div class="gd-row"><button type="button" class="gd-b2" data-a="mTab" data-id="place">לכל הממתינים</button></div>' : '');
      return a;
    }
    function todayHtml() {
      var d = M.d, w = week(), h = '<section aria-label="השבוע">' + (wide() ? weekWide(w) : weekPhone(w)) + '</section>';
      if (M.old) return h + '<div class="gm-skel tall"></div>';
      if (d.late) h = '<div class="gd-card gd-note"><b>' + esc(d.monthName) + ' עוד לא נסגר</b><p>החודש החדש נפתח אחרי שכל המפגשים של ' + esc(d.monthName) + ' דווחו ומנהל סוגר אותו.</p></div>' + h;
      var room = d.groups.filter(function (g) { return g.status !== 'מוקפאת' && g.cap; }).sort(function (x, y) { return (y.cap - y.active) / y.cap - (x.cap - x.active) / x.cap; });
      var seatsOf = function (t, l) { return l.length ? '<h5>' + t + '</h5>' + l.map(function (g) { return '<button type="button" class="gm-line" data-a="mOpen" data-id="groups|' + esc(g.gid) + '"><b>' + esc(g.name) + tag(g) + '</b>' + seats(g) + '</button>'; }).join('') : ''; };
      return h + '<div class="gm-two">' + card('מחכה לטיפול', todoHtml() || empty('הכול מטופל. אין דיווח חסר, אין מי שמחכה לשיבוץ ואין ניסיון להחליט עליו.')) +
        '<div class="gm-stack">' + card('מקום בקבוצות', seatsOf('כמעט ריקות', room.filter(thin)) + seatsOf('יש מקום', room.filter(function (g) { return !thin(g) && !full(g); })) + seatsOf('מלאות', room.filter(full)) || empty('אין קבוצות פעילות.')) + (wide() ? outLinks() : '') + '</div></div>';
    }

    /* ---------- groups ---------- */
    function fits(g, f) { return f === 'room' ? g.status !== 'מוקפאת' && g.free > 0 : f === 'thin' ? thin(g) : f === 'miss' ? g.miss.length > 0 : true; }
    function groupsHtml() {
      var order = 'אבגדהוש', last = '', list = M.d.groups.filter(function (g) { return fits(g, M.filter); }).sort(function (a, b) { return order.indexOf(a.day.trim()) - order.indexOf(b.day.trim()) || hourSort(a, b); });
      var id = sel('groups', list, 'gid'), h = chips('סינון', 'mFilter', FILTERS.map(function (f) { return [f[0], f[1], '', M.d.groups.filter(function (g) { return fits(g, f[0]); }).length]; }), M.filter);
      list.forEach(function (g) {
        if (g.day !== last) { h += '<h5>' + esc(dayName(g.day)) + '</h5>'; last = g.day; }
        h += row('mOpen', 'groups|' + g.gid, wide() && g.gid === id, esc(dot([g.hour || 'בלי שעה', short(g)])) + tag(g), dim(esc(g.loc)) + seats(g), missText(g));
      });
      if (!list.length) h += empty(M.filter === 'miss' ? 'כל המפגשים שהיו דווחו.' : 'אין קבוצה כזאת כרגע.');
      return split('<div class="gm-stack">' + h + '</div>', groupItem(grp(id)));
    }
    function groupItem(g) {
      if (!g) return empty('לבחור קבוצה מהרשימה.');
      if (K.state().gid === g.gid) return K.group();                 // the attendance of one session: the guides' own screen
      var d = M.d, act = may(), k = 'g' + g.gid + ':';
      var h = '<section class="gd-card gm-head"><h4>' + esc(g.name) + tag(g) + '</h4><p>' + esc(dot([dayName(g.day), g.hour, g.loc])) + '</p>' + seats(g) + (g.miss.length ? '<p>' + missText(g) + '</p>' : '') +
        (g.odd || []).map(function (m) { return '<p>! ' + esc(bare(m.date)) + ': ' + esc(m.text) + '</p>'; }).join('');
      if (M.old) return h + '</section><div class="gm-skel tall"></div>';
      h += '<div class="gd-row">' + btn('mReport', g.gid, act ? 'לדווח או לתקן נוכחות' : 'לראות את הנוכחות', 'gd-b1') + (act && g.miss[0] ? remind(g, 'לתזכר את המנחה') : '') + link(g.wa, 'הוואטסאפ של הקבוצה') + '</div></section>';
      h += card('נוכחות ב' + esc(d.monthName), monthTable(g));
      if (act) h += fold('g' + g.gid, 'שעה, מקום ומנחה', function () {
        var to = val(k + 'dm', '');
        return card('', '<div class="gd-two">' + field('שעות', k + 'hour', g.hour, 'type="text" dir="ltr" placeholder="17:00-19:00" maxlength="30"') + field('מקום', k + 'loc', g.loc, 'type="text" maxlength="60"') + '</div>' + btn('mGroupEdit', g.gid, 'לשמור שעה ומקום') +
          pick('מי מנחה את הקבוצה', k + 'dm', '', [['', g.dm]].concat(d.guides.filter(function (n) { return n !== g.dm; }).map(function (n) { return [n, n]; }))) + (to ? '<div class="gd-row">' + K.two('mGroupMove', g.gid, 'להעביר ל' + esc(to), 'גם שם הקבוצה ישתנה. להעביר?') + '</div>' : '') +
          '<p class="gd-dim">יום, קהל, מחיר ומספר המפגשים משנים בגיליון.</p>');
      });
      return h;
    }
    function monthTable(g) {
      var ws = g.dates.map(function (x, i) { return i; }).filter(function (w) { return g.dates[w]; }), order = { 'פעיל': 0, 'ניסיון': 1, 'מוקפא': 2 };
      var list = M.d.players.filter(function (p) { return p.st !== 'עזב' && by(p.groups, 'gid', g.gid); }).sort(function (a, b) { return (order[a.st] || 0) - (order[b.st] || 0) || a.name.localeCompare(b.name, 'he'); });
      if (!list.length) return empty('עוד אין שחקנים בקבוצה. משבצים בלשונית "שיבוץ".');
      var ss = ws.map(function (w) { return session(g, g.dates[w]); });
      return '<table class="gm-month"><thead><tr><th scope="col">' + many(list.length, 'שחקן אחד', 'שחקנים') + '</th>' + ws.map(function (w, i) {
        return '<th scope="col" class="' + ss[i].k + '">' + dm(g.dates[w]) + '<small>' + ({ ok: 'דווח', bad: 'חסר', now: 'היום', next: '' }[ss[i].k] || (ss[i].k === 'off' && ss[i].t !== 'אין מפגש' ? esc(ss[i].t) : '')) + '</small></th>';
      }).join('') + '</tr></thead><tbody>' + list.map(function (p) {
        var a = by(p.groups, 'gid', g.gid).w, since = p.st === 'ניסיון' ? a.indexOf('1') : 0;      // a trial who has not come yet was not absent before joining
        return '<tr><th scope="row"><button type="button" class="gm-link" data-a="mOpen" data-id="players|' + esc(p.pid) + '">' + esc(p.name) + '</button>' + stTag(p) + '</th>' + ws.map(function (w, i) {
          return '<td>' + (a[w] === '1' ? '<i class="on">✓</i><span class="gm-sr">כן</span>' : ss[i].k === 'ok' && since >= 0 && w >= since ? '<i>–</i><span class="gm-sr">לא</span>' : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
    }

    /* ---------- placement and trials ---------- */
    function placeHtml() {
      var d = M.d, h = '<div class="gm-seg">' + [['wait', 'ממתינים', d.waiting.length], ['trial', 'בניסיון', d.trials.ready.length + d.trials.watch.length]].concat(may() ? [['new', 'שחקן חדש']] : []).map(function (x) {
        return '<button type="button" aria-pressed="' + (M.seg === x[0]) + '" data-a="mSeg" data-id="' + x[0] + '">' + x[1] + (x[2] === undefined ? '' : ' <i>' + x[2] + '</i>') + '</button>';
      }).join('') + '</div>';
      if (M.page && !wide()) h = '';
      else h += M.cards.map(function (r, i) { return '<section class="gd-card gm-done gm-card" role="status"><h4>✓ ' + esc(r.text) + '</h4><div class="gd-row">' + ready(r, 'cards|' + i, '') + btn('mCard', i, 'לסגור') + '</div></section>'; }).join('');
      if (M.seg === 'trial') return h + trialsHtml();
      if (M.seg === 'new') return h + '<div class="gm-narrow">' + (M.done ? doneHtml() : newHtml()) + '</div>';
      if (!d.waiting.length && !M.done) return h + empty('אין מי שמחכה לשיבוץ. מי שנרשם באתר מופיע כאן לבד.');
      var id = M.done ? '' : sel('place', d.waiting, 'wid');
      return h + split('<div class="gm-stack">' + d.waiting.map(function (x) {
        return row('mOpen', 'place|' + x.wid, wide() && x.wid === id, esc(x.name), dim(waitSub(x)) + (x.days ? dim(esc(dayWords(x.days))) : ''),
          (x.due ? '<span class="gm-s bad">לחזור היום</span>' : x.back ? '<span class="gm-s now">לחזור ' + esc(bare(x.back)) + '</span>' : '') + (x.rec ? '<span class="gm-s ok">יש המלצה</span>' : ''));
      }).join('') + '</div>', M.done ? doneHtml() : waitItem(by(d.waiting, 'wid', id)));
    }
    function option(name, g, was) {
      return '<label class="gm-opt"><input type="radio" name="' + esc(name) + '" data-f="m:' + esc(name) + '" value="' + esc(g.gid) + '"' + (val(name, was) === g.gid ? ' checked' : '') + (may() ? '' : ' disabled') + '><span><b>' + esc(dot([dayName(g.day), g.hour])) + '</b><span>' + esc(dot([short(g), g.loc])) + tag(g) + '</span>' + seats(g) + '</span></label>';
    }
    /** The group that is marked before anyone chose: the recommended one, or the only one that fits. */
    function first(x) { return x.rec || (x.fit.length === 1 ? x.fit[0] : ''); }
    function waitItem(x) {
      if (!x) return empty('לבחור שם מהרשימה.');
      var d = M.d, act = may(), k = 'w' + x.wid + ':', fit = x.fit.map(grp).filter(Boolean), rest = d.places.map(grp).filter(function (g) { return g && fit.indexOf(g) < 0; }), cur = grp(val(k + 'gid', first(x))), out = val(k + 'out', '');
      var asked = dot([x.days ? 'ימים: ' + dayWords(x.days) : '', x.hours ? 'שעות: ' + x.hours : '']);
      var h = '<section class="gd-card gm-head"><h4>' + esc(x.name) + '</h4><p>' + dot([waitSub(x), esc(x.tier), x.since ? 'נרשמו ב-' + dm(x.since) : '']) + '</p><p>' + dot([x.parent ? 'הורה: ' + esc(x.parent) : '', tel(x.phone) || 'אין טלפון']) + '</p>' +
        '<p class="gm-asked">' + (asked ? 'ביקשו ' + esc(asked) : 'לא ביקשו יום או שעה.') + '</p>' + (x.note ? '<p class="gd-pre">' + esc(x.note) + '</p>' : '') + (act && x.ph ? '<div class="gd-row">' + waLink(x.ph, x.wa, 'לשאול בוואטסאפ אם עדיין רלוונטי', '', 'mAsked', x.wid) + '</div>' : '') + '</section>';
      h += '<section class="gd-card" role="radiogroup" aria-label="לאן לשבץ"><div class="gd-hd"><h4>לאן לשבץ</h4></div>' + (fit.length ? '<h5>מתאימות לגיל ולימים</h5>' + fit.map(function (g) { return option(k + 'gid', g, first(x)); }).join('') : empty('אין קבוצה עם מקום שמתאימה לגיל ולימים שביקשו.')) +
        (rest.length ? fold('r' + x.wid, 'קבוצות אחרות עם מקום (' + rest.length + ')', function () { return rest.map(function (g) { return option(k + 'gid', g, first(x)); }).join(''); }) : '') +
        (!act ? '' : !cur ? '<p class="gd-dim">בוחרים קבוצה ואז משבצים.</p>' : '<div class="gd-row">' + K.two('mPlace', x.wid, 'לשבץ למפגש ניסיון', 'לשבץ ל' + esc(dot([dayName(cur.day), short(cur)])) + '?', 'gd-b1') +
          (x.rec === cur.gid ? btn('mUnrec', x.wid, 'להוריד את ההמלצה') : btn('mRec', x.wid, 'רק להמליץ')) + '</div>' + (x.rec ? '<p class="gd-dim">ההמלצה: ' + esc((grp(x.rec) || {}).name) + '</p>' : '')) + '</section>';
      h += '<section class="gd-card"><div class="gd-hd"><h4>שיחות</h4></div>' + (M.hist[x.wid] ? histHtml(M.hist[x.wid]) : (x.last ? histHtml([{ outcome: x.last.outcome, when: x.last.when, by: x.last.by, note: x.last.note, promise: x.back }]) : empty('עוד לא דיברנו איתם.')) + (x.calls > 1 ? btn('mHist', x.wid, 'כל השיחות (' + x.calls + ')') : '')) +
        (!act ? '' : '<h5>לרשום שיחה</h5>' + chips('מה היה בשיחה', 'mOut', OUTCOMES.map(function (o) { return [o, o === BACK ? 'דיברנו, לחזור ביום' : o, x.wid + '|' + o]; }), out) +
          (!out ? '' : (out === BACK ? '<div class="gd-two">' + field('לחזור בתאריך', k + 'date', '', 'type="date" min="' + esc(d.today) + '"') + field('שעה (לא חובה)', k + 'time', '', 'type="time"') + '</div>' : '') + field('הערה (לא חובה)', k + 'cnote', '', 'type="text" maxlength="400"') + btn('mCall', x.wid, 'לרשום', 'gd-b1'))) + '</section>';
      if (act) h += '<section class="gd-card">' + area('הערת צוות, נשארת ליד השם בתור', k + 'note', x.note, 'maxlength="600"') + '<div class="gd-row">' + btn('mNote', x.wid, 'לשמור הערה') + '</div></section><div class="gd-row">' + K.two('mArchive', x.wid, 'לא רלוונטי, להוריד מהתור', 'הפרטים יישמרו באנשי קשר לשעבר. להוריד?', 'gd-b3') + '</div>';
      return h;
    }
    function histHtml(rows) { return '<ul class="gm-hist">' + rows.map(function (r) { return '<li><b>' + esc(r.outcome) + '</b><span>' + dot([esc(r.when), esc(r.by), r.promise ? 'לחזור ' + esc(bare(r.promise)) : '']) + '</span>' + (r.note ? '<span>' + esc(r.note) + '</span>' : '') + '</li>'; }).join('') + '</ul>'; }
    function ready(r, id, cls) { return waLink(r.phone, r.wa, 'הודעה למשפחה' + (r.sentF ? ' ✓' : ''), cls, 'mSent', id + '|sentF') + waLink(r.dmPhone, r.dmWa, 'עדכון למנחה' + (r.sentG ? ' ✓' : ''), cls, 'mSent', id + '|sentG'); }
    /** After a placement: what is left is two messages that a person sends. */
    function doneHtml() {
      var r = M.done, w = ready(r, 'done|0', 'gd-b1');
      return '<section class="gd-card gm-done" role="status"><h4>✓ ' + esc(r.text) + '</h4><p>' + (w ? 'נשאר לשלוח. ההודעות מוכנות ונפתחות בוואטסאפ.' : 'אין טלפון להודעה, צריך לעדכן בדרך אחרת.') + '</p>' + (w ? '<div class="gd-row">' + w + '</div>' : '') + '<div class="gd-row">' + btn('mNext', '', M.seg === 'new' ? 'עוד שחקן חדש' : M.d.waiting.length ? 'לשם הבא בתור' : 'סיום') + '</div></section>';
    }
    function newHtml() {
      var k = 'new:';
      return card('שחקן חדש, בדלת או בטלפון', '<div class="gd-two">' + field('שם פרטי', k + 'fn', '', 'type="text" maxlength="40"') + field('משפחה', k + 'ln', '', 'type="text" maxlength="60"') + '</div><div class="gd-two">' + field('גיל', k + 'age', '', 'type="text" inputmode="numeric" maxlength="2"') +
        pick('קהל', k + 'tier', '', [['', 'לפי הגיל'], ['ילדים', 'ילדים'], ['נוער', 'נוער'], ['מבוגרים', 'מבוגרים']]) + '</div><div class="gd-two">' + field('טלפון', k + 'phone', '', 'type="tel" dir="ltr"') + field('מייל (לא חובה)', k + 'mail', '', 'type="email" dir="ltr"') + '</div>' +
        pick('קבוצה', k + 'gid', '', [['', 'לבחור קבוצה']].concat(M.d.places.map(grp).filter(Boolean).map(function (g) { return [g.gid, dot([dayName(g.day), g.hour, short(g), many(g.free, 'מקום אחד', 'מקומות')])]; }))) + check(k + 'trial', true, 'המפגש הראשון הוא ניסיון') + btn('mPlaceNew', '', 'לשבץ', 'gd-b1'));
    }
    function trialsHtml() {
      var t = M.d.trials, act = may(), today = firsts(), rest = t.watch.filter(function (x) { return today.indexOf(x) < 0; });
      if (!t.ready.length && !t.watch.length) return empty('אין כרגע שחקנים בניסיון.');
      var one = function (x, more, btns) { return '<section class="gd-card" id="gm-t-' + esc(x.pid) + '"><button type="button" class="gm-link" data-a="mOpen" data-id="players|' + esc(x.pid) + '">' + esc(x.name) + '</button><p>' + esc(x.group) + '</p><p class="gd-dim">' + more + '</p>' + (act && btns ? '<div class="gd-row">' + btns + '</div>' : '') + '</section>'; };
      var leave = function (x) { return K.two('mGone', x.pid, 'לא ממשיכים', 'להוציא מהקבוצה?', 'gd-b3'); };
      var sec = function (title, l) { return l.length ? '<h5>' + title + '</h5><div class="gm-cards">' + l.join('') + '</div>' : ''; };
      return sec('מחכים להחלטה', t.ready.map(function (x) { return one(x, 'הגיעו ל-' + x.n + ' מפגשים.' + (x.note ? ' ' + esc(x.note) + ' לחיוב.' : ''), K.two('mTrial', x.pid, 'להפוך לפעיל', 'נכנסים לחיוב החודש. לאשר?', 'gd-b1') + leave(x)); })) +
        sec('מפגש ראשון היום', today.map(function (x) { return one(x, 'עוד לא היו באף מפגש.', waLink(x.phone, x.wa, 'להזכיר למשפחה') + waLink(x.dmPhone, x.dmWa, 'להזכיר למנחה')); })) +
        sec('הגיעו פעם אחת', rest.filter(function (x) { return x.n > 0; }).map(function (x) { return one(x, 'מפגש אחד עד עכשיו.', waLink(x.phone, x.wa, 'לשאול איך היה') + leave(x)); })) +
        sec('עוד לא הגיעו', rest.filter(function (x) { return !x.n; }).map(function (x) { return one(x, 'עוד לא היו באף מפגש.', waLink(x.phone, x.wa, 'לתאם מפגש ראשון') + leave(x)); }));
    }

    /* ---------- players ---------- */
    function playersHtml() {
      var q = str(val('q', '')).trim(), digits = q.replace(/\D/g, '').replace(/^0/, ''), all = M.d.players;
      var list = all.filter(function (p) {
        return (!M.pst || p.st === M.pst) && (!q || (p.name + ' ' + p.parent).indexOf(q) >= 0 || (digits.length >= 3 && (p.ph + ' ' + p.pay).replace(/[^\d ]/g, '').indexOf(digits) >= 0));
      }).sort(function (a, b) { return a.name.localeCompare(b.name, 'he'); });
      var id = by(all, 'pid', M.open.players) && (!q || by(list, 'pid', M.open.players)) ? M.open.players : sel('players', list, 'pid');
      return split('<div class="gm-stack"><input class="gm-q" type="search" data-f="m:q" value="' + esc(val('q', '')) + '" placeholder="שם שחקן, הורה או טלפון" aria-label="חיפוש שחקן" autocomplete="off">' +
        chips('סטטוס', 'mPst', STS.map(function (s) { return [s[0], s[1], '', all.filter(function (p) { return !s[0] || p.st === s[0]; }).length]; }).filter(function (s) { return s[3] || !s[0]; }), M.pst) +
        list.map(function (p) { return row('mOpen', 'players|' + p.pid, wide() && p.pid === id, esc(p.name) + stTag(p), dim(esc(p.groups.map(function (g) { return g.name; }).join(' + ')) || 'בלי קבוצה')); }).join('') +
        (list.length ? '' : empty('לא נמצא. אפשר לחפש גם לפי הורה או כמה ספרות מהטלפון.')) + '</div>', playerItem(by(all, 'pid', id)));
    }
    function playerItem(p) {
      if (!p) return empty('לבחור שחקן מהרשימה.');
      var act = may() && p.st !== 'עזב', k = 'p' + p.pid + ':', ph = ph9(p.pay) || ph9(p.ph), pay = 'נכנסים לחיוב החודש. לאשר?';
      var h = '<section class="gd-card gm-head"><h4>' + esc(p.name) + stTag(p) + '</h4><p>' + dot([p.age ? 'גיל ' + esc(p.age) : '', esc(p.tier), p.parent ? 'הורה: ' + esc(p.parent) : '']) + '</p><dl class="gm-dl">' + (p.pay ? '<dt>טלפון הורה</dt><dd>' + tel(p.pay) + '</dd>' : '') + (p.ph ? '<dt>טלפון שחקן</dt><dd>' + tel(p.ph) + '</dd>' : '') + (!p.pay && !p.ph ? '<dt>טלפון</dt><dd>חסר</dd>' : '') + '</dl>' + (may() && ph ? '<div class="gd-row">' + waLink(ph, '', 'וואטסאפ') + '</div>' : '') + '</section>';
      h += card('קבוצות', p.groups.map(function (x) { var g = grp(x.gid); return row('mOpen', 'groups|' + x.gid, false, esc(x.name), dim(dot([g && esc(dot([g.hour, g.loc])), many(x.w.replace(/0/g, '').length, 'מפגש אחד החודש', 'מפגשים החודש')]))); }).join('') || empty('בלי קבוצה.'));
      if (act) h += '<div class="gd-row">' + (p.st === 'ניסיון' ? K.two('mTrial', p.pid, 'להפוך לפעיל', pay) : p.st === 'מוקפא' ? K.two('mActive', p.pid, 'להחזיר לפעיל', pay) : K.two('mFreeze', p.pid, 'להקפיא', 'בלי חיוב עד שמחזירים לפעיל. להקפיא?')) + K.two('mGone', p.pid, 'עזיבה', 'להוציא מהקבוצה ומהנוכחות?', 'gd-b3') + '</div>' +
        fold('ph' + p.pid, 'עדכון טלפון', function () { return card('', '<div class="gd-two">' + pick('של מי', k + 'field', p.tier === 'מבוגרים' ? 'player' : 'payer', [['payer', 'הורה'], ['player', 'שחקן']]) + field('מספר חדש', k + 'phone', '', 'type="tel" dir="ltr" placeholder="050-0000000"') + '</div>' + btn('mPhone', p.pid, 'לשמור טלפון')); });
      return h + '<p class="gd-dim">חיוב ותשלומים: ' + (link(M.d.app, 'אפליקציית השיבוץ', 'gm-in') || 'אפליקציית השיבוץ') + '</p>';
    }

    /* ---------- guides ---------- */
    function waitPart(name) { return M.perr[name] ? K.failed(M.perr[name], 'mPart') : '<div class="gm-skel"></div><div class="gm-skel tall"></div>'; }
    function guidesHtml() {
      var r = M.parts.guides;
      if (!r) return waitPart('guides');
      var id = sel('guides', r.list, 'name');
      return split('<div class="gm-stack">' + r.orphans.map(function (s) { return shiftHtml(s, 'שעון פתוח, השם לא ברשימה: ' + esc(s.dm)); }).join('') + r.list.map(function (g) {
        return row('mOpen', 'guides|' + g.name, wide() && g.name === id, esc(g.name) + (g.active ? '' : ' <em class="gm-tag">לא ברשימות</em>'), dim(dot([many(g.groups.length, 'קבוצה אחת', 'קבוצות'), g.hours + ' שעות ב' + esc(r.monthName)])), g.shift ? '<span class="gm-s now">שעון פתוח</span>' : '');
      }).join('') + '<p class="gd-dim">מנחים חדשים מוסיפים באפליקציית השיבוץ, כי צריך לקבוע תעריף.</p></div>', guideItem(by(r.list, 'name', id), r));
    }
    function since(s) { return (s.h ? s.h + ' שעות, ' : '') + 'מ-' + esc(s.start.replace(' ', ' בשעה ')); }
    function hoursOf(s) { return Math.round(Math.min(Math.max(s.h || 0.25, 0.25), 16) * 4) / 4; }
    function shiftHtml(s, title) {
      return card(title || 'שעון פתוח', '<p>' + dot([esc(s.type), esc(s.desc)]) + '</p><p>' + since(s) + '</p>' + (may() ? '<div class="gd-row gm-hours">' + field('שעות', 's' + s.dm + ':h', hoursOf(s), 'type="number" min="0.25" max="16" step="0.25"') + btn('mShiftClose', s.dm, 'לסגור ולרשום') + K.two('mShiftDrop', s.dm, 'למחוק בלי שעות', 'לא יירשמו שעות. למחוק?', 'gd-b3') + '</div>' : ''));
    }
    function guideItem(g, r) {
      if (!g) return empty('לבחור שם מהרשימה.');
      var k = 'd' + g.name + ':', act = may();
      var h = '<section class="gd-card gm-head"><h4>' + esc(g.name) + (g.active ? '' : ' <em class="gm-tag">לא ברשימות</em>') + '</h4><p>' + g.hours + ' שעות ב' + esc(r.monthName) + ', ב-' + many(g.days, 'יום אחד', 'ימים') + '</p><dl class="gm-dl"><dt>טלפון</dt><dd>' + (tel(g.phone) || 'חסר') + '</dd><dt>מייל</dt><dd>' + (g.mail ? '<a class="gm-tel" href="mailto:' + esc(g.mail) + '" dir="ltr">' + esc(g.mail) + '</a>' : 'חסר') + '</dd><dt>כישורים</dt><dd>' + esc(g.skills.join(', ') || 'לא סומנו') + '</dd></dl>' + (act && g.ph ? '<div class="gd-row">' + waLink(g.ph, '', 'וואטסאפ') + '</div>' : '') + '</section>';
      if (g.shift) h += shiftHtml(g.shift);
      h += card('קבוצות', M.d.groups.filter(function (x) { return x.dm === g.name; }).map(function (x) { return row('mOpen', 'groups|' + x.gid, false, esc(dot([dayName(x.day), x.hour, x.aud])) + tag(x), seats(x), missText(x)); }).join('') || empty('אין קבוצות.'));
      if (act) h += fold('d' + g.name, 'עדכון פרטים', function () {
        return card('', '<div class="gd-two gd-long">' + field('טלפון', k + 'phone', g.phone, 'type="tel" dir="ltr"') + field('מייל', k + 'mail', g.mail, 'type="email" dir="ltr"') + '</div>' + (r.skills.length ? '<h5>כישורים לגיגים</h5>' + skillBoxes(k, r.skills, g.skills) : '') + '<div class="gd-row">' + btn('mGuideEdit', g.name, 'לשמור פרטים') +
          (g.active ? K.two('mGuideOff', g.name, 'להוריד מהרשימות', 'השם לא יופיע יותר ברשימות. להוריד?', 'gd-b3') : btn('mGuideBack', g.name, 'להחזיר לרשימות')) + '</div>');
      });
      return h;
    }
    function skillBoxes(k, all, mine) { return '<div class="gm-checks">' + all.map(function (s, i) { var c = s.indexOf(': '); return check(k + 'sk' + i, mine.indexOf(s) >= 0, c > 0 ? s.slice(c + 2) : s, c > 0 ? 'sub' : ''); }).join('') + '</div>'; }
    function skillsOf(k, all, mine) { return all.filter(function (s, i) { return val(k + 'sk' + i, mine.indexOf(s) >= 0); }); }

    /* ---------- gigs ---------- */
    function closed(g) { return g.status === 'בוטל' || g.status === 'הסתיים'; }
    function gigPicker(g, r) {
      if (!may() || closed(g) || g.past || !Array.isArray(r.guides)) return '';   // a groups' server from before mGigIn sends no list: nothing to offer, and nothing false is said
      if (g.dms.length >= g.slots) return dim('הגיג כבר מאויש במלואו.');
      var names = (r.guides || []).filter(function (n) { return g.dms.indexOf(n) < 0; });
      if (!names.length) return empty('אין עוד מנחים פעילים לשיבוץ.');
      var key = 'gigIn:' + g.id, warning = M.f[key + ':warning'];
      var choices = [['', 'בחרו מנחה']].concat(names.map(function (n) { return [n, n]; }));
      return pick('מנחה לשיבוץ', key, '', choices) +
        (warning ? '<p role="alert">' + esc(warning) + '</p>' : '') +
        btn('mGigIn', g.id, warning ? 'לשבץ בכל זאת' : 'לשבץ', 'gd-b1');
    }
    function gigDay(g) { return g.dateStr ? bare(g.dateStr.slice(0, 5).replace('/', '.')) : 'בלי תאריך קבוע'; }
    function span(g) { return g.from ? g.from + (g.to ? '-' + g.to : '') : ''; }
    function gigsHtml() {
      var r = M.parts.gigs;
      if (!r) return waitPart('gigs');
      var live = r.list.filter(function (g) { return !g.past && !closed(g); }), list = M.fold.gigsAll ? r.list : live, id = M.open.gigs === 'new' ? 'new' : sel('gigs', list, 'id');
      return split('<div class="gm-stack">' + (may() ? '<button type="button" class="gd-b2" data-a="mOpen" data-id="gigs|new">+ גיג חדש</button>' : '') + list.map(function (g) {
        return row('mOpen', 'gigs|' + g.id, wide() && g.id === id, esc(dot([g.type, g.name])), dim(esc(dot([gigDay(g), span(g)]))) + dim('מנחים: ' + g.dms.length + ' מתוך ' + g.slots),
          g.status !== 'פתוח' ? '<span class="gm-s ' + (closed(g) ? 'off' : 'ok') + '">' + esc(g.status) + '</span>' : g.urgent ? '<span class="gm-s bad">דחוף</span>' : '<span class="gm-s now">פתוח</span>');
      }).join('') + (list.length ? '' : empty('אין גיגים פתוחים.')) + (r.list.length > live.length ? '<button type="button" class="gd-fold" data-a="mFold" data-id="gigsAll" aria-expanded="' + !!M.fold.gigsAll + '">' + 'גם גיגים שעברו או בוטלו' + '</button>' : '') + '</div>',
      id === 'new' ? gigForm(null, r) : gigItem(by(r.list, 'id', id), r));
    }
    function gigItem(g, r) {
      if (!g) return empty('לבחור גיג מהרשימה.');
      var act = may() && !closed(g);
      var h = '<section class="gd-card gm-head"><h4>' + esc(dot([g.type, g.name])) + (g.urgent ? ' <em class="gm-tag">דחוף</em>' : '') + '</h4><p>' + esc(dot([gigDay(g), span(g), g.loc])) + '</p>' + (g.req ? '<p class="gd-pre">' + esc(g.req) + '</p>' : '') + (g.reqSk.length ? '<p>כישורים נדרשים: ' + esc(g.reqSk.join(', ')) + '</p>' : '') + (g.note ? '<p class="gd-dim">הערה פנימית: ' + esc(g.note) + '</p>' : '') + '</section>';
      var guides = g.dms.map(function (n) {
        return todo(esc(n), '', '', act && !g.past ? K.two('mGigOut', g.id + '|' + n, 'להוריד', 'להוריד מהגיג?', 'gd-b3') : '', by(M.d.groups, 'dm', n) ? 'guides|' + n : '');
      }).join('') || empty('עוד לא נרשמו.');
      if (g.interested.length) guides += '<p class="gd-dim">ביקשו הכשרה: ' + esc(g.interested.join(', ')) + '</p>';
      h += card('מנחים', guides + gigPicker(g, r), g.dms.length + ' מתוך ' + g.slots);
      if (act) h += fold('gig' + g.id, 'לערוך את הגיג', function () { return gigForm(g, r); });
      if (act && !g.past) h += '<div class="gd-row">' + K.two('mGigCancel', g.id, 'לבטל את הגיג', 'הוא יירד גם מהיומן. לבטל?', 'gd-b3') + '</div>';
      return h;
    }
    function blank(r) { return { type: r.types[0], name: '', date: '', from: '', to: '', slots: 1, req: '', reqSk: [], urgent: false, note: '', loc: r.loc }; }
    function gigForm(g, r) {
      var k = 'gig' + (g ? g.id : 'new') + ':', x = g || blank(r);
      return card(g ? '' : 'גיג חדש', '<div class="gd-two">' + pick('סוג', k + 'type', x.type, (r.types.indexOf(x.type) < 0 ? [x.type] : []).concat(r.types).map(function (t) { return [t, t]; })) + field('שם', k + 'name', x.name, 'type="text" maxlength="80"') + '</div><div class="gd-two">' + field('תאריך', k + 'date', x.date, 'type="date"') + field('כמה מנחים', k + 'slots', x.slots, 'type="number" min="1" max="20"') + '</div><div class="gd-two">' + field('משעה', k + 'from', x.from, 'type="time"') + field('עד שעה', k + 'to', x.to, 'type="time"') + '</div>' +
        field('מקום', k + 'loc', x.loc, 'type="text" maxlength="120"') + area('מה צריך לדעת (המנחים רואים)', k + 'req', x.req, 'maxlength="600"') + (r.skills.length ? '<h5>רק מי שיש לו את הכישורים האלה יכול להירשם</h5>' + skillBoxes(k, r.skills, x.reqSk) : '') + field('הערה פנימית', k + 'note', x.note, 'type="text" maxlength="300"') + check(k + 'urgent', x.urgent, 'דחוף') +
        btn('mGigSave', g ? g.id : '', g ? 'לשמור' : 'לפרסם למנחים', 'gd-b1') + '<p class="gd-dim">בונוס למנחה נקבע באפליקציית השיבוץ.</p>');
    }

    /* ---------- presses ---------- */
    function who(pid) { var p = by(M.d.players, 'pid', pid); return p ? p.name : 'השחקן'; }
    function waits(wid) { return by(M.d.waiting, 'wid', wid); }
    function chosen(x) { return grp(val('w' + x.wid + ':gid', first(x))); }
    function off(wid) { M.d.waiting = M.d.waiting.filter(function (y) { return y.wid !== wid; }); }
    function player(pid, what, more, then) { K.act('mPlayer', Object.assign({ pid: pid, do: what }, more), done(what === 'phone' ? 'p' + pid + ':' : null, then), who(pid)); }
    function shiftOf(n) { var r = M.parts.guides, g = by(r.list, 'name', n); return g && g.shift || by(r.orphans, 'dm', n); }
    function sayNo(t, f) { K.bad('m:' + f, t); }                    // under its field
    /* ---------- the "?" (SCR-26, 22/12/2026): the steps of each part, from the buttons on this screen. Text only ---------- */
    var HELP = [
      ['today', 'היום', '<ol><li>למעלה השבוע: כל קבוצה, השעה שלה ואם המפגש דווח. בטלפון רואים יום אחד ולוחצים על אות כדי לעבור יום.</li>' +
        '<li>"מחכה לטיפול" אוסף את מה שמחכה למישהו: דיווח חסר, הערה של מנחה על שחקן, מפגש ראשון היום, למי לחזור היום, ניסיון שצריך להחליט עליו, שעון שנשאר פתוח, גיג דחוף ומי שמחכה לשיבוץ.</li>' +
        '<li>ליד דיווח חסר: "לתזכר" פותח וואטסאפ למנחה עם הודעה מוכנה ו"לדווח" פותח את הקבוצה לדיווח.</li>' +
        '<li>לחיצה על שם פותחת אותו במקום שלו: קבוצה, ממתין או שחקן בניסיון.</li>' +
        '<li>"מקום בקבוצות": כמה מקומות פנויים יש בכל קבוצה. "כמעט ריקות" הן קבוצות שחצי מהמקומות בהן או יותר פנויים.</li></ol>'],
      ['groups', 'קבוצות', '<ol><li>הקבוצות לפי יום ושעה. "סינון" מצמצם ל"יש מקום", "כמעט ריקות" או "חסר דיווח".</li>' +
        '<li>לוחצים על קבוצה: רואים את הנוכחות של החודש, ילד ילד ואת כמות המקומות.</li>' +
        '<li>"לדווח או לתקן נוכחות" פותח את מסך הדיווח של המנחים. ההסבר שלו נמצא בחלק "דיווח מפגש".</li>' +
        '<li>"לתזכר את המנחה" פותח וואטסאפ. "הוואטסאפ של הקבוצה" פותח את הקבוצה בוואטסאפ.</li>' +
        '<li>"שעה, מקום ומנחה": משנים שעה ומקום ולוחצים "לשמור שעה ומקום". מנחה אחר: בוחרים ברשימה, לוחצים "להעביר ל..." ושוב לאישור.</li></ol>' +
        '<p class="gd-dim">יום, קהל, מחיר ומספר המפגשים משנים בגיליון.</p>'],
      ['place', 'שיבוץ', '<ol><li>"ממתינים": מי שנרשם באתר ומחכה לקבוצה. לוחצים על שם.</li>' +
        '<li>בכרטיס רואים מה המשפחה ביקשה. "לאן לשבץ" מציג קודם את הקבוצות שמתאימות לגיל ולימים ויש בהן מקום.</li>' +
        '<li>בוחרים קבוצה ולוחצים "לשבץ למפגש ניסיון". "רק להמליץ" שומר את הקבוצה ליד השם בלי לשבץ.</li>' +
        '<li>אחרי שיבוץ מופיע כרטיס עם שתי הודעות מוכנות: "הודעה למשפחה" ו"עדכון למנחה". הכרטיס נשאר עד ששתיהן נפתחו בוואטסאפ או עד שסוגרים אותו.</li>' +
        '<li>"לשאול בוואטסאפ אם עדיין רלוונטי" נרשם ביומן השיחות. אחרי שיחה בוחרים תחת "לרשום שיחה" מה היה ולוחצים "לרשום". "דיברנו, לחזור ביום" צריך תאריך.</li>' +
        '<li>"הערת צוות" נשארת ליד השם בתור. "לא רלוונטי, להוריד מהתור" ולחיצה נוספת מוציאים מהתור.</li>' +
        '<li>"בניסיון": "להפוך לפעיל" ולחיצה נוספת מכניסים לחיוב. "לא ממשיכים" מוציא מהקבוצה.</li>' +
        '<li>"שחקן חדש": מי שהגיע לדלת או התקשר. שם, גיל או קהל, טלפון וקבוצה ואז "לשבץ".</li></ol>'],
      ['players', 'שחקנים', '<ol><li>מקלידים שם של שחקן, של הורה או כמה ספרות מהטלפון. הרשימה מתקצרת תוך כדי הקלדה.</li>' +
        '<li>הכפתורים שמעל הרשימה מסננים: פעילים, בניסיון, בהקפאה.</li>' +
        '<li>בכרטיס: הקבוצות, המפגשים החודש והטלפונים, עם כפתור וואטסאפ.</li>' +
        '<li>"להקפיא", "להחזיר לפעיל" ו"עזיבה" מבקשים לחיצה נוספת לאישור.</li>' +
        '<li>"עדכון טלפון": בוחרים של מי, מקלידים מספר חדש ולוחצים "לשמור טלפון".</li></ol>' +
        '<p class="gd-dim">חיוב ותשלומים נמצאים באפליקציית השיבוץ.</p>'],
      ['guides', 'מנחים', '<ol><li>כל מנחה: הקבוצות שלו והשעות החודש.</li>' +
        '<li>"שעון פתוח": מנחה ששכח לצאת. מקלידים כמה שעות היו ולוחצים "לסגור ולרשום", או "למחוק בלי שעות" ושוב לאישור.</li>' +
        '<li>"עדכון פרטים": טלפון, מייל וכישורים.</li></ol>' +
        '<p class="gd-dim">מנחה חדש מוסיפים באפליקציית השיבוץ, כי צריך לקבוע לו תעריף.</p>'],
      ['gigs', 'גיגים', '<ol><li>"+ גיג חדש": סוג, שם, תאריך, שעות, כמה מנחים, מקום ומה צריך לדעת. כישורים שמסמנים כאן נדרשים מכל מי שנרשם.</li>' +
        '<li>"לפרסם למנחים" מציג את הגיג אצל כל המנחים.</li>' +
        '<li>בגיג קיים: "לערוך את הגיג", "לבטל את הגיג", שמוריד אותו גם מהיומן, או "להוריד" מנחה ושוב לאישור.</li>' +
        '<li>"גם גיגים שעברו או בוטלו" מראה את כל הגיגים.</li></ol>' +
        '<p class="gd-dim">בונוס למנחה קובעים באפליקציית השיבוץ.</p>'],
      ['links', 'קישורים', '<ol><li>הקבצים והדפים שכל המנחים רואים. "להציג" מסנן לפי קטגוריה.</li>' +
        '<li>קישור חדש: כותרת, כתובת, הערה וקטגוריה ואז "להוסיף".</li>' +
        '<li>ב"מנחים, גיגים" יש גם את "גיליון החוגים ↗" ואת "אפליקציית השיבוץ ↗" לגבייה, לתשלומים, למחירים, לקבוצה חדשה ולמנחה חדש.</li></ol>']
    ];
    function helpList() {
      var out = HELP.slice(), g = K.helpPart && K.helpPart('group'), q = K.helpPart && K.helpPart('queue');
      if (g) out.splice(2, 0, g);
      if (q) out.push(q);
      if (M.d && !M.d.act) out.unshift(['view', 'צפייה בלבד', '<p>הכניסה שלך רואה את כל המסך ולא משנה כלום. אין כאן כפתורים שכותבים.</p>']);
      return out;
    }
    var DO = {
      mHelp: function (id) { K.help(helpList(), id, 'groups-tab'); },
      mReload: function () { load(); },
      mMine: function () { K.leave(M.trail.length); M.trail = []; moved(); M.page = ''; K.state().mode = 'dm'; root.FreakGuides.open(); },
      mNoted: function (i) { M.notes.splice(+i, 1); K.draw(); },
      mCard: function (i) { M.cards.splice(+i, 1); K.draw(); },
      mSent: function (id) { var p = id.split('|'), r = p[0] === 'done' ? M.done : M[p[0]][+p[1]]; if (r) { r[p[2]] = 1; setTimeout(K.draw, 300); } },   // the link does its own part first
      mTab: function (id) { K.leave(M.trail.length); M.trail = []; go(id); },
      mDay: function (id) { M.day = +id; K.draw(); },
      mFilter: function (id) { M.filter = id; K.draw(); },
      mPst: function (id) { M.pst = id; K.draw(); },
      mSeg: function (id) { moved(); M.seg = id; K.say(); K.draw(); },
      mFold: function (id) { M.fold[id] = !M.fold[id]; K.draw(); },
      mOpen: function (id) {
        var i = id.indexOf('|'), tab = id.slice(0, i), key = id.slice(i + 1), t;
        if (K.state().gid) K.leave(0);
        if (tab === 'trial') { M.seg = 'trial'; go('place'); t = K.el().querySelector('#gm-t-' + key); if (t) t.scrollIntoView({ block: 'center' }); return; }
        if (tab === 'place') M.seg = 'wait';
        if (tab === 'groups' && M.tab !== 'groups') M.filter = 'all';
        if (tab === 'players' && M.tab !== 'players') { M.pst = ''; delete M.f.q; }
        go(tab, key);
      },
      mBack: function () { if (root.history.state && root.history.state.freakGuides) root.history.back(); else pop(); },
      mPart: function () { part(M.tab); K.draw(); },
      mReport: function (gid) { if (M.tab !== 'groups' || (!wide() && !M.page)) DO.mOpen('groups|' + gid); else M.open.groups = gid;
        K.openGroup(gid).then(function () {                           // what is missing is an earlier session: the month's table is opened, and it is said
          var s = K.state(), g = grp(gid), old = g && s.gid === gid && s.g && s.g.grid && !s.g.late ? g.miss.filter(function (m) { return m.w !== s.g.week; }) : [];
          if (!old.length || !may()) return;
          s.grid = true; K.say(false, 'חסר דיווח של ' + old.map(function (m) { return bare(m.date); }).join(', ') + '. משלימים אותו בטבלה שלמטה.'); K.draw();
        });
      },
      /* one session's own report: from the list of contradictions, or a manager who is also a guide from their own alert */
      mFix: function (id) { report(id); },
      mApplyDone: function (id) { var x = by(M.d.applies, 'id', id); if (x) K.act('mApplyDone', { id: id }, done(), x.name); },
      mNoteDone: function (id) { var x = by(M.d.notes, 'id', id); if (x) K.act('mNoteDone', { id: id }, done(), x.name); },
      mGuestDone: function (id) { var x = by(M.d.guests, 'id', id); if (x) K.act('mGuestDone', { id: id, v: x.v }, done(), x.name); },
      mMissing: function () { go('groups'); M.filter = 'miss'; K.draw(); },
      /* who waits */
      mOut: function (id) { var i = id.indexOf('|'), k = 'w' + id.slice(0, i) + ':out', o = id.slice(i + 1); M.f[k] = M.f[k] === o ? '' : o; K.draw(); },
      mHist: function (wid) { K.call('mHistory', { wid: wid }).then(function (r) { if (r.code === 'GONE') return; if (r.ok) M.hist[wid] = r.rows; else K.say(false, K.words(r)); K.draw(); }); },
      mPlace: function (wid) { var x = waits(wid), g = chosen(x); if (g) K.act('mPlace', { wid: wid, gid: g.gid }, done('w' + wid + ':', function (r, here) { off(wid); placed(r, here); }), 'השיבוץ של ' + x.name); },
      mPlaceNew: function () {
        var v = function (n) { return str(val('new:' + n, '')).trim(); };
        if (!v('fn')) return sayNo('חסר שם פרטי.', 'new:fn');
        if (!v('gid')) return sayNo('לבחור קבוצה.', 'new:gid');
        K.act('mPlaceNew', { fn: v('fn'), ln: v('ln'), age: v('age'), tier: v('tier'), phone: v('phone'), mail: v('mail'), gid: v('gid'), trial: val('new:trial', true) }, done('new:', placed), 'השיבוץ של ' + v('fn'));
      },
      mNext: function () { M.done = null; M.open.place = ''; K.say(); if (M.seg !== 'new' && !wide() && M.trail.length) shut(); else K.draw(); K.scrollUp(); },
      mRec: function (wid) { var x = waits(wid), g = chosen(x); if (g) K.act('mRec', { wid: wid, gid: g.gid }, done(), 'ההמלצה'); },
      mUnrec: function (wid) { K.act('mRec', { wid: wid, gid: '' }, done('w' + wid + ':gid'), 'ההמלצה'); },
      mNote: function (wid) { var x = waits(wid); K.act('mNote', { wid: wid, note: val('w' + wid + ':note', x.note), v: x.v }, done('w' + wid + ':note'), 'ההערה'); },
      mArchive: function (wid) { K.act('mArchive', { wid: wid }, done('w' + wid + ':', function (r, here) { off(wid); if (here) { M.open.place = ''; shut(); } }), waits(wid).name); },
      mCall: function (wid) {
        var k = 'w' + wid + ':', o = val(k + 'out', ''), back = o === BACK;
        if (back && !val(k + 'date', '')) return sayNo('לבחור תאריך לחזרה.', k + 'date');
        K.act('mCall', { wid: wid, outcome: o, date: back ? val(k + 'date', '') : '', time: back ? val(k + 'time', '') : '', note: val(k + 'cnote', '') }, done([k + 'out', k + 'date', k + 'time', k + 'cnote'], function () { delete M.hist[wid]; }), 'השיחה');
      },
      mAsked: function (wid) {           // after the link itself did its part: the drawing would take it away
        setTimeout(function ask() { if (K.state().busy) { setTimeout(ask, 500); return; } K.act('mCall', { wid: wid, outcome: OUTCOMES[0], date: '', time: '', note: 'וואטסאפ: עדיין רלוונטי?' }, done('', function () { delete M.hist[wid]; K.say(true, 'נרשם ביומן השיחות שנשלחה הודעה.'); }), 'הרישום ביומן השיחות'); }, 300);
      },
      /* trials and players */
      mTrial: function (pid) { K.act('mTrial', { pid: pid }, done(null, function (r) { if (r.warn) K.say(false, r.text); }), who(pid)); },
      mGone: function (pid) { player(pid, 'gone', null, function (r, here) { if (here && M.tab === 'players') { M.open.players = ''; shut(); } if (r.dmPhone) { M.notes.push(r); K.say(); } }); },
      mFreeze: function (pid) { player(pid, 'freeze'); },
      mActive: function (pid) { player(pid, 'activate'); },
      mPhone: function (pid) { var p = by(M.d.players, 'pid', pid), k = 'p' + pid + ':'; player(pid, 'phone', { field: val(k + 'field', p.tier === 'מבוגרים' ? 'player' : 'payer'), value: val(k + 'phone', ''), v: p.v }); },
      /* groups, guides, gigs */
      mGroupEdit: function (gid) { var g = grp(gid), k = 'g' + gid + ':'; K.act('mGroupEdit', { gid: gid, hour: val(k + 'hour', g.hour), loc: val(k + 'loc', g.loc), v: g.v }, done([k + 'hour', k + 'loc']), 'השעה והמקום'); },
      mGroupMove: function (gid) { var g = grp(gid), k = 'g' + gid + ':'; K.act('mGroupMove', { gid: gid, dm: val(k + 'dm', ''), from: g.dm }, done([k + 'dm']), 'החלפת המנחה'); },
      mGuideEdit: function (n) { var r = M.parts.guides, g = by(r.list, 'name', n), k = 'd' + n + ':'; K.act('mGuideEdit', { dm: n, phone: val(k + 'phone', g.phone), mail: val(k + 'mail', g.mail), skills: skillsOf(k, r.skills, g.skills), v: g.v }, done(k), 'הפרטים של ' + n); },
      mGuideOff: function (n) { K.act('mGuideOn', { dm: n, on: false }, done(), n); },
      mGuideBack: function (n) { K.act('mGuideOn', { dm: n, on: true }, done(), n); },
      mShiftClose: function (n) { var s = shiftOf(n), k = 's' + n + ':'; K.act('mShiftClose', { dm: n, hours: +val(k + 'h', hoursOf(s)), start: s.start }, done(k), 'השעות של ' + n); },
      mShiftDrop: function (n) { K.act('mShiftDrop', { dm: n, start: shiftOf(n).start }, done(), 'המשמרת של ' + n); },
      mGigSave: function (id) {
        var r = M.parts.gigs, g = id ? by(r.list, 'id', id) : null, k = 'gig' + (id || 'new') + ':', x = g || blank(r), o = { id: id, v: g ? g.v : '' };
        ['type', 'name', 'date', 'from', 'to', 'slots', 'req', 'note', 'loc', 'urgent'].forEach(function (f) { o[f] = val(k + f, x[f]); });
        o.slots = +o.slots; o.reqSk = skillsOf(k, r.skills, x.reqSk);
        K.act('mGigSave', o, done(k, function (r, here) { if (!here) return; if (id) delete M.fold['gig' + id]; else { M.open.gigs = ''; shut(); } }), 'הגיג');
      },
      mGigCancel: function (id) { K.act('mGigCancel', { id: id }, done(), 'ביטול הגיג'); },
      mGigIn: function (id) {
        var key = 'gigIn:' + id, name = M.f[key], warning = key + ':warning';
        if (!name || M.parts.gigs.guides.indexOf(name) < 0) return sayNo('בחרו מנחה מהרשימה.', key);
        var finish = done([key, warning]);
        K.act('mGigIn', { id: id, dm: name, overlapWarnings: true, allowMissingSkills: !!M.f[warning] }, function (r) {
          if (M.f[key] === name && !r.ok) {
            if (r.code === 'MISSING_SKILLS' || r.code === 'GIG_OVERLAP') M.f[warning] = r.text;
            else delete M.f[warning];
          }
          finish(r);
        }, name);
      },
      mGigOut: function (id) { var i = id.indexOf('|'); K.act('mGigOut', { id: id.slice(0, i), dm: id.slice(i + 1) }, done(), id.slice(i + 1)); }
    };

    /** The report of one session, "G30.2", on the guides' own screen inside the group's place here. */
    function report(id) {
      var i = id.lastIndexOf('.'), gid = id.slice(0, i);
      if (M.tab !== 'groups' || (!wide() && !M.page)) DO.mOpen('groups|' + gid); else M.open.groups = gid;
      K.openGroup(gid, false, +id.slice(i + 1));
    }

    WIDE.addEventListener('change', function () { if (M.d && K.el()) K.draw(); });
    return {
      html: html, load: load, pop: pop, DO: DO, may: may, report: report, helpList: helpList,
      guides: function () { return M.d ? M.d.guides : []; },
      input: function (f, x) {
        var k = f.slice(2);
        if (k.indexOf('gigIn:') === 0) delete M.f[k + ':warning'];
        M.f[k] = x.type === 'checkbox' ? x.checked : x.value;
        if (k === 'q' || x.type === 'radio' || x.tagName === 'SELECT') K.draw();   // a choice that changes what the screen shows
      },
      /** Arrows: sideways between the tabs, up and down a list on a wide screen. */
      key: function (e) {
        var d = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: 1, ArrowRight: -1 }[e.key], b = d && e.target.closest ? e.target.closest('[role="tab"], .gm-list .gm-row') : null;
        if (!b) return;
        var tab = b.getAttribute('role') === 'tab', all = Array.prototype.filter.call(K.el().querySelectorAll(tab ? '[role="tab"]' : '.gm-list .gm-row'), function (x) { return x.offsetParent; }), n = all[all.indexOf(b) + d];
        if (tab !== (e.key === 'ArrowLeft' || e.key === 'ArrowRight') || !n) return;
        e.preventDefault(); n.focus(); if (!tab) n.click();
      },
      /** Something of this person's is kept from the last time: it is shown before the server is asked. */
      kept: function () { if (!M.d) oldView(); return !!M.d; },
      started: function () { return M.started; },
      start: function (guide) { M.guide = guide; M.started = true; M.err = ''; if (!M.d) oldView(); load(true); },
      failed: function (t) { M.err = t; K.draw(); },
      /** Straight to one of the tabs (an alert of the app that leads here). */
      tab: function (id) { M.trail = []; M.page = ''; M.more = false; M.tab = id; if (K.el()) K.draw(); },
      /** Back after a while: names that lay in the memory of a sleeping phone go first, then everything is read again. */
      wake: function () {
        if (!M.d || !M.at) return;
        if (Date.now() - M.at > NAMES_MS) { M.d = null; M.parts = {}; M.hist = {}; oldView(); }
        if (Date.now() - M.at > OLD_MS) load(true);
      },
      reset: function (was) { M = fresh(); if (was) try { root.localStorage.removeItem(KEEP); } catch (e) {} }
    };
  });
})(window);
