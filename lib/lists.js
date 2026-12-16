// רשימות עסקיות שנערכות מהאפליקציה (#/lists) בלי גרסה. db/410: app_lists.
// מקור אחד לכל רשימה: הטבלה בשרת → העותק האחרון במכשיר → הקבועים כאן (בלי קליטה, או לפני db/410).
// liveList(k)   = מערך [[קוד, תווית]] של הפעילים. אותו מערך מתעדכן במקום, כך שהמסך הבא שנפתח כבר רואה את השינוי.
// liveLabels(k) = {קוד: תווית} של כולם, גם מוסתרים: רשומה ישנה תמיד מציגה את השם.
// isPersonal(k,c) = סיבה שנוגעת לאדם (הסימון ברשימה, לא ניחוש מהשם): בלי הערה חופשית. נאכף גם בשרת.
// svcName(t)    = השם הנוכחי של שירות, גם כשבליד כתוב שם ישן (service_catalog.aliases, כמו service_canon). הליד עצמו לא משוכתב.
// onLists(fn)   = נקרא אחרי שינוי (sales.js מנקה את מטמון השירותים והנוסחים, gates.js טוען שוב את סיבות ההפסד)
import { sb } from './core.js';

const DEF = {
  lead_source: [['referral', 'הפניה'], ['existing_client', 'לקוח קיים'], ['cold', 'יוזמה/קר'], ['website', 'אתר'], ['phone', 'טלפון'], ['linkedin', 'לינקדאין'], ['exhibition', 'תערוכה'], ['tender', 'מכרז'], ['other', 'אחר']],
  trial_result: [['criteria', 'לא עמד במדדים'], ['surface', 'מצב המשטח'], ['no_buyer', 'אין מי שקונה'], ['no_budget', 'אין תקציב'], ['went_tender', 'הלך למכרז'], ['other', 'אחר']],
  gate_fold: [['quality', 'איכות'], ['surface', 'מצב המשטח'], ['access', 'גישה'], ['client_withdrew', 'הלקוח חזר בו'], ['other', 'אחר']],
  day_cancel: [['wind', 'רוח / מזג אוויר'], ['access', 'לקוח וגישה'], ['equipment', 'ציוד'], ['permit', 'היתר'], ['safety', 'בטיחות'], ['crew', 'צוות'], ['overplan', 'תכנון יתר']],
};
const EXTRA = { lead_source: { unknown: 'לא ידוע · להשלמה' } };
const LS = 'edrone-lists-v2', L = {}, N = {}, FN = new Set(), PERS = new Set(['day_cancel/crew']);
const nrm = s => String(s || '').toLowerCase().replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();
let SV = new Map();
let at = 0, busy = null;

for (const k of Object.keys(DEF)) { L[k] = DEF[k].map(x => [...x]); N[k] = { ...Object.fromEntries(DEF[k]), ...EXTRA[k] }; }
export const liveList = k => L[k];
export const liveLabels = k => N[k];
export const defaults = k => DEF[k];
export const isPersonal = (k, c) => PERS.has(`${k}/${c}`);
export const svcName = t => SV.get(nrm(t)) || t;
export const onLists = fn => { FN.add(fn); return () => FN.delete(fn); };

function apply({ rows = [], svc = [] }) {
  // שם קודם לכינוי, פעיל קודם למוסתר
  const S = [...svc].sort((a, b) => b.active - a.active), M = new Map();
  for (const s of S) if (!M.has(nrm(s.name))) M.set(nrm(s.name), s.name);
  for (const s of S) for (const a of s.aliases || []) if (!M.has(nrm(a))) M.set(nrm(a), s.name);
  if (svc.length) SV = M;
  for (const r of rows) PERS[r.personal ? 'add' : 'delete'](`${r.list}/${r.code}`);
  for (const k of Object.keys(DEF)) {
    const R = rows.filter(r => r.list === k).sort((a, b) => a.sort - b.sort || String(a.code).localeCompare(String(b.code)));
    const on = R.filter(r => r.active); if (!on.length) continue;   // בלי נתונים: נשאר מה שיש
    L[k].splice(0, L[k].length, ...on.map(r => [r.code, r.label]));
    for (const r of R) N[k][r.code] = r.label;
  }
}
const tell = () => FN.forEach(f => { try { f(); } catch { /* */ } });
try { const c = JSON.parse(localStorage.getItem(LS) || 'null'); if (c) apply(c); } catch { /* */ }

// force: אחרי שמירה במסך הרשימות. אחרת: לכל היותר פעם בעשר דקות
export function loadLists(force = false) {
  if (!navigator.onLine || (!force && Date.now() - at < 6e5)) return Promise.resolve();
  if (busy && !force) return busy;
  at = Date.now();
  return busy = Promise.all([sb.from('app_lists').select('list,code,label,active,sort,personal'), sb.from('service_catalog').select('name,aliases,active,sort').order('sort')]).then(([a, v]) => {
    if (a.error || v.error) at = 0;   // לפני כניסה / תקלה: לנסות שוב בפעם הבאה
    if (!a.data?.length && !v.data?.length) return;
    let was = ''; try { was = localStorage.getItem(LS) || ''; } catch { /* */ }
    let old = {}; try { old = JSON.parse(was) || {}; } catch { /* */ }
    const c = { rows: a.data?.length ? a.data : old.rows || [], svc: v.data?.length ? v.data : old.svc || [] }, s = JSON.stringify(c);
    try { localStorage.setItem(LS, s); } catch { /* */ }
    if (s !== was) apply(c);
    if (s !== was || force) tell();
  }, () => { at = 0; }).finally(() => { busy = null; });
}
loadLists();
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLists(); });
