/*
 * FREAK סידור עבודה: the "?" of every tab (SCR-26, 22/12/2026).
 * One overlay with each function as short numbered steps, and links to the quick start and the full guide. The "?" in the
 * header opens it at the tab that is open now; a small "?" beside a tab's title or in a fold's summary opens its own part.
 * It reads no data and calls no server: app.js, tasks.js and guides.js run exactly as before. A part is written from the
 * names on the screen. Screens in this file: in, mine, tasks, week, swaps, skills, constraints.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PARTS = [
    {"id": "in", "title": "כניסה לסידור", "a": "in", "steps": [["מי שמחובר ל־FREAK צוות בטלפון הזה נכנס לסידור לבד, בלי קישור אישי."], ["אחרי יציאה מהסידור לחצו ", {"b": "כניסה דרך FREAK צוות"}, ". על הכפתור כתוב השם של מי שייכנס."], ["בלי FREAK צוות הדביקו בשדה את הקישור האישי שקיבלתם מהמנהל ולחצו ", {"b": "כניסה"}, "."], ["אם כתוב ", {"b": "הקישור הזה אינו תקף"}, ", בקשו מהמנהל קישור חדש והדביקו אותו כאן."], ["אם כתוב ", {"b": "אין לך שורה פעילה בסידור"}, ", המנהל צריך להוסיף אתכם לרשימת העובדים."], ["אם כתוב ", {"b": "לא הצלחנו להיכנס כרגע"}, ", נסו שוב בעוד דקה או הדביקו את הקישור האישי."]]},
    {"id": "clock", "title": "שעון נוכחות", "a": "clock", "steps": [["בכרטיס השעון, תחת ", {"b": "היום אצלך"}, ", לחצו ", {"b": "▶ כניסה"}, " ליד מה שאתם משובצים אליו היום."], ["לעבודה שלא בסידור לחצו ", {"b": "▶ משהו אחר…"}, " ובחרו מהרשימה."], ["בסוף לחצו ", {"b": "⏹ יציאה"}, ". במעבר לעבודה אחרת באמצע המשמרת לחצו ", {"b": "🔁 עברתי ל…"}, "."], ["בלי קליטה הלחיצה נשמרת בטלפון עם ", {"b": "⏳ ממתין לרשת"}, " ונשלחת לבד. אל תלחצו שוב."], ["כששכחתם לצאת מופיע כרטיס אדום ", {"b": "לא נרשמה יציאה"}, ". כתבו בו מתי יצאתם וסיבה ולחצו ", {"b": "שלח לאישור"}, "."], [{"b": "🧾 השעות שלי"}, " מראה את השעות של החודש. ", {"b": "✏️ תיקון"}, " ו", {"b": "＋ שכחתי לסמן משמרת"}, " הולכים למנהל לאישור, תמיד עם סיבה."], ["השכר עדיין לפי כספית. המשיכו להחתים גם בכספית."]]},
    {"id": "mine", "title": "המשמרות שלי", "a": "mine", "steps": [["כאן המשמרות שלכם בשבוע שפורסם: יום, משמרת ומה שכתוב בתא."], ["ליד משמרת שאפשר להחליף יש ", {"b": "בקש החלפה למשמרת זו 🔄"}, ". עד שמנהל מאשר, המשמרת נשארת שלכם."], ["ליד משמרת שחסר לכם בה כישור יש ", {"b": "בקש הכשרה"}, ". המשמרת לא מוסתרת מכם."], ["הקארמה שלכם מופיעה ליד הכותרת."], ["במסך רחב של מחשב הימים מופיעים בשלוש עמודות."]]},
    {"id": "tasks", "title": "משימות", "a": "tasks", "steps": [["ברשימת הפתיחה לחצו בכל כרטיס ", {"b": "✓ בוצע"}, " או ", {"b": "✗ לא בוצע"}, " ובחרו למה. הלחיצה האחרונה קובעת."], ["בסגירה סמנו את רשימת הסגירה ומלאו את סיכום המשמרת. לחצו ", {"b": "💾 שמור סיכום"}, " ואז ", {"b": "📤 לשלוח לקבוצה"}, ". האפליקציה לא שולחת כלום בעצמה."], [{"b": "＋ משימה חדשה"}, " שולח משימה לאדם או למשמרת הבאה. מי שקיבל לוחץ ", {"b": "✓ בוצע"}, " או ", {"b": "לא צריך"}, "."], ["הכרטיסים של ", {"b": "🧭 לנסות במערכת"}, " בראש הלשונית הם תרגול קצר. בסוף לחצו ", {"b": "✓ עשיתי"}, "."], ["בלי קליטה הלחיצה נשמרת בטלפון ונשלחת כשהקליטה חוזרת."]]},
    {"id": "week", "title": "הלוח השבועי", "a": "week", "steps": [[{"b": "📋 לפי ימים"}, " מראה כל יום בכרטיס, והשורות שלכם מסומנות."], [{"b": "🗓 טבלה, כמו בוואטסאפ"}, " מראה את כל השבוע בטבלה אחת. השם שלכם ממוסגר."], ["שבוע חדש מופיע אחרי שהמנהל מפרסם אותו. עד אז רואים את השבוע שפורסם קודם."], ["במחשב הלוח תופס את כל הרוחב: שלוש עמודות של ימים, או טבלה אחת רחבה."], ["את התצוגה קובעים גם ב", {"b": "⚙️ הגדרות"}, ". היא נשמרת בטלפון הזה."]]},
    {"id": "swaps", "title": "החלפות", "a": "swap", "steps": [["כאן כל בקשות ההחלפה הפתוחות של הצוות."], ["כדי לקחת משמרת לחצו ", {"b": "אני אקח את המשמרת"}, " ואשרו ב", {"b": "אני לוקח"}, ". לא צריך משמרת להחליף בתמורה."], ["מנהל מאשר או דוחה. עד האישור המשמרת אצל מי שביקש. אחרי האישור השם בסידור מתחלף ומי שלקח מקבל קארמה."], ["גם כשחסר לכם כישור למשמרת אפשר לקחת. המנהל יראה את זה באישור."]]},
    {"id": "skills", "title": "כישורים", "a": "skills", "steps": [["כאן הכישורים שלכם והרמה בכל אחד."], ["לחצו ", {"b": "בקש הכשרה 🎓"}, " ליד כישור שתרצו ללמוד. הבקשה מגיעה למנהל."], ["כישור שחסר לכם לא מסתיר משמרת. הוא רק מונע שיבוץ אוטומטי אליה."]]},
    {"id": "avail", "title": "אילוצים לשבוע הבא", "a": "avail", "steps": [["בחרו ב", {"b": "🎯 יעד משמרות מבוקש לשבוע הקרוב"}, " כמה משמרות אתם רוצים."], ["הקישו על הכפתור ליד כל משמרת עד שמופיע המצב הנכון. משמרת שלא נגעתם בה נשארת \"טרם נבחר\"."], [{"b": "⚙️ שיטת סימון"}, " מחליף לטבלה עם עיגול לכל מצב."], ["הגבלת שעות או בקשה מיוחדת כתבו בשדה ההערות."], ["לחצו ", {"b": "שלח אילוצים למערכת (10 עמודות)"}, ". הגשה חדשה מחליפה את הקודמת במשמרות שהיא מכסה."]]},
    {"id": "fixed", "title": "אילוצים קבועים", "a": "avail", "steps": [["מה שחוזר כל שבוע, כמו לימודים או יום קבוע, מסמנים פעם אחת בתחתית הלשונית."], ["לחצו ", {"b": "שמור אילוצים קבועים"}, ". בכל שבוע הם ממלאים מראש את הטופס, ואפשר לשנות לשבוע אחד."]]}
  ];
  // [selector, part, kind]: h = inside a heading, sum = inside a fold's summary, fold = before a fold's content, top = a row at the top of a box
  var PLACES = [
    ["#loginScreen .login-card h2", "in", "h"],
    ["#tabMyShifts h3", "mine", "h"],
    ["#clockDetHours > summary", "clock", "sum"],
    ["#tabTasks", "tasks", "top"],
    ["#tabWeek h3", "week", "h"],
    ["#tabSwaps h3", "swaps", "h"],
    ["#tabSkills h3", "skills", "h"],
    ["#tabConstraints h3", "avail", "h"],
    ["#fixedBox h3", "fixed", "h"]
  ];
  // the tab that is open now → its part
  var TAB_PART = { tabMyShifts: 'mine', tabTasks: 'tasks', tabWeek: 'week', tabSwaps: 'swaps', tabSkills: 'skills', tabConstraints: 'avail', tabManager: 'mgr' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function has(id) { for (var i = 0; i < PARTS.length; i++) if (PARTS[i].id === id) return PARTS[i]; return null; }

  var box = null, opener = null;
  function build() {
    box = el('div', 'hq-ov');
    box.id = 'hqOverlay';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'hqTitle');
    var head = el('div', 'hq-head');
    var h = el('h2', null, 'עזרה: הסידור');
    h.id = 'hqTitle';
    var close = el('button', 'btn btn-secondary btn-sm hq-close', 'סגור');
    close.type = 'button';
    close.id = 'hqClose';
    close.addEventListener('click', hide);
    head.appendChild(h);
    head.appendChild(close);
    box.appendChild(head);
    var body = el('div', 'hq-body');
    PARTS.forEach(function (p) {
      var sec = el('section', 'hq-part');
      sec.id = 'hq_' + p.id;
      sec.appendChild(el('h3', null, p.title));
      var ol = el('ol');
      p.steps.forEach(function (s) {
        var li = el('li');
        s.forEach(function (x) { li.appendChild(typeof x === 'string' ? document.createTextNode(x) : el('b', null, x.b)); });
        ol.appendChild(li);
      });
      sec.appendChild(ol);
      var more = el('a', 'hq-more', 'במדריך המלא');
      more.href = './guide.html#' + p.a;
      sec.appendChild(more);
      body.appendChild(sec);
    });
    var foot = el('p', 'hq-foot');
    var q = el('a', null, '📖 התחלה מהירה');
    q.href = './quickstart.html';
    var g = el('a', null, 'המדריך המלא');
    g.href = './guide.html';
    foot.appendChild(q);
    foot.appendChild(document.createTextNode(' · '));
    foot.appendChild(g);
    body.appendChild(foot);
    box.appendChild(body);
    document.body.appendChild(box);
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
  }
  /** The part of what is on the screen now: the login card, or the open tab. */
  function partNow() {
    var login = $('loginScreen');
    if (login && login.style.display !== 'none') return 'in';
    var tabs = document.querySelectorAll('#mainScreen .tab-content');
    for (var i = 0; i < tabs.length; i++) if (tabs[i].style.display === 'block' && TAB_PART[tabs[i].id] && has(TAB_PART[tabs[i].id])) return TAB_PART[tabs[i].id];
    return PARTS[0].id;
  }
  function show(part, from) {
    if (!box) build();
    if (!has(part)) part = partNow();
    opener = from || null;
    box.style.display = 'block';
    document.body.classList.add('hq-open');
    var sec = $('hq_' + part);
    box.scrollTop = 0;
    if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'start' });
    $('hqClose').focus();
  }
  function hide() {
    if (!box) return;
    box.style.display = 'none';
    document.body.classList.remove('hq-open');
    if (opener && opener.focus) opener.focus();
  }
  function qBtn(part, small) {
    var p = has(part);
    var b = el('button', small ? 'hq-q' : 'hq-q hq-top', '?');
    b.type = 'button';
    b.setAttribute('aria-label', 'עזרה: ' + (p ? p.title : 'הסידור'));
    b.addEventListener('click', function (e) {
      // inside a fold's summary the press must not open or close the fold
      e.preventDefault(); e.stopPropagation();
      show(small ? part : partNow(), b);
    });
    return b;
  }

  var header = document.querySelector('body > header');
  if (header) { var top = qBtn('', false); top.id = 'hqTop'; header.appendChild(top); }
  PLACES.forEach(function (pl) {
    var host = null;
    try { host = document.querySelector(pl[0]); } catch (e) { host = null; }   // an older browser without :has() gets the header's "?" only
    if (!host || !has(pl[1])) return;
    var q = qBtn(pl[1], true);
    if (pl[2] === 'h' || pl[2] === 'sum') host.appendChild(q);
    else if (pl[2] === 'fold') { var row = el('div', 'hq-row'); row.appendChild(q); host.parentNode.insertBefore(row, host); }
    else { var row2 = el('div', 'hq-row'); row2.appendChild(q); host.insertBefore(row2, host.firstChild); }
  });
  window.openScheduleHelp = function (part) { show(part || partNow(), null); };
})();
