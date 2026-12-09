// מזג אוויר לפי מיקום — רכיב משותף: תחזית שעתית (open-meteo), Kp (NOAA), ספים ופסק טיסה. משמש את מסך "מזג אוויר וטיסה"
// ואת פעולות התפעול: פרויקט, לוח שיבוץ, היום בשטח, יום השטח של הצוות.
import { esc, isManager, icon } from './core.js';

export const ARCH = 'group_mm5052gw';
// ספים: [גבולי, עצירה]
export const T = { w: [18, 25], g: [28, 35], r: [0.3, 2], p: [30, 60], kp: [4, 5] };
export const lvl = (v, [a, b]) => v == null ? 0 : v >= b ? 2 : v >= a ? 1 : 0;
export const VERDICT = ['טוב לטיסה', 'גבולי — לשים לב', 'לא לטוס'];
const cacheGet = (k, min = 20) => { try { const x = JSON.parse(localStorage.getItem(k) || 'null'); return x && Date.now() - x.t < min * 6e4 ? x.v : null; } catch { return null; } };
const cachePut = (k, v) => { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), v })); } catch { /* */ } };

// Kp (NOAA SWPC): תחזית 3 ימים (כולל משוער), והמדידה בפועל דורסת את מה שכבר נמדד. כל מקור שנכשל — ממשיכים עם השני
const kpRows = async u => { try { return await (await fetch('https://services.swpc.noaa.gov/products/' + u)).json(); } catch { return []; } };
export async function kpSeries() {
  const c = cacheGet('wx3-kp', 60); if (c) return c;
  const [fc, ob] = await Promise.all([kpRows('noaa-planetary-k-index-forecast.json'), kpRows('noaa-planetary-k-index.json')]);
  const m = new Map();
  for (const r of [...(Array.isArray(fc) ? fc : []), ...(Array.isArray(ob) ? ob : [])]) {
    const [t, k] = Array.isArray(r) ? [r[0], +r[1]] : [r?.time_tag, +(r?.kp ?? r?.Kp)];
    const ms = Date.parse(String(t).replace(' ', 'T') + 'Z'); if (!isNaN(ms) && !isNaN(k)) m.set(ms, Math.round(k * 10) / 10);
  }
  const v = [...m].sort((a, b) => a[0] - b[0]); if (v.length) cachePut('wx3-kp', v); return v;
}
export const kpAt = (K, ms) => { let v = null; for (const [t, k] of K) { if (t <= ms) v = k; else break; } return v; };   // Kp תקף ל-3 שעות מתחילת הבלוק

// אתר מסווג (ADR 0008 שלב 0): ל-open-meteo יוצאות קואורדינטות ברזולוציית עיר (0.1°), כמו בפונקציה weather בשרת
// מדויק רק לאתר שמסומן במפורש normal; אתר מסווג או בלי סיווג ידוע (קורא ישן, איחוד) יוצא ברמת עיר (0.1°)
const geo = (s, k) => (+s[k]).toFixed(s.classification === 'normal' && !s.merged_into ? 4 : 1);
export async function forecast(sites) {
  const key = 'wx3:' + sites.map(s => s.id).join(','); const c = cacheGet(key); if (c) return c;
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${sites.map(s => geo(s, 'lat')).join(',')}&longitude=${sites.map(s => geo(s, 'lng')).join(',')}`
    + '&hourly=wind_speed_10m,wind_gusts_10m,precipitation,precipitation_probability,wind_speed_80m,wind_speed_120m,wind_direction_10m,wind_direction_80m,wind_direction_120m&timezone=Asia%2FJerusalem&forecast_days=7';
  const j = await (await fetch(u)).json(); const v = Array.isArray(j) ? j : [j]; cachePut(key, v); return v;
}
// גובה עבודה (מסך מזג אוויר): 10 = קרקע, 80 = ברירת מחדל לחזיתות, 120. משבים יש רק ב-10 מ' (אין מודל שנותן משבים בגובה)
export const ALTS = [10, 80, 120];
// השוואת מודלים: בישראל best_match = ICON-EU, ולכן שתי הדעות הנוספות הן ECMWF HRES ו-GFS. רק רוח (בלי משבים/גשם)
export const MODELS = { ecmwf_ifs: 'ECMWF', gfs_seamless: 'GFS' };
export async function models(sites) {
  const key = 'wx3m:' + sites.map(s => s.id + '@' + (+s.lat).toFixed(2)).join(','); const c = cacheGet(key); if (c) return c;
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${sites.map(s => geo(s, 'lat')).join(',')}&longitude=${sites.map(s => geo(s, 'lng')).join(',')}`
    + `&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m&models=${Object.keys(MODELS).join(',')}&timezone=Asia%2FJerusalem&forecast_days=7`;
  const j = await (await fetch(u)).json(); if (j?.error) throw new Error(j.reason); const v = Array.isArray(j) ? j : [j]; cachePut(key, v); return v;
}
// טווח המודלים בשעה i בגובה h: { lo, hi, by: [[שם, ערך]] } (כולל best_match). null אם יש פחות משני מודלים
export function spreadAt(F, M, i, h = 80) {
  const t = F?.hourly?.time?.[i], k = `wind_speed_${h}m`; if (!t) return null;
  const by = [['ICON', F.hourly[k]?.[i]]];
  const j = M?.hourly?.time?.indexOf(t) ?? -1;
  if (j >= 0) for (const [m, n] of Object.entries(MODELS)) by.push([n, M.hourly[`${k}_${m}`]?.[j]]);
  const ok = by.filter(([, x]) => x != null); if (ok.length < 2) return null;
  const xs = ok.map(([, x]) => x); return { lo: Math.min(...xs), hi: Math.max(...xs), by: ok };
}
// פער שמצדיק שורה: לפחות 10 קמ״ש, או שהמודלים משני צדי סף העצירה
export const splitBig = s => !!s && (s.hi - s.lo >= 10 || (s.lo < T.w[1] && s.hi >= T.w[1]));
const DIRS = ['צפונית', 'צפון-מזרחית', 'מזרחית', 'דרום-מזרחית', 'דרומית', 'דרום-מערבית', 'מערבית', 'צפון-מערבית'];
export const dirName = d => d == null ? '' : DIRS[Math.round((((+d % 360) + 360) % 360) / 45) % 8];
// שעה → נתונים + רמה כוללת
export function hourData(F, K, i) {
  const H = F.hourly, t = H.time[i], ms = Date.parse(t);   // זמן מקומי — שעון ישראל כולל מעבר שעון
  const d = { t, w: H.wind_speed_10m[i], g: H.wind_gusts_10m[i], r: H.precipitation[i], p: H.precipitation_probability?.[i], kp: kpAt(K, ms) };
  d.lv = { w: lvl(d.w, T.w), g: lvl(d.g, T.g), r: lvl(d.r, T.r), p: lvl(d.p, T.p), kp: lvl(d.kp, T.kp) };
  d.L = Math.max(...Object.values(d.lv));
  // רוח בגובה — לתצוגה בלבד: לא נכנסת לפסק (d.L) ולא לספים/התראות, עד החלטה (ראו דוח ההשפעה)
  d.alt = { 10: d.w, 80: H.wind_speed_80m?.[i] ?? null, 120: H.wind_speed_120m?.[i] ?? null };
  d.dir = { 10: H.wind_direction_10m?.[i] ?? null, 80: H.wind_direction_80m?.[i] ?? null, 120: H.wind_direction_120m?.[i] ?? null };
  return d;
}
// רמת היום בשעות העבודה 06–17 (לצביעת המפה ולבחירת יום)
export const dayLevel = (F, K, day) => { const ok = inWin(day); return Math.max(0, ...F.hourly.time.map((t, i) => [t, i]).filter(([t]) => ok(t)).map(([, i]) => hourData(F, K, i).L)); };


// סיכום יום לאתר בשעות העבודה 06–17: רמה + הערכים הגבוהים
// day = "YYYY-MM-DD" (06–17), או "YYYY-MM-DD~22~6" — שעות משמרת בפועל; חוצה חצות (עבודת לילה, lib/night.js wxKey) כולל את שעות הבוקר של למחרת
const inWin = (key) => {
  const [day, a0, e0] = String(key).split('~'); if (a0 == null) return t => t.slice(0, 10) === day && +t.slice(11, 13) >= 6 && +t.slice(11, 13) < 17;
  const a = +a0, e = +e0, wrap = e <= a, x = new Date(day + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); const nx = x.toISOString().slice(0, 10);
  return t => { const d = t.slice(0, 10), h = +t.slice(11, 13); return d === day ? h >= a && (wrap || h < e) : wrap && d === nx && h < e; };
};
export function daySummary(F, K, day) {
  const ok = inWin(day), hs = F.hourly.time.map((t, i) => [t, i]).filter(([t]) => ok(t)).map(([, i]) => hourData(F, K, i));
  if (!hs.length) return null;
  const mx = k => { const v = hs.map(h => h[k]).filter(x => x != null); return v.length ? Math.max(...v) : null; };
  return { L: Math.max(...hs.map(h => h.L)), w: mx('w'), g: mx('g'), p: mx('p'), kp: mx('kp'), r: hs.reduce((t, h) => t + (h.r || 0), 0) };
}
// תחזית לרשימת אתרים ולתאריכים: { [siteId]: { [day]: summary } }
export async function siteDays(sites) {
  const S = sites.filter(s => s?.lat); if (!S.length) return {};
  try {
    const [FF, K] = await Promise.all([forecast(S), kpSeries()]);
    return Object.fromEntries(S.map((s, i) => [s.id, new Proxy({}, { get: (_, day) => daySummary(FF[i], K, day) })]));
  } catch { return {}; }
}
const DOT = ['ok', 'mid', 'bad'], WORD = ['טוב לטיסה', 'גבולי', 'לא לטוס'];
// שבב קטן: נקודת צבע + משבים, לחיצה → פירוט שעות
export const wxChip = (x, siteId) => x && x.L ? `<span class="pill ${x.L === 2 ? 'bad' : 'warn'}" title="משבים ${Math.round(x.g)} קמ״ש${x.kp >= 5 ? ' · Kp ' + x.kp : ''}">${WORD[x.L]}</span>` : '';   // טוב לטיסה = שקט
// מרחב אווירי (מנהל תפעול ומעלה בלבד): אין לרת״א שכבות פתוחות — מפנים לאפליקציה הרשמית DronesIL (אייפון: דף האפליקציה ← "פתח"; אנדרואיד: חיפוש בחנות)
export const AIR_URL = /android/i.test(navigator.userAgent) ? 'https://play.google.com/store/search?q=DronesIL%20CAAI&c=apps' : 'https://apps.apple.com/app/id6475662325';
export const airBtn = (cls = '') => !isManager() ? '' : `<a class="wxair ${cls}" href="${AIR_URL}" target="_blank" rel="noopener"><span class="mic">${icon('drone', 20)}</span><span class="grow"><b>מרחב אווירי</b><small>אזורים אסורים · DronesIL</small></span><span class="chev">${icon('chev', 18)}</span></a>`;
// כרטיס תחזית לפעולה (פרויקט / יום שטח)
export const wxCard = (x, siteId, label) => x ? `<div class="wxblock ${DOT[x.L]}"><a class="wxcard ${DOT[x.L]}" href="#/weather/${siteId}"><span class="grow"><b>${WORD[x.L]}</b><small>${esc(label)}</small></span>
  <span class="wxn"><b>${Math.round(x.w)}/${Math.round(x.g)}</b><small>רוח/משבים</small></span><span class="wxn"><b>${x.p ?? '—'}%</b><small>גשם ${x.r.toFixed(1)}</small></span><span class="wxn"><b>${x.kp ?? '—'}</b><small>Kp</small></span></a>${airBtn('sm')}</div>` : '';

// ממלא מקומות שסומנו במסכי התפעול: data-wx="siteId|day" (שבב) / data-wxcard="siteId|day|תווית" (כרטיס).
// כל המסכים — אותה תחזית ואותם ספים. אתר בלי מיקום — לא מוצג כלום.
export async function fillWx(root = document) {
  const els = [...root.querySelectorAll('[data-wx],[data-wxcard]')]; if (!els.length) return;
  const ids = [...new Set(els.map(e => (e.dataset.wx || e.dataset.wxcard).split('|')[0]).filter(Boolean))];
  const { sb } = await import('./core.js');
  const { data: ss } = await sb.from('sites').select('id,lat,lng').in('id', ids);
  const D = await siteDays((ss || []).filter(s => s.lat));
  for (const e of els) {
    const [sid, day, label] = (e.dataset.wx || e.dataset.wxcard).split('|'); const x = D[sid]?.[day];
    if (!x) { e.remove(); continue; }
    e.outerHTML = e.dataset.wx ? wxChip(x, sid) : wxCard(x, sid, label || '');
  }
}
