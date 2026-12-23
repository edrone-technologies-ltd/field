// Service worker: האפליקציה נפתחת גם בלי קליטה, ותמונות שכבר נצפו זמינות מהטלפון.
const VERSION = 'edrone-field-v211';
const SHELL = ['./', 'index.html', 'tour/ops.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'mark.png', 'mark.svg', 'favicon-32.png', 'apple-touch-icon.png', 'fonts/heebo-hebrew.woff2', 'fonts/heebo-latin.woff2', 'fonts/mono-latin.woff2', 'fonts/rubik-hebrew.woff2', 'fonts/rubik-latin.woff2', 'img/empty.webp', 'img/login.webp', 'img/welcome.webp', 'lib/agreements.js', 'lib/audit.js', 'lib/avail.js', 'lib/bgnote.js', 'lib/branches.js', 'lib/bulk.js', 'lib/capture.js', 'lib/cash.js', 'lib/cashcal.js', 'lib/cashnotes.js', 'lib/cashplan.js', 'lib/clientmsg.js', 'lib/contacts.js', 'lib/core.js', 'lib/daytell.js', 'lib/daytype.js', 'lib/facade.js', 'lib/fillui.js', 'lib/fleet.js', 'lib/forms.js', 'lib/gates.js', 'lib/handoff.js', 'lib/hub.js', 'lib/issue.js', 'lib/km.js', 'lib/labor.js', 'lib/leadphotos.js', 'lib/lists.js', 'lib/mic.js', 'lib/movewarn.js', 'lib/night.js', 'lib/oppev.js', 'lib/oppmoney.js', 'lib/pay.js', 'lib/people.js', 'lib/photo.js', 'lib/place.js', 'lib/qr.js', 'lib/quick.js', 'lib/quotefix.js', 'lib/readiness.js', 'lib/reads.js', 'lib/reasons.js', 'lib/rename.js', 'lib/report.js', 'lib/salesfacts.js', 'lib/service.js', 'lib/share.js', 'lib/sharebox.js', 'lib/shortcuts.js', 'lib/signer.js', 'lib/statusview.js', 'lib/store.js', 'lib/streets.js', 'lib/sun.js', 'lib/timeline.js', 'lib/track.js', 'lib/trials.js', 'lib/viewer.js', 'lib/views.js', 'lib/viz.js', 'lib/waiting.js', 'lib/ws.js', 'lib/wx.js', 'modules/activity.js', 'modules/admin.js', 'modules/agenda.js', 'modules/airspace.js', 'modules/appreports.js', 'modules/attendance.js', 'modules/attention.js', 'modules/auto.js', 'modules/board.js', 'modules/calc2.js', 'modules/calllog.js', 'modules/cash.js', 'modules/cashbank.js', 'modules/cashexplore.js', 'modules/cashif.js', 'modules/cashmeet.js', 'modules/chat.js', 'modules/clientreport.js', 'modules/clients.js', 'modules/closereq.js', 'modules/compliance.js', 'modules/costs.js', 'modules/datafill.js', 'modules/dayadmin.js', 'modules/decks.js', 'modules/defects.js', 'modules/desk.js', 'modules/dispatch.js', 'modules/dronedocs.js', 'modules/eq.js', 'modules/equipment.js', 'modules/expenses.js', 'modules/files.js', 'modules/flow.js', 'modules/formreq.js', 'modules/forms.js', 'modules/home.js', 'modules/inbox.js', 'modules/invoice.js', 'modules/issues.js', 'modules/knowledge.js', 'modules/leadinfo.js', 'modules/lists.js', 'modules/live.js', 'modules/login.js', 'modules/logs.js', 'modules/maint.js', 'modules/master.js', 'modules/mgmt.js', 'modules/money.js', 'modules/news.js', 'modules/onboarding.js', 'modules/ops.js', 'modules/pcost.js', 'modules/pfiles.js', 'modules/plan.js', 'modules/prestart.js', 'modules/projects.js', 'modules/purchase.js', 'modules/repairs.js', 'modules/reports.js', 'modules/sales-health.js', 'modules/sales-stats.js', 'modules/sales.js', 'modules/scope.js', 'modules/signoff.js', 'modules/specs.js', 'modules/staff.js', 'modules/survey-req.js', 'modules/tasks.js', 'modules/today.js', 'modules/tour.js', 'modules/visits.js', 'modules/weather.js', 'modules/welcome.js', 'modules/wizard.js', 'modules/zones.js'];

// קבצי הגרסה נשמרים בהתקנה ישירות מהשרת, כך שכל הגרסה עקבית: cache: 'reload' עוקף את מטמון הדפדפן, ו-?v=גרסה עוקף את ה-CDN של GitHub,
// שבדקות הראשונות אחרי פרסום יכול להגיש קובץ ישן (v144: core.js ישן נשמר בטלפון, ומסכים חדשים לא נפתחו עד הגרסה הבאה)
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(async u => {
  // עד 3 ניסיונות לקובץ: כשל רגעי אחד ברשת סלולרית לא יתקע את כל ההתקנה (v164 נתקע באייפון)
  let r, err;
  for (let i = 0; i < 3; i++) {
    try { r = await fetch(new Request(u + (u.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' })); if (r.ok) break; err = new Error(u + ' ' + r.status); }
    catch (x) { err = x; }
    r = null; await new Promise(ok => setTimeout(ok, 800 * (i + 1)));
  }
  if (!r) throw err;
  await c.put(u, r);
}))).then(() => self.skipWaiting())); });
// האפליקציה שואלת איזו גרסה מפעילה את המסך (גרסה ישנה לא עונה = תקועה)
// 'skip': האפליקציה זיהתה קובץ מגרסה אחרת ומבקשת שהגרסה הממתינה תיכנס עכשיו
self.addEventListener('message', e => { if (e.data === 'ver') e.source?.postMessage({ ver: VERSION }); else if (e.data === 'skip') self.skipWaiting(); });
const KEEP = [VERSION, 'edrone-img', 'edrone-cdn', 'edrone-api', 'edrone-data'];
const PFILE = /\/storage\/v1\/object\/sign\/field\/projects\/[^/]+\/files\//;
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))))
    // קבצי תיק פרויקט שנשמרו בגרסאות קודמות — נמחקים מהמטמון
    .then(() => caches.open('edrone-img')).then(c => c.keys().then(rs => Promise.all(rs.filter(r => PFILE.test(new URL(r.url).pathname)).map(r => c.delete(r)))))
    .catch(() => {}).then(() => self.clients.claim()));
});
const SHELL_SET = new Set(SHELL.map(f => new URL(f, self.registration.scope).pathname));
// כל קובץ JS נטען בכתובת עם הגרסה (?v=): כך שום מטמון מתחת ל-service worker (זיכרון של ספארי, מטמון HTTP של 10 דקות, CDN)
// לא יכול לערבב קובץ ישן עם חדש באותו מסך. v179: core.js מהבוקר נשאר בזיכרון של ספארי ונטען עם מסכים חדשים גם אחרי טעינה מחדש.
// מפת הייבוא (importmap) נכתבת לתוך index.html כשהוא מוגש מכאן, עם הגרסה של ה-service worker עצמו — הדף והקבצים תמיד מאותה גרסה
const VQ = 'v=' + VERSION.replace('edrone-field-', '');
const JS = SHELL.filter(f => /\.js$/.test(f));
const VMAP = JSON.stringify({ imports: Object.fromEntries(JS.map(f => { const a = new URL(f, self.registration.scope).href; return [a, a + '?' + VQ]; })) });
const jsRe = new RegExp(`(\\s(?:src|href)=")(${[...JS, 'styles.css'].map(f => f.replace(/[.]/g, '\\.')).join('|')})"`, 'g');
async function stamp(r) {
  if (!r || !r.ok || !/text\/html/.test(r.headers.get('content-type') || 'text/html')) return r;
  let t = await r.text();
  t = t.replace(jsRe, `$1$2?${VQ}"`);
  const i = t.search(/<link rel="modulepreload"|<script type="module"/);
  if (i > 0) t = t.slice(0, i) + `<script type="importmap">${VMAP}</script>\n` + t.slice(i);
  const h = new Headers(r.headers); h.delete('content-length'); h.set('content-type', 'text/html; charset=utf-8');
  return new Response(t, { status: r.status, statusText: r.statusText, headers: h });
}
const put = (name, req, r) => { if (r && (r.ok || r.type === 'opaque')) { const c = r.clone(); caches.open(name).then(x => x.put(req, c)).catch(() => {}); } return r; };
// רשת עם גיבוי: עד ms לשרת, אחר כך עותק שמור (אם יש); הרשת ממשיכה ברקע ומעדכנת
function netFirst(req, name, ms, key = req) {
  const fresh = fetch(req).then(r => put(name, key, r));
  const cached = () => caches.open(name).then(c => c.match(key));
  const slow = new Promise(ok => setTimeout(ok, ms)).then(cached).then(h => h || fresh);
  return Promise.race([fresh, slow]).catch(() => cached().then(h => h || Response.error()));
}
// תחזית (open-meteo) לפי נקודה: בקשה לכמה אתרים מפורקת ונשמרת לכל אתר בנפרד, כך שכל מסך (בכל צירוף אתרים)
// מקבל תשובה מיידית מהטלפון אם כל האתרים נטענו בחצי השעה האחרונה. האפליקציה טוענת מראש את האתרים הקרובים.
const METEO_FRESH = 30 * 6e4;
async function meteo(req, u) {
  const la = u.searchParams.get('latitude').split(','), ln = (u.searchParams.get('longitude') || '').split(',');
  const rest = new URLSearchParams(u.search); rest.delete('latitude'); rest.delete('longitude'); rest.sort();
  const keyOf = i => `https://meteo.local/${(+la[i]).toFixed(3)},${(+ln[i]).toFixed(3)}?${rest}`;
  const c = await caches.open('edrone-api');
  const hits = await Promise.all(la.map((_, i) => c.match(keyOf(i))));
  const fresh = hits.every(h => h && Date.now() - +(h.headers.get('x-at') || 0) < METEO_FRESH);
  const compose = async hs => { const arr = await Promise.all(hs.map(h => h.clone().json())); return new Response(JSON.stringify(la.length === 1 ? arr[0] : arr), { headers: { 'content-type': 'application/json' } }); };
  if (fresh) return compose(hits);
  try {
    const r = await fetch(req); if (!r.ok) throw new Error(r.status);
    const j = await r.clone().json(), arr = Array.isArray(j) ? j : [j];
    await Promise.all(arr.map((x, i) => c.put(keyOf(i), new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json', 'x-at': String(Date.now()) } }))));
    return r;
  } catch (err) { if (hits.every(Boolean)) return compose(hits); throw err; }
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  // קבצי תיק הפרויקט (projects/<pid>/files/): רשת בלבד, לא נשמרים בטלפון — הגישה פגה בשרת (db/149)
  if (PFILE.test(u.pathname)) return;
  // תמונות מהאחסון: לפי נתיב, בלי טוקן החתימה, כדי שיישארו זמינות גם כשהקישור מתחדש
  if (u.pathname.includes('/storage/v1/object/sign/')) {
    const key = u.origin + u.pathname;
    e.respondWith(caches.open('edrone-img').then(async c => {
      const hit = await c.match(key);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok) c.put(key, r.clone()); return r; } catch { return hit || Response.error(); }
    }));
    return;
  }
  // נתונים קבועים (data/: מאגר הרחובות): מהטלפון, ובקליטה מתעדכנים ברקע. לא חלק מהגרסה, אז לא יורדים מחדש בכל עדכון
  if (u.origin === location.origin && u.pathname.includes('/data/')) {
    const key = u.origin + u.pathname;
    e.respondWith(caches.open('edrone-data').then(async c => { const hit = await c.match(key); const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
      return hit || (await net) || Response.error(); }));
    return;
  }
  // קבצי הגרסה (רשימת SHELL): מהטלפון מיד — פתיחה מיידית גם בלי קליטה. גרסה חדשה = service worker חדש שמוריד הכל מחדש
  if (u.origin === location.origin && (SHELL_SET.has(u.pathname) || req.mode === 'navigate' && /\/(index\.html)?$/.test(u.pathname))) {
    const nav = req.mode === 'navigate', key = nav && /\/$/.test(u.pathname) ? new URL('index.html', self.registration.scope).href : req;
    // ignoreSearch: הקבצים שמורים בלי ?v= והבקשות מגיעות איתו
    const got = caches.open(VERSION).then(c => c.match(key, { ignoreSearch: true })).then(h => h || fetch(req).then(r => put(VERSION, key, r)));
    e.respondWith((nav ? got.then(stamp) : got).catch(() => caches.match('index.html', { ignoreSearch: true }).then(h => h ? stamp(h) : Response.error())));
    return;
  }
  // ספריות בגרסה נעולה (jsdelivr/unpkg/cdnjs) וקבצי גופן — לא משתנים לעולם: מהטלפון קודם
  if (/^(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|fonts\.gstatic\.com)$/.test(u.hostname)) {
    e.respondWith(caches.open('edrone-cdn').then(c => c.match(req)).then(h => h || fetch(req).then(r => put('edrone-cdn', req, r))));
    return;
  }
  // הגדרות גופן (CSS של גוגל): מהטלפון מיד, עדכון ברקע
  if (u.hostname === 'fonts.googleapis.com') {
    e.respondWith(caches.open('edrone-cdn').then(async c => { const h = await c.match(req); const f = fetch(req).then(r => put('edrone-cdn', req, r)); return h || f; }));
    return;
  }
  // מזג אוויר ומדד Kp: רשת קודם, תחזית אחרונה כשאין קליטה (מפתח בלי פרמטר הזמן)
  if (u.hostname === 'api.open-meteo.com' && u.searchParams.get('latitude')) { e.respondWith(meteo(req, u)); return; }
  if (u.hostname === 'services.swpc.noaa.gov') { e.respondWith(netFirst(req, 'edrone-api', 6000)); return; }
  // שאר קבצי האתר (מסכים מחוץ לרשימה): רשת קודם, עותק שמור כשאין קליטה
  if (u.origin === location.origin && !/\/__/.test(u.pathname)) e.respondWith(netFirst(new Request(req, { cache: 'no-cache' }), VERSION, 3000, req));
});

// ---------- התראות ----------
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: 'E-Drone שטח', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'E-Drone שטח', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'he', tag: d.tag, renotify: !!d.tag, data: { url: d.url || './' } }));
});
// לחיצה על התראה: חלון פתוח — focus, ואז הודעה לאפליקציה שתעבור למסך בעצמה (location.hash).
// באייפון WindowClient.navigate נכשל בשקט; הוא נשאר גיבוי רק כשהאפליקציה לא אישרה תוך 1.5 שניות. אין חלון — openWindow עם הכתובת המלאה
const navAck = (w, url) => new Promise(ok => {
  let ch; try { ch = new MessageChannel(); } catch { w.postMessage({ type: 'nav', url }); return ok(false); }
  const t = setTimeout(() => ok(false), 1500);
  ch.port1.onmessage = () => { clearTimeout(t); ok(true); };
  w.postMessage({ type: 'nav', url }, [ch.port2]);
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async ws => {
    const w = ws.find(x => x.focused) || ws.find(x => x.visibilityState === 'visible') || ws[0];
    if (!w) { const u2 = new URL(url); u2.searchParams.set('src', 'push'); return clients.openWindow(u2.href); }   // פתיחה מהתראה נמדדת באפליקציה (track.js)
    const f = await w.focus().catch(() => w) || w;
    if (!(await navAck(f, url))) await f.navigate?.(url).catch(() => {});
  }));
});

// ---------- שליחה ברקע (Background Sync: אנדרואיד/כרום) ----------
// הדפדפן מעיר את ה-service worker כשהקליטה חוזרת. אפליקציה פתוחה על המסך — היא שולחת בעצמה (מקבלת הודעה).
// סגורה/ברקע — ה-service worker שולח את התור בעצמו עם החיבור השמור (רק פריטים של המשתמש המחובר), לפי הסדר,
// ונעצר בתקלה הראשונה שאינה קליטה (האפליקציה מטפלת בה כשנפתחת). באייפון אין Background Sync — האפליקציה שולחת כשנפתחת.
self.addEventListener('sync', e => { if (e.tag === 'outbox') e.waitUntil(bgSync()); });
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('edrone-field'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onupgradeneeded = () => { r.transaction.abort(); no(new Error('nodb')); }; });
const itx = (d, store, mode, fn) => new Promise((ok, no) => { const t = d.transaction(store, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined), x = fn(t.objectStore(store)); t.oncomplete = () => ok(x && 'result' in x ? x.result : x); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
class NetErr extends Error {}
async function bgSync() {
  const ws = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const vis = ws.filter(w => w.visibilityState === 'visible');
  if (vis.length) { vis.forEach(w => w.postMessage({ t: 'flush' })); return; }
  const run = () => replay().catch(err => { if (err instanceof NetErr) throw err; });   // קליטה — הדפדפן ינסה שוב מאוחר יותר
  if (self.navigator?.locks?.request) return navigator.locks.request('edrone-outbox', { ifAvailable: true }, l => l && run());
  return run();
}
async function swAuth(d, A, force) {
  let s = JSON.parse(A.s);
  if (!force && s.expires_at && s.expires_at * 1000 > Date.now() + 60e3) return s;
  // חידוש תחת אותו מנעול של ספריית החיבור — כך האפליקציה לא מחדשת במקביל עם אותו טוקן
  const refresh = async () => {
    const r = await fetch(A.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: A.anon, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) }).catch(() => { throw new NetErr('net'); });
    if (r.status >= 500) throw new NetErr('auth ' + r.status);
    if (!r.ok) return null;
    const j = await r.json(); if (!j.expires_at) j.expires_at = Math.floor(Date.now() / 1000) + (j.expires_in || 3600);
    const v = JSON.stringify(j); await itx(d, 'cache', 'readwrite', st => st.put({ ...A, s: v }, 'sw-auth'));
    (await clients.matchAll({ includeUncontrolled: true })).forEach(c => c.postMessage({ t: 'auth' }));
    return j;
  };
  return self.navigator?.locks?.request ? navigator.locks.request('lock:edrone-field-auth', refresh) : refresh();
}
// זמן הפעולה בטלפון (db/244) — כמו rpcArgs ב-lib/core.js
// השרת ענה 200 אבל לא ביצע: {ok:false, missing:[{label}]} או {ok:false, confirm, last}. עד 15/12 זה נחשב "נשלח" והפריט נמחק מהתור בלי הודעה
// (opp_act, opp_log_activity, handoff_fix_save, day_km, drone_log_summary). עכשיו: סירוב מפורש, כמו PT409. מוצג עם הסיבה, לא חוסם את הבאים, לא נשלח שוב לבד
// אותה פונקציה ב-lib/core.js
const refusal = d => !d || typeof d !== 'object' || d.ok !== false ? null
  : d.confirm === 'below_last' ? `הק״מ נמוך מהקריאה האחרונה (${d.last})`
  : (Array.isArray(d.missing) ? d.missing.map(x => x?.label || '').filter(Boolean).join(' · ') : '') || 'השרת לא קיבל את השינוי';
const rpcArgs = it => ['set_day_hours', 'confirm_day', 'day_end_shifts'].includes(it.fn) && it.args && it.args.t == null && it.at ? { ...it.args, t: new Date(it.at).toISOString() } : it.args;
const qKeys = it => [it.qk || (it.kind === 'update' ? `${it.table}:${it.rowId}` : it.kind === 'insert' ? `${it.table}:${it.row?.id}` : it.kind === 'photo' ? `photos:${it.photoId}` : it.kind === 'rpc' ? `rpc:${it.fn}:${it.args?.d || ''}` : `file:${it.path}`), it.meta?.issue_id && `issues:${it.meta.issue_id}`].filter(Boolean);
async function replay() {
  const d = await idb().catch(() => null); if (!d || !d.objectStoreNames.contains('outbox')) return;
  try {
    const A = await itx(d, 'cache', 'readonly', st => st.get('sw-auth')); if (!A?.s) return;
    let s = await swAuth(d, A); if (!s?.access_token) return;
    const me = s.user?.id; let sent = 0, held = 0;
    const H = () => ({ apikey: A.anon, authorization: 'Bearer ' + s.access_token });
    const go = async (url, init, size = 0, again = true) => {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000 + size / 3);
      let r; try { r = await fetch(url, { ...init, headers: { ...H(), ...init.headers }, signal: ac.signal }); } catch { throw new NetErr('net'); } finally { clearTimeout(t); }
      if (r.status === 401 && again) { const n = await swAuth(d, { ...A, s: JSON.stringify(s) }, true); if (!n) throw new Error('auth'); s = n; return go(url, init, size, false); }
      if (r.status >= 502 && r.status <= 504) throw new NetErr(String(r.status));
      return r;
    };
    // מעל 1MB — בהמשכים (TUS), ממשיך מהחלק האחרון שהגיע (גם אם האפליקציה התחילה את ההעלאה)
    const T = { 'tus-resumable': '1.0.0' }, CH = 512 << 10, b64 = v => btoa(unescape(encodeURIComponent(v)));
    const tus = async (it, path, blob, type, bucket = 'field') => {
      let url = it.tus?.path === path && Date.now() - it.tus.at < 20 * 36e5 ? it.tus.url : null, off = 0;
      if (url) { const r = await go(url, { method: 'HEAD', headers: T }); if (r.ok) off = +r.headers.get('upload-offset') || 0; else if (r.status >= 500) throw new Error('head ' + r.status); else url = null; }
      if (!url) {
        const r = await go(A.url + '/storage/v1/upload/resumable', { method: 'POST', headers: { ...T, 'upload-length': String(blob.size), 'x-upsert': 'false',
          'upload-metadata': `bucketName ${b64(bucket)},objectName ${b64(path)},contentType ${b64(type)},cacheControl ${b64('3600')}` } });
        if (r.status === 409) return; if (!r.ok) throw new Error('upload ' + r.status);
        url = new URL(r.headers.get('location'), A.url).href; it.tus = { url, path, at: Date.now() };
        await itx(d, 'outbox', 'readwrite', st => st.put(it));
      }
      while (off < blob.size) {
        const r = await go(url, { method: 'PATCH', headers: { ...T, 'upload-offset': String(off), 'content-type': 'application/offset+octet-stream' }, body: blob.slice(off, off + CH) }, CH);
        if (r.status === 409) { const h = await go(url, { method: 'HEAD', headers: T }); if (!h.ok) throw new Error('head ' + h.status); off = +h.headers.get('upload-offset') || 0; continue; }
        if (!r.ok) throw new Error('patch ' + r.status);
        off = +r.headers.get('upload-offset') || off + CH; it.sent = off;
      }
    };
    const upload = async (path, blob, type, it) => {
      const bucket = it?.bucket || 'field';
      if (it && blob.size > 1 << 20) return tus(it, path, blob, type, bucket);
      const u = A.url + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + path.split('/').map(encodeURIComponent).join('/');
      let r = await go(u, { method: 'POST', headers: { 'content-type': type, 'x-upsert': 'true' }, body: blob }, blob.size);
      if (!r.ok && r.status !== 409) { const t = await r.text(); if (/exist|duplicate/i.test(t)) return; if (/row-level|security|policy|unauthorized/i.test(t) || r.status === 403) r = await go(u, { method: 'POST', headers: { 'content-type': type }, body: blob }, blob.size); else throw new Error(t); }
      if (!r.ok && r.status !== 409) { const t = await r.text(); if (!/exist|duplicate/i.test(t)) throw new Error(t); }
    };
    const upsert = async (table, row) => {
      let r = await go(`${A.url}/rest/v1/${table}`, { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
      // רשומה בלי id (מפתח טבעי — סימון חזית): "כבר קיימת" לא מוכיח שהשינוי נשמר. משאירים לאפליקציה, שבודקת מול השרת (core.js runItem)
      if (!r.ok && !row.id) throw new Error(await r.text());
      if (!r.ok && /row-level security|42501/.test(await r.clone().text())) r = await go(`${A.url}/rest/v1/${table}`, { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) throw new Error(await r.text());
    };
    const thumb = async blob => { try { const bm = await createImageBitmap(blob), k = Math.min(1, 600 / Math.max(bm.width, bm.height)), c = new OffscreenCanvas(Math.round(bm.width * k), Math.round(bm.height * k));
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); return await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 }); } catch { return null; } };
    const all = (await itx(d, 'outbox', 'readonly', st => st.getAll())).filter(x => !x.uid || x.uid === me)
      .sort((a, b) => a.at - b.at || (a.n || 0) - (b.n || 0)).sort((a, b) => (a.kind === 'photo') - (b.kind === 'photo'));
    const failed = new Set(), keep = it => itx(d, 'outbox', 'readwrite', st => st.put({ ...it, error: 'אין קליטה' })).catch(() => {});
    for (const it of all) {
      if (it.stuck && it.perm) continue;   // השרת סירב: מחכה למשתמש, ולא חוסם את הבאים (כמו drain ב-core.js)
      if (it.soft) continue;   // דיווח על בעיה (lib/report.js) — רק האפליקציה שולחת; לא עוצר את שאר התור
      if (qKeys(it).some(k => failed.has(k))) continue;
      if (it.stuck || it.tries) { failed.add(qKeys(it)[0]); continue; }   // נכשל בעבר — האפליקציה מטפלת (ומה שאחריו על אותה רשומה מחכה)
      if (it.kind === 'update') {
        const r = await go(`${A.url}/rest/v1/${it.table}?id=eq.${encodeURIComponent(it.rowId)}&select=id`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(it.patch) });
        if (!r.ok || !(await r.json()).length) break;
      } else if (it.kind === 'insert') { try { await upsert(it.table, it.row); } catch { break; } }
      else if (it.kind === 'delete') { const q = Object.entries(it.match || {}).map(([k, v]) => `${encodeURIComponent(k)}=eq.${encodeURIComponent(v)}`).join('&'); if (!q) break;
        // 0 שורות = כבר נמחקה, או שאין הרשאה (RLS מחזיר 0 בשקט) — משאירים לאפליקציה שתבדוק
        const r = await go(`${A.url}/rest/v1/${it.table}?${q}`, { method: 'DELETE', headers: { prefer: 'return=representation' } }); if (!r.ok || !(await r.json()).length) break; }
      else if (it.kind === 'rpc') { const r = await go(`${A.url}/rest/v1/rpc/${it.fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rpcArgs(it) || {}) }); if (!r.ok) break;
        const b = r.status === 204 ? null : await r.json().catch(() => null), no = refusal(b);   // 200 עם {ok:false}: הפריט נשאר, עם הסיבה
        if (no) { await itx(d, 'outbox', 'readwrite', st => st.put({ ...it, tries: (it.tries || 0) + 1, perm: true, error: no, confirm: b.confirm || undefined, stuck: `${no} · נשמר בטלפון, לא נשלח` })); held++; continue; } }
      else if (it.kind === 'file') { try { await upload(it.path, it.blob, it.type || 'application/octet-stream', it); } catch (err) { if (err instanceof NetErr) { await keep(it); throw err; } break; } }
      else if (it.kind === 'photo') {
        try { await upload(it.path, it.blob, it.blob?.type || 'image/jpeg', it);
          const t = await thumb(it.blob); if (t) await upload(it.path.replace(/\.jpg$/i, '') + '_t.jpg', t, 'image/jpeg').catch(err => { if (err instanceof NetErr) throw err; });
          await upsert('photos', { id: it.photoId, storage_path: it.path, uploaded_by: it.uid || me, ...it.meta });
        } catch (err) { if (err instanceof NetErr) { await keep(it); throw err; } break; }
      } else break;
      await itx(d, 'outbox', 'readwrite', st => st.delete(it.id)); sent++;
    }
    if (sent || held) (await clients.matchAll({ includeUncontrolled: true })).forEach(c => c.postMessage({ t: 'sent', n: sent }));
  } finally { d.close(); }
}
