/*
 * FREAK סידור עבודה: the "?" of every tab (SCR-26, 22/12/2026).
 * One overlay with each function as short numbered steps, and links to the quick start and the full guide. The "?" in the
 * header opens it at the tab that is open now; a small "?" beside a tab's title or in a fold's summary opens its own part.
 * It reads no data and calls no server: app.js, tasks.js and guides.js run exactly as before. A part is written from the
 * names on the screen. Screens in this file: in, mine, tasks, week, swaps, skills, constraints, manager.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PARTS = [
    {"id": "in", "title": "כניסה לסידור", "a": "in", "steps": [["מי שמחובר ל־FREAK צוות בטלפון הזה נכנס לסידור לבד, בלי קישור אישי."], ["אחרי יציאה מהסידור לחצו ", {"b": "כניסה דרך FREAK צוות"}, ". על הכפתור כתוב השם של מי שייכנס."], ["בטלפון משותף לחצו אחרי היציאה גם על ", {"b": "יציאה מ-FREAK צוות בטלפון הזה"}, "."], ["בלי FREAK צוות הדביקו בשדה את הקישור האישי שקיבלתם מהמנהל ולחצו ", {"b": "כניסה"}, "."], ["אם כתוב ", {"b": "הקישור הזה אינו תקף"}, ", בקשו מהמנהל קישור חדש והדביקו אותו כאן."], ["אם כתוב ", {"b": "אין לך שורה פעילה בסידור"}, ", המנהל צריך להוסיף אתכם לרשימת העובדים."], ["אם כתוב ", {"b": "לא הצלחנו להיכנס כרגע"}, ", נסו שוב בעוד דקה או הדביקו את הקישור האישי."]]},
    {"id": "line", "title": "מה חסר לי", "a": "line", "steps": [["בראש המסך כתוב ", {"b": "הכול מעודכן"}, " או מה שמחכה לכם. למשל דיווח מפגש, שעת יציאה, יום בלי שעות, משמרות לאישור או משימה להיום."], ["לחיצה על שורה פותחת את המקום שבו ממלאים אותה."], [{"b": "מחכה למנהל"}, " אומר שהבקשה נשלחה ואין מה לעשות עכשיו."], ["אם כתוב ", {"b": "לא נבדק כרגע"}, " לחצו ↻ בעוד כמה דקות."]]},
    {"id": "clock", "title": "שעון נוכחות", "a": "clock", "steps": [["בכרטיס השעון, תחת ", {"b": "בסידור היום"}, ", לחצו ", {"b": "▶ כניסה"}, " ליד מה שאתם משובצים אליו היום."], ["לעבודה שלא בסידור לחצו ", {"b": "▶ משהו אחר…"}, " ובחרו מהרשימה."], ["בסוף לחצו ", {"b": "⏹ יציאה"}, ". במעבר לעבודה אחרת באמצע המשמרת לחצו ", {"b": "🔁 עברתי ל…"}, "."], ["למי שיש לשונית 🎲 חוגים: על קבוצה שלכם לא נכנסים בשעון. לחצו ", {"b": "📝 לדווח על המפגש"}, " והשעות נרשמות עם הדיווח, גם ביום שיש בו משמרת. שעה שהיא גם במשמרת וגם בקבוצה נספרת פעם אחת."], ["בלי קליטה הלחיצה נשמרת במכשיר עם ", {"b": "⏳ ממתין לרשת"}, " ונשלחת לבד. אל תלחצו שוב."], ["כששכחתם לצאת מופיע כרטיס אדום ", {"b": "לא נרשמה יציאה"}, ". כתבו בו מתי יצאתם וסיבה ולחצו ", {"b": "שלח לאישור"}, "."], [{"b": "🧾 השעות שלי"}, " מראה את השעות של החודש. הכפתור ", {"b": "השעות שלי בכל השנה"}, " מראה שורה לכל חודש. ", {"b": "✏️ תיקון"}, " ו", {"b": "לדווח על יום קודם"}, " הולכים למנהל לאישור, תמיד עם סיבה. אפשר להוסיף כמה ימים ולשלוח אותם פעם אחת."], ["מדצמבר השעות נקבעות באפליקציה. המשיכו להחתים גם בכספית. אם השעות לא זהות, מנהל מחליט."]]},
    {"id": "mine", "title": "המשמרות שלי", "a": "mine", "steps": [["כאן המשמרות שלכם בשבוע שפורסם: יום, משמרת ומה שכתוב בתא."], ["ליד משמרת שאפשר להחליף יש ", {"b": "לבקש החלפה למשמרת זו 🔄"}, ". עד שמנהל מאשר, המשמרת נשארת שלכם."], ["ליד משמרת שחסר לכם בה כישור יש ", {"b": "בקש הכשרה: … 🎓"}, " עם שם הכישור. המשמרת לא מוסתרת מכם."], ["הקארמה שלכם מופיעה ליד הכותרת."], ["במחשב השעון והמשמרות בצד אחד, השעות לאישור בצד השני."]]},
    {"id": "tasks", "title": "משימות", "a": "tasks", "steps": [["ברשימת הפתיחה לחצו בכל כרטיס ", {"b": "✓ בוצע"}, " או ", {"b": "✗ לא בוצע"}, " ובחרו למה. הלחיצה האחרונה קובעת."], ["עד 11:00 מסמנים את רשימת הפתיחה ועד סוף משמרת הסגירה את רשימת הסגירה. מי שמשובץ ולא סיים מקבל התראה."], ["משהו לא עובד? לחצו ", {"b": "דיווח תקלה"}, " למעלה בכל מסך. שם המסך נרשם לבד ואפשר לצרף תמונה. במסך הדיווח רואים אם הוא התקבל ואם טופל."], ["כדאי שהחנות תמכור משהו שאין בה? לחצו ", {"b": "דיווח תקלה"}, " ואז ", {"b": "הצעה למוצר חדש"}, ". כותבים את שם המוצר בלי פרטים של לקוחות. התשובה של המנהל מופיעה באותו מסך."], ["בסגירה סמנו את רשימת הסגירה ומלאו את סיכום המשמרת. לחצו ", {"b": "💾 שמור סיכום"}, " ואז ", {"b": "📤 לשלוח לקבוצה"}, ". האפליקציה לא שולחת כלום בעצמה."], [{"b": "＋ משימה חדשה"}, " שולח משימה לאדם או למשמרת הבאה. מי שקיבל לוחץ ", {"b": "✓ בוצע"}, " או ", {"b": "לא צריך"}, "."], ["צריך תמונה במשימה? לפני השליחה בחרו ", {"b": "תמונה אחת"}, " או ", {"b": "כמה תמונות"}, " וכתבו מה יש בכל אחת. מי שקיבל לוחץ ", {"b": "לצלם"}, ", יכול לכתוב תשובה ואז ", {"b": "להגיש את המשימה"}, "."], ["הכרטיסים של ", {"b": "🧭 לנסות במערכת"}, " בראש הלשונית הם תרגול קצר. בסוף לחצו ", {"b": "✓ עשיתי"}, "."], ["בלי קליטה הלחיצה נשמרת במכשיר ונשלחת כשהקליטה חוזרת."]]},
    {"id": "alerts", "title": "התראות", "a": "alerts", "steps": [["פס אדום בראש המסך הוא התראה למשמרת של היום, למשל הזמנה מהאתר. רואים אותו בכל הלשוניות."], ["קראו ולחצו ", {"b": "ראיתי"}, ". האישור נרשם על השם שלכם פעם אחת."], [{"b": "ראיתי"}, " לא סוגר את המשימה. כשסיימתם לטפל סמנו ", {"b": "✓ בוצע"}, " בלשונית ", {"b": "📋 משימות"}, ". מה שלא טופל חוזר אחרי 6 שעות."], ["כמה התראות על אותו נושא הן פס אחד עם המספר. ", {"b": "לטפל"}, " פותח את המקום שבו מטפלים."], ["פס של רשימת פתיחה או סגירה שלא הושלמה יורד לבד אחרי שמסמנים הכול. ", {"b": "לרשימה"}, " פותח אותה."], ["אם יש גם ", {"b": "לפתוח"}, ", הוא פותח את המסך שבו מטפלים."], ["מנחים: פס של דיווח חסר יורד רק אחרי שמדווחים על המפגש. ", {"b": "לדווח"}, " פותח ישר את הדיווח."], ["בלי קליטה האישור נשמר במכשיר ונשלח כשהקליטה חוזרת."], ["מנהלים: כשעובד מציע מוצר חדש, ", {"b": "לטפל"}, " פותח את ההצעות שמחכות. עונים ", {"b": "נזמין"}, " או ", {"b": "לא עכשיו"}, ". התשובה הראשונה סוגרת את ההצעה אצל כל המנהלים."], ["מנהלים רואים מתחת להתראה כמה ראו ומי עוד לא. התראה שנסגרה יורדת אצל כולם. מה נסגר, מי סגר ומתי כתוב במסך המנהלים של ", {"b": "📋 משימות"}, ", ב", {"b": "🔔 התראות שנסגרו"}, "."], ["כדי לקבל התראה גם כשהאפליקציה סגורה פותחים את ", {"b": "התראות של היום"}, " ולוחצים ", {"b": "🔔 התראות גם כשהאפליקציה סגורה"}, "."]]},
    {"id": "week", "title": "הלוח השבועי", "a": "week", "steps": [[{"b": "📋 לפי ימים"}, " מראה כל יום בכרטיס. השורות שלכם מסומנות."], [{"b": "🗓 טבלה, כמו בוואטסאפ"}, " מראה את כל השבוע בטבלה אחת. השם שלכם ממוסגר."], ["שבוע חדש מופיע אחרי שהמנהל מפרסם אותו. עד אז רואים את השבוע שפורסם קודם."], ["במחשב רואים את כל ששת הימים זה ליד זה. היום מודגש."], ["את התצוגה קובעים גם ב", {"b": "⚙️ הגדרות"}, ". היא נשמרת בטלפון הזה."]]},
    {"id": "swaps", "title": "החלפות", "a": "swap", "steps": [["כאן כל בקשות ההחלפה הפתוחות של הצוות."], ["כדי לקחת משמרת לחצו ", {"b": "אני אקח את המשמרת"}, " ואשרו ב", {"b": "כן, לקחת"}, ". לא צריך משמרת להחליף בתמורה."], ["מנהל מאשר או דוחה. עד האישור המשמרת אצל מי שביקש. אחרי האישור השם בסידור מתחלף ומי שלקח מקבל קארמה."], ["גם כשחסר לכם כישור למשמרת אפשר לקחת. המנהל יראה את זה באישור."]]},
    {"id": "skills", "title": "כישורים", "a": "skills", "steps": [["כאן הכישורים שלכם והרמה בכל אחד."], ["לחצו ", {"b": "בקש הכשרה 🎓"}, " ליד כישור שתרצו ללמוד. הבקשה מגיעה למנהל. כשנקבע תאריך רואים אותו ליד הכישור."], ["תחת ", {"b": "📘 הנהלים שלי"}, " קוראים כל נוהל בכמה צעדים. אישור נותן מי שראה אתכם עושה אותו."], ["מנהלים עונים על בקשות תחת ", {"b": "🎓 בקשות הכשרה"}, ". קובעים תאריך, רושמים ", {"b": "✓ הוכשר"}, " או דוחים."], ["כישור שחסר לכם לא מסתיר משמרת. הוא רק מונע שיבוץ אוטומטי אליה."]]},
    {"id": "avail", "title": "אילוצים לשבוע הבא", "a": "avail", "steps": [["בחרו ב", {"b": "🎯 יעד משמרות מבוקש לשבוע הקרוב"}, " כמה משמרות אתם רוצים."], ["בכל משמרת לוחצים על עיגול אחד: רוצה, אם חייבים, לא יכול או חופש. לחיצה נוספת על אותו עיגול מבטלת."], [{"b": "⚙️ שיטת סימון"}, " פותח את ההגדרות. שם בוחרים ", {"b": "הקשה על הכפתור"}, " אם נוח לכם כפתור אחד שמחליף מצב בכל לחיצה. הבחירה נשמרת במכשיר."], ["הגבלת שעות או בקשה מיוחדת כתבו בשדה ההערות."], ["לחצו ", {"b": "לשלוח אילוצים"}, ". הגשה חדשה מחליפה את הקודמת במשמרות שהיא מכסה."]]},
    {"id": "fixed", "title": "אילוצים קבועים", "a": "avail", "steps": [["את מה שחוזר כל שבוע מסמנים פעם אחת בתחתית הלשונית. למשל לימודים או יום קבוע."], ["לחצו ", {"b": "שמור אילוצים קבועים"}, ". בכל שבוע הם ממלאים מראש את הטופס. אפשר לשנות אותם לשבוע אחד."]]},
    {"id": "mgr", "title": "ניהול", "a": "managerApp", "steps": [["במחשב חלקי המסך הם לשוניות בראש: הלוח, בנייה, זמינות ועוד. ההחלפות וההגשות מתחת ללוח. בטלפון אותם חלקים הם שורות שנפתחות."], ["הפס העליון אומר איזה שבוע בלוח ואם הוא טיוטה או פורסם. הוא אומר גם כמה הגישו ומה הצעד הבא."], ["בטבלת השבוע הקישו על משבצת ואז על שם. שום דבר לא נשלח עד שלוחצים על כפתור השמירה ומאשרים."], [{"b": "💡 הצע שבוע"}, " ממלא שמות רק במשבצות ריקות. הוא בוחר רק ממי שסימן שהוא יכול. כל שם אפשר להחליף לפני השמירה."], ["מעל הטבלה: ", {"b": "📌 הערה או אירוע"}, ", ", {"b": "➕ שורה חדשה"}, ", ", {"b": "⚙️ סוגי משמרות"}, " ו", {"b": "🛠️ תיקון בשבוע הרץ"}, "."], [{"b": "🛠️ תיקון בשבוע הרץ"}, " מחליף אדם אחד באחר במשמרת אחת של השבוע שהצוות רואה עכשיו."], [{"b": "📣 פרסם לצוות"}, " מראה את השבוע לכולם. אחריו ", {"b": "📸 תמונה לקבוצת הוואטסאפ"}, "."], ["ב", {"b": "🔄 החלפות"}, " מאשרים ב", {"b": "✓ אשר"}, " או דוחים ב", {"b": "✗ דחה"}, "."], ["השבוע שפורסם מזין את כרטיס \"היום\" במסך הניהול של FREAK צוות. משמרת מחוץ לחנות ושורה שהוספתם ביד נספרות שם כאירוע."]]},
    {"id": "mgrLine", "title": "מה חסר לצוות", "a": "team", "steps": [["שורה לכל אדם. מי שחסר לו משהו מופיע ראשון. אלה אותם דברים שכתובים לו בראש המסך שלו."], ["לחיצה על אדם פותחת את השעות שלו."], [{"b": "מחכה למנהל"}, " היא בקשה שלו שעוד לא ענו עליה. עונים עליה בלשונית הזו תחת ", {"b": "⏱ נוכחות"}, " או בלשונית ", {"b": "משימות"}, "."]]},
    {"id": "mgrSubmit", "title": "הגשות", "a": "managerApp", "steps": [["כאן כתוב כמה הגישו מתוך מי שצריך להגיש. מתחת כתוב מי חסר."], ["צריך להגיש מי שנספר בתקציב השעות. זה נקבע בגיליון, בלשונית עובדים, בעמודה \"נספר בתקציב השעות\". אם התא ריק קובע השיוך: מי שהשיוך שלו כולל \"חנות\" צריך להגיש."], ["למי שלא מגיש, למשל מנחה, כותבים \"לא\" בעמודה."], ["🔁 ליד שם: לא הגיש לשבוע הזה אבל שמר אילוצים קבועים באפליקציה. זה נחשב הגשה."], ["מי שבחופשה כל השבוע ביומן לא צריך להגיש."]]},
    {"id": "mgrBuild", "title": "בנייה", "a": "managerApp", "steps": [[{"b": "🔨 בנה את שבוע …"}, " פותח את ", {"b": "אירועי השבוע"}, ". לכל אירוע בחרו ", {"b": "👥 צריך צוות"}, " או ", {"b": "בלי צוות"}, "."], [{"b": "+ אירוע"}, " ו", {"b": "+ הערה"}, " מוסיפים מה שחסר. ", {"b": "🚫 להסתיר"}, " מוריד אירוע מהשבוע."], ["הבנייה היא טיוטה. הצוות לא רואה אותה עד ", {"b": "📣 פרסם לצוות"}, "."], [{"b": "🔄 רענן חוגים עכשיו"}, " מעדכן את שורות החוגים מהקובץ, מהיום והלאה."]]},
    {"id": "mgrCheck", "title": "בדיקת השבוע", "a": "managerApp", "steps": [["הבדיקה עוברת על שעות מול התקציב, שיבוץ על \"לא יכול\", משמרות ריקות והתנגשויות בזמן."], ["היא רק קוראת. אף תא לא משתנה."]]},
    {"id": "mgrStaff", "title": "צוות", "a": "managerApp", "steps": [["בכרטיס של כל עובד יש טופס 101, התיקייה בדרייב, החוגים והתלושים."], ["טופס 101 חדש מופיע ב", {"b": "לטיפול"}, ". ", {"b": "+ הוסף לצוות"}, " מוסיף אותו לצוות. ", {"b": "🔗 קשר"}, " מחבר אותו לעובד שכבר בצוות."], ["כתוב ליד השם שהוא מחכה לאישור? לחצו ", {"b": "לבדוק ולאשר"}, ", בחרו תפקיד ולחצו ", {"b": "לאשר"}, ". אחר כך שלחו מהכרטיס את הקישור לאפליקציה."], ["הסעיף נטען רק כשפותחים אותו ולא נשמר במכשיר."]]},
    {"id": "mgrSwaps", "title": "החלפות", "a": "managerApp", "steps": [["בקשות שמישהו כבר לקח מחכות לאישור. לחצו ", {"b": "✓ אשר"}, " או ", {"b": "✗ דחה"}, "."], ["אישור כותב את המחליף בסידור ונותן לו קארמה. בדחייה המשמרת נשארת אצל מי שביקש."], ["מתחת מופיעות הבקשות הפתוחות שעוד אין להן מחליף."]]},
    {"id": "mgrAvail", "title": "זמינות לשבוע הבא", "a": "managerApp", "steps": [["לכל יום ומשמרת כתוב מי רוצה ויכול ומי יכול אם חייבים. מי שסימן \"לא יכול\" לא מופיע כאן."], ["🔁 מסמן שם שבא מהאילוצים הקבועים. חופש או מחלה מופיעים באפור."]]},
    {"id": "mgrPapers", "title": "טפסים שנתיים", "a": "team", "steps": [["שורה לכל עובד ומה חסר לו: טופס 101, אישור משטרה והסכם עבודה. מי שמחכה לכם מופיע ראשון."], ["לחיצה על עובד פותחת את שלושת הטפסים שלו ואת מה שכתב לכם."], [{"b": "לבקש למלא"}, " מחזיר את הטופס לעובד. התזכורת מופיעה אצלו באפליקציה ולא נשלחת הודעה."], ["על טופס 101 חותמים בעט. כשהדף החתום אצלכם לוחצים ", {"b": "הטופס החתום התקבל"}, " ומצלמים אותו. עד אז הוא מופיע כחסר."], ["הגיע אישור או הסכם בדרך אחרת? לוחצים ", {"b": "האישור התקבל"}, " או ", {"b": "נחתם בדרך אחרת"}, " ואפשר להוסיף הערה איפה הוא נמצא."]]},
    {"id": "mgrClock", "title": "נוכחות", "a": "mgrClock", "steps": [["מי בעבודה עכשיו, למי חסרה יציאה ובקשות התיקון."], [{"b": "✓ אשר"}, " או ", {"b": "דחה"}, " לכל בקשת תיקון. הקשה על שם פותחת את המשמרות שלו."], ["מדצמבר השעות נקבעות באפליקציה. על הפרש מכספית מחליטים באישור השעות."]]},
    {"id": "hoursok", "title": "אישור שעות", "p": "./mymonth-guide.html", "a": "hoursok", "steps": [["הכרטיס מראה כל החודש כמה שעות עבדתם עד עכשיו לפי הקופה. הוא מתעדכן פעם ביום בבוקר."], ["בדקו את המשמרות. שעה לא נכונה? לחצו על המשמרת, בחרו את השעות הנכונות, כתבו למה ולחצו ", {"b": "לשלוח למנהל"}, "."], ["משמרת שלא מופיעה: ", {"b": "חסרה כאן משמרת"}, "."], ["משמרת שהחתמתם באפליקציה ולא רשומה בקופה מחכה למעלה. לחצו ", {"b": "נכון"}, " או ", {"b": "לא נכון"}, "."], ["עד היום האחרון של החודש לחצו ", {"b": "השעות נכונות"}, ", אחרי המשמרת האחרונה שלכם. אם נוספו שעות אחרי שאישרתם, הכרטיס מבקש לאשר שוב."], ["לא הספקתם? אפשר לאשר גם עד העשירי בחודש הבא."]]},
    {"id": "mydocs", "title": "המסמכים שלי", "p": "./mymonth-guide.html", "a": "mydocs", "steps": [["הכרטיס מראה מאיזה חודש התלוש האחרון ודוח השעות האחרון שלכם."], ["לחצו ", {"b": "לפתוח את התיקייה שלי"}, ". התיקייה נפתחת בגוגל דרייב."], ["התיקייה נפתחת רק בחשבון הגוגל שלכם. אם היא לא נפתחת, כתבו למנהל."]]},
    {"id": "mgrHours", "title": "אישור שעות לצוות", "p": "./mymonth-guide.html", "a": "mgr", "steps": [["הסדר קבוע: קודם העובד מאשר את השעות שלו ואחר כך מנהל. שעות של מנחים עוברות קודם אצל מנהל הפעילויות."], ["שורה שעוד לא הגיע תורה מראה למה היא מחכה. אין בה כפתור לאשר."], ["לאורך החודש רואים את השעות עד עכשיו ואת מה שעובדים כתבו שלא נכון."], ["מאשרים מהיום האחרון של החודש. ליד כל עובד לחצו ", {"b": "לאשר"}, " או ", {"b": "לא לאשר"}, ". ב", {"b": "לא לאשר"}, " כותבים מה צריך לתקן."], [{"b": "לאשר את כל מי שאישר בעצמו"}, " מאשר בבת אחת את כל השורות שהגיע תורן."], ["את השעות שלכם מאשר מנהל אחר."]]}
  ];
  // [selector, part, kind]: h = inside a heading, sum = inside a fold's summary, fold = before a fold's content, top = a row at the top of a box
  var PLACES = [
    ["#tabMyShifts .scr-2 h3", "mine", "h"],
    ["#clockDetHours > summary", "clock", "sum"],
    ["#tabTasks", "tasks", "top"],
    ["#tabWeek h3", "week", "h"],
    ["#tabSwaps h3", "swaps", "h"],
    ["#tabSkills h3", "skills", "h"],
    ["#tabConstraints h3", "avail", "h"],
    ["#fixedBox h3", "fixed", "h"],
    ["#tabManager h3", "mgr", "h"],
    ["details:has(> #mgrSubmit) > summary", "mgrSubmit", "sum"],
    ["#mgrDetLine > summary", "mgrLine", "sum"],
    ["#mgrDetBuild > summary", "mgrBuild", "sum"],
    ["details:has(> #mgrCheck) > summary", "mgrCheck", "sum"],
    ["#mgrDetStaff > summary", "mgrStaff", "sum"],
    ["#mgrDetClock > summary", "mgrClock", "sum"],
    ["#mgrDetHoursOk > summary", "mgrHours", "sum"],
    ["#mgrDetPapers > summary", "mgrPapers", "sum"]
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
      if (/^mgr/.test(p.id)) sec.setAttribute('data-mgr', '1');
      sec.appendChild(el('h3', null, p.title));
      var ol = el('ol');
      p.steps.forEach(function (s) {
        var li = el('li');
        s.forEach(function (x) { li.appendChild(typeof x === 'string' ? document.createTextNode(x) : el('b', null, x.b)); });
        ol.appendChild(li);
      });
      sec.appendChild(ol);
      var more = el('a', 'hq-more', 'במדריך המלא');
      more.href = (p.p || './guide.html') + '#' + p.a;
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
    var gd = document.getElementById('tabGuides');
    if (gd && gd.style.display === 'block') return 'groups';
    return PARTS[0].id;
  }
  function show(part, from) {
    // inside the groups' tab the header's "?" opens the help of the groups
    var g = document.getElementById('tabGuides'), gq = g && g.style.display === 'block' && part === 'groups' ? g.querySelector('.gd-q:not(.gd-lang)') : null;
    if (gq) { gq.click(); return; }
    if (!box) build();
    if (!has(part)) part = partNow();
    opener = from || null;
    box.style.display = 'block';
    document.body.classList.add('hq-open');
    var mgr = typeof AppState !== 'undefined' && (AppState.isManager || AppState.isViewer);   // the managers' parts are read by managers
    [].forEach.call(box.querySelectorAll('[data-mgr]'), function (x) { x.style.display = mgr ? '' : 'none'; });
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
  // The folds 🔄 החלפות and 📝 זמינות are drawn again by app.js at every load of the tab: their "?" is put back after each draw.
  var DYN = [['🔄 החלפות', 'mgrSwaps'], ['📝 זמינות', 'mgrAvail']];
  function dynQ() {
    var sums = document.querySelectorAll('#mgrContainer > details > summary');
    for (var i = 0; i < sums.length; i++) {
      if (sums[i].querySelector('.hq-q')) continue;
      for (var j = 0; j < DYN.length; j++) if (sums[i].textContent.indexOf(DYN[j][0]) === 0 && has(DYN[j][1])) { sums[i].appendChild(qBtn(DYN[j][1], true)); break; }
    }
  }
  var mc = $('mgrContainer');
  if (mc && window.MutationObserver && has('mgrSwaps')) { new MutationObserver(dynQ).observe(mc, { childList: true }); dynQ(); }
  window.openScheduleHelp = function (part) { show(part || partNow(), null); };
})();
