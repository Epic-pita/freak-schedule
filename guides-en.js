/**
 * FREAK TLV — the schedule app · English for the guides' screen (23/12/2026, APP-57)
 *
 * guides.js draws in Hebrew, as always; when the person chose English, what was drawn goes through apply() and only the words on the screen change.
 * Values are never touched: what is sent and what is kept on the phone stay the Hebrew the sheets know ("התקיים"), so a report from an English
 * screen is the same report. A text that is not known here stays as it is: names, notes, titles and what was typed by hand.
 *
 *   tr(text)      one text                      apply(element)   everything inside an element: texts, labels, hints
 *   help          the "?" in English, the same parts as HELP in guides.js
 */
(function (root) {
  'use strict';
  var HEB = /[א-ת]/;
  var DAY = { 'א': 'Sunday', 'ב': 'Monday', 'ג': 'Tuesday', 'ד': 'Wednesday', 'ה': 'Thursday', 'ו': 'Friday', 'ש': 'Saturday' };
  var D = {
    // the screen
    'טוען…': 'Loading…', 'טוען את הקבוצות…': 'Loading the groups…', 'טוען את הקבוצה…': 'Loading the group…', 'לנסות שוב': 'Try again', 'לסגור': 'Close', 'סגור': 'Close', 'בטוח? עוד לחיצה': 'Sure? Tap again',
    'קבוצות': 'Groups', 'שעות': 'Hours', 'גיגים': 'Gigs', 'קישורים': 'Links', 'עזרה': 'Help', 'חלקים': 'Parts', 'דיווח מפגש': 'Report a session', 'בלי קליטה': 'No signal', 'הדיווח': 'the report',
    'חוגים': 'Groups', '→ לכל החוגים': '← To all the groups', 'התחלה מהירה': 'Quick start (Hebrew)', 'המדריך המלא': 'Full guide (Hebrew)', 'עדכונים': 'Updates', 'מנחים': 'Guides', 'מנחים:': 'Guides:',
    'היום': 'Today', 'שאר הקבוצות שלי': 'My other groups', 'הקבוצות שלי': 'My groups', 'כל שאר הקבוצות': 'All other groups', 'כל הקבוצות': 'All groups', 'אין קבוצות רשומות על שמך.': 'No groups are listed under your name.',
    'החלפה': 'Cover', 'מחפשים מחליף': 'Cover needed', 'לבקש מחליף': 'I need a cover', 'לבטל בקשה למחליף': 'Cancel cover request', 'לבטל? הבקשה תרד': 'Cancel? The request will be removed', 'בקשה למחליף': 'Cover request', 'ביטול בקשה למחליף': 'Cancel cover request', 'המפגש של': 'The session of', 'לפי מה שרשום': 'As it is written', 'לבטל את ההחלפה': 'Cancel the cover', 'באיזה מפגש ההחלפה?': 'Which session are you covering?', 'המפגש הזה כבר דווח או רחוק מדי. שום דבר לא נרשם.': 'This session was already reported, or it is too far away. Nothing was written.', 'המפגש האחרון כבר דווח, ואין עוד מפגש בשבוע הקרוב. שום דבר לא נרשם.': 'The last session was already reported and there is no other this week. Nothing was written.', 'לבטל? המפגש חוזר למנחה הקבוע': 'Cancel? The session goes back to the regular guide', 'אין לך החלפה פתוחה בקבוצה הזאת': 'You have no open cover in this group', 'המפגש כבר דווח, לכן ההחלפה נשארת. לתיקון פונים למנהל החוגים.': 'The session was already reported, so the cover stays. To correct it, contact the groups manager.', 'רק המנחה הקבוע של הקבוצה יכול לבקש מחליף.': 'Only the group\'s regular guide can ask for a cover.', 'רק המנחה הקבוע של הקבוצה יכול לבטל את הבקשה.': 'Only the group\'s regular guide can cancel the request.', 'לקבוצה אין יום מפגש מוגדר.': 'This group has no regular meeting day.', 'הקבוצה מוקפאת.': 'This group is on hold.', 'אין מפגש קרוב לקבוצה הזאת.': 'There is no upcoming session for this group.', 'המפגש הזה כבר עבר.': 'This session has already passed.', 'אין לקבוצה מפגש בתאריך הזה.': 'This group does not meet on that date.', 'המפגש הזה רחוק מדי.': 'This session is too far away.', 'המפגש הזה כבר דווח.': 'This session was already reported.', 'כבר רשום מחליף למפגש הזה.': 'A cover is already written for this session.', 'אין בקשה פתוחה למחליף בקבוצה הזאת.': 'There is no open cover request for this group.', 'להחליף': 'I am covering', 'אני מחליף/ה': 'I am covering', 'לאשר החלפה': 'Confirm cover', 'ההחלפה נרשמת על שמכם ופתוחה עד שמדווחים על המפגש.': 'The cover is written under your name and stays open until the session is reported.',
    'בלי דיווח לא נרשמות שעות. ההתראה יורדת אחרי שמדווחים.': 'Without a report no hours are written. The alert goes away after you report.', 'לדווח': 'Report', 'ראיתי': 'Got it',
    'גיג בשבוע הקרוב': 'A gig in the coming week', 'חסרים לנו פרטים שלך': 'We are missing some of your details', 'כדי שנוכל לעדכן אותך על גיגים.': 'So that we can tell you about gigs.', 'טלפון': 'Phone', 'מייל': 'Email', 'לשמור': 'Save',
    // a group
    '→ חזרה לקבוצות': '← Back to groups', 'הדיווח עוד לא נשמר': 'the report is not saved yet', 'דווח': 'reported', 'עוד לא דווח': 'not reported yet', 'החלפה. השעות יירשמו על שמך.': 'Cover. The hours will be written under your name.',
    'קוד Companion להיום': 'Companion code for today', 'קודם מחליטים מה עושים איתם.': 'First decide what to do with them.', 'לוותר על הסימונים': 'Drop the marks', 'למחוק? עוד לחיצה': 'Delete? Tap again',
    'המפגש הזה עוד לא היה': 'This session has not happened yet', 'מדווחים עליו אחרי שהוא מתקיים.': 'Report it after it takes place.', 'מי הגיע': 'Who came', 'אין שחקנים בקבוצה.': 'There are no players in the group.',
    'הערה': 'Note', 'ניסיון': 'trial', 'לשוחח בחנות 🛑': 'Talk to the shop 🛑', 'ההערה מגיעה למנהל החוגים': 'The note goes to the groups manager', 'עזב את הקבוצה': 'Left the group', 'להוציא מהקבוצה? עוד לחיצה': 'Remove from the group? Tap again',
    'מה היה': 'What happened', 'משך': 'Length', 'לבחור': 'Choose', 'חצי שעה': 'Half an hour', 'שעה': '1 hour', 'שעתיים': '2 hours', 'לא דווח': 'Not reported',
    'התקיים': 'Took place', 'בוטל - פיצוי בשעות': 'Cancelled, make-up in hours', 'חופשה': 'Holiday', 'בוטל - חיוב לפי נוכחות': 'Cancelled, billed by attendance',
    'סומנו נוכחים במפגש שלא התקיים. לבדוק מה נכון לפני ששומרים.': 'Players are marked as present in a session that did not take place. Check what is right before you save.',
    'בלי נוכחות לא נרשמות שעות. אם תהיה השלמה, מדווחים עליה אחרי שהיא מתקיימת.': 'Without attendance no hours are written. If there is a make-up session, report it after it takes place.',
    'התקיים ביום אחר? באיזה תאריך': 'Took place on another day? On which date', 'מי העביר': 'Who ran it', 'המנחה של הקבוצה': 'The group\'s guide', 'סיימתי, לשמור': 'Done, save', 'הסימונים עוד לא נשמרו.': 'The marks are not saved yet.',
    'לשמור את התיקונים': 'Save the corrections', 'אין שינויים לשמור.': 'There are no changes to save.', 'הסימונים מהפעם הקודמת כאן. הם עוד לא נשמרו.': 'Your marks from last time are here. They are not saved yet.',
    'עוד לא נבחר מה היה במפגש. בוחרים ב"מה היה" ושומרים.': 'You have not chosen what happened in the session. Choose under "What happened" and save.',
    // the day of a make-up, and someone who is not on the list
    'חסר תאריך להשלמה': 'The make-up date is missing', '📅 חסר תאריך להשלמה': '📅 The make-up date is missing', 'המפגשים האלה בוטלו עם פיצוי בשעות. מתי ההשלמה?': 'These sessions were cancelled with a make-up. When is it?', 'לכתוב תאריך': 'Add the date',
    'מתי ההשלמה?': 'When is the make-up?', 'לא תהיה השלמה': 'There will be no make-up', 'עוד אין תאריך? אפשר לשמור ולכתוב אותו אחר כך. תישאר התראה עד שיהיה תאריך.': 'No date yet? You can save now and add it later. An alert stays until there is a date.',
    'המפגש לא התקיים ואין לו השלמה. לא נרשמות שעות.': 'The session did not take place and has no make-up. No hours are written.', 'חסר דיווח על השלמה': 'A make-up report is missing', 'השלמה של חודש שנסגר': 'A make-up of a month that is closed',
    'זה היום של המפגש שבוטל. לבחור להשלמה יום אחר.': 'That is the day of the cancelled session. Choose another day for the make-up.', 'את התאריך של ההשלמה כותבים בטבלה שלמטה.': 'Write the make-up date in the table below.',
    'ביום הזה יש גם מפגש רגיל. מדווחים על כל אחד בנפרד, והשעות של שניהם נרשמות.': 'There is also a regular session on that day. Report each one separately, and the hours of both are written.',
    'אחרי שהיא מתקיימת מדווחים עליה בנפרד.': 'After it takes place, report it separately.', 'לדווח על ההשלמה': 'Report the make-up', 'קודם שומרים את המפגש שמסומן כאן, ואז מדווחים על ההשלמה.': 'First save the session that is marked here, then report the make-up.',
    'התאריך של ההשלמה לא תקין.': 'The make-up date is not right.', 'התאריך של ההשלמה רחוק מדי. לבדוק את החודש ואת השנה.': 'The make-up date is too far away. Check the month and the year.',
    'להגיד למנהל החוגים את התאריך ואת מספר השעות, והוא ירשום אותן כפעילות בחודש הפתוח.': 'Tell the groups manager the date and the number of hours, and they will write them as an activity in the open month.',
    'הגיע מישהו שלא ברשימה': 'Someone came who is not on the list', 'עבר למנהל החוגים ומחכה לטיפול:': 'Passed on to the groups manager, waiting:', 'שם': 'Name', 'באיזה תאריך הגיע': 'Which date they came', 'הגיע גם בתאריך': 'Also came on', 'עוד תאריך': 'Another date',
    'הערה, לא חובה': 'Note, optional', 'למשל טלפון או שם של הורה': 'For example a phone or a parent\'s name', 'הפרטים עוברים למנהל החוגים. זה לא מסמן נוכחות ולא מחייב אף אחד.': 'The details go to the groups manager. This marks no attendance and charges nobody.', 'להעביר למנהל החוגים': 'Send to the groups manager',
    'הפרטים האלה עוד לא נשלחו. לוחצים "להעביר למנהל החוגים" או "לסגור" ואז שומרים.': 'These details were not sent yet. Press "Send to the groups manager" or "Close", then save.', 'חסר שם.': 'The name is missing.', 'חסר תאריך.': 'The date is missing.',
    'בלי שעות': 'no hours', 'אף אחד לא סומן, לכן לא נרשמו שעות': 'nobody was marked, so no hours were written',
    'השעות של המפגש נרשמו או תוקנו ביד, לכן הן לא שונו. אם יש הבדל, המנהלים רואים אותו לבדיקה': 'the hours of this session were written or corrected by hand, so they were not changed. If there is a difference, the managers see it',
    'הפרטים עברו למנהל החוגים.': 'The details went to the groups manager.', 'אפשר לכתוב רק תאריך שכבר היה.': 'You can only write a date that has passed.', 'השם הזה כבר ברשימת הקבוצה. מסמנים אותו ב"מי הגיע".': 'This name is already on the group\'s list. Mark it under "Who came".',
    // what waits on the phone
    'שומר…': 'Saving…', 'שולח…': 'Sending…', 'לשלוח עכשיו': 'Send now', 'עוד לא נשמר במערכת': 'Not saved in the system yet', 'לשמור את הסימון שלי': 'Save my marks', 'לוותר על הדיווח': 'Drop the report',
    'הדיווח לא נשמר כי החודש כבר נסגר. להגיד למנהל החוגים.': 'The report was not saved because the month is closed. Tell the activities manager.', 'קראתי': 'Got it',
    'הנוכחות כבר נשמרה. לא חסר דבר.': 'Attendance is already saved. Nothing is missing.',
    'הבקשה לא התקבלה. יש לבדוק את הפרטים.': 'The request was refused. Check the details.',
    'הסימונים שמורים במכשיר הזה ויישלחו לבד כשהאפליקציה פתוחה.': 'The marks are kept on this device and will be sent by themselves while the app is open.',
    'המכשיר לא מצליח לשמור את הסימונים. לא לסגור את האפליקציה עד שהם נשלחים.': 'This device cannot keep the marks. Do not close the app until they are sent.',
    // hours, gigs, links
    'שעון לאירוע, יום פעילות או וואן-שוט': 'Clock for an event, an activity day or a one-shot', 'יציאה': 'Clock out', 'כניסה': 'Clock in', 'סוג': 'Type', 'תיאור קצר': 'Short description', 'אין רישומים עדיין.': 'Nothing is written yet.',
    'השעון עובד רק עם קליטה. שעות של קבוצה נרשמות לבד עם הדיווח.': 'The clock works only with a signal. Group hours are written by themselves with the report.',
    'אירוע': 'Event', 'וואן-שוט': 'One-shot', 'אחר': 'Other', 'חוג': 'Group', 'בונוס גיג': 'Gig bonus', 'אירוע לוח': 'Board game event', 'אירוע תפקידים': 'Role-playing event', 'קבוצה חדשה': 'New group', 'יום כיף': 'Fun day', 'גיג': 'Gig',
    'אין כרגע גיגים פתוחים.': 'There are no open gigs right now.', 'הגיגים שלי': 'My gigs', 'גיגים פתוחים': 'Open gigs', 'הכישורים שלי לגיגים': 'My skills for gigs', 'לערוך': 'Edit', 'עוד לא סומנו כישורים.': 'No skills are marked yet.', 'לשמור כישורים': 'Save skills',
    'דחוף': 'Urgent', 'בלי תאריך קבוע': 'No fixed date', 'לבטל השתתפות': 'Cancel my spot', 'נשאר פחות משבוע. לדבר עם החנות': 'Less than a week left. Talk to the shop', 'אני בפנים': 'I am in', 'קראתי את הדרישות, לאשר': 'I read the requirements, confirm', 'לאשר': 'Confirm',
    'חסר לך כישור שנדרש לגיג הזה.': 'You are missing a skill this gig needs.', 'סומן שמעניינת אותך הכשרה.': 'Marked: you are interested in training.', 'מעניינת אותי הכשרה': 'I am interested in training',
    'להציג': 'Show', 'הכל': 'All', 'אין קישורים עדיין.': 'There are no links yet.', 'קישור חדש לכל המנחים': 'New link for all the guides', 'כותרת': 'Title', 'כתובת': 'Address', 'קטגוריה': 'Category', 'בלי': 'None', 'להוסיף': 'Add', 'חסרות כותרת או כתובת.': 'The title or the address is missing.',
    'דפי דמות': 'Character sheets', 'אומנות': 'Art', 'חוקים ומדריכים': 'Rules and guides', 'מפות': 'Maps', 'טפסים': 'Forms',
    'משחקי תפקידים': 'Role-playing games', 'משחקי לוח': 'Board games', 'קלפים (MTG/TCG)': 'Cards (MTG/TCG)', 'ילדים': 'Kids', 'נוער': 'Teens', 'מבוגרים': 'Adults', 'הורים וילדים': 'Parents and kids', 'אנגלית': 'English', 'רוסית': 'Russian',
    'מבוכים ודרקונים': 'Dungeons & Dragons', 'פאת\'פיינדר': 'Pathfinder', 'עולמות פראיים': 'Savage Worlds', 'קתולהו': 'Cthulhu', 'וואן-שוטים': 'One-shots', 'ימי הולדת': 'Birthdays', 'אירועי חוץ': 'Outside events', 'קייטנות': 'Activity days',
    'מועדון': 'Club', 'חנות': 'Shop',
    // messages of the screen
    'אין חיבור לשרת.': 'No connection to the server.', 'המערכת עסוקה כרגע.': 'The system is busy right now.', 'זה לא הצליח כרגע. לנסות שוב בעוד דקה.': 'This did not work right now. Try again in a minute.', 'הכניסה לא אושרה. לסגור את האפליקציה ולפתוח שוב.': 'The sign-in was not accepted. Close the app and open it again.',
    'המסך הזה פתוח למנחים ולמנהלים.': 'This screen is open to guides and managers.', 'השם שלך עוד לא מחובר לרשימת המנחים. לבקש ממנהל החוגים להוסיף את קוד העובד שלך.': 'Your name is not connected to the list of guides yet. Ask the groups manager to add your worker code.',
    'אין לך הרשאה לפעולה הזאת.': 'You do not have permission for this.', 'הקבוצה לא נמצאה.': 'The group was not found.', 'הפעולה לא התקבלה. לרענן את האפליקציה ולנסות שוב.': 'This was not accepted. Refresh the app and try again.', 'המסך הזה נפתח רק מהקישור האישי.': 'This screen opens only from your personal link.',
    'סימון אחד לא נשמר, כי הילד כבר לא ברשימת הקבוצה.': 'One mark was not saved, because the player is no longer on the group\'s list.', 'לעדכן את מנהל החוגים.': 'Tell the groups manager.', 'השעות נשארו על שם מי שהעביר את המפגש.': 'The hours stay under the name of whoever ran the session.',
    'אין אישור שזה נשמר.': 'There is no confirmation that this was saved.', 'אפשר ללחוץ שוב, זה לא יירשם פעמיים.': 'You can tap again, it will not be written twice.',
    // messages of the server
    'הקבוצה לא נמצאה. אולי נסגרה.': 'The group was not found. It may have been closed.', 'הקבוצה הזאת לא רשומה עליך. אם זו החלפה, לוחצים קודם "אני מחליף/ה".': 'This group is not listed under your name. If you are covering, tap "I am covering" first.', 'זה מסך אישי של מנחה.': 'This is a guide\'s personal screen.',
    'אין לך הרשאה לזה.': 'You do not have permission for this.', 'הקישור לא תקין.': 'The link is not valid.', 'הקישור נוסף ✓': 'The link was added ✓', 'כניסה נרשמה ✓': 'Clocked in ✓', 'היציאה נרשמה ✓': 'Clocked out ✓', 'נרשמת לגיג ✓': 'You are in the gig ✓', 'נרשמת לגיג ✓ (הגיג מאויש במלואו)': 'You are in the gig ✓ (the gig is now full)',
    'ההשתתפות בוטלה ✓': 'Your spot was cancelled ✓', 'המדריך הוסר מהגיג ✓': 'Your spot was cancelled ✓', 'ההתראה כבר לא ברשימה': 'The alert is no longer on the list', 'סומן ✓': 'Marked ✓', 'זו קבוצה שלך': 'This is your own group', 'נרשמה החלפה. הקבוצה פתוחה אצלך עד שמדווחים על המפגש': 'The cover is written. The group stays open to you until the session is reported',
    'מספר הטלפון לא נראה תקין.': 'The phone number does not look right.', 'כתובת המייל לא נראית תקינה.': 'The email address does not look right.', 'אין מה להשלים': 'There is nothing to fill in', 'הפרטים נשמרו, תודה ✓': 'Your details are saved, thank you ✓', 'טבלת המדריכים חסרה': 'The list of guides is missing', 'המדריך לא נמצא בטבלה': 'Your name was not found in the list of guides',
    'סימון "עזב" הוא של המנחה הקבוע/ה או של מנהל.': 'Only the regular guide or a manager can mark that a player left.', 'השחקן כבר לא ברשימת הקבוצה.': 'The player is no longer on the group\'s list.', 'סומן שעזב. מנהל החוגים רואה את זה.': 'Marked as left. The groups manager sees it.',
    'אפשר לראות את הקבוצה, לא לדווח בה.': 'You can see the group but not report on it.', 'בהחלפה מדווחים רק על המפגש. תיקון של כל החודש עושה המנחה הקבוע/ה או מנהל.': 'When covering you report only the session. The regular guide or a manager corrects the rest of the month.',
    'המפגש הזה עוד לא היה. מדווחים עליו אחרי שהוא מתקיים.': 'This session has not happened yet. Report it after it takes place.', 'מישהו שינה את המפגש הזה אחרי שפתחת אותו. שום דבר לא נשמר עדיין.': 'Someone changed this session after you opened it. Nothing is saved yet.',
    'המנחה שנבחר/ה לא ברשימת המדריכים הפעילים.': 'The guide you chose is not on the list of active guides.', 'חסר שם מדריך': 'The guide\'s name is missing', 'שם מדריך חסר': 'The guide\'s name is missing', 'אין כניסה פתוחה - לחצו קודם על כניסה ▶': 'You are not clocked in. Tap "Clock in" first',
    'הגיג לא נמצא': 'The gig was not found', 'הגיג כבר לא פעיל': 'The gig is no longer active', 'כבר נרשמת לגיג הזה': 'You are already in this gig', 'הגיג כבר מאויש במלואו': 'The gig is already full', 'המדריך לא רשום לגיג הזה': 'You are not in this gig',
    'נשאר פחות משבוע לאירוע - ביטול רק מול החנות. השתמשו בכפתור פנה לבירור': 'Less than a week is left. Only the shop can cancel now, use the button to talk to the shop', 'כבר סומן שאתם מעוניינים בהכשרה לגיג הזה ✓': 'Already marked: you are interested in training for this gig ✓', 'נרשם ✓ ההנהלה רואה שאתם מעוניינים בהכשרה לגיג הזה': 'Written ✓ The management sees that you are interested in training for this gig',
    'אין שינוי בכישורים': 'No change in your skills', 'חסרה כותרת לקישור': 'The link has no title', 'קישור לא תקין - חייב להתחיל ב-http או https': 'The link is not valid, it has to start with http or https',
    'גרסה ישנה של הדף - רעננו את הדף (משכו למטה) ודווחו שוב. שום דבר לא נשמר.': 'This is an old version of the page. Refresh it and report again. Nothing was saved.', 'החודש נסגר ונפתח חודש חדש בזמן השמירה - רעננו את הדף ודווחו שוב. שום דבר לא נשמר.': 'The month was closed while this was being saved. Refresh the page and report again. Nothing was saved.',
    'מפגש שהתקיים בחודש אחר מדווחים בחודש שלו.': 'A session of another month is reported in its own month.', 'שום דבר לא נשמר.': 'Nothing was saved.', '⚠ לבדיקה': '⚠ to be checked',
    // how a saved report ends (07_DmApp of the groups' server)
    'התיקון נשמר': 'The correction is saved', 'התיקון נשמר.': 'The correction is saved.', 'בלי שעות': 'no hours', 'אף אחד לא סומן, לכן לא נרשמו שעות': 'nobody was marked, so no hours were written',
    'השעות של המפגש נרשמו או תוקנו ביד, לכן הן לא שונו. אם יש הבדל, המנהלים רואים אותו לבדיקה': 'the hours of this session were written or corrected by hand, so they were not changed. If there is a difference, the managers see it and check',
    'בוחרים באיזה תאריך הייתה ההשלמה, מסמנים מי הגיע ושומרים.': 'Choose the date of the make-up, mark who came and save.', 'עוד לא נבחר מה היה במפגש.': 'You have not chosen what happened in the session.',
    // a make-up that the server does not take
    'התאריך של ההשלמה לא תקין.': 'The date of the make-up is not valid.', 'ההשלמה עוד לא הייתה. מדווחים עליה אחרי שהיא מתקיימת.': 'The make-up has not happened yet. Report it after it takes place.',
    'ההשלמה הייתה בחודש שכבר נסגר, ולכן אי אפשר לדווח עליה כאן.': 'The make-up was in a month that is already closed, so it cannot be reported here.',
    'להגיד למנהל החוגים את התאריך ואת מספר השעות, והוא ירשום אותן כפעילות בחודש הפתוח.': 'Tell the groups manager the date and the number of hours, and they will write them as an activity in the open month.',
    'החודש הפתוח בלוח בקרה (C3) אינו בפורמט yyyy-MM - פנו לכריס.': 'The open month is not set correctly in the groups\' sheet. Talk to Chris.', 'אין גיליון נוכחות לחודש הנוכחי': 'There is no attendance sheet for this month. Talk to the groups manager.',
    'חסרה כותרת.': 'The title is missing.', 'חסרה כתובת.': 'The address is missing.', 'מסמנים ושומרים.': 'Mark and save.', 'החלפה של מנחה אחר': 'Cover for another guide', 'תיקון מפגשים אחרים בחודש': 'Correct other sessions of the month',
    // alerts
    'דיווח מפגש חסר': 'A session report is missing', 'גיג דחוף מחפש מדריך': 'An urgent gig needs a guide', 'תזכורת גיג מחר': 'Reminder: a gig tomorrow', 'שעון פתוח מעל 16 שעות': 'The clock has been open for more than 16 hours', 'תאריך גיג הוזז': 'A gig was moved to another date', 'שחקן ניסיון ראשון היום': 'A trial player comes for the first time today', 'לפי חשבונית': 'by invoice'
  };
  'ינואר January פברואר February מרץ March אפריל April מאי May יוני June יולי July אוגוסט August ספטמבר September אוקטובר October נובמבר November דצמבר December'.split(' ').forEach(function (x, i, a) { if (i % 2) D[a[i - 1]] = x; });
  Object.keys(DAY).forEach(function (k) { D['יום ' + { 'א': 'ראשון', 'ב': 'שני', 'ג': 'שלישי', 'ד': 'רביעי', 'ה': 'חמישי', 'ו': 'שישי', 'ש': 'שבת' }[k]] = DAY[k]; });

  function hours(n) { return n + (+n === 1 ? ' hour' : ' hours'); }
  var M = '(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)';
  var MONTH = new RegExp('^' + M + '$');                 // alone between two dots it is a person: May and June are names too
  /** Texts with a name, a number or a date inside. Each one is tried on the whole text. */
  var RULES = [
    [/^([^:]+) - ימי ([א-ו])['׳](?: (ילדים|נוער|מבוגרים))?$/, function (m) { return m[1] + ' · ' + DAY[m[2]] + 's' + (m[3] ? ' · ' + D[m[3]] : ''); }],
    [/^(.+) \((מוקפאת ❄|בהקמה 🏗)\)$/, function (m) { return ltr(tr(m[1])) + (m[2].charAt(0) === 'מ' ? ' (on hold ❄)' : ' (being set up 🏗)'); }],
    [/^(חנות|מועדון) (\d+)$/, function (m) { return D[m[1]] + ' ' + m[2]; }],
    [/^יום ([א-ו])['׳] (.+)$/, function (m) { return DAY[m[1]] + ' ' + m[2]; }],
    [/^יום שבת (.+)$/, function (m) { return 'Saturday ' + m[1]; }],
    [/^טבלה (\d+) - (חנות|מועדון)$/, function (m) { return 'Table ' + m[1] + ', ' + D[m[2]].toLowerCase(); }],
    [new RegExp('^מפגש (\\d) של ' + M + '$'), function (m) { return 'Session ' + m[1] + ' of ' + tr(m[2]); }],
    [/^מפגש (\d)$/, function (m) { return 'Session ' + m[1]; }],
    [/^(\d+) מתוך (\d+)(?:: (.*))?$/, function (m) { return m[1] + ' of ' + m[2] + (m[3] ? ': ' + m[3] : ''); }],
    [/^(\d+(?:\.\d+)?) שעות$/, function (m) { return hours(m[1]); }],
    [/^(\d+(?:\.\d+)?) שעות ⚠ לבדיקה$/, function (m) { return hours(m[1]) + ' ⚠ to be checked'; }],
    [/^(\d[\d:. -]*) ⚠ לבדיקה$/, function (m) { return m[1] + ' ⚠ to be checked'; }],
    [/^(\d+(?:\.\d+)?) שעות נרשמו ⏱(?:\.? (.+))?$/, function (m) { return hours(m[1]) + ' written ⏱' + (m[2] ? '. ' + tr(m[2]) : ''); }],
    [/^יש סימוני נוכחות במפגש שדווח "(.+?)"\. השעות לא שונו(?:\. (.+))?$/, function (m) { return 'players are marked as present in a session that was reported as "' + tr(m[1]) + '". The hours were not changed' + (m[2] ? '. ' + tr(m[2]) : ''); }],
    [/^(.+)\. השעות שנרשמו קודם למפגש \(([\d.]+)\) לא נספרות יותר(?:\. (.+))?$/, function (m) { return tr(m[1]) + '. The hours that were written before for this session (' + m[2] + ') are no longer counted' + (m[3] ? '. ' + tr(m[3]) : ''); }],
    [/^(בלי שעות|אף אחד לא סומן, לכן לא נרשמו שעות|השעות של המפגש נרשמו או תוקנו ביד, לכן הן לא שונו\. אם יש הבדל, המנהלים רואים אותו לבדיקה)\. (.+)$/, function (m) { return D[m[1]] + '. ' + tr(m[2]); }],
    [/^נשמר! (?:1 נוכחים|נוכח אחד)(?: במפגש (\d))?(?:\.? (.+))?$/, function (m) { return 'Saved! 1 present' + (m[1] ? ' in session ' + m[1] : '') + (m[2] ? '. ' + tr(m[2]) : ''); }],
    [/^נשמר! (\d+) נוכחים במפגש (\d)(?:\.? (.+))?$/, function (m) { return 'Saved! ' + m[1] + ' present in session ' + m[2] + (m[3] ? '. ' + tr(m[3]) : ''); }],
    [/^אין מפגש בשבוע (\d) - לא נשמר דבר$/, function (m) { return 'There is no session in week ' + m[1] + ', nothing was saved'; }],
    [new RegExp('^לקבוצה (.+) אין מפגש בשבוע (\\d) של ' + M + '\\. (.+)$'), function (m) { return 'The group ' + tr(m[1]) + ' has no session in week ' + m[2] + ' of ' + D[m[3]] + '. ' + tr(m[4]); }],
    [new RegExp('^המפגש הזה שייך ל' + M + ', והחודש כבר נסגר\\. לפנות למנהל החוגים\\.$'), function (m) { return 'This session belongs to ' + D[m[1]] + ' and the month is already closed. Talk to the groups manager.'; }],
    [new RegExp('^הדף מציג את ' + M + ' אבל החודש הפתוח במערכת הוא ' + M + ' - .*$'), function (m) { return 'The page shows ' + D[m[1]] + ' but the open month is ' + D[m[2]] + '. Refresh the page and report again. Nothing was saved.'; }],
    [new RegExp('^המפגש של היום שייך ל' + M + ', והמערכת עדיין ב' + M + ' .*$'), function (m) { return 'Today\'s session belongs to ' + D[m[1]] + ' and the system is still in ' + D[m[2]] + '. Report it after ' + D[m[2]] + ' is closed. Nothing was saved.'; }],
    [/^(\d+) סימונים לא נשמרו, כי הילדים כבר לא ברשימת הקבוצה\.(?: (.+))?$/, function (m) { return m[1] + ' marks were not saved, because the players are no longer on the group\'s list.' + (m[2] ? ' ' + tr(m[2]) : ''); }],
    [/^הסימונים(?: של (\S+))? לא נשמרו והחודש שלהם כבר נסגר\. לפנות למנהל החוגים\.$/, function (m) { return 'The marks' + (m[1] ? ' of ' + m[1] : '') + ' were not saved and their month is already closed. Talk to the groups manager.'; }],
    [/^הסימונים של (.+) עוד לא נשמרו$/, function (m) { return 'The marks of ' + tr(m[1]) + ' are not saved yet'; }],
    [/^מאז היה מפגש חדש, (.+)\. קודם מחליטים מה עושים עם הסימונים האלה\.$/, function (m) { return 'There was a new session since, ' + m[1] + '. First decide what to do with these marks.'; }],
    [/^לשמור ל-(.+)$/, function (m) { return 'Save to ' + tr(m[1]); }],
    [/^ההשלמה של (\d\d[./]\d\d) נקבעה להיום$/, function (m) { return 'The make-up of ' + m[1] + ' is set for today'; }],
    [/^ההשלמה נקבעה ל-(\d\d[./]\d\d)$/, function (m) { return 'The make-up was set for ' + m[1]; }],
    [/^ההשלמה נקבעה ל-(\d\d[./]\d\d) ואין עליה דיווח\. אם היא התקיימה, בוחרים "התקיים"\. אם היא נדחתה, כותבים תאריך חדש\.$/, function (m) { return 'The make-up was set for ' + m[1] + ' and has no report. If it took place, choose "Took place". If it was put off, write a new date.'; }],
    [/^השלמה ב-(\d\d[./]\d\d)$/, function (m) { return 'make-up on ' + m[1]; }],
    [/^מתי ההשלמה של (.+)$/, function (m) { return 'When is the make-up of ' + m[1]; }],
    [/^אם ההשלמה התקיימה: (.+)$/, function (m) { return 'If the make-up took place: ' + tr(m[1]); }],
    [/^הפרטים של (.+) עברו למנהל החוגים\.$/, function (m) { return 'The details of ' + m[1] + ' went to the groups manager.'; }],
    [/^הייתה השלמה ל-(.+)$/, function (m) { return 'There was a make-up for ' + m[1]; }],
    [/^לתקן את משך המפגש של (.+)$/, function (m) { return 'Correct the length of ' + m[1]; }],
    [/^ריק = ביום הרגיל, (.*)\. השעות נרשמות ביום שבו המפגש התקיים\.$/, function (m) { return 'Empty = the regular day, ' + m[1] + '. The hours are written on the day the session took place.'; }],
    [new RegExp('^' + M + ' עוד לא נסגר$'), function (m) { return D[m[1]] + ' is not closed yet'; }],
    [new RegExp('^משלימים בטבלה את המפגשים של ' + M + ' שעוד לא דווחו\\. (.+)$'), function (m) { return 'Fill in the table the sessions of ' + D[m[1]] + ' that are not reported yet. ' + tr(m[2]); }],
    [new RegExp('^את המפגשים של ' + M + ' משלים המנחה של הקבוצה או מנהל החוגים\\. (.+)$'), function (m) { return 'The group\'s guide or the groups manager fills in the sessions of ' + D[m[1]] + '. ' + tr(m[2]); }],
    [new RegExp('^מפגש של ' + M + ' מדווחים אחרי ש' + M + ' נסגר\\. מנהל סוגר אותו אחרי שכל הקבוצות דיווחו\\.$'), function (m) { return 'A session of ' + D[m[1]] + ' is reported after ' + D[m[2]] + ' is closed. A manager closes it after all the groups have reported.'; }],
    [/^המפגש של (\d\d\.\d\d)$/, function (m) { return 'The session of ' + m[1]; }],
    [/^(.+)\. לפנות למנהל החוגים$/, function (m) { return tr(m[1]) + '. Contact the groups manager'; }],
    [/^נרשמה החלפה למפגש של (\d\d\.\d\d)\. הקבוצה פתוחה אצלך עד שמדווחים עליו$/, function (m) { return 'The cover of the session of ' + m[1] + ' is written. The group stays open to you until it is reported'; }],
    [/^ההחלפה בוטלה\. המפגש של (\d\d\.\d\d) חזר למנחה הקבוע\/ה$/, function (m) { return 'The cover is cancelled. The session of ' + m[1] + ' went back to the regular guide'; }],
    [/^ההחלפה היא למפגש של (\d\d\.\d\d)\. על מפגש אחר מדווח המנחה הקבוע\/ה\.$/, function (m) { return 'The cover is for the session of ' + m[1] + '. The regular guide reports any other session.'; }],
    [/^לבקש מחליף ל-(\d\d[./]\d\d)\?$/, function (m) { return 'Ask for a cover for ' + m[1] + '?'; }],
    [/^מחפשים מחליף למפגש של (\d\d[./]\d\d)\. מנהל החוגים והמנחים רואים את זה\.$/, function (m) { return 'Looking for a cover for the session of ' + m[1] + '. The groups manager and the guides see this.'; }],
    [/^הבקשה למחליף נרשמה למפגש של (\d\d[./]\d\d)\. מנהל החוגים והמנחים רואים את זה\.$/, function (m) { return 'The cover request was written for the session of ' + m[1] + '. The groups manager and the guides see this.'; }],
    [/^הבקשה למחליף בוטלה למפגש של (\d\d[./]\d\d)\.$/, function (m) { return 'The cover request was cancelled for the session of ' + m[1] + '.'; }],
    [/^⏰ חסר דיווח של מפגש אחד$/, function () { return '⏰ One session report is missing'; }],
    [/^⏰ חסרים דיווחים של (\d+) מפגשים$/, function (m) { return '⏰ ' + m[1] + ' session reports are missing'; }],
    [/^([◂▾]) (החלפה של מנחה אחר|תיקון מפגשים אחרים בחודש)$/, function (m) { return (m[1] === '◂' ? '▸' : m[1]) + (m[2].charAt(0) === 'ה' ? ' Cover for another guide' : ' Correct other sessions of the month'); }],
    [/^(הערה|עזרה) על (.+)$/, function (m) { return m[1] === 'הערה' ? 'Note on ' + m[2] : 'Help on ' + tr(m[2]); }],
    [/^לא נשמר\. (.+)$/, function (m) { return 'Not saved. ' + tr(m[1]); }],
    [/^לא נשמר: (.+)$/, function (m) { return 'Not saved: ' + tr(m[1]); }],
    [/^משמרת פתוחה מ-(.+)$/, function (m) { return 'Clocked in since ' + m[1]; }],
    [/^כבר רשומה כניסה מ-(.+) - עשו יציאה קודם$/, function (m) { return 'You are clocked in since ' + m[1] + '. Clock out first'; }],
    [/^כניסה נרשמה: (.+) ✓$/, function (m) { return 'Clocked in: ' + m[1] + ' ✓'; }],
    [/^כניסה (\d[\d:. ]*) - יציאה לא נרשמה, להשלים שעות ידנית ⚠$/, function (m) { return 'in at ' + m[1] + ', no clock-out was written. The hours have to be filled in by hand ⚠'; }],
    [/^לוג השעות לא קלט את השורה - .*$/, function () { return 'The hours were not written. Talk to Chris.'; }],
    [/^כניסה (\d.*)$/, function (m) { return 'in at ' + m[1]; }],
    [/^נרשם: (.+)$/, function (m) { return 'Written: ' + m[1]; }],
    [/^כישורים נדרשים: (.+)$/, function (m) { return 'Required skills: ' + list(m[1]); }],
    [/^הגיג דורש כישורים: (.+) - עדכנו .*$/, function (m) { return 'The gig needs these skills: ' + list(m[1]) + '. Update your skills in the Gigs tab or mark that you are interested in training'; }],
    [/^הכישורים עודכנו ✓ (\(\d+\))$/, function (m) { return 'Your skills are updated ✓ ' + m[1]; }],
    [/^בונוס(?:ים)? ₪(\d+)$/, function (m) { return 'Bonus ₪' + m[1]; }],
    [/^לתשלום ₪(\d+)$/, function (m) { return 'to be paid ₪' + m[1]; }],
    [new RegExp('^סיכום שכר ' + M + '$'), function (m) { return 'Pay summary, ' + D[m[1]]; }],
    [/^(.*?)(?: - )?(היום!|מחר|בעוד (\d+) ימים) (\(.*\))$/, function (m) { return (m[1] ? tr(m[1]) + ', ' : '') + (m[3] ? 'in ' + m[3] + ' days ' : m[2] === 'מחר' ? 'tomorrow ' : 'today! ') + m[4]; }],
    [/^📎 (.+)$/, function (m) { return '📎 ' + m[1]; }]
  ];
  var PHRASES = Object.keys(D).filter(function (k) { return /[.!?]$/.test(k) && k.indexOf(' ') > 0; }).sort(function (a, b) { return b.length - a.length; });

  function list(s) { return s.split(/,\s*/).map(function (x) { return D[x] || x; }).join(', '); }
  /** After a name in Hebrew: a mark that is not seen, so that the date or the number after it stays on its right. */
  function ltr(x) { return /[א-ת]['׳")]?$/.test(x) ? x + '\u200e' : x; }
  function has(k) { return Object.prototype.hasOwnProperty.call(D, k); }
  function tr(text) {
    var s = String(text == null ? '' : text), t = s.trim(), i, m, out;
    if (!HEB.test(t)) return s;
    if (t !== s) return s.replace(t, function () { return tr(t); });
    if (has(t)) return D[t];
    if (t.indexOf(' · ') > 0) return t.split(' · ').map(function (x) { return MONTH.test(x) ? x : tr(x); }).map(ltr).join(' · ');
    for (i = 0; i < RULES.length; i++) if ((m = RULES[i][0].exec(t))) return RULES[i][1](m);
    if ((m = /^(.+) ·$/.exec(t))) return ltr(tr(m[1])) + ' ·';                 // the part before a typed name
    if ((m = /^([^\wא-ת"'(]+ )(.+)$/.exec(t))) return m[1] + tr(m[2]);           // an icon before the text
    i = t.indexOf(': ');                                   // "the group: what happened"
    if (i > 0) { out = ltr(tr(t.slice(0, i))) + ': ' + tr(t.slice(i + 2)); if (out !== t) return out; }
    PHRASES.forEach(function (p) { if (t.indexOf(p) >= 0) t = t.split(p).join(D[p]); });    // a message made of several sentences
    return t;
  }
  function apply(el) {
    var w = document.createTreeWalker(el, 4, null, false), n, all = [];
    while ((n = w.nextNode())) all.push(n);
    all.forEach(function (x) { if (x.parentNode.nodeName !== 'TEXTAREA' && !x.parentNode.closest('[translate="no"]') && HEB.test(x.nodeValue)) x.nodeValue = tr(x.nodeValue); });
    ['aria-label', 'placeholder', 'data-alt'].forEach(function (a) { el.querySelectorAll('[' + a + ']:not([translate="no"])').forEach(function (x) { x.setAttribute(a, tr(x.getAttribute(a))); }); });
  }

  var HELP = [
    ['groups', 'Groups', '<ol><li>"Session reports are missing": an orange card with your sessions that are not reported yet. Tap "Report", mark who came, choose what happened and save.</li>' +
      '<li>"Today" shows your groups that meet today. Your other groups are below it.</li>' +
      '<li>Tap a group to report it.</li>' +
      '<li>Covering for another guide? Open "Cover for another guide", tap "I am covering" next to the group and then "Confirm cover". The cover is written under your name and stays open until the end of tomorrow.</li>' +
      '<li>An alert from the management shows as a card. Read it and tap "Got it".</li>' +
      '<li>"We are missing some of your details": fill in a phone or an email and tap "Save", so that we can tell you about gigs.</li>' +
      '<li>The round button next to the question mark switches this tab back to Hebrew.</li></ol>'],
    ['group', 'Report a session', '<ol><li>The top of the card says which session this is and whether it is already reported. On a day with a Companion code the code shows here.</li>' +
      '<li>Tap every player who came. A ✓ shows next to the name and "Who came" counts them.</li>' +
      '<li>"Note" opens a field for a note on the player. It goes to the groups manager.</li>' +
      '<li>A player who left: inside the note tap "Left the group" and tap again to confirm.</li>' +
      '<li>Someone came who is not on the list? Tap "Someone came who is not on the list", write a name and a date and tap "Send to the groups manager". This marks no attendance and charges nobody.</li>' +
      '<li>"What happened": Took place, Cancelled with a make-up in hours, or Holiday. "Length": how long the session was.</li>' +
      '<li>Cancelled with a make-up in hours? Write when the make-up is. If there will be none, tap "There will be no make-up". If the date passes with no report, an alert shows.</li>' +
      '<li>Make-up on the same day as the regular session? You can write that date. On that day report the regular session and save, then tap "Report the make-up" and report it too. The hours of both are written.</li>' +
      '<li>Tap "Done, save". Your hours are written with the report.</li>' +
      '<li>Forgot an earlier session? "Correct other sessions of the month": mark in the table, choose what happened on each date and tap "Save the corrections".</li>' +
      '<li>A session that was cancelled and took place on another day: in the same table tap "There was a make-up", choose the date, mark who came and save.</li></ol>' +
      '<p class="gd-dim">A session that has not happened yet can only be cancelled. Report it after it takes place.</p>'],
    ['queue', 'No signal', '<ol><li>A report that you saved without a signal waits on the device in an orange frame, "Not saved in the system yet". It is sent by itself when there is a signal and the app is open.</li>' +
      '<li>"Send now" tries at once.</li>' +
      '<li>A red frame, "Not saved", says why. "Try again" sends it again. "Drop the report" and one more tap delete it from the device.</li>' +
      '<li>Did someone else change the same session meanwhile? Choose "Save my marks" or drop the report.</li></ol>' +
      '<p class="gd-dim">Do not close the app when it says that the device cannot keep the marks.</p>'],
    ['hours', 'Hours', '<ol><li>Group hours are written by themselves with the report.</li>' +
      '<li>An event, an activity day or a one-shot: choose a type, write a short description and tap "Clock in" when you start.</li>' +
      '<li>Tap "Clock out" at the end. The clock works only with a signal.</li>' +
      '<li>In the card of the month: all the hours written for you.</li></ol>'],
    ['gigs', 'Gigs', '<ol><li>"My skills for gigs": tap "Edit", mark your skills and tap "Save skills".</li>' +
      '<li>In an open gig tap "I am in" and tap again to confirm. If the gig has requirements, the second tap says that you read them.</li>' +
      '<li>Missing a skill for a gig? "I am interested in training".</li>' +
      '<li>To leave a gig: "Cancel my spot" and tap again. Less than a week before the gig there is a WhatsApp button to the shop instead.</li></ol>'],
    ['links', 'Links', '<ol><li>Files and pages for all the guides. "Show" filters by category.</li>' +
      '<li>A new link: a title, an address that starts with https, a note and a category, then "Add".</li></ol>']
  ];
  root.FreakGuidesEn = { tr: tr, apply: apply, help: HELP };
})(window);
