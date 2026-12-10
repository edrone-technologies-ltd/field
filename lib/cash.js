// תזרים (כ-cash, ממשק): עזרים משותפים למסכי #/cash ולכרטיס "כסף" במסך ההנהלה.
// מקור הנתונים: cash_view / cash_home / cash_floor (db/376). כל הסכומים בשקלים שלמים; כיוון השורה ב-dir.
// "מה אם" מחושב כאן מתוך opening_liquid + lines + weeks[].floor, באותה נוסחה של fin_cash_model: יתרה יומית, תצוגה שבועית,
// השפל = היום הגרוע (נזיל − רצפת השבוע) מהיום והלאה. שום דבר לא נכתב עד "לשמור" (cash_move_line).
// גרף: ציר הזמן משמאל לימין גם ב-RTL. הקו = היום הנמוך בכל שבוע. אדום רק מתחת לרצפה (החלטה 14) ולקו הרצפה עצמו.
import { esc, dm, HE_DOW } from './core.js';

// ---------- מספרים ----------
const M = '−';   // מינוס אמיתי
export const K = n => { const a = Math.abs(Math.round(Number(n) || 0));
  return a >= 1e6 ? (Math.round(a / 1e5) / 10) + 'M' : a >= 9950 ? Math.round(a / 1000) + 'K' : a >= 1000 ? (Math.round(a / 100) / 10) + 'K' : String(a); };
// ₪ מקוצר (12K). sign: + / − תמיד; אחרת − רק לשלילי
export const money = (n, sign = false) => { const v = Number(n) || 0;
  return `<bdi dir="ltr" class="num cs-n">${v < 0 ? M : sign ? '+' : ''}₪${K(v)}</bdi>`; };
// ₪ מלא (12,400)
export const ils = (n, sign = false) => { const v = Math.round(Number(n) || 0);
  return `<bdi dir="ltr" class="num cs-n">${v < 0 ? M : sign ? '+' : ''}₪${Math.abs(v).toLocaleString('en-US')}</bdi>`; };
export const agorot = a => { const v = (Number(a) || 0) / 100;
  return `<bdi dir="ltr" class="num cs-n">${v < 0 ? M : ''}₪${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</bdi>`; };
export const D = s => `<bdi dir="ltr" class="num">${dm(s)}</bdi>`;
export const vs = n => Number(n) < 0 ? 'מתחת לקו האדום' : 'עד הקו האדום';

// ---------- תאריכים (YYYY-MM-DD, בלי אזורי זמן: חישוב ב-UTC) ----------
const ms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const addDays = (s, n) => new Date(ms(s) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((ms(a) - ms(b)) / 864e5);
export const dow = s => HE_DOW[new Date(ms(s)).getUTCDay()];
export const wkIdx = (wk0, s) => Math.floor(diffDays(s, wk0) / 7);
export const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

// ---------- מילים ----------
export const CONF = { actual: 'בבנק', committed: 'סגור', expected: 'צפוי', estimated: 'הערכה' };
export const SRC = { bank_line: 'שורת בנק', morning_doc: 'חשבונית במורנינג', to_bill: 'לחייב', payroll: 'שכר', loan_schedule: 'לוח הלוואה', card_statement: 'כרטיס אשראי',
  recurring: 'תנועה חוזרת', tax_calendar: 'מועד מס', manual: 'הוזן ידנית', pipeline: 'הצעות פתוחות', supplier_bill: 'חשבון ספק' };
export const SCEN = {
  pessimistic: { t: 'לקוחות מאחרים', why: 'כל לקוח משלם מאוחר כמו בפעמים הגרועות שלו, והחוב הגדול עוד חודש' },
  expected: { t: 'רגיל', why: 'כל לקוח משלם כמו שהוא משלם בדרך כלל' },
  optimistic: { t: 'כולם משלמים בזמן', why: 'כל לקוח משלם במועד שבחשבונית' },
};
// שורה תקינה מהשרת: בלי זה לא מציירים (שדה חסר = נתונים ישנים / שבורים)
export const okView = v => v && Array.isArray(v.weeks) && v.weeks.length === 13 && Array.isArray(v.lines) && v.low_point;

// ---------- "מה אם": חישוב מחדש מהשורות ----------
// moves: { line_id: 'YYYY-MM-DD' }. מחזיר { weeks, low, lines } באותו מבנה כמו השרת (weeks עם min_liquid / min_above_floor)
export function model(v, moves = {}) {
  const wk0 = v.weeks[0].start, today = v.today || todayIL(), last = addDays(wk0, 7 * 13 - 1);
  const lines = v.lines.map(l => moves[l.id] ? { ...l, date: moves[l.id], week_idx: wkIdx(wk0, moves[l.id]), moved: true } : l).filter(l => l.date <= last);
  const byDay = new Map(), io = new Map();
  for (const l of lines) { byDay.set(l.date, (byDay.get(l.date) || 0) + (l.dir === 'in' ? l.amount : -l.amount));
    const x = io.get(l.date) || { in: 0, out: 0, n: 0 }; x[l.dir === 'in' ? 'in' : 'out'] += Number(l.amount) || 0; x.n++; io.set(l.date, x); }
  // מסגרת לפי תאריך (db/384): ירידת מסגרת = ירידה בנזיל באותו יום (לא שורה)
  const steps = (v.credit_steps || []).filter(s => s && s.date && s.date <= last);
  for (const s of steps) byDay.set(s.date, (byDay.get(s.date) || 0) + (Number(s.delta) || 0));
  const fl = v.weeks.map(w => Number(w.floor) || 0);
  let liq = Number(v.opening_liquid) || 0;
  const days = [];
  for (let i = 0; i < 91; i++) { const d = addDays(wk0, i); liq += byDay.get(d) || 0; days.push({ d, wi: (i / 7) | 0, liq, ...(io.get(d) || { in: 0, out: 0, n: 0 }) }); }
  let o = Number(v.opening_liquid) || 0;
  const weeks = v.weeks.map((w, i) => {
    let inn = 0, out = 0; for (const l of lines) if (l.week_idx === i) l.dir === 'in' ? inn += l.amount : out += l.amount;
    const cl = o + inn - out + steps.filter(s => wkIdx(wk0, s.date) === i).reduce((a, s) => a + (Number(s.delta) || 0), 0), wd = days.filter(x => x.wi === i);
    const lo = wd.reduce((a, b) => b.liq < a.liq ? b : a, wd[0]);
    const r = { ...w, opening: o, inflow: inn, outflow: out, closing: cl, above_floor: cl - fl[i], min_day: lo.d, min_liquid: lo.liq, min_above_floor: lo.liq - fl[i] };
    o = cl; return r;
  });
  let lo = null;
  for (const x of days) if (x.d >= today) { const af = x.liq - fl[x.wi]; if (!lo || af < lo.af) lo = { ...x, af }; }
  lo ||= { ...days[days.length - 1], af: days[days.length - 1].liq - fl[12] };
  const causes = lines.filter(l => l.dir === 'out' && l.confidence !== 'actual' && l.date <= lo.d && l.date >= addDays(lo.d, -6))
    .sort((a, b) => b.amount - a.amount).slice(0, 4).map(l => ({ line_id: l.id, label: l.label, amount: l.amount, date: l.date }));
  const hold = lines.filter(l => l.dir === 'in' && l.confidence !== 'actual' && l.date <= lo.d).sort((a, b) => b.amount - a.amount)[0];
  return { weeks, lines, days, low: { week_idx: lo.wi, date: lo.d, liquid: lo.liq, floor: fl[lo.wi], above_floor: lo.af, causes, holding_line_id: hold?.id || null } };
}
// ---------- גרף יומי ("נהר הכסף", 10/12): קו אחד ליום + הקו האדום, מילוי מדורג לפי מצב הרוח, סימני סוג בימים הגדולים ----------
// מצויר פעם אחת. הסמן, הגרירה והמעבר בין מצבים (morph) מעדכנים רק את ה-d של ארבעה נתיבים, בלי לבנות SVG מחדש.
// m = model (עם days). lim = המסגרת (התוויות ביתרה בבנק). ghost = יתרות לפני "לנסות". lines = לסימני הסוג (ברירת מחדל m.lines)
// סוג לשורה: שכר, מס, הלוואה, כרטיס, לקוח, ספק. אייקונים בסגנון icon() (24, קו)
export const GLYPH = {
  pay: 'M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M5 20a7 7 0 0 1 14 0',
  tax: 'M4 10l8-5 8 5 M6.5 10v7 M10.5 10v7 M13.5 10v7 M17.5 10v7 M4 20h16',
  loan: 'M6 18L18 6 M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  card: 'M3 6h18v12H3z M3 10.5h18 M7 15h4',
  client: 'M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 20h14',
  out: 'M12 20V9 M7.5 13.5L12 9l4.5 4.5 M5 4h14',
};
export const GLYPH_NAME = { pay: 'שכר', tax: 'מס', loan: 'הלוואה', card: 'כרטיס', client: 'לקוח', out: 'תשלום' };
export function kindOf(l) {
  const c = l.category || '', k = l.kind || '', t = l.source?.type || '';
  if (l.dir === 'in') return 'client';
  if (c === 'payroll_net' || k === 'payroll' && c !== 'payroll_tax') return 'pay';
  if (c === 'payroll_tax' || c === 'vat' || k === 'tax' || k === 'vat' || k === 'payroll_tax' || t === 'tax_calendar') return 'tax';
  if (c === 'debt' || k === 'loan' || k === 'debt' || t === 'loan_schedule') return 'loan';
  if (c === 'card_settlement' || k === 'card' || t === 'card_statement') return 'card';
  return 'out';
}
// אפשר לגרור כל תאריך (אביחי, 388: גם שכר, מס וקבועות; תג "הערכה" לא חוסם). נעול: שורות בנק (actual), קצב רגיל וחוב בלי תאריך
export const movable = l => !!l && l.confidence !== 'actual' && !String(l.id).startsWith('b:') && !['bank_line', 'run_rate'].includes(l.source?.type) && !l.no_date && !!l.date;
export const nets = m => m.weeks.map(w => (Number(w.inflow) || 0) - (Number(w.outflow) || 0));
// סבב 3 ("הגרף מספר את הסיפור"): משטח אחד, טווח זום [a,b] בימים, נקודה בכל יום עם תנועה (גם עבר), תגיות אירועים עם מניעת חפיפה.
// snap = תחזית קודמת מיושרת לימים. events = [{id, i, text, amt, k, mv}] לפי חשיבות; התגיות ממוקמות ב-placeTags אחרי שיש רוחב אמיתי
export function dayChart(m, { W = 340, h = 300, lim = 0, ghost = null, snap = null, today = todayIL(), range = null, events = [], redLbl = 'קו אדום', marks = false, thr = false } = {}) {
  const Dd = m.days, N = Dd.length, a = Math.max(0, range?.[0] ?? 0), b = Math.min(N - 1, range?.[1] ?? N - 1), span = Math.max(1, b - a), full = span >= 60;
  const padT = 44, padB = 22, band = full ? 26 : 6, px = 14;
  const S = Dd.map(x => x.liq), F = Dd.map(x => Number(m.weeks[x.wi]?.floor) || 0), cut = arr => (arr || []).slice(a, b + 1).filter(x => x != null);
  const all = [...cut(S), ...cut(F), ...cut(ghost), ...cut(snap)]; let lo = Math.min(...all), hi = Math.max(...all);
  const sp = (hi - lo) || 1; lo -= sp * 0.12; hi += sp * 0.16;
  const bot = h - padB - band, dx = (W - 2 * px) / span, X = i => px + dx * (i - a), Yv = y => padT + (bot - padT) * (1 - (y - lo) / (hi - lo));
  const f1 = n => n.toFixed(1);
  const ti = Math.max(0, Dd.findIndex(x => x.d >= today)), li = Math.max(0, Dd.findIndex(x => x.d === m.low.date)), inR = i => i >= a && i <= b;
  const id = 'd' + Math.random().toString(36).slice(2, 7);
  const yl = S.map(Yv), yf = F.map(Yv), nt = nets(m), nmax = Math.max(1, ...nt.map(Math.abs));
  const bad = Number(m.low.above_floor) < 0, xt = X(ti) - dx / 2;
  const path = arr => { let o = '', pen = false; arr.forEach((y, i) => { if (y == null) { pen = false; return; } o += (pen ? 'L' : 'M') + f1(X(i)) + ' ' + f1(Yv(y)); pen = true; }); return o; };
  let s = `<svg class="cs-svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" aria-hidden="true"><defs>`
    + `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="cs-g0"/><stop offset=".55" class="cs-gm"/><stop offset="1" class="cs-g1"/></linearGradient>`
    + `<clipPath id="${id}v"><rect x="${px - 6}" y="0" width="${W - 2 * px + 12}" height="${h}"/></clipPath>`
    + `<clipPath id="${id}u"><path class="cs-pcu"/></clipPath><clipPath id="${id}d"><path class="cs-pcd" clip-rule="evenodd"/></clipPath>`
    + `<clipPath id="${id}p"><rect x="0" y="0" width="${f1(Math.max(0, Math.min(W, xt)))}" height="${h}"/></clipPath><clipPath id="${id}f"><rect x="${f1(Math.max(0, Math.min(W, xt)))}" y="0" width="${W}" height="${h}"/></clipPath></defs><g clip-path="url(#${id}v)">`;
  if (X(42) < W) s += `<rect class="cs-rough" x="${f1(Math.max(px - 6, X(42) - dx / 2))}" y="${padT - 8}" width="${f1(W)}" height="${f1(bot - padT + 8)}" rx="10"/>`;
  const step = full ? 7 : span <= 10 ? 1 : 7;
  for (let i = a + 1; i <= b; i++) if (full ? i % 7 === 0 : (step === 1 || C7(Dd[i].d))) s += `<line class="cs-wkl" x1="${f1(X(i) - dx / 2)}" x2="${f1(X(i) - dx / 2)}" y1="${padT - 4}" y2="${h - padB}"/>`;
  s += `<path class="cs-up" style="fill:url(#${id}g)" clip-path="url(#${id}u)"/><path class="cs-dn" clip-path="url(#${id}d)"/>`;
  s += `<path class="cs-floor"/>`;
  if (snap) s += `<path class="cs-snap" d="${path(snap)}"/>`;
  if (ghost) s += `<path class="cs-ghost" d="${path(ghost)}"/>`;
  s += `<path class="cs-line pa" clip-path="url(#${id}p)"/><path class="cs-line fu" clip-path="url(#${id}f)"/>`;
  if (inR(ti)) s += `<line class="cs-now" x1="${f1(xt)}" x2="${f1(xt)}" y1="${padT - 16}" y2="${h - padB}"/>`;
  s += `<path class="cs-wb${full ? '' : ' off'}"/><path class="cs-wb neg${full ? '' : ' off'}"/></g>`;
  // תוויות ציר: שבועות בתצוגה המלאה, ימים בזום
  if (full) { for (let w = 0; w < 13; w++) if (w === 0 || W > 620 || w % 2 === 0) s += `<text class="cs-x${w === 0 ? ' now' : ''}" x="${f1(X(w * 7 + 3))}" y="${h - 6}" text-anchor="middle">${w === 0 ? 'השבוע' : dm(m.weeks[w].start)}</text>`; }
  else { const every = span <= 10 ? 1 : W > 620 ? 3 : 7; for (let i = a; i <= b; i++) if ((i - a) % every === 0) s += `<text class="cs-x${i === ti ? ' now' : ''}" x="${f1(X(i))}" y="${h - 6}" text-anchor="middle">${i === ti ? 'היום' : span <= 10 ? `${dow(Dd[i].d)} ${+Dd[i].d.slice(8)}` : dm(Dd[i].d)}</text>`; }
  s += '</svg>';
  // נקודה בכל יום עם תנועה (גם עבר), נקודה גדולה יותר לימים בלי תגית. כולן נלחצות (דרך cs-dc)
  let dots = '';
  for (let i = a; i <= b; i++) if (Dd[i].n) dots += `<i class="cs-dt${Dd[i].in - Dd[i].out < 0 ? ' out' : ''}${i < ti ? ' past' : ''}" data-di="${i}" style="transform:translate(${f1(X(i))}px,${f1(yl[i])}px)"></i>`;
  // בטלפון: סמן ממוספר על הנקודה והטקסט ברשימה מתחת (דפוס Datawrapper). במחשב: תגית מלאה ליד הקו
  const tags = events.filter(e => inR(e.i)).map((e, n) => marks ? `<button type="button" class="cs-ev mk${e.amt < 0 ? ' out' : ' in'}${e.mv ? ' mv' : ''}" data-line="${e.id}" data-di="${e.i}" tabindex="-1" aria-label="${esc(e.text)}"><span class="num">${n + 1}</span></button>`
    : `<button type="button" class="cs-ev ${e.k}${e.amt < 0 ? ' out' : ' in'}${e.mv ? ' mv' : ''}" data-line="${e.id}" data-di="${e.i}" tabindex="-1">`
    + `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[e.k]}"/></svg><b>${esc(e.text)}</b><span class="num">${e.amt < 0 ? '−' : '+'}₪${K(e.amt)}</span></button>`).join('');
  let o = `<div class="cs-lyr"><svg class="cs-ldrs" width="${W}" height="${h}" aria-hidden="true"></svg>${dots}${tags}</div>`;
  if (inR(li)) { const ay = yl[li], below = ay < padT + 36;
    o += `<i class="cs-low${bad ? ' bad' : ''}" style="transform:translate(${f1(X(li))}px,${f1(ay)}px)"></i>`;
    o += `<span class="cs-ann${bad ? ' bad' : ''}${below ? ' below' : ''}" style="transform:translate(${f1(Math.min(W - 62, Math.max(62, X(li))))}px,${f1(ay)}px)"><small>הכי נמוך</small> ${money(S[li] - lim)}</span>`; }
  const fy = f1(Math.min(bot - 14, Math.max(padT, yf[Math.max(a, ti)] + 4)));
  o += thr ? `<button type="button" class="cs-tag fl cs-thr" style="left:${px}px;top:${fy}px" aria-label="להזיז את הקו האדום. חצים למעלה ולמטה"><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9l4-4 4 4M8 15l4 4 4-4"/></svg><span>${redLbl}</span></button>`
    : `<span class="cs-tag fl" style="left:${px}px;top:${fy}px">${redLbl}</span>`;
  if (X(42) < W - 60 && X(42) > px) o += `<span class="cs-tag" style="left:${f1(X(42) + 8)}px;top:${padT - 6}px">הערכה</span>`;
  const cur = `<i class="cs-cur" aria-hidden="true" style="height:${f1(h - padB - padT + 10)}px;top:${padT - 10}px"></i><i class="cs-cdot" aria-hidden="true"></i><span class="cs-bub" aria-hidden="true"></span><span class="cs-drag" aria-hidden="true"></span>`;
  const g = { X, Y: i => g.yl[i], Yv, vY: y => lo + (hi - lo) * (1 - (y - padT) / (bot - padT)), px, N, a, b, ti, li, W, h, padT, padB, bot, yl, yf, nt, nmax, lo, hi, full };
  return { ...g, html: `<div class="cs-dc${full ? '' : ' zoom'}" tabindex="0" role="slider" aria-label="יתרה לפי יום. חצים ימינה ושמאלה" aria-valuemin="${a}" aria-valuemax="${b}" style="height:${h}px">${s}${o}${cur}</div>`, g };
}
const C7 = d => new Date(d + 'T12:00:00Z').getUTCDay() === 0;   // ראשון = תחילת שבוע
// תגיות בלי חפיפה: לפי סדר החשיבות, כל תגית מנסה נתיבים מעל/מתחת לנקודה (נכנס = מעל, יצא = מתחת), נשארת בתוך השטח,
// לא על תגית אחרת ולא על "הכי נמוך". מה שלא נכנס נשאר נקודה. קו דק מחבר תגית לנקודה
export function placeTags(dc, g) {
  const r0 = dc.getBoundingClientRect(), boxes = [], pad = 4, ldr = dc.querySelector('.cs-ldrs'); let lines = '';
  const ann = dc.querySelector('.cs-ann'); if (ann) { const r = ann.getBoundingClientRect(); boxes.push([r.left - r0.left, r.top - r0.top, r.right - r0.left, r.bottom - r0.top]); }
  const hit = (x0, y0, x1, y1) => boxes.some(q => x0 < q[2] + pad && x1 > q[0] - pad && y0 < q[3] + pad && y1 > q[1] - pad);
  for (const t of dc.querySelectorAll('.cs-ev.mk')) {   // סמנים ממוספרים: על הנקודה, ואם תפוס מטפסים למעלה
    const i = +t.dataset.di, cx = g.X(i), cy = g.yl[i], r = 11; let y = null;
    for (let k = 0; k < 6 && y == null; k++) for (const d of k ? [-1, 1] : [0]) { const yy = cy - r + d * k * (2 * r + 3); if (yy < 2 || yy + 2 * r > g.bot + 4) continue; if (!hit(cx - r, yy, cx + r, yy + 2 * r)) { y = yy; break; } }
    if (y == null) { t.hidden = true; continue; }
    boxes.push([cx - r, y, cx + r, y + 2 * r]); t.style.transform = `translate(${(cx - r).toFixed(1)}px,${y.toFixed(1)}px)`; t.classList.add('on');
    if (Math.abs(y + r - cy) > 2) lines += `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(y > cy ? y : y + 2 * r).toFixed(1)}"/>`;
  }
  for (const t of dc.querySelectorAll('.cs-ev:not(.mk)')) {
    const i = +t.dataset.di, w = t.offsetWidth, hh = t.offsetHeight || 22, cx = g.X(i), cy = g.yl[i], pref = t.classList.contains('in') ? -1 : 1;
    // נתיבים: קרוב לנקודה קודם, מעל/מתחת, ואז הזזה הצידה (הקו המחבר נשאר על הנקודה)
    const clamp = x => Math.max(2, Math.min(g.W - w - 2, x)); let ok = null, x0 = clamp(cx - w / 2);
    for (let k = 0; k < 5 && ok == null; k++) for (const sx of [0.5, 0.15, 0.85]) { if (ok != null) break; for (const d of [pref, -pref]) {
      const y0 = d < 0 ? cy - 14 - hh - k * (hh + 6) : cy + 14 + k * (hh + 6), xx = clamp(cx - w * sx);
      if (y0 < 2 || y0 + hh > g.bot + 4) continue;
      const s0 = d < 0 ? y0 + hh : cy + 5, s1 = d < 0 ? cy - 5 : y0;   // הקו המחבר לא עובר דרך תגית אחרת
      if (!hit(xx, y0, xx + w, y0 + hh) && !boxes.some((q, n) => (n > 0 || !ann) && cx > q[0] + 2 && cx < q[2] - 2 && q[1] < s1 && q[3] > s0)) { ok = y0; x0 = xx; break; }
    } }
    if (ok == null) { t.hidden = true; continue; }
    boxes.push([x0, ok, x0 + w, ok + hh]); t.style.transform = `translate(${x0.toFixed(1)}px,${ok.toFixed(1)}px)`; t.classList.add('on');
    const ey = ok > cy ? ok : ok + hh; lines += `<line x1="${cx.toFixed(1)}" y1="${(cy + (ok > cy ? 4 : -4)).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${ey.toFixed(1)}"/>`;
  }
  if (ldr) ldr.innerHTML = lines;
}
// הנתיבים מתוך מערכי y בפיקסלים (קו, קו אדום) ונטו שבועי. משמש לציור הראשון, למעבר בין מצבים ולגרירה
export function chartPaths(g, yl, yf, nt = g.nt) {
  const f1 = n => n.toFixed(1), N = yl.length, X = g.X, W = g.W, bot = g.bot;
  const ln = yl.map((y, i) => (i ? 'L' : 'M') + f1(X(i)) + ' ' + f1(y)).join(''), fl = yf.map((y, i) => (i ? 'L' : 'M') + f1(X(i)) + ' ' + f1(y)).join('');
  const back = yf.map((_, i) => N - 1 - i).map(i => `L${f1(X(i))} ${f1(yf[i])}`).join('');
  const L0 = Math.min(X(0), 0) - 10, R0 = Math.max(X(N - 1), W) + 10;
  const up = `M${f1(L0)} -50H${f1(R0)}V${f1(yf[N - 1])}${back}L${f1(L0)} ${f1(yf[0])}Z`;
  const dx = X(1) - X(0), bw = Math.max(4, dx * 7 * 0.42), yb = g.h - g.padB - 4, hb = 18;
  let pos = '', neg = '';
  if (g.full) nt.forEach((n, w) => { const hh = Math.max(1.5, Math.abs(n) / g.nmax * hb), x0 = X(w * 7 + 3) - bw / 2, r = `M${f1(x0)} ${f1(yb)}V${f1(yb - hh)}H${f1(x0 + bw)}V${f1(yb)}Z`; if (n >= 0) pos += r; else neg += r; });
  return { line: ln, floor: fl, up: ln + `L${f1(X(N - 1))} ${f1(bot)}L${f1(X(0))} ${f1(bot)}Z`, dn: ln + back + 'Z', cu: up, cd: up + `M${f1(L0)} -50V${g.h + 50}H${f1(R0)}V-50Z`, wp: pos, wn: neg };
}
export function setPaths(dc, P) {
  const q = s => dc.querySelector(s);
  dc.querySelectorAll('.cs-line').forEach(e => e.setAttribute('d', P.line)); q('.cs-floor').setAttribute('d', P.floor); q('.cs-up').setAttribute('d', P.up);
  q('.cs-dn').setAttribute('d', P.dn); q('.cs-pcu').setAttribute('d', P.cu); q('.cs-pcd').setAttribute('d', P.cd);
  q('.cs-wb:not(.neg)').setAttribute('d', P.wp || 'M0 0'); q('.cs-wb.neg').setAttribute('d', P.wn || 'M0 0');
}
// השרת מחזיר את אותו מבנה; כשאין הזזות משתמשים בו כמו שהוא (כולל min_* של השרת)
export const base = v => ({ weeks: v.weeks.map(w => ({ ...w, min_liquid: w.min_liquid ?? w.closing, min_above_floor: w.min_above_floor ?? w.above_floor })),
  lines: v.lines, low: v.low_point });
// מזיזים שורה לשבוע אחר: אותו יום בשבוע (החוזה 1.3). לא לפני היום
export function shiftTo(v, line, wi) {
  const wk0 = v.weeks[0].start, w = Math.max(0, Math.min(12, wi));
  let d = addDays(wk0, w * 7 + new Date(ms(line.date)).getUTCDay());
  const t = v.today || todayIL(); if (d < t) d = t;
  return d;
}

// ---------- גרף האופק ----------
// m = model/base, v = התגובה (לטווח, קו התנאים, כרית, מסגרת). opts: W, h, compact, ghost (סדרה לפני השינוי), sel
// פישוט 10/12: רק הקו (צפוי) והקו האדום. בלי פס טווח, יעד כרית, "כולם בזמן", קו המסגרת. lim = המסגרת, לתווית ביתרה בבנק
export function horizon(m, v, { W = 340, h = 210, compact = false, ghost = null, sel = null, floorLabel = 'קו אדום', lim = 0 } = {}) {
  const N = 13, padT = compact ? 4 : 26, padB = compact ? 4 : 22;
  const S = m.weeks.map(w => Number(w.min_liquid ?? w.closing)), F = m.weeks.map(w => Number(w.floor) || 0);
  const all = [...S, ...F, ...(ghost || [])];
  let lo = Math.min(...all), hi = Math.max(...all);
  const span = (hi - lo) || 1; lo -= span * 0.06; hi += span * 0.08;
  const cw = W / N, X = i => cw * i + cw / 2, Y = y => padT + (h - padT - padB) * (1 - (y - lo) / (hi - lo));
  const f1 = n => n.toFixed(1);
  const P = a => a.map((q, i) => (i ? 'L' : 'M') + f1(q[0]) + ' ' + f1(q[1])).join('');
  const full = a => P([[0, Y(a[0])], ...a.map((y, i) => [X(i), Y(y)]), [W, Y(a[N - 1])]]);
  const step = a => a.map((f, i) => `${i ? 'L' : 'M'}${f1(cw * i)} ${f1(Y(f))}L${f1(cw * (i + 1))} ${f1(Y(f))}`).join('');
  const id = 'h' + Math.random().toString(36).slice(2, 7);
  const line = full(S), area = line + F.map((f, i) => i).reverse().map(i => `L${f1(cw * (i + 1))} ${f1(Y(F[i]))}L${f1(cw * i)} ${f1(Y(F[i]))}`).join('') + 'Z';
  const clipUp = `M0 0H${W}V${f1(Y(F[N - 1]))}` + F.map((f, i) => i).reverse().map(i => `H${f1(cw * i)}V${f1(Y(i ? F[i - 1] : F[0]))}`).join('') + 'H0Z';
  const xr = cw * 6, li = m.low.week_idx, bad = Number(m.low.above_floor) < 0;
  let s = `<svg class="cs-svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(`13 שבועות קדימה. הכי נמוך ${dm(m.low.date)}: ${K(m.low.above_floor)} ${vs(m.low.above_floor)}`)}">`
    + `<defs><clipPath id="${id}u"><path d="${clipUp}"/></clipPath><clipPath id="${id}d"><path d="${clipUp}M0 0V${h}H${W}V0Z" clip-rule="evenodd"/></clipPath>`
    + `<clipPath id="${id}f"><rect x="0" y="0" width="${f1(xr)}" height="${h}"/></clipPath><clipPath id="${id}r"><rect x="${f1(xr)}" y="0" width="${W}" height="${h}"/></clipPath></defs>`;
  if (!compact) {
    s += `<rect class="cs-rough" x="${f1(xr)}" y="${padT - 8}" width="${f1(W - xr)}" height="${h - padT - padB + 8}" rx="8"/>`;
    for (let i = 0; i < N; i++) s += `<rect class="cs-col${sel === i ? ' sel' : ''}" data-w="${i}" x="${f1(cw * i + 1)}" y="${padT - 8}" width="${f1(cw - 2)}" height="${h - padT - padB + 8}" rx="6"/>`;
  }
  s += `<path class="cs-up" d="${area}" clip-path="url(#${id}u)"/><path class="cs-dn" d="${area}" clip-path="url(#${id}d)"/>`;
  s += `<path class="cs-floor" d="${step(F)}"/>`;
  if (ghost) s += `<path class="cs-ghost" d="${full(ghost)}"/>`;
  s += `<path class="cs-line" d="${line}" clip-path="url(#${id}f)"/><path class="cs-line" d="${line}" clip-path="url(#${id}r)"/>`;
  s += `<circle class="cs-dot${bad ? ' bad' : ''}" cx="${f1(X(li))}" cy="${f1(Y(S[li]))}" r="${compact ? 3.5 : 5.5}"/>`;
  if (!compact) for (let i = 0; i < N; i++) if (i === 0 || W > 620 || i % 2 === 0)
    s += `<text class="cs-x${i === 0 ? ' now' : ''}${sel === i ? ' sel' : ''}" x="${f1(X(i))}" y="${h - 5}" text-anchor="middle">${i === 0 ? 'השבוע' : dm(m.weeks[i].start)}</text>`;
  s += '</svg>';
  if (compact) return s;
  // תוויות: HTML מעל ה-SVG (טקסט עברי בכיוון הנכון), ממוקמות בפיקסלים משמאל
  const ax = X(li), ay = Y(S[li]), below = ay < padT + 40, tagL = (y, t, c = '') => `<span class="cs-tag ${c}" style="left:6px;top:${f1(y - 16)}px">${t}</span>`;
  let o = `<div class="cs-ann${bad ? ' bad' : ''}" style="left:${f1(Math.min(W - 70, Math.max(70, ax)))}px;top:${f1(below ? ay + 10 : ay - 10)}px;transform:translate(-50%,${below ? '0' : '-100%'})" dir="rtl">הכי נמוך ${D(m.low.date)} · ${money(Number(m.low.liquid ?? S[li]) - lim)}</div>`;
  o += tagL(Y(F[0]), floorLabel, 'fl');
  o += `<span class="cs-tag" style="left:${f1(xr + 6)}px;top:${padT - 6}px">הערכה</span>`;
  return `<div class="cs-hzw" style="height:${h}px">${s}${o}</div>`;
}
// קו קטן לכרטיס במסך ההנהלה: סגירות + הקו האדום, בלי תוויות
export function miniLine(closings, floors, lowIdx, bad, W = 300, h = 48) {
  if (!Array.isArray(closings) || closings.length !== 13 || !Array.isArray(floors)) return '';
  const weeks = closings.map((c, i) => ({ closing: +c, min_liquid: +c, floor: +floors[i] || 0, start: '' }));
  const li = lowIdx ?? closings.reduce((b, c, i, a) => (c - floors[i] < a[b] - floors[b] ? i : b), 0);
  return horizon({ weeks, low: { week_idx: li, above_floor: bad ? -1 : 1, date: '' } }, { weeks, credit_limit: 0 }, { W, h, compact: true });
}

// ---------- מצב הכרטיס במסך ההנהלה: מילה אחת ----------
// לפעול = השפל בתרחיש הצפוי מתחת לרצפה (אדום) · לשים עין = רק בזהיר מתחת · תקין
export function status(low, pess) {
  if (Number(low?.above_floor) < 0) return { t: 'לפעול', c: 'bad' };
  if (Number(pess?.above_floor) < 0) return { t: 'לשים עין', c: 'warn' };
  return { t: 'תקין', c: '' };
}
export function homeCard(h) {
  if (!h || !h.low || h.state === 'no_bank') return h?.state === 'no_bank'
    ? `<a class="card cs-home" href="#/cash"><span class="cs-home-h">כסף<span class="grow"></span></span><b class="cs-home-empty">התזרים מתחיל אחרי קובץ הבנק הראשון</b></a>` : '';
  const st = status(h.low, h.pessimistic_low), bad = Number(h.low.above_floor) < 0;
  const stale = h.state === 'stale' ? `<span class="pill warn">בנק לפני <bdi dir="ltr" class="num">${Number(h.bank_age_days) || 0}</bdi> ימים</span>` : '';
  const spark = miniLine(h.spark?.closings, h.spark?.floors, null, bad, 600, 48);
  return `<a class="card cs-home" href="#/cash" aria-label="תזרים">
    <span class="cs-home-h">כסף · המרווח הכי קטן ב-13 שבועות${stale}<span class="grow"></span><span class="pill ${st.c}">${st.t}</span></span>
    <span class="cs-home-n${bad ? ' bad' : ''}">${money(h.low.above_floor)}<small>${vs(h.low.above_floor)} · ${dow(h.low.date)} ${D(h.low.date)}</small></span>
    ${spark ? `<span class="cs-home-sp" aria-hidden="true">${spark}</span>` : ''}</a>`;
}
