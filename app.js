// E-Drone שטח · נקודת כניסה: כניסה, מסגרת עם ניווט תחתון, ניתוב בין המסכים.
import { sb, state, loadMe, loadSalesAccess, isPartner, hasSales, seesMoney, isLeanRep, signIn, signOut, forceOut, popOutMsg, can, isManager, seesLogs, flush, updateNet, $, $$, esc, initials, ROLE_HE, icon, pushState, enablePush, toast, backBtn, initNav, goBack, goUp, sheet, haptic, navDir, skeleton, freshReads, replaceHash, noteErr, noteRoute } from './lib/core.js';
import { errText } from './lib/audit.js';
import './lib/photo.js';   // בכל בחירת תמונה: צילום או מהגלריה

const app = $('#app');
// מחשב (מסך ≥1100, מנהל תפעול ומעלה): סרגל צד במקום הבר התחתון, חיפוש מהיר, רשימה + פירוט — lib/ws.js. בטלפון לא נטען
const WIDE = matchMedia('(min-width:1100px)');
const wsOn = () => WIDE.matches && !!state.profile && isManager() && !document.body.classList.contains('client-mode');
const isWs = () => !!WS && document.body.classList.contains('ws');
let WS = null;
let BR = null;   // rc185: מפת הענפים (lib/branches.js) — לשונית "ענפים" ו"עוד" של השותף
async function wsSync() {
  const on = wsOn();
  if (on) { WS ||= await import('./lib/ws.js'); document.body.classList.add('ws'); WS.mount({ quickAdd, setTheme }); }
  else { document.body.classList.remove('ws'); WS?.unmount(); }
}
// לשוניות תחתונות — מוצגות לפי ההרשאות
const TABS = [
  { k: '', t: 'בית', ic: 'home', ok: () => true },
  { k: 'schedule', t: 'לו״ז', ic: 'calendar', ok: () => can('today') || isManager() },   // מנהל: לוח השיבוץ · עובד: הימים שלו
  { k: 'projects', t: 'פרויקטים', ic: 'folder', ok: () => can('projects') && state.profile?.role !== 'crew' && !isPartner() },   // עובד שטח: היום שלו מגיע מהבית
  { k: 'branches', t: 'ענפים', ic: 'clipboard', ok: () => isPartner() },   // rc185: שותף — "ענפים" במקום "פרויקטים" (פרויקטים = בתוך ענף התפעול)
  { k: 'inbox', t: 'הודעות', ic: 'chat', ok: () => true },
  { k: 'menu', t: 'עוד', ic: 'menu', ok: () => true },
];
// איש מכירות: רק התחום שלו (כמו המסך הרזה של עובד שטח). כל נתיב אחר → #/sales
const REP_TABS = [{ k: 'sales', t: 'מכירות', ic: 'activity', ok: () => true }, { k: 'decks', t: 'מצגות', ic: 'send', ok: () => true }, { k: 'menu', t: 'עוד', ic: 'menu', ok: () => true }];
const REP_OK = new Set(['find', 'forms', 'form', 'flow', 'sales', 'opp', 'decks', 'menu', 'me', 'tasks', 'task', 'clients', 'client', 'fill']);   // משימות: גם התראה #/task/<id> נפתחת. 402: תיק הלקוח של הלידים שלו (RLS rep_client_ok, בלי כסף)
const tabs = () => isLeanRep() ? REP_TABS : TABS;
// מסכים עם ניווט תחתון (השאר = מסכי עבודה עם כפתור חזרה ופעולות משלהם)
const WITH_NAV = new Set(['find', 'forms', 'money', 'invoice', 'air', 'issues', 'flow', 'auto', 'logs', 'mgmt', 'sreq', 'cash', 'branches', 'live', 'kb', 'news', 'requests', 'weather', '', 'ops', 'schedule', 'projects', 'p', 'client', 'clients', 'inbox', 'menu', 'alerts', 'reports', 'equipment', 'specs', 'admin', 'hours', 'attendance', 'myfile', 'staff', 'compliance', 'purchase', 'expenses', 'dispatch', 'tasks', 'costs', 'pcost', 'my', 'myreports', 'sales', 'bids', 'opp', 'fill', 'lists']);

// ---------- כניסה ----------
function renderLogin(msg = '') {
  nav(false); document.body.classList.remove('ws'); WS?.unmount(); import('./modules/login.js').then(m => m.renderLogin(app, msg, () => boot('login')));
}

// ---------- ניווט תחתון ----------
function nav(show, active = '') {
  let n = $('#tabbar');
  if (!show) { n?.remove(); document.body.classList.remove('has-nav'); return; }
  if (!n) { n = document.createElement('nav'); n.id = 'tabbar'; n.className = 'tabbar'; n.setAttribute('aria-label', 'ניווט ראשי'); document.body.appendChild(n); }
  document.body.classList.add('has-nav');
  const T = tabs().filter(t => t.ok()).map(t => `<a href="#/${t.k}" class="${t.k === active ? 'on' : ''}" ${t.k === active ? 'aria-current="page"' : ''}>${icon(t.ic, 23)}<span>${t.t}</span>${t.k === 'inbox' ? '<i class="nb" id="nb" hidden></i>' : ''}</a>`);
  T.splice(Math.floor(T.length / 2), 0, '<button class="tabplus" id="tplus" aria-label="חדש">' + icon('plus', 24) + '</button>');   // לכולם, גם לנציג (rc176): "לזרוק משימה". "ליד חדש" נשאר בתוך המכירות
  n.innerHTML = T.join('');
  $('#tplus') && ($('#tplus').onclick = () => { haptic('medium'); quickAdd(); });
  if (!CAP) import('./lib/capture.js').then(m => { CAP = m; }).catch(() => {});   // מראש: הגיליון נפתח סינכרונית בלחיצה (אחרת באייפון המקלדת לא עולה)
  // לחיצה על הלשונית הפעילה כשכבר במסך השורש שלה = גלילה לראש (כמו באייפון)
  n.onclick = e => {
    const a = e.target.closest('a'); if (!a) return; haptic('tap');
    if (a.classList.contains('on') && (location.hash || '#/') === a.getAttribute('href') && app.scrollTop > 0) { e.preventDefault(); app.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  };
  unread();
}
// כפתור + (rc176): "לזרוק משימה" — שדה אחד בפוקוס. הפעולות הקודמות (סיכום היום, תקלה, הוצאה, בקשה, רכש) = שבבים בראש אותו חלון (lib/capture.js)
let CAP = null;
function quickAdd() {
  import('./lib/report.js').catch(() => {});   // מראש: דיווח על בעיה עובד גם בפעם הראשונה בלי קליטה
  if (CAP) return CAP.openCapture();
  import('./lib/capture.js').then(m => { CAP = m; m.openCapture(); }).catch(e => { noteErr(e); toast('לא נפתח — נסו שוב'); });
}
// דיווח על בעיה: החלון של + נסגר לפני הצילום, כדי שהצילום יראה את המסך עצמו
function report() { setTimeout(() => import('./lib/report.js').then(m => m.openReport()).catch(e => { noteErr(e); toast('לא נפתח — נסו שוב'); }), 200); }
// כפתור דיווח צף (v188, אביחי: "בכל מסך, בכל מצב, תמיד"): גם בטעינה, בשגיאה, בתוך חלון, בלי קליטה ובמסך הכניסה.
// לא מעל פעולות: מעל הבר התחתון / שורת הפעולה, בחלון פתוח — למעלה מעל הרקע; מוסתר כשהמקלדת פתוחה ובמסך שנמסר ללקוח (client-mode). styles.css #rpfab
{ const f = document.createElement('button'); f.type = 'button'; f.id = 'rpfab'; f.className = 'rpfab'; f.setAttribute('aria-label', 'דיווח על בעיה'); f.innerHTML = icon('bug', 18);
  f.onclick = () => { haptic('tap'); import('./lib/report.js').then(m => m.openReport()).catch(e => { noteErr(e); toast('לא נפתח — נסו שוב'); }); };
  document.body.appendChild(f); setTimeout(() => import('./lib/report.js').catch(() => {}), 5000); }   // מראש: עובד גם בלי קליטה
addEventListener('edrone:wait', () => unread());   // הבית של המנהל חישב מחדש את "מחכה לך"
async function unread() {
  try {
    const { data } = await sb.rpc('my_inbox'); const n = (data || []).filter(c => c.kind !== 'task').reduce((s, c) => s + (c.unread || 0), 0);   // שרשור משימה — בכרטיס, לא בהודעות
    const b = $('#nb'); if (b) { b.hidden = !n; b.textContent = n > 9 ? '9+' : n; }
    // תג על אייקון האפליקציה: הודעות שלא נקראו + (למנהלים) בקשות שממתינות לאישור
    let pend = 0;
    // מנהל: אותו מספר "מחכה לך" של הבית (state.waitN). עד שהבית נטען — בקשות נוכחות; הוצאות רק לכספים (תפעול לא רואה כסף)
    if (isManager()) { if (state.waitN != null) pend = state.waitN; else { const r = await Promise.all([sb.from('shift_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'), sb.from('absences').select('id', { count: 'exact', head: true }).eq('status', 'pending'), can('finance') ? sb.from('expenses').select('id', { count: 'exact', head: true }).eq('status', 'pending') : { count: 0 }]); pend = r.reduce((t, x) => t + (x.count || 0), 0); } }
    if ('setAppBadge' in navigator) { const t = n + pend; t ? navigator.setAppBadge(t).catch(() => {}) : navigator.clearAppBadge?.().catch(() => {}); }
  } catch {}
}

// ---------- עוד: פרופיל, מודולים נוספים, הגדרות ----------
function renderMenu() {
  const p = state.profile;
  // שלוש קבוצות קבועות: מה שלי · עבודה בשטח · ניהול. אייקון אחר לכל פריט
  const groups = [
    ['שלי', [
      ['#/tasks', 'check', 'משימות', 'היום, הבא ומה ששלחתי'],
      !isManager() && !can('today') && ['#/my', 'calendar', 'הלו״ז שלי', 'ימי שטח, סיורים ומשימות'],   // עובד עם לשונית לו״ז — שם; מנהל — הכרטיס בבית (המסך #/my נשאר)
      ['#/hours', 'clock', 'השעות שלי', 'כניסה, יציאה ובקשות תיקון'],
      ['#/myfile', 'file', 'התיק שלי', 'תלושים ומסמכים'],
      ['#/expenses', 'receipt', 'הוצאות', 'דלק, חניה, אוכל ולינה'],
      ['#/forms', 'clipboard', 'טפסים', isManager() ? 'מה בטיפול, ובניית טופס' : 'למלא ולראות מה קורה עם זה'],   // 470
      ['#/news', 'inbox', 'עדכוני הנהלה', 'עדכונים והוקרה'],
      !isManager() && ['#/requests', 'send', 'בקשה למשרד', 'שכר, ציוד, מסמכים'],
      p.role !== 'admin' && myRepKnown() && ['#/myreports', 'bug', 'הדיווחים שלי', 'בעיות באפליקציה ששלחתי'],   // רק כשיש (שותפים: דיווחי תקלות)
    ]],
    ['שטח', [
      // מזג אוויר: בכרטיס היום ובשיבוץ. המסך #/weather נשאר (קישורים ו-Ctrl+K), בלי אריח
      (isManager() || hasSales()) && ['#/flow', 'clipboard', 'איפה כל עבודה עומדת', 'מהפנייה עד התשלום, ואצל מי'],   // 459
      ['#/kb', 'book', 'מרכז ידע', 'הדרכות וסרטוני תפעול'],
      // rc181 (ADR 0014): תיק לקוח = כרטיס משותף לכל הענפים, לא פריט של מכירות או של ניהול. נציג: הלקוחות שלו
      (isManager() || hasSales()) && ['#/clients', 'folder', 'לקוחות', 'תיק לקוח: אנשים, אתרים ועבודות'],
      hasSales() && ['#/fill', 'check', 'השלמת מידע', 'מה חסר, למלא במקום'],   // 410
      can('specs') && ['#/specs', 'clipboard', 'אפיונים', 'סיורים לפי אתר ומבנה'],
      // ימי שטח שבוצעו: בתיק הפרויקט (לשונית הימים). המסך #/reports נשאר, בלי אריח
      can('equipment') && ['#/equipment', 'drone', 'ציוד', 'רחפנים ותקלות'],
      seesLogs() && ['#/logs', 'file', 'לוגים של רחפנים', 'קבצים וסיכום טיסות לכל יום'],   // 405: שותפים + מנהל התפעול
      can('purchase') && ['#/purchase', 'cart', 'מלאי ורכש', 'ספירה, פריטים ובקשות'],
    ]],
    ['ניהול', [
      isManager() && ['#/live', 'map', 'מגדל פיקוח', 'כל השטח עכשיו — מפה, צוותים והתראות'],
      isManager() && innerWidth >= 768 && ['#/desk', 'clipboard', 'שולחן ניהול', 'למחשב'],
      isManager() && ['#/requests', 'send', 'בקשות מהצוות', 'שכר, ציוד, מסמכים'],
      isManager() && ['#/attendance', 'team', 'נוכחות צוות', can('finance') ? 'אישורים וייצוא לשכר' : 'אישורים ושעות'],
      isManager() && ['#/staff', 'users', 'עובדים', can('finance') ? 'פרטים, שכר ומסמכים' : 'פרטים ומסמכים'],
      isManager() && ['#/compliance', 'shield', 'תוקף ותעודות', 'רישיונות, תעודות, ביטוח וטיפולים'],
      hasSales() && ['#/sales', 'activity', 'מכירות', 'לידים, הצעות ולקוחות'],   // שותפים ואיש מכירות (my_sales_access), לא כל admin
      isPartner() && ['#/bids', 'report', 'מכרזים ומענקים', 'מכרזים, מענקים ומועדי הגשה'],
      isPartner() && ['#/money', 'cash', 'כסף שצריך להיכנס', 'תשלומים באיחור וחשבוניות לקשר'],   // 472
      can('finance') && ['#/costs', 'cash', 'עלויות', 'עלות לכל יום שטח ולפרויקט'],
      hasSales() && ['#/decks', 'send', 'מצגות', 'מי פתח, מתי ובאילו שקפים'],   // איש מכירות: המצגות שהשרת מתיר לו
      state.profile.role === 'admin' && ['#/activity', 'clock', 'פעילות', 'מי מחובר ומה קורה'],
      state.profile.role === 'admin' && ['#/onboarding/launch', 'activity', 'השקה', 'מי נכנס, התקין והפעיל התראות'],
      state.profile.role === 'admin' && ['#/admin/reports', 'bug', 'דיווחי תקלות', 'מה דווח מהאפליקציה'],
      isPartner() && ['#/auto', 'sync', 'מה קורה לבד', 'אוטומציות: מי מקבל מה, ואחרי כמה ימים'],   // 458
      isPartner() && ['#/lists', 'settings', 'רשימות', 'מקורות, סיבות, שירותים ונוסחים'],   // 410
      can('admin') && ['#/admin', 'shield', 'הרשאות', 'צוות ותפקידים'],
    ]],
  ].map(([t, r]) => [t, r.filter(Boolean)]).filter(([, r]) => r.length);
  const lean = isLeanRep();
  if (lean) groups.splice(0, groups.length, ...(hasSales() ? [['משותף', [['#/clients', 'folder', 'לקוחות', 'הלקוחות שלי'], ['#/flow', 'clipboard', 'איפה כל עבודה עומדת', 'הלידים שלי, עד התשלום'], ['#/forms', 'clipboard', 'טפסים', 'שינוי בתשלום, תיקון ומה שקורה איתם']]]] : []));   // איש מכירות: לידים ומצגות כבר בלשוניות. כאן תיק הלקוח, פרופיל, התראות, יציאה וגרסה
  // שותף: ~27 אריחים. בראש מה שבשימוש (ביקורת 07/12, 60 יום); השאר מקופל ב"ניהול ועוד". שום אריח לא הוסר
  const TOP = new Set(['#/my', '#/specs', '#/sales', '#/decks', '#/attendance', '#/kb', '#/clients', '#/equipment', '#/purchase']);
  let more = [], moreT = 'ניהול ועוד';
  if (isPartner() && BR) {
    // rc185: שותף — מה שבתוך ענף נמצא בלשונית "ענפים" (ובמסך ההנהלה). כאן נשארים: שלי · משותף (ידע, לקוחות) · מערכת (מקופל)
    const inBr = BR.branchHrefs();
    for (const g of groups) if (g[0] !== 'שלי') g[1] = g[1].filter(x => !inBr.has(x[0]));
    const sys = groups.find(g => g[0] === 'ניהול'); if (sys) { more = sys[1]; sys[1] = []; moreT = 'מערכת'; }
    const sh = groups.find(g => g[0] === 'שטח'); if (sh) sh[0] = 'משותף';
    const mine = groups.find(g => g[0] === 'שלי'); if (mine && sh) { mine[0] = ''; mine[1] = [['#/cash', 'cash', 'תזרים', '13 שבועות קדימה, בנק'], ...mine[1], ...sh[1]]; sh[1] = []; }   // כ-cash: שותפים בלבד (גם כרטיס הכסף במסך ההנהלה)
  } else {
    more = isPartner() ? groups.flatMap(([, r]) => r.filter(x => !TOP.has(x[0]))) : [];
    if (more.length) groups.forEach(g => { g[1] = g[1].filter(x => TOP.has(x[0])); });
  }
  const moreOpen = (() => { try { return localStorage.getItem('edrone-menu-more') === '1'; } catch { return false; } })();
  const th = document.documentElement.dataset.theme || '';
  app.innerHTML = `<header class="phead">${backBtn('#/')}<h1>עוד</h1></header>
    <div class="stack lg">
      <div class="card prof"><span class="avatar lg">${esc(initials(p.full_name))}</span><div class="grow"><b>${esc(p.full_name)}</b><small>${esc([ROLE_HE[p.role], p.phone].filter(Boolean).join(' · '))}</small>
        ${p.is_pilot && p.pilot_license_expiry ? `<small class="${new Date(p.pilot_license_expiry) - Date.now() < 45 * 864e5 ? 'err' : ''}">רישיון מטיס ${esc(p.pilot_license_no || '')} · בתוקף עד ${new Date(p.pilot_license_expiry).toLocaleDateString('he-IL')}</small>` : ''}</div></div>
      ${groups.filter(([, rows]) => rows.length).map(([g, rows]) => `<section${g === 'שלי' ? ' id="g-mine"' : ''}>${g ? `<h3 class="sh">${g}</h3>` : ''}<div class="mgrid">${rows.map(([h, ic, t]) => `<a class="mtile" href="${h}"><span class="mic">${icon(ic, 20)}</span><b>${t}</b></a>`).join('')}</div></section>`).join('')}
      ${more.length ? `<details class="mmore" id="g-more"${moreOpen ? ' open' : ''}><summary><h3 class="sh grow">${moreT} <small class="muted num">${more.length}</small></h3><span class="chev">${icon('chev', 18)}</span></summary><div class="mgrid">${more.map(([h, ic, t]) => `<a class="mtile" href="${h}"><span class="mic">${icon(ic, 20)}</span><b>${t}</b></a>`).join('')}</div></details>` : ''}
      ${lean ? `<div class="menu"><div class="lrow" id="pushrow"><span class="mic">${icon('chat', 20)}</span><span class="grow"><b>התראות לטלפון</b><small id="pushtxt">בודק…</small></span><span id="pushbtn"></span></div></div>` : `<details class="hm-f"><summary>הגדרות</summary><div class="menu"><div class="lrow"><span class="mic">${icon('settings', 20)}</span><span class="grow"><b>תצוגה</b></span>
        <span class="seg">${[['', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']].map(([v, l]) => `<button data-th="${v}" aria-pressed="${th === v}">${l}</button>`).join('')}</span></div>
        <button class="lrow" id="qrow"><span class="mic">${icon('sync', 20)}</span><span class="grow"><b>סנכרון</b></span><span class="chev">${icon('chev', 18)}</span></button>
        <div class="lrow" id="pushrow"><span class="mic">${icon('chat', 20)}</span><span class="grow"><b>התראות לטלפון</b><small id="pushtxt">בודק…</small></span><span id="pushbtn"></span></div>
        <div id="install"></div>
        <button class="lrow danger" id="so"><span class="mic">${icon('logout', 20)}</span><span class="grow"><b>יציאה מהחשבון</b></span></button>
      </div></details>`}
      ${lean ? `<div class="menu"><button class="lrow danger" id="so"><span class="mic">${icon('logout', 20)}</span><span class="grow"><b>יציאה מהחשבון</b></span></button></div>` : ''}
      <div class="foot" id="ver">E-Drone שטח</div>
    </div>`;
  $$('[data-th]').forEach(c => c.onclick = () => { setTheme(c.dataset.th); renderMenu(); });
  $('#g-more') && $('#g-more').addEventListener('toggle', e => { try { localStorage.setItem('edrone-menu-more', e.target.open ? '1' : '0'); } catch { /* */ } });
  $('#so').onclick = signOut;
  $('#qrow') && ($('#qrow').onclick = async () => (await import('./lib/core.js')).showQueue());
  installHint(); pushRow(); if (p.role !== 'admin' && !lean) myRepTile();
  caches.keys().then(k => { const v = k.find(x => x.startsWith('edrone-field-v')); const e = $('#ver'); if (v && e) e.textContent = 'E-Drone שטח · גרסה ' + v.split('-v')[1]; }).catch(() => {});
}
// "הדיווחים שלי" בתפריט — רק למי שדיווח. הידוע האחרון נשמר (מוצג מיד, בלי קפיצה), ומתעדכן ברקע
const MYREP_K = () => 'edrone-myrep:' + (state.user?.id || '');
const myRepKnown = () => { try { return localStorage.getItem(MYREP_K()) === '1'; } catch { return false; } };
async function myRepTile() {
  const n = await import('./modules/appreports.js').then(m => m.myReportsCount()).catch(() => null);
  if (n == null) return;
  try { localStorage.setItem(MYREP_K(), n ? '1' : '0'); } catch { /* */ }
  const g = $('#g-mine .mgrid'), t = g?.querySelector('a[href="#/myreports"]');
  if (n && g && !t) g.insertAdjacentHTML('beforeend', `<a class="mtile" href="#/myreports"><span class="mic">${icon('bug', 20)}</span><b>הדיווחים שלי</b></a>`);
  else if (!n && t) t.remove();
}
const PUSH_TXT = { on: 'פועלות', off: 'כבויות', denied: 'חסומות בהגדרות הטלפון', install: 'זמינות אחרי התקנה במסך הבית', unsupported: 'לא נתמך בטלפון הזה' };
async function pushRow() {
  const st = await pushState().catch(() => 'unsupported'); const t = $('#pushtxt'), b = $('#pushbtn'); if (!t) return;
  t.textContent = PUSH_TXT[st];
  b.innerHTML = st === 'off' ? '<button class="btn ghost sm">הפעלה</button>' : st === 'on' ? '<span class="pill ok">פועל</span>' : '';
  const btn = b.querySelector('button'); if (btn) btn.onclick = async () => { btn.disabled = true; try { await enablePush(); toast('ההתראות הופעלו'); } catch (e) { toast(errText(e, 'ההתראות לא הופעלו — בדקו את הרשאות הטלפון')); } pushRow(); };
}
export async function pushCard(box) {
  try { if (localStorage.getItem('edrone-push-dismiss')) return; } catch {}
  const st = await pushState().catch(() => 'unsupported');
  if (!['off', 'install'].includes(st) || !box) return;
  const c = document.createElement('div'); c.className = 'promo pushpromo';
  c.innerHTML = `<span class="mic">${icon('chat', 20)}</span><span class="grow"><b>${st === 'off' ? 'להפעיל התראות?' : 'מתקינים את האפליקציה'}</b><small>${st === 'off' ? 'כדי לדעת מיד על הודעה, שיבוץ או תקלה' : (/iphone|ipad/i.test(navigator.userAgent) ? 'בספארי: שיתוף ← "הוסף למסך הבית". אחר כך אפשר להפעיל התראות' : 'מוסיפים למסך הבית, ואז אפשר להפעיל התראות')}</small></span>
    ${st === 'off' ? '<button class="btn primary sm" id="pc-on">הפעלת התראות</button>' : ''}<button class="x" id="pc-x" aria-label="סגירה">×</button>`;
  box.prepend(c);
  $('#pc-x').onclick = () => { c.remove(); try { localStorage.setItem('edrone-push-dismiss', '1'); } catch {} };
  const on = $('#pc-on'); if (on) on.onclick = async () => { try { await enablePush(); c.remove(); toast('ההתראות הופעלו'); } catch (e) { toast(errText(e, 'ההתראות לא הופעלו — בדקו את הרשאות הטלפון')); } };
}
window.__pushCard = pushCard;
function setTheme(v) { if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; try { localStorage.setItem('edrone-theme', v); } catch {} themeColor(); }
// צבע שורת המצב/הדפדפן = רקע האפליקציה בפועל (בהיר/כהה/בחירה ידנית)
function themeColor() {
  const m = document.querySelectorAll('meta[name="theme-color"]'); if (!m.length) return;
  requestAnimationFrame(() => { const c = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); if (c) m.forEach(x => x.setAttribute('content', c)); });
}
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeColor); } catch {}
let deferredInstall;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; window.__bip = e; installHint(); });
function installHint() {
  const box = $('#install'); if (!box || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  box.innerHTML = `<div class="lrow"><span class="mic">${icon('home', 20)}</span><span class="grow"><b>התקנה במסך הבית</b>${ios ? '<small>שיתוף ← הוסף למסך הבית</small>' : ''}</span>${deferredInstall ? '<button class="btn ghost sm" id="inst">התקנה</button>' : ''}</div>`;
  const b = $('#inst'); if (b) b.onclick = async () => { deferredInstall.prompt(); deferredInstall = null; box.innerHTML = ''; };
}

// ---------- ניתוב ----------
// מספר ניווט: מסך איטי שסיים (או נכשל) אחרי שהמשתמש כבר עבר מסך — לא כותב על המסך החדש
let navSeq = 0;
export const navToken = () => navSeq;
// ---------- מעבר בין מסכים: החלקה קצרה של התוכן (מסך חדש נכנס משמאל, חזרה — מימין), דהייה בין לשוניות ----------
const isRootHash = h => { const s = (h || '').replace(/^#\/?/, '').split('/'); return s.length === 1 && TABS.some(t => t.k === s[0]); };
let lastHash = null, rtObs = null, rtT = 0;
addEventListener('edrone:rehash', () => { if (lastHash != null) lastHash = location.hash || '#/'; });   // replaceHash בלי רינדור (מסננים בכתובת): החזרה תמצא את מקום הגלילה
function transition(kind) {
  rtObs?.disconnect(); clearTimeout(rtT); app.classList.remove('rt-fwd', 'rt-back', 'rt-fade');
  if (!kind || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // הקלאס נכנס רק כשהתוכן החדש נכתב (MutationObserver = לפני הציור), כך שהמסך הישן לא "מהבהב" בזמן טעינת המודול
  rtObs = new MutationObserver(() => {
    rtObs.disconnect(); rtObs = null; app.classList.add('rt-' + kind);
    rtT = setTimeout(() => app.classList.remove('rt-' + kind), 360);
  });
  rtObs.observe(app, { childList: true });
}
app.addEventListener('animationend', e => { if (e.target.parentElement === app && /^rt/.test(e.animationName)) { clearTimeout(rtT); app.classList.remove('rt-fwd', 'rt-back', 'rt-fade'); } });
const NOANIM = { noAnim: true }, REFRESH = { noAnim: true, refresh: true };   // REFRESH = משיכה לרענון: התוכן הנוכחי נשאר עד שהחדש מוכן
// ---------- מסך שכבר ראינו: מוצג מיד (תמונת מצב), והגרסה העדכנית מחליפה אותו כשהיא מוכנה ----------
// חזרה / מעבר בין לשוניות = בלי שלד טעינה ובלי הבהוב, ובאותו מקום גלילה. רק מסכים עם הבר התחתון (לא טפסים)
const SNAP = new Map(), SCROLL = new Map();
const snapKey = h => (h || '#/').replace(/^#\/?/, '').split('/')[0];
function snapSave(h) {
  if (h == null) return;
  SCROLL.set(h, app.scrollTop);
  if (!WITH_NAV.has(snapKey(h)) || document.querySelector('.bar,.composer,.tourfs') || !app.children.length || app.querySelector('.sk,.skel,.boot,.oops')) return;
  SNAP.delete(h); SNAP.set(h, { html: app.innerHTML, y: app.scrollTop, at: Date.now() });
  if (SNAP.size > 14) SNAP.delete(SNAP.keys().next().value);
}
let snapEl = null;
function snapShow(h, keepY) {
  snapEl?.remove(); snapEl = null; app.classList.remove('under');
  const s = SNAP.get(h); if (!s || Date.now() - s.at > 30 * 6e4) return false;
  snapEl = document.createElement('div'); snapEl.id = 'snap'; snapEl.className = 'app snap'; snapEl.setAttribute('aria-hidden', 'true'); snapEl.inert = true;
  snapEl.innerHTML = s.html; app.after(snapEl);   // אחרי #app — חיפוש לפי מזהה מוצא קודם את המסך האמיתי
  snapEl.scrollTop = keepY ? s.y : 0;
  app.classList.add('under');
  // v183: תמונת המצב לא נשארת אף פעם מעל המסך האמיתי (pointer-events:none + #app מוסתר = "נתקע"), גם אם הטעינה נתקעה או ניווט אחר עקף את snapDone
  const mine = snapEl; setTimeout(() => { if (snapEl === mine) { snapEl.remove(); snapEl = null; app.classList.remove('under'); } }, 4000);
  return true;
}
// כשהמסך האמיתי מוכן (בלי שלד) — מחזירים את מקום הגלילה ומורידים את תמונת המצב. לכל היותר 3 שניות
function snapDone(my, y) {
  const t0 = performance.now();
  const tick = () => {
    if (my !== navSeq) return;
    if (app.querySelector('.sk,.skel,.boot') && performance.now() - t0 < 3000) return requestAnimationFrame(tick);
    if (y) app.scrollTop = y;
    if (snapEl) { snapEl.remove(); snapEl = null; }
    app.classList.remove('under');
  };
  requestAnimationFrame(tick);
}
// ---------- מקומות שמורים: מכולה ריקה שמתמלאת אחרי הטעינה (#attn, #pulse, #mytasks…) מקבלת מראש
// את הגובה שהיה לה בפעם הקודמת במסך הזה — התוכן שמתחתיה לא קופץ. נזכר גם בין פתיחות (localStorage)
let SLOTS = {}; try { SLOTS = JSON.parse(localStorage.getItem('edrone-slots') || '{}'); } catch { /* */ }
let slotObs = null, slotSeen = new Set(), slotKey = '';
const isEmptyEl = e => !e.children.length && !e.textContent.trim();
function slotWatch(key) {
  slotObs?.disconnect(); slotSeen = new Set(); slotKey = key;
  const mem = SLOTS[key] || {};
  const fill = e => { const h = mem[e.id]; if (h && !e.dataset.slot) { e.dataset.slot = '1'; e.style.minHeight = h + 'px'; e.style.display = 'block'; } };
  const free = e => { e.style.minHeight = ''; e.style.display = ''; delete e.dataset.slot; };
  slotObs = new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      for (const e of n.id ? [n, ...n.querySelectorAll('[id]')] : n.querySelectorAll('[id]')) if (isEmptyEl(e) && !e.closest('#snap')) { slotSeen.add(e.id); fill(e); }
    }
    app.querySelectorAll('[data-slot]').forEach(e => { if (!isEmptyEl(e)) free(e); });
  });
  slotObs.observe(app, { childList: true, subtree: true });
  clearTimeout(slotWatch.t); slotWatch.t = setTimeout(() => app.querySelectorAll('[data-slot]').forEach(free), 5000);   // נשאר ריק הפעם — משחררים
}
function slotSave() {
  if (!slotKey || !slotSeen.size) return;
  const m = {};
  slotSeen.forEach(id => { const e = app.querySelector('#' + CSS.escape(id)); const h = e && !e.dataset.slot ? e.offsetHeight : 0; if (h > 0 && h < 700) m[id] = h; });
  SLOTS[slotKey] = m; const ks = Object.keys(SLOTS); if (ks.length > 30) delete SLOTS[ks[0]];
  try { localStorage.setItem('edrone-slots', JSON.stringify(SLOTS)); } catch { /* */ }
}
addEventListener('pagehide', slotSave);
document.addEventListener('visibilitychange', () => { if (document.hidden) slotSave(); });
async function route(ev) {
  // מחשב: יום שטח מלוח השיבוץ נפתח במגירה ליד הלוח; מעבר בין פריטים ברשימה+פירוט — רק הפאנל מתחלף
  if (isWs()) {
    const peek = WS.dayPeek(lastHash, location.hash); if (peek) replaceHash(peek, false);
    const c = location.hash || '#/'; WS.active(c); WS.badges(); if (/^#\/?(ops)?$/.test(c)) WS.syncNeeds();
    if (ev !== REFRESH && WS.paneOnly(lastHash, c)) { ++navSeq; lastHash = c; return WS.paneUpdate(c); }
  }
  const my = ++navSeq;
  const cur = location.hash || '#/', d = navDir(), prev = lastHash; noteRoute(cur);
  snapSave(prev); slotSave(); slotWatch(cur.replace(/\/[0-9a-f-]{36}/g, '/:id') + '|' + (state.profile?.role || ''));
  // חזרה או מעבר בין לשוניות — אותו מקום גלילה; מסך חדש — מלמעלה
  const quiet = ev?.noAnim; if (quiet) freshReads();
  const keepY = !quiet && (d === 'back' || (prev != null && isRootHash(cur) && isRootHash(prev) && cur !== prev));
  const snapped = ev === REFRESH ? snapShow(cur, true) : !quiet && d !== 'same' && cur !== prev && snapShow(cur, keepY);
  if (!snapped && snapEl) { snapEl.remove(); snapEl = null; app.classList.remove('under'); }
  transition(snapped || quiet ? '' : !ev ? 'fade' : d === 'same' ? '' : prev != null && isRootHash(cur) && isRootHash(prev) ? 'fade' : d === 'back' ? 'back' : 'fwd');
  lastHash = cur; titleReset();
  // מסך שנתקע על שלד טעינה (קליטה חלשה) — אחרי 15 שניות מציעים לנסות שוב במקום להמתין לנצח
  clearTimeout(route.wd); route.wd = setTimeout(() => { if (my === navSeq && app.querySelector(':scope > .sk, :scope > .stack > .sk') && !app.querySelector('.oops')) app.insertAdjacentHTML('beforeend', oops('הטעינה לוקחת יותר מהרגיל', !navigator.onLine)); }, 15000);
  try { await routeInner(); } catch (e) {
    if (e?.name === 'StaleView' || my !== navSeq) return;
    console.error(e); noteErr(e, 'route');
    if (chunkErr(e)) return;
    app.innerHTML = oops('המסך לא נטען', !navigator.onLine);
  }
  finally {
    if (my === navSeq) { rtObs?.disconnect(); rtObs = null; }   // מסך שלא החליף תוכן — לא מנפישים מאוחר
    if (my === navSeq && (snapped || keepY)) snapDone(my, keepY ? SCROLL.get(cur) || 0 : 0);
  }
}
// כרטיס תקלה ידידותי: בלי הודעת שגיאה טכנית, כפתור אחד שמנסה שוב באותו מסך
function oops(t, off) {
  return `<div class="oops" role="alert"><span class="oops-ic">${icon(off ? 'sync' : 'alert', 28)}</span><b>${off ? 'אין קליטה כרגע' : t}</b><button class="btn primary" data-retry>${icon('sync', 18)} לנסות שוב</button>${t !== 'המסך לא נטען' ? '' : `<a class="oops-home" href="#/">למסך הבית</a>${off ? '' : '<button class="oops-home" data-report>דיווח על הבעיה</button>'}`}</div>`;
}
app.addEventListener('click', e => { if (e.target.closest('[data-retry]')) { haptic('tap'); route(NOANIM); } else if (e.target.closest('[data-report]')) { haptic('tap'); report(); } });
// רטט קצר בבחירה: פעולה ראשית, לשונית, מקטע, צ׳יפ בחירה, מתג (אנדרואיד; באייפון אין API)
document.addEventListener('click', e => { if (e.target.closest?.('.btn.primary,.tabs button,.seg button,.chip[aria-pressed],.sw,.wkd,.rdy[data-rdy]')) haptic('tap'); }, { passive: true });
// קובץ מסך מגרסה קודמת לא נמצא, או מסך חדש שמבקש מ-core.js ישן פונקציה שעוד לא הייתה בו (עדכון באמצע).
// פעם ראשונה: הגרסה הממתינה נכנסת, מטמונים של גרסאות ישנות נמחקים, וטעינה מחדש עם כתובת חדשה — בלי מסך שגיאה.
// שוב תוך דקה: כרטיס "גרסה חדשה מוכנה" עם כפתור שמנקה את הכל וטוען מהשרת (לא לולאת טעינות)
const STALE_RE = /dynamically imported module|Importing a module script failed|error loading dynamically|Importing binding name|does not provide an export named|ambiguous indirect export/i;
let healing = false;   // טעינה מחדש בדרך — שגיאות נוספות באותו דף לא מציגות כרטיס
async function healReload() {
  healing = true;
  try {
    const r = await navigator.serviceWorker?.getRegistration();
    // לא מוחקים מטמונים כאן: הגרסה החדשה אולי עוד מותקנת, ו-activate ב-sw.js מנקה את הישנות בעצמו
    if (r) { await Promise.race([r.update(), new Promise(ok => setTimeout(ok, 4000))]).catch(() => {}); r.waiting?.postMessage('skip'); }
  } catch { /* */ }
  const u = new URL(location.href); u.searchParams.set('r', Date.now().toString(36)); location.replace(u.href);
}
// ניקוי מלא: service worker חדש מתקין את כל הגרסה מהשרת (עד 20 שניות), ורק אז טעינה — הדף נטען כבר עם קבצים בגרסה אחת
async function hardRefresh(b) {
  // בלי קליטה לא מוחקים כלום: האפליקציה השמורה בטלפון היא מה שמחזיק את העבודה בשטח
  const up = await fetch('sw.js?x=' + Date.now(), { cache: 'no-store' }).then(r => r.ok, () => false);
  if (!up) { if (b) b.disabled = false; toast('אין קליטה — נסו שוב'); return; }
  try {
    await Promise.all((await navigator.serviceWorker.getRegistrations()).map(x => x.unregister()));
    await Promise.all((await caches.keys()).filter(k => k.startsWith('edrone-field-v')).map(k => caches.delete(k)));
    const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    await Promise.race([new Promise(ok => { const w = r.installing || r.waiting; if (!w) return ok(); w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') ok(); }); }), new Promise(ok => setTimeout(ok, 20e3))]);
  } catch { /* */ }
  const u = new URL(location.href); u.searchParams.set('r', Date.now().toString(36)); location.replace(u.href);
}
function newVerCard() {
  app.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('sync', 28)}</span><b>גרסה חדשה מוכנה</b><button class="btn primary" data-hard>${icon('sync', 18)} לרענן</button></div>`;
}
app.addEventListener('click', e => { const b = e.target.closest('[data-hard]'); if (!b) return; haptic('tap'); b.disabled = true; hardRefresh(b); });
function chunkErr(e, card = true) {
  if (!STALE_RE.test(String(e?.message || e)) || !navigator.onLine) return false;
  if (healing) return true;
  let tried = false; try { tried = Date.now() - (+sessionStorage.getItem('rr:chunk') || 0) < 60e3; if (!tried) sessionStorage.setItem('rr:chunk', String(Date.now())); } catch { /* */ }
  if (tried) { if (!card) return false; newVerCard(); return true; }
  healReload(); return true;
}
// שגיאה שלא נתפסה בתוך מסך — אם המסך נשאר ריק (מסך לבן), מציגים כרטיס עם "לנסות שוב"
const whiteGuard = () => setTimeout(() => { if (state.profile && !app.children.length) app.innerHTML = oops('המסך לא נטען', !navigator.onLine); }, 50);
addEventListener('error', e => { if (e.error?.name === 'StaleView') { e.preventDefault(); return; } if (e.error || e.message) noteErr(e.error || { message: e.message, stack: `${e.filename}:${e.lineno}:${e.colno}` }); whiteGuard(); });
addEventListener('unhandledrejection', e => { if (e.reason?.name === 'StaleView') { e.preventDefault(); return; } noteErr(e.reason, 'promise'); if (chunkErr(e.reason, false)) return; whiteGuard(); });
// מסך איטי שסיים אחרי שכבר עברו למסך אחר — לא דורס את המסך החדש. כל ניווט מקבל "חלון" משלו ל-#app;
// כתיבה (innerHTML / הוספה) מחלון של ניווט קודם נעצרת בשקט (StaleView), והמסך הישן מפסיק באמצע
let viewSeq = 0;
function viewEl() {
  const my = ++viewSeq;
  const stale = () => { const e = new Error('stale view'); e.name = 'StaleView'; return e; };
  return new Proxy(app, {
    get(t, k) { if (k === 'isConnected') return my === viewSeq && t.isConnected;   // מסך ישן: el.isConnected=false — הבדיקה שהמודולים כבר עושים
      const v = Reflect.get(t, k, t); if (typeof v !== 'function') return v; return (...a) => { if (my !== viewSeq) throw stale(); return v.apply(t, a); }; },   // גם querySelector: מסך ישן לא מוצא (ולא מחליף) רכיבים של המסך החדש
    set(t, k, v) { if (my !== viewSeq && (k === 'innerHTML' || k === 'textContent')) throw stale(); return Reflect.set(t, k, v, t); },
  });
}
// כתובת הרענון (?r=) לא נשארת בשורת הכתובת
if (new URLSearchParams(location.search).has('r')) { const u = new URL(location.href); u.searchParams.delete('r'); history.replaceState(history.state, '', u.href); }
async function routeInner() {
  const app = viewEl();
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if (isLeanRep() && !REP_OK.has(h[0])) { replaceHash('#/sales', false); return routeInner(); }   // איש מכירות: מחוץ לתחום (בית, לו״ז, פרויקטים, אתר…) → הלידים
  app.scrollTop = 0;
  document.querySelectorAll('.bar,.composer,.fabs').forEach(x => x.remove());
  $('#sheet').hidden = true;
  // מסך שורש של לשונית (בלי תת-נתיב) — בלי כפתור חזרה בכותרת
  if (h.length === 1 && tabs().some(t => t.k === h[0] && t.ok())) document.body.dataset.root = ''; else delete document.body.dataset.root;
  if (isLeanRep()) nav(true, h[0] === 'opp' ? 'sales' : h[0] === 'me' || h[0] === 'client' || h[0] === 'clients' ? 'menu' : h[0]);
  else if (isPartner() && !['branches', 'schedule', 'dispatch', 'today'].includes(h[0]) && BR?.branchOf(h[0])) nav(WITH_NAV.has(h[0]), 'branches');   // rc185: שותף בתוך ענף — הלשונית "ענפים"
  else nav(WITH_NAV.has(h[0]), h[0] === 'ops' ? '' : h[0] === 'dispatch' ? 'schedule' : h[0] === 'p' ? 'projects' : ['client', 'clients'].includes(h[0]) ? 'menu' : h[0] === 'alerts' || h[0] === 'tasks' ? '' : h[0] === 'my' ? (isManager() ? '' : 'schedule') : h[0] === 'reports' ? 'menu' : ['logs', 'specs', 'equipment', 'admin', 'hours', 'attendance', 'myfile', 'staff', 'purchase', 'expenses', 'kb', 'news', 'requests', 'myreports', 'weather', 'costs', 'pcost', 'sales', 'bids', 'opp'].includes(h[0]) ? 'menu' : h[0]);
  // מסך בלי הרשאה — מסך אחד אחיד (כותרת, חזרה, הסבר קצר), בלי לטעון את המודול
  const deny = () => { app.innerHTML = `<header class="phead">${backBtn('#/')}</header><div class="empty-card"><span class="ei">${icon('shield', 26)}</span><span><b>אין לך גישה למסך הזה</b><small>אם צריך, המשרד יעדכן את ההרשאות</small></span></div>`; return false; };
  const guard = m => can(m) || deny();
  const MGR = { attendance: 1, dispatch: 1, staff: 1, files: 1 };   // client-report: הבדיקה במודול (מנהל או ראש צוות)
  if (MGR[h[0]] && !isManager()) return deny();
  if (['clients', 'client'].includes(h[0]) && !(isManager() || hasSales())) return deny();   // rc181: תיק לקוח — מנהל או מכירות (נציג: הלקוחות שלו, RLS)
  if (h[0] === 'activity' && state.profile.role !== 'admin') return deny();
  if (['sales', 'opp'].includes(h[0]) && !hasSales()) return deny();   // מכירות: שותפים ואיש מכירות (db/188 my_sales_access). admin שאינו שותף לא נכנס
  // מצגות: אותו שער, בתוך המודול (decks.js) — admin שאינו שותף מקבל "שותפים בלבד"
  if (h[0] === 'bids' && !isPartner()) return deny();   // מכרזים ומענקים: שותפים בלבד
  const home = () => import('./modules/home.js');
  switch (h[0]) {
    case '': if (isPartner()) return (await import('./modules/mgmt.js')).renderMgmt(app);   // rc185: הבית של השותפים = מסך ההנהלה. בית התפעול: #/ops
      return (await home()).renderHome(app);
    case 'cash': if (!isPartner()) { replaceHash('#/', false); return routeInner(); } return (await import('./modules/cash.js')).renderCash(app, h[1] || '', h[2] || '');   // כ-cash: לא שותף חוזר לבית בשקט
    case 'mgmt': if (!isPartner()) return deny(); return (await import('./modules/mgmt.js')).renderMgmt(app);
    case 'auto': if (!isPartner()) return deny(); return (await import('./modules/auto.js')).renderAuto(app);   // 458: מה קורה לבד
    case 'flow': return (await import('./modules/flow.js')).renderFlow(app, h[1]);   // 459: לוח העבודה לפי מצב (השרת אוכף מי רואה מה)
    case 'air': return (await import('./modules/airspace.js')).renderAirspace(app, h[1]);   // 477: אזור מוגבל לטיסה (השרת בודק הרשאה)
    case 'invoice': if (!isPartner()) return deny(); return (await import('./modules/invoice.js')).renderInvoice(app, h[1]);   // 471: הכנת חשבונית
    case 'money': if (!isPartner()) return deny(); return (await import('./modules/money.js')).renderMoney(app, h[1]);   // 472: מה לגבות ומה לקשר
    case 'forms': return (await import('./modules/forms.js')).renderForms(app, h[1], h[2]);   // 470: טפסים (השרת אוכף מי רואה מה)
    case 'form': { const m = await import('./modules/forms.js'); return h[1] === 'new' ? m.renderFill(app, h[2], h[3], h[4]) : m.renderSub(app, h[1]); }
    case 'issues': if (!isManager()) return deny(); return (await import('./modules/issues.js')).renderIssues(app);   // 468: תקלות וחוסרים פתוחים
    case 'sreq': return (await import('./modules/survey-req.js')).renderSurveyQueue(app);   // 393: בקשות אפיון (המאשר: שותף / ops_survey_notify — השרת אוכף)
    case 'branches': if (!isPartner()) return deny(); return (await import('./modules/mgmt.js')).renderBranches(app);
    case 'ops': return (await import('./modules/ops.js')).renderOps(app);
    case 'live': if (!isManager()) return deny(); return (await import('./modules/live.js')).renderLive(app);
    case 'desk': if (!isManager()) return deny(); return (await import('./modules/desk.js')).renderDesk(app, h.slice(1).join('/'));   // שולחן ניהול (מחשב)
    case 'wizard': if (!isManager()) return deny(); return (await import('./modules/wizard.js')).renderWizard(app, h[1]);   // הקוסם — הצעת שיבוץ לשבוע
    case 'compliance': if (!isManager()) return deny(); return (await import('./modules/compliance.js')).renderCompliance(app);
    case 'schedule': case 'today': return (await home()).renderSchedule(app);
    case 'my': return (await import('./modules/agenda.js')).renderMy(app);   // הלו״ז שלי — לכל תפקיד (עובד: גם הלשונית לו״ז)
    case 'alerts': return (await home()).renderAlerts(app);
    case 'reports': return (await home()).renderReports(app);
    case 'inbox': return (await import('./modules/inbox.js')).renderInbox(app);
    case 'c': return (await import('./modules/inbox.js')).renderConversation(app, h[1]);
    case 'menu': case 'me': return renderMenu();
    case 'hours': return (await import('./modules/attendance.js')).renderHours(app, null, h[1]);
    case 'attendance': { const m = await import('./modules/attendance.js'); if (h[1] === 'm' || !h[1]) return m.renderAttendance(app, h[2]); return m.renderHours(app, h[1], h[2]); }
    case 'purchase': if (guard('purchase')) { await (await import('./modules/purchase.js')).renderPurchase(app); } return;
    case 'dispatch': { await (await import('./modules/dispatch.js')).renderDispatch(app, h[1]); if (isWs() && h[2] === 'd' && /^[0-9a-f-]{36}$/.test(h[3] || '')) WS.drawerDay(h[3], h[1] || ''); return; }
    case 'master-report': if (!isManager()) return deny(); return (await import('./modules/master.js')).renderMaster(app, h[1]);   // דוח ראשי — פנימי, מנהלים
    case 'client-report': { const m = await import('./modules/clientreport.js'); return h[2] === 'w' ? m.renderWeeklyUpdate(app, h[1], h[3], h[4] === 's') : m.renderClientReport(app, h[1]); }   // w = עדכון שבועי ללקוח
    case 'pcost': { if (!seesMoney()) return deny(); const m = await import('./modules/pcost.js'); return h[1] === 'p' && /^[0-9a-f-]{36}$/.test(h[2] || '') ? m.renderProjectPnl(app, h[2]) : m.renderCostQueue(app); }   // שיוך עלויות + רווחיות — שותפים (db/395)
    case 'costs': if (!can('finance')) return deny(); return (await import('./modules/costs.js')).renderCosts(app, h[1]);   // עלויות — כספים בלבד (db/129)
    case 'kb': { const m = await import('./modules/knowledge.js'); return h[1] === 'c' ? m.renderKb(app, decodeURIComponent(h[2] || '')) : h[1] ? m.renderKbItem(app, h[1]) : m.renderKb(app); }
    case 'onboarding': return (await import('./modules/onboarding.js')).renderOnboarding(app);
    case 'logs': if (!seesLogs()) return deny(); return (await import('./modules/logs.js')).renderLogs(app, h[1] || null, h[2] || null);   // 403
    case 'news': return (await import('./modules/news.js')).renderNews(app);
    case 'requests': if (h[1] === 'rep' && h[2]) return replaceHash('#/myreports/' + h[2]);   // התראות "תוקן"/"תשובה" (notify) — לדיווחים שלי
      await (await import('./modules/news.js')).renderRequests(app); if (h[1] === 'new') $('#rn')?.click(); return;
    case 'myreports': return (await import('./modules/appreports.js')).renderMyReports(app, h[1]);   // הדיווחים שלי (#/myreports/<id> = לפתוח דיווח)
    case 'weather': return (await import('./modules/weather.js')).renderWeather(app, h[1] || '');
    case 'sales': if (['tenders', 'grants'].includes(h[1]) && isPartner()) { replaceHash('#/bids/' + h[1], false); return (await import('./modules/sales.js')).renderBids(app, h[1]); }   // קישורים ישנים
      return (await import('./modules/sales.js')).renderSales(app, h[1] || null, h[2] || null);   // 20/12: בלי לשונית = ברירת המחדל לפי תפקיד (שותף: תמונת מצב)   // #/sales/team/<משתמש>
    case 'bids': return (await import('./modules/sales.js')).renderBids(app, h[1] || 'today');
    case 'find': return (await import('./lib/hub.js')).renderFind(app);   // 496: חיפוש אחד לכל עבודה
    case 'opp': return (await import('./modules/sales.js')).renderOpp(app, h[1], { sec: h[2] || '' });
    case 'fill': if (!hasSales()) return deny(); return (await import('./modules/datafill.js')).renderFill(app, h[1] || '');   // 410: שותף — הכל; נציג — הלידים שלו
    case 'lists': if (!isPartner()) return deny(); return (await import('./modules/lists.js')).renderLists(app, h[1] || '');
    case 'clients': return (await import('./modules/clients.js')).renderClients(app);
    case 'client': return (await import('./modules/clients.js')).renderClient(app, h[1], h[2] || '');   // #/client/<id>/<חלק> (rc181)
    case 'activity': return (await import('./modules/activity.js')).renderActivity(app, h[1] || '');
    case 'decks': return (await import('./modules/decks.js')).renderDecks(app, h[1] || '');   // מעקב מצגות — #/decks/<link> נפתח מהתראה
    case 'tour': return (await import('./modules/tour.js')).renderTour(app, h[1] || 'ops');
    case 'plan': if (guard('projects')) return (await import('./modules/plan.js')).renderPlan(app, h[1], h[2] === 'print'); return;
    case 'visit': { const m = await import('./modules/visits.js'); return h[1] === 'new' ? m.renderVisitForm(app, h[2]) : h[1] === 'edit' ? m.renderVisitForm(app, h[2], h[3]) : h[2] === 'report' ? m.renderVisitReport(app, h[1]) : h[2] === 'fix' ? m.renderRepairProtocol(app, h[1]) : m.renderVisit(app, h[1]); }
    case 'expenses': await (await import('./modules/expenses.js')).renderExpenses(app); return;
    case 'tasks': return (await import('./modules/tasks.js')).renderTasks(app, h[1]);   // rc176: היום / הבא / לשיוך / שלחתי (במחשב: שלוש עמודות)
    case 'task': return (await import('./modules/tasks.js')).renderTask(app, h[1]);     // כרטיס משימה + שרשור (התראה: #/task/<id>)
    case 'myfile': return (await import('./modules/files.js')).renderMyFile(app);
    case 'staff': case 'files': { const m = await import('./modules/staff.js'); return h[1] ? m.renderEmployee(app, h[1], h[2]) : m.renderStaff(app); }
    case 'signoff': return (await import('./modules/signoff.js')).renderSignoff(app, h[1], h[2] || null);   // #/signoff/<project>[/<work_day>]
    case 'summary': return (await import('./modules/reports.js')).renderSummary(app, h[1]);
    case 'day': return (await import('./modules/today.js')).renderDay(app, h[1]);
    case 'projects': if (guard('projects')) return isWs() ? WS.projectsMD(app, h[1] || null, h[2] || null) : (await import('./modules/projects.js')).renderProjects(app); return;   // מחשב: רשימה + פרויקט בפאנל
    case 'p': if (guard('projects')) return (await import('./modules/projects.js')).renderProject(app, h[1], h[2] || 'o'); return;
    case 'eq': return (await import('./modules/eq.js')).renderEq(app, h[1], h[2]);   // rc190: כרטיס כלי מה-QR (כל משתמש פעיל) · #/eq/print מדבקות
    case 'equipment': if (guard('equipment')) return (await import('./modules/equipment.js')).renderEquipment(app); return;
    case 'specs': if (guard('specs')) return (await import('./modules/specs.js')).renderSites(app); return;
    case 'site': if (guard('specs')) return (await import('./modules/specs.js')).renderSite(app, h[1], h[2] === 'chat' ? 'c' : 'b', h[2] === 'go'); return;
    case 'b': if (guard('specs')) return (await import('./modules/specs.js')).renderBuilding(app, h[1], h[2]); return;
    case 'admin': if (h[1] === 'reports') return state.profile.role === 'admin' ? (await import('./modules/appreports.js')).renderAppReports(app, h[2]) : deny();   // דיווחי תקלות — שותפים בלבד (db/151). h[2] = דיווח לפתוח (התראה, db/158)
      if (guard('admin')) return (await import('./modules/admin.js')).renderAdmin(app); return;
    default: {
      // מסך שהגרסה הטעונה לא מכירה = גרסה חדשה כבר באוויר. טוענים מחדש פעם אחת באותו מסך, ולא זורקים לבית
      const k = 'rr:' + h[0]; let tried = false; try { tried = sessionStorage.getItem(k) === '1'; sessionStorage.setItem(k, '1'); } catch { /* */ }
      if (!tried) { location.reload(); return; }
      location.hash = '#/';
    }
  }
}

// תחזית מראש לכל האתרים הפתוחים (בקשה אחת). ה-service worker שומר לכל אתר בנפרד — כל מסך מקבל תחזית מיידית
async function wxWarm() {
  if (!navigator.onLine || !state.profile) return;
  try {
    const { data } = await sb.from('projects').select('id,site_id,lat,lng,sites(lat,lng,classification)').neq('monday_group', 'group_mm5052gw').limit(150);
    const S = [...new Map((data || []).map(p => { const la = p.sites?.lat ?? p.lat, ln = p.sites?.lng ?? p.lng; return la != null && ln != null ? [p.site_id || p.id, { id: p.site_id || p.id, lat: la, lng: ln, classification: p.sites?.classification }] : null; }).filter(Boolean)).values()];
    const wx = await import('./lib/wx.js');
    wx.kpSeries().catch(() => {});
    for (let i = 0; i < S.length; i += 50) await wx.forecast(S.slice(i, i + 50)).catch(() => {});
  } catch { /* */ }
}
async function boot(how = 'open') {
  try { const t = localStorage.getItem('edrone-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
  if (!(await loadMe())) return renderLogin(popOutMsg());
  if (!state.profile.is_active) return forceOut();
  await loadSalesAccess().catch(() => {});
  BR = await import('./lib/branches.js').catch(() => null);
  await wsSync().catch(e => console.error(e));
  WIDE.addEventListener('change', () => wsSync().then(() => route(NOANIM)).catch(() => {}));
  addEventListener('hashchange', route);
  import('./lib/sharebox.js').then(m => m.mountShare(app)).catch(noteErr);   // שיתוף מכל מסך (אביחי 20/12)
  updateNet(); flush(); route(); themeColor();
  import('./modules/welcome.js').then(m => m.maybeWelcome()).catch(() => {});
  // בזמן מת: טעינה מוקדמת של מסכי הלשוניות — מעבר ראשון בין לשוניות בלי המתנה לקובץ
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
  idle(() => ['home', 'projects', 'inbox', 'today', 'reports', 'ops'].forEach((m, i) => setTimeout(() => import(`./modules/${m}.js`).catch(() => {}), i * 120)), { timeout: 4000 });
  setTimeout(() => idle(wxWarm, { timeout: 5000 }), 6000);
  setInterval(() => { if (document.visibilityState === 'visible') wxWarm(); }, 25 * 6e4);
  import('./lib/track.js').then(m => m.startTracking(how)).catch(() => {});
  // בקשת אחסון קבוע — כדי שהטלפון לא ימחק נתונים שעוד לא נשלחו
  try { navigator.storage?.persist?.(); } catch {}
}
// החיבור פג (לא יציאה יזומה) — חוזרים למסך כניסה עם הטלפון שמור, ואחרי הכניסה לאותו מסך שהיינו בו
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') renderLogin(window.__signingOut ? '' : 'החיבור פג — נכנסים שוב'); });
// גרסה חדשה: ה-service worker מתעדכן ברקע, והאפליקציה נטענת מחדש פעם אחת (רק אם לא באמצע טופס/שיחה)
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return; reloaded = true;
    if (document.querySelector('.bar,.composer,.modal')) { toast('גרסה חדשה מוכנה — תיטען במעבר המסך הבא'); addEventListener('hashchange', () => location.reload(), { once: true }); }
    else location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }); }).catch(() => {});
  // גרסה תקועה: אם בשרת יש גרסה חדשה והטלפון עדיין על ישנה אחרי דקה — כפתור "עדכן עכשיו" (מנקה את הגרסה השמורה וטוען מחדש)
  let lastChk = 0;
  const stuckChk = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastChk < 10 * 6e4 || !navigator.onLine) return; lastChk = Date.now();
    try {
      const remote = ((await (await fetch('sw.js?x=' + Date.now(), { cache: 'no-store' })).text()).match(/VERSION = '([^']+)'/) || [])[1];
      const ctl = navigator.serviceWorker.controller; if (!remote || !ctl) return;
      const mine = await new Promise(ok => { const t = setTimeout(() => ok(''), 2500);
        navigator.serviceWorker.addEventListener('message', function h(e) { if (e.data?.ver) { clearTimeout(t); navigator.serviceWorker.removeEventListener('message', h); ok(e.data.ver); } });
        ctl.postMessage('ver'); });
      if (mine === remote) return;
      await new Promise(ok => setTimeout(ok, 60e3));
      if (navigator.serviceWorker.controller !== ctl || document.getElementById('vstuck')) return;
      const b = document.createElement('button'); b.id = 'vstuck'; b.type = 'button'; b.className = 'vstuck'; b.textContent = 'יש גרסה חדשה · לחץ לעדכון';
      b.onclick = async () => { b.disabled = true; const t = b.textContent; b.textContent = 'מעדכן…'; await hardRefresh(b); b.textContent = t; };
      document.body.appendChild(b);
    } catch { /* */ }
  };
  setTimeout(stuckChk, 15e3); document.addEventListener('visibilitychange', stuckChk);
}
// ---------- כותרת מתכווצת: כשהכותרת הגדולה יוצאת מהמסך — סרגל עליון דק עם השם (וחץ חזרה) ----------
const ct = document.createElement('div'); ct.id = 'ctitle'; ct.className = 'ctitle'; ct.setAttribute('aria-hidden', 'true');
ct.innerHTML = '<span class="ct-s"></span><b class="ct-t"></b><span class="ct-e"></span>';
document.body.appendChild(ct);
let ctSrc = null, ctOn = false, ctRaf = 0, ctH = 0;
const ctFind = () => app.querySelector(':scope > .phead:not(.sticky) h1, :scope > .hhead h1, :scope > .phero .ph-bottom > b');
function ctFill() {
  $('.ct-t', ct).textContent = (ctSrc.textContent || '').trim();
  const hd = ctSrc.closest('.phead,.hhead,.phero'), b = hd?.querySelector('a.back'), s = $('.ct-s', ct);
  const show = b && (hd.classList.contains('phero') || !document.body.hasAttribute('data-root'));
  s.innerHTML = show ? `<a class="back" href="${esc(b.getAttribute('href') || '#/')}" tabindex="-1"${b.dataset.hard ? ' data-hard="1"' : ''}${b.dataset.up ? ' data-up="1"' : ''}>${icon('back', 20)}</a>` : '';
  // חץ עם handler משלו (אפיון: שמירה לפני יציאה, href ריק) — הלחיצה בסרגל הדק מפעילה את המקורי
  const c = s.firstElementChild; if (c && b.onclick) c.onclick = e => { e.preventDefault(); e.stopPropagation(); b.click(); };
}
function ctCheck() {
  ctRaf = 0;
  if (!ctSrc || !ctSrc.isConnected) ctSrc = ctFind();
  if (!ctH) ctH = ct.offsetHeight || 44;
  const on = !!ctSrc && app.scrollTop > 8 && ctSrc.getBoundingClientRect().bottom < ctH;
  if (on && !ctOn) ctFill();
  if (on !== ctOn) { ctOn = on; document.body.classList.toggle('ct-on', on); }
  document.body.classList.toggle('scrl', app.scrollTop > 4);
}
function titleReset() { ctSrc = null; document.body.classList.remove('scrl'); if (ctOn) { ctOn = false; document.body.classList.remove('ct-on'); } }
app.addEventListener('scroll', () => { if (!ctRaf) ctRaf = requestAnimationFrame(ctCheck); }, { passive: true });
addEventListener('resize', () => { ctH = 0; }, { passive: true });

// ---------- משיכה לרענון (מסכים עם הבר התחתון) ----------
// מאזינים פסיביים בלבד — לא חוסמים גלילה; באייפון הקפיצה הטבעית נשארת, באנדרואיד המחוון לבד
const ptr = document.createElement('div'); ptr.id = 'ptr'; ptr.className = 'ptr'; ptr.setAttribute('aria-hidden', 'true');
ptr.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/></svg>';
document.body.appendChild(ptr);
{
  const TH = 64, NOPTR = 'input,textarea,select,canvas,.mapbox,.wxmap,.leaflet-container,.sig,.sigpad,.rail,.dwrap,.scroll-x,.wxhours,.facades,[data-noptr]';
  let y0 = null, x0 = 0, decided = false, armed = false, busy = false, raf = 0, dist = 0;
  const paint = () => { raf = 0; ptr.style.transform = `translate3d(-50%,${dist}px,0) rotate(${dist * 4}deg)`; ptr.style.opacity = Math.min(1, dist / TH); };
  const hide = () => { ptr.classList.remove('armed', 'spin', 'drag'); ptr.style.transform = ''; ptr.style.opacity = ''; dist = 0; armed = false; };
  const allowed = () => document.body.classList.contains('has-nav') && !document.querySelector('.bar,.composer,.tourfs') && $('#sheet').hidden;
  app.addEventListener('touchstart', e => {
    y0 = null;
    if (busy || e.touches.length !== 1 || app.scrollTop > 0 || !allowed() || e.target.closest?.(NOPTR)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; decided = false;
  }, { passive: true });
  app.addEventListener('touchmove', e => {
    if (y0 == null) return;
    const t = e.touches[0], dy = t.clientY - y0, dx = t.clientX - x0;
    if (!decided) { if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return; decided = true; if (dy <= 0 || Math.abs(dx) > dy) { y0 = null; return; } ptr.classList.add('drag'); }
    if (app.scrollTop > 0 || dy <= 0) { y0 = null; hide(); return; }
    dist = Math.min(TH * 1.5, dy * .5);
    const a = dist >= TH; if (a !== armed) { armed = a; ptr.classList.toggle('armed', a); if (a) haptic('light'); }
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });
  const end = async e => {
    if (y0 == null) return; y0 = null; ptr.classList.remove('drag');
    if (!armed || e.type === 'touchcancel') { hide(); return; }
    busy = true; ptr.classList.add('spin'); ptr.style.transform = `translate3d(-50%,${TH}px,0)`; ptr.style.opacity = 1;
    const t0 = Date.now();
    try { await Promise.race([route(REFRESH), new Promise(r => setTimeout(r, 10000))]); haptic('light'); } catch { /* */ }
    setTimeout(() => { hide(); busy = false; }, Math.max(0, 450 - (Date.now() - t0)));
  };
  app.addEventListener('touchend', end, { passive: true });
  app.addEventListener('touchcancel', end, { passive: true });
}

// כל חץ חזרה באפליקציה = המסך הקודם בפועל; כשאין (נכנסו מקישור/התראה) — ה-href הוא מסך האב, בהחלפה
initNav();
// באג אייפון (אפליקציית מסך הבית): אחרי שהמקלדת נסגרת המסך נשאר מכווץ — פס מת מתחת לבר התחתון עד סגירת האפליקציה.
// מזהים (הגובה ירד מתחת למקסימום שנמדד / לגובה המסך) ומכריחים מדידה מחדש בהסתרה והחזרה רגעית של התוכן.
{
  let maxVH = innerHeight;
  addEventListener('resize', () => { if (innerWidth < innerHeight && !zoomed()) maxVH = Math.max(maxVH, innerHeight); });
  // v183 (דיווח 10/12, "לא מצליח לגלול, נתקע"): דף מוגדל (צביטה, או הגדלה אוטומטית של iOS בשדה קטן מ-16px) הוא לא מקלדת.
  // בהגדלה innerHeight קטן וכל הזזה של התצוגה מפעילה scroll — הריפוי החזיר ל-0 והסתיר/החזיר את #app באמצע המחווה, והגלילה מתה
  const zoomed = () => (window.visualViewport?.scale || 1) > 1.01;
  const heal = () => {
    if (zoomed()) return;
    // הדף עצמו לא אמור לגלול (רק #app). אם iOS הזיז אותו (מקלדת/פוקוס) — הכותרת עולה מתחת לשורת הסטטוס והבר התחתון נחתך
    if (scrollY || document.documentElement.scrollTop || document.body.scrollTop) { scrollTo(0, 0); document.body.scrollTop = 0; }
    if (innerWidth > innerHeight || maxVH - innerHeight <= 4) return;
    const els = [app, document.getElementById('tabbar')].filter(Boolean), st = app.scrollTop;
    els.forEach(e => e.style.display = 'none'); void document.body.offsetHeight; els.forEach(e => e.style.display = '');
    app.scrollTop = st;
  };
  document.addEventListener('focusout', e => { if (e.target.matches?.('input,textarea,select,[contenteditable]')) { setTimeout(heal, 140); setTimeout(heal, 600); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(heal, 300); });
  const typing = () => document.activeElement?.matches?.('input,textarea,select,[contenteditable]');   // בזמן הקלדה iOS מזיז בכוונה — לא נוגעים
  window.visualViewport?.addEventListener('resize', () => setTimeout(() => { if (!typing()) heal(); }, 200), { passive: true });
  addEventListener('scroll', () => { if (!typing()) heal(); }, { passive: true });
  addEventListener('pageshow', () => setTimeout(heal, 300));
  setTimeout(heal, 500);
}
// אנשי קשר מכל שורה (469): נתפס לפני הקישור / הכפתור של השורה עצמה
// טופס מכל חלון (470): data-forms="ctx:ref"
addEventListener('click', e => { const b = e.target.closest?.('[data-forms]'); if (!b) return; e.preventDefault(); e.stopPropagation(); haptic('tap'); const [c, r] = b.dataset.forms.split(':'); import('./lib/forms.js').then(m => m.chooseForm(c, r)).catch(er => { noteErr(er); toast('לא נפתח — נסו שוב'); }); }, true);
const ppl = e => { const b = e.target.closest?.('[data-ppl]'); if (!b || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault(); e.stopImmediatePropagation(); haptic('tap'); import('./lib/people.js').then(m => m.peopleSheet(b.dataset.ppl)); };
document.addEventListener('click', ppl, true); document.addEventListener('keydown', ppl, true);
document.addEventListener('click', e => {
  const a = e.target.closest('a.back'); if (!a || e.defaultPrevented || a.dataset.hard) return;
  e.preventDefault(); if (a.dataset.up) goUp(a.getAttribute('href')); else goBack(a.getAttribute('href') || '#/');   // data-up: חזרה למסך האב (יום שטח → הפרויקט), גם כשהגיעו מהבית
});
boot();
