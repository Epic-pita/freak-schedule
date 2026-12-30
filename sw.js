/**
 * FREAK סידור עבודה — service worker (same strategy as the shop's POS).
 *
 * The shell is cached, so the portal opens with the radio off and comes up at
 * once on a slow connection; the data itself always comes from the API.
 *
 * STRATEGY — two rules, and the split matters:
 *
 *   HTML        → NETWORK FIRST, 3.5 s fuse. If there is signal the newest copy
 *                 wins, always; the cache is the offline fallback. The fuse
 *                 exists because zombie wifi — connected, no internet — hangs a
 *                 fetch for 30 s+ before the OS gives up, which reads as "the
 *                 app won't open".
 *
 *   everything  → CACHE FIRST. app.js, the guide pages, the manifest and the
 *   else           icons change only at a release, and a release bumps CACHE:
 *                 the new worker re-downloads the whole shell and the old cache
 *                 is deleted on activate. That is why BUILD (app.js) and CACHE
 *                 (here) are bumped together — without a new CACHE name a phone
 *                 keeps serving its cached app.js.
 *
 * Requests to other origins (the Apps Script API) are never intercepted.
 */
const CACHE = 'freak-schedule-p74';

const SHELL = [
  './',
  './index.html',
  './app.js?v=p74',   // ?v= = BUILD: כתובת חדשה לכל גרסה (13/10)
  './tasks.js?v=p74', // S-TSK (20/10): the "משימות" tab — the same ?v= as app.js
  './training.js?v=p74', // S-TRN: the procedure cards and approvals — the same ?v= as app.js
  './alerts.js?v=p74', // 22/12: the alerts strip — the same ?v= as app.js
  './papers.js?v=p74', // 26/12: the yearly papers
  './oneline.js?v=p74', // 24/12: the line at the top, and the team's fold — the same ?v= as app.js
  './guides.js?v=p74', // 21/12: the guides' tab — the same ?v= as app.js
  './guides-en.js?v=p74', // 23/12: its English — the same ?v= as app.js
  './guides.css?v=p74',
  './groups.js?v=p74',
  './groups.css?v=p74',
  './mymonth.js?v=p74', // 22/12: the hours approval and my documents: the same ?v= as app.js
  './mymonth.css?v=p74',
  './wide.css?v=p74', // 24/12: the computer view, and its keyboard: the same ?v= as app.js
  './keys.js?v=p74',
  './desk.js?v=p74',
  './taskpics.js?v=p74', // 23/12: the pictures of a task — the same ?v= as app.js
  './taskfiles.js?v=p74', // 28/12: a video or a file of a task — the same ?v= as app.js
  './help.js?v=p74',  // 22/12: the "?" of every tab (SCR-26): the same ?v= as app.js
  './help.css?v=p74',
  './quickstart.html',
  './guide.html',
  // 22/12: the guide's pictures (SCR-26); they change only with the guide, and a release bumps CACHE
  './guide/g-login.jpg',
  './guide/g-mine.jpg',
  './guide/g-tasks.jpg',
  './guide/g-alerts.jpg',
  './guide/g-week.jpg',
  './guide/g-wide.jpg',
  './guide/g-pc-tasks.jpg',
  './guide/g-pc-manager.jpg',
  './guide/g-avail.jpg',
  './guide/g-swaps.jpg',
  './guide/g-skills.jpg',
  './guide/g-help.jpg',
  './guide/g-manager.jpg',
  './guide/g-folds.jpg',
  './guide/g-line.jpg',
  './guide/g-more.jpg',
  './guide/g-report.jpg',
  './guide/g-fault.jpg',
  './guide/g-team.jpg',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      // cache:'reload' forces past the HTTP cache. GitHub Pages serves assets
      // with a max-age, so a plain add() can install a copy that's already old.
      .then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

// Cache Storage is per ORIGIN, not per app: the shop's POS lives on the same origin (epic-pita.github.io/freak-pos/)
// and keeps its offline shell in 'freak-pos-…'. Until 13/10 this deleted every cache that was not ours, so each
// schedule release wiped the POS's offline copy on any phone that has both — measured in a clean browser context.
// Only our own old versions go.
const CACHE_PREFIX = 'freak-schedule-';
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);

  // Never touch the API. A stale shell is survivable; a stale answer about a
  // shift swap or a constraints form is not.
  if (url.origin !== self.location.origin) return;

  const isHTML = e.request.mode === 'navigate'
              || url.pathname.endsWith('.html')
              || url.pathname.endsWith('/');

  if (isHTML) {
    e.respondWith((async () => {
      // המפתח האישי מגיע בכתובת (?k=…): הניווט נשמר במטמון בלי מחרוזת החיפוש, כדי שהמפתח לא יישאר
      // ב-Cache Storage אחרי ש-app.js ניקה אותו משורת הכתובת (ביקורת ה-PWA, 09/10)
      const shellKey = new Request(url.origin + url.pathname);
      const fetched = fetch(e.request).then(res => {
        // Cache only clean, direct 200s. A captive portal answering 200 for
        // our URL, or a 404 from a broken deploy, must never overwrite the
        // known-good shell — offline would then boot into the portal page.
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(shellKey, copy));
        }
        return res;
      });

      // Race the network against a short fuse. If the fuse wins, serve cache;
      // the fetch keeps running and still refreshes the cache for next open.
      const winner = await Promise.race([
        fetched.catch(() => null),
        new Promise(r => setTimeout(() => r(null), 3500))
      ]);
      if (winner) return winner;

      const cached = await caches.match(shellKey) || await caches.match('./index.html');
      // Nothing cached (first-ever visit on a slow link): the network, however
      // long it takes, is all there is.
      return cached || fetched;
    })());
    return;
  }

  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }))
  );
});
