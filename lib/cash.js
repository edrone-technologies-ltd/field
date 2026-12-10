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
export const vs = n => Number(n) < 0 ? 'מתחת לרצפה' : 'מעל הרצפה';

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
  pessimistic: { t: 'זהיר', why: 'כל לקוח משלם מאוחר כמו בפעמים הגרועות שלו, והחוב הגדול עוד חודש' },
  expected: { t: 'צפוי', why: 'כל לקוח משלם כמו שהוא משלם בדרך כלל' },
  optimistic: { t: 'כולם בזמן', why: 'כל לקוח משלם במועד שבחשבונית' },
};
// שורה תקינה מהשרת: בלי זה לא מציירים (שדה חסר = נתונים ישנים / שבורים)
export const okView = v => v && Array.isArray(v.weeks) && v.weeks.length === 13 && Array.isArray(v.lines) && v.low_point;

// ---------- "מה אם": חישוב מחדש מהשורות ----------
// moves: { line_id: 'YYYY-MM-DD' }. מחזיר { weeks, low, lines } באותו מבנה כמו השרת (weeks עם min_liquid / min_above_floor)
export function model(v, moves = {}) {
  const wk0 = v.weeks[0].start, today = v.today || todayIL(), last = addDays(wk0, 7 * 13 - 1);
  const lines = v.lines.map(l => moves[l.id] ? { ...l, date: moves[l.id], week_idx: wkIdx(wk0, moves[l.id]), moved: true } : l).filter(l => l.date <= last);
  const byDay = new Map();
  for (const l of lines) byDay.set(l.date, (byDay.get(l.date) || 0) + (l.dir === 'in' ? l.amount : -l.amount));
  const fl = v.weeks.map(w => Number(w.floor) || 0);
  let liq = Number(v.opening_liquid) || 0;
  const days = [];
  for (let i = 0; i < 91; i++) { const d = addDays(wk0, i); liq += byDay.get(d) || 0; days.push({ d, wi: (i / 7) | 0, liq }); }
  let o = Number(v.opening_liquid) || 0;
  const weeks = v.weeks.map((w, i) => {
    let inn = 0, out = 0; for (const l of lines) if (l.week_idx === i) l.dir === 'in' ? inn += l.amount : out += l.amount;
    const cl = o + inn - out, wd = days.filter(x => x.wi === i);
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
  return { weeks, lines, low: { week_idx: lo.wi, date: lo.d, liquid: lo.liq, floor: fl[lo.wi], above_floor: lo.af, causes, holding_line_id: hold?.id || null } };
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
export function horizon(m, v, { W = 340, h = 210, compact = false, ghost = null, sel = null, floorLabel = 'רצפה' } = {}) {
  const N = 13, padT = compact ? 4 : 26, padB = compact ? 4 : 22;
  const S = m.weeks.map(w => Number(w.min_liquid ?? w.closing)), F = m.weeks.map(w => Number(w.floor) || 0);
  const shift = v.weeks.map(w => Number(w.min_liquid ?? w.closing) - Number(w.closing));   // הטווח וקו התנאים לפי סוף שבוע: מזיזים ליום הנמוך
  const band = compact ? null : v.weeks.map((w, i) => w.range_low != null && w.range_high != null ? [Number(w.range_low) + shift[i], Number(w.range_high) + shift[i]] : null);
  const terms = !compact && Array.isArray(v.compare_terms) && v.compare_terms.length === N ? v.compare_terms.map((x, i) => Number(x) + shift[i]) : null;
  const cush = !compact ? v.weeks.map((w, i) => w.cushion_target != null ? F[i] + Number(w.cushion_target) : null) : null;
  const all = [...S, ...F, ...(ghost || []), ...(band ? band.flat().filter(x => x != null) : []), ...(terms || []), ...(cush ? cush.filter(x => x != null) : [])];
  let lo = Math.min(...all), hi = Math.max(...all);
  const edge = !compact && floorLabel === 'רצפה' && Math.min(...S) < Math.max(...F) * 0.35; if (edge) lo = Math.min(lo, 0);
  const span = (hi - lo) || 1; lo -= span * 0.06; hi += span * 0.08;
  const own = !compact && Number(v.credit_limit) > 0 && Number(v.credit_limit) > lo && Number(v.credit_limit) < hi ? Number(v.credit_limit) : null;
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
    if (band && band.every(Boolean)) s += `<path class="cs-band" d="${P(band.map((b, i) => [X(i), Y(b[1])]))}${band.map((b, i) => [X(i), Y(b[0])]).reverse().map(q => 'L' + f1(q[0]) + ' ' + f1(q[1])).join('')}Z"/>`;
  }
  s += `<path class="cs-up" d="${area}" clip-path="url(#${id}u)"/><path class="cs-dn" d="${area}" clip-path="url(#${id}d)"/>`;
  if (edge) s += `<path class="cs-edge" d="M0 ${f1(Y(0))}H${W}"/>`;
  if (own != null) s += `<path class="cs-own" d="M0 ${f1(Y(own))}H${W}"/>`;
  if (cush && cush.every(x => x != null)) s += `<path class="cs-cush" d="${step(cush)}"/>`;
  s += `<path class="cs-floor" d="${step(F)}"/>`;
  if (terms) s += `<path class="cs-terms" d="${full(terms)}"/>`;
  if (ghost) s += `<path class="cs-ghost" d="${full(ghost)}"/>`;
  s += `<path class="cs-line" d="${line}" clip-path="url(#${id}f)"/><path class="cs-line rough" d="${line}" clip-path="url(#${id}r)"/>`;
  s += `<circle class="cs-dot${bad ? ' bad' : ''}" cx="${f1(X(li))}" cy="${f1(Y(S[li]))}" r="${compact ? 3.5 : 5.5}"/>`;
  if (!compact) for (let i = 0; i < N; i++) if (i === 0 || W > 620 || i % 2 === 0)
    s += `<text class="cs-x${i === 0 ? ' now' : ''}${sel === i ? ' sel' : ''}" x="${f1(X(i))}" y="${h - 5}" text-anchor="middle">${i === 0 ? 'השבוע' : dm(m.weeks[i].start)}</text>`;
  s += '</svg>';
  if (compact) return s;
  // תוויות: HTML מעל ה-SVG (טקסט עברי בכיוון הנכון), ממוקמות בפיקסלים משמאל
  const ax = X(li), ay = Y(S[li]), below = ay < padT + 40, tagL = (y, t, c = '') => `<span class="cs-tag ${c}" style="left:6px;top:${f1(y - 16)}px">${t}</span>`;
  let o = `<div class="cs-ann${bad ? ' bad' : ''}" style="left:${f1(Math.min(W - 70, Math.max(70, ax)))}px;top:${f1(below ? ay + 10 : ay - 10)}px;transform:translate(-50%,${below ? '0' : '-100%'})" dir="rtl">${D(m.low.date)} · ${money(m.low.above_floor)} ${floorLabel === 'רצפה' ? (bad ? 'מתחת' : 'מעל') : (bad ? 'חריגה' : 'נשאר')}</div>`;
  o += tagL(Y(F[0]), floorLabel, 'fl');
  if (cush && cush[0] != null && Math.abs(Y(cush[0]) - Y(F[0])) > 14) o += tagL(Y(cush[0]), 'יעד כרית');
  if (own != null && Math.abs(Y(own) - Y(F[0])) > 14) o += tagL(Y(own), 'מכאן כסף שלנו');
  if (edge) o += tagL(Y(0), 'סוף המסגרת', 'fl');
  o += `<span class="cs-tag" style="left:${f1(xr + 6)}px;top:${padT - 6}px">הערכה</span>`;
  return `<div class="cs-hzw" style="height:${h}px">${s}${o}</div>`;
}
// קו קטן לכרטיס במסך ההנהלה: סגירות + רצפה, בלי תוויות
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
    <span class="cs-home-h">כסף · הכי נמוך ב-13 שבועות${stale}<span class="grow"></span><span class="pill ${st.c}">${st.t}</span></span>
    <span class="cs-home-n${bad ? ' bad' : ''}">${money(h.low.above_floor)}<small>${vs(h.low.above_floor)} · ${dow(h.low.date)} ${D(h.low.date)}</small></span>
    ${spark ? `<span class="cs-home-sp" aria-hidden="true">${spark}</span>` : ''}</a>`;
}
