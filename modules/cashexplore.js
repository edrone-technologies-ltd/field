// כסף · הכל (#/cash/all): כניסה = שאלות מוכנות (401, cash_explore_home) + חיפוש שמציע תוך כדי הקלדה. השכבה השנייה (#/cash/all/s:…) = כל הכסף במקום אחד. שורות בנק שעברו + שורות תחזית קדימה (מה שהגיע לבנק יורד מהצפוי: בלי ספירה כפולה),
// שורת סינון אחת עם שבבים, חיפוש במשפט ("כמה שילמנו לX השנה" → שבבים), תצוגות שמורות כלשוניות, קיבוץ וסיכומים, כרטיס לכל שורה,
// כרטסת לכל ישות (#/cash/all/ledger, #/cash/all/l:<line_id> מכרטיס תשלום): תשובה במילים + ציר זמן עבר וקדימה + גרף קטן לחודש.
// ייצוא של מה שרואים: Excel / CSV / PDF, במכשיר בלבד. המצב בכתובת (#/cash/all/s:…) כדי לשלוח קישור לשותף.
// שותפים בלבד (השער ב-cash.js / app.js, והשרת חוסם ב-can_see_money()). מקור: db/389 (cash_explore, cash_explore_line, cash_ledger).
// ליים אחד במסך: "כל התנועות של X" כשהסינון הגיע לישות אחת. אדום רק ל"באיחור". מספרים ותאריכים ב-bdi.
import { sb, state, $, esc, icon, toast, haptic, sheet, noteErr, replaceHash, dm, backBtn, goUp } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import * as C from '../lib/cash.js';
import { shell } from './cash.js';

const { ils } = C;
const MINUS = '−';
// ---------- מילים ----------
const ST = { paid: 'שולם', expected: 'צפוי', late: 'באיחור', at_risk: 'בסיכון', cancelled: 'בוטל' };
const SRC = { bank: 'בנק', card: 'כרטיס אשראי', morning: 'מורנינג', app: 'אפליקציה', manual: 'ידני', forecast: 'תחזית' };
const PK = { client: 'לקוחות', supplier: 'ספקים', bank: 'בנק והלוואות', staff: 'עובדים', tax: 'מסים', owner: 'בעלים', internal: 'העברות פנימיות', other: 'אחר', unlinked: 'תקבול בלי לקוח' };   // unlinked: 404
const GROUPS = [['month', 'חודש'], ['week', 'שבוע'], ['category', 'קטגוריה'], ['party', 'ספק / לקוח'], ['account', 'חשבון'], ['project', 'פרויקט']];
const RANGES = [['month', 'החודש'], ['lastq', 'רבעון שעבר'], ['ytd', 'מתחילת השנה'], ['13w', '13 שבועות קדימה'], ['all', 'הכל']];
const BY = { parties: 'party', accounts: 'account', cats: 'category', projects: 'project', loans: 'loan' };
const BYHE = { party: 'ספק / לקוח', account: 'חשבון', category: 'קטגוריה', project: 'פרויקט', loan: 'הלוואה' };
// קטגוריות במילים של אדם (401): 18 קודים של הבנק → 8 קבוצות. הקוד הטכני נשאר רק בכרטיס השורה
export const HG = [
  ['g_clients', 'הכנסות מלקוחות', ['collections', 'other_in']],
  ['g_pay', 'שכר ומיסי שכר', ['payroll_net', 'payroll_tax']],
  ['g_supp', 'ספקים וציוד', ['suppliers', 'equipment_maint', 'capex']],
  ['g_run', 'רכב, ביטוח ותוכנה', ['vehicle_fuel', 'insurance', 'software']],
  ['g_tax', 'מע"מ ומסים', ['vat', 'refunds']],
  ['g_loan', 'הלוואות ובעלים', ['debt', 'owners']],
  ['g_bank', 'משרד, בנק וכרטיסים', ['office_misc', 'bank_fees', 'card_settlement']],
  ['g_int', 'בין החשבונות שלנו', ['internal_transfer']],
  ['g_none', 'עוד לא סווג', ['none']],
];
export const hgOf = code => HG.find(g => g[2].includes(code)) || ['g_none', 'עוד לא סווג', [code]];
const hgById = id => HG.find(g => g[0] === id);
const hgName = code => hgOf(code)[1];
// קבוצות של הסייר לפי קטגוריה → קבוצות אנושיות (סכומים מתמזגים)
function mergeCats(G) {
  const m = new Map();
  for (const g of G || []) { const h = hgOf(g.key); const x = m.get(h[0]) || m.set(h[0], { key: h[0], label: h[1], in: 0, out: 0, net: 0, n: 0, next: null }).get(h[0]);
    x.in += +g.in || 0; x.out += +g.out || 0; x.net += +g.net || 0; x.n += +g.n || 0; if (g.next && (!x.next || g.next < x.next)) x.next = g.next; }
  return [...m.values()].sort((a, b) => (a.key === 'g_none') - (b.key === 'g_none') || (b.in + b.out) - (a.in + a.out));
}
// קבוצות של הסייר לפי צד → ישות אחת לכל צד (הסכומים מתמזגים, המפתח = הצד המוביל)
function mergeParties(G) {
  const m = new Map();
  for (const g of G || []) { const e = entOf(g.key), id = e ? e.key : g.key; const x = m.get(id) || m.set(id, { key: id, label: e?.label || g.label, in: 0, out: 0, net: 0, n: 0, next: null }).get(id);
    x.in += +g.in || 0; x.out += +g.out || 0; x.net += +g.net || 0; x.n += +g.n || 0; if (g.next && (!x.next || g.next < x.next)) x.next = g.next; }
  return [...m.values()].sort((a, b) => (b.in + b.out) - (a.in + a.out));
}
// סינון קטגוריות כקבוצות: שבב אחד לקבוצה שלמה
function catChips(cats) {
  const out = [], left = new Set(cats.map(String));
  for (const g of HG) if (g[2].every(c => left.has(c))) { out.push(['cats', g[2].join(','), g[1]]); g[2].forEach(c => left.delete(c)); }
  for (const c of left) { const g = hgOf(c), raw = (X.fac?.cats || []).find(y => y.code === c)?.name; out.push(['cats', c, g[2].length > 1 && raw ? raw : g[1]]); }
  return out;
}
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = { search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'), sliders: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  down: svg('<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>'), book: icon('book', 18), save: svg('<path d="M6 4h9l3 3v13H6z"/><path d="M9 4v5h6"/>') };

// ---------- מצב (בכתובת + נשמר לכל משתמש בטלפון) ----------
const CK = k => `edrone-cash:${state.user?.id || ''}:x:${k}`;
const rd = k => { try { return JSON.parse(localStorage.getItem(CK(k)) || 'null'); } catch { return null; } };
const wr = (k, v) => { try { localStorage.setItem(CK(k), JSON.stringify(v)); } catch { /* מקום */ } };
const X = { f: null, group: 'month', sort: 'date', order: 'desc', fac: null, res: null, rows: [], next: null, busy: false, seq: 0, led: null, pname: {} };
const gone = e => e?.code === '42501';
const missing = e => e?.code === 'PGRST202' || /Could not find the function/i.test(e?.message || '');

// ---------- תאריכים ----------
const T = () => C.todayIL();
const ymd = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
function range(k) {
  const t = T(), y = +t.slice(0, 4), m = +t.slice(5, 7) - 1;
  if (k === 'month') return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) };
  if (k === 'lastq') { const q = Math.floor(m / 3) - 1; return { from: ymd(y, q * 3, 1), to: ymd(y, q * 3 + 3, 0) }; }
  if (k === 'ytd') return { from: ymd(y, 0, 1), to: t };
  if (k === '13w') return { from: t, to: C.addDays(t, 90) };
  return { from: null, to: null };
}
const dfull = s => s ? `<bdi dir="ltr" class="num">${+s.slice(8, 10)}.${+s.slice(5, 7)}.${s.slice(2, 4)}</bdi>` : '';
const monthHe = k => `${+k.slice(5, 7)}.${k.slice(2, 4)}`;   // 3.26: בגרף (svg משמאל לימין) בלי בעיית כיווניות
const monthLong = k => new Date(k.slice(0, 7) + '-01T12:00:00Z').toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const periodTxt = f => f.from && f.to ? `${dfull(f.from)} – ${dfull(f.to)}` : f.from ? `מ-${dfull(f.from)}` : f.to ? `עד ${dfull(f.to)}` : 'כל הזמן';
const plain = h => String(h).replace(/<[^>]+>/g, '');
const amt = (r, full = true) => { const v = Number(r.amount) || 0; return (full ? ils : C.money)(r.dir === 'in' ? v : -v, true); };
const nb = n => `<bdi dir="ltr" class="num">${Number(n || 0).toLocaleString('en-US')}</bdi>`;
const name = s => `<bdi>${esc(s || '')}</bdi>`;

// ---------- סינון ----------
const blank = () => ({ range: 'ytd', ...range('ytd') });
function params(f, extra = {}) {
  const p = {};
  for (const k of ['from', 'to', 'dir', 'kind', 'q', 'min', 'max']) if (f[k] != null && f[k] !== '') p[k] = f[k];
  for (const k of ['accounts', 'cats', 'parties', 'party_kinds', 'projects', 'loans', 'status', 'source']) if (f[k]?.length) p[k] = f[k];
  if (f.neutral) p.neutral = true;
  return { ...p, ...extra };
}
const fkey = f => JSON.stringify(params(f));
const facName = (list, key, k) => { const x = (list || []).find(y => String(y[key]) === String(k)); return x?.name || x?.label; };
// ---------- ישות אחת, כמה שמות מהבנק (דיווח 74f02e7e) ----------
// הבנק כותב את אותו צד בכמה צורות: "אלמור נכסים 10-618-… שכירות חודש 6", "אלמור נכסים דמי שכירות", "מיקדן ב בע"מ (צ' 12-176-…".
// ליבת השם: עד מספר החשבון / הסוגריים, בלי גרשיים, "בע"מ" ואות בודדת בסוף. שם שהליבה שלו מתחילה בליבה של שם אחר (מילה שלמה, 4+ תווים) = אותה ישות.
// כך "כל מה שקיבלנו מאסותא" תופס גם את שורת הבנק בלי לקוח מקושר, והכרטסת / השבב / הגרף מאחדים אותם. מזהים בלבד, בלי שינוי בשרת
export function coreName(s) {
  let t = String(s || '').replace(/\s*\(?\s*\d{2,3}-\d{3}-[\d*]{3,}[\s\S]*$/, '').replace(/\s*\([\s\S]*$/, '');
  const w = nz(t).split(' ').filter(x => x && x !== 'בעמ');
  while (w.length > 1 && w[w.length - 1].length < 2) w.pop();
  return w.join(' ') || (String(s || '').match(/\d{2,3}-\d{3}-\d{3,}/) || [''])[0];   // רק מספר חשבון: החשבון הוא הישות
}
export function entities(parties) {
  const P = (parties || []).map(p => ({ p, c: coreName(p.name) })), roots = [...new Set(P.map(x => x.c))].filter(c => c.length >= 4).sort((a, b) => a.length - b.length);
  const rootOf = c => roots.find(r => c === r || c.startsWith(r + ' ')) || c;
  const m = new Map();
  for (const { p, c } of P) { const r = rootOf(c) || '\u0000' + p.key, e = m.get(r) || m.set(r, { id: r, keys: [], parts: [], n: 0 }).get(r); e.keys.push(p.key); e.parts.push(p); e.n += +p.n || 0; }
  const byKey = new Map();
  const cutName = n => String(n || '').replace(/\s*\(?\s*\d{2,3}-\d{3}-[\d*]{3,}[\s\S]*$/, '').replace(/\s*\([\s\S]*$/, '').replace(/(\s\S)+$/, '').trim();
  for (const e of m.values()) {   // השם: הלקוח / הספק המקושר (p:), אחרת השם שהליבה שלו היא הישות, אחרת הנפוץ. בלי מספר החשבון
    const byN = [...e.parts].sort((a, b) => (+b.n || 0) - (+a.n || 0) || a.name.length - b.name.length);
    const lead = e.parts.find(p => /^p:/.test(p.key)) || byN.find(p => coreName(p.name) === e.id) || byN[0];
    const nm = e.parts.length > 1 && !/^p:/.test(lead.key) ? cutName(lead.name) : '';
    e.label = nm.length >= 3 ? nm : lead.name; e.kind = lead.kind; e.key = lead.key; e.keys.forEach(k => byKey.set(k, e));
  }
  return { list: [...m.values()], byKey };
}
let entC = null;
const ents = () => { const ps = X.fac?.parties || []; if (entC?.src !== ps) entC = { src: ps, ...entities(ps) }; return entC; };
const entOf = k => ents().byKey.get(k);
const entKeys = k => entOf(k)?.keys || [k];
const KS = '\u001f';   // מפריד מפתחות בתוך ערך של שבב / תיבת סימון (בשמות מהבנק יש פסיקים)
// שבבים של מסננים פעילים (כל אחד נמחק בלחיצה)
function activeChips(f) {
  const fac = X.fac || {}, out = [];
  if (f.dir) out.push(['dir', null, f.dir === 'in' ? 'רק נכנס' : 'רק יצא']);
  if (f.kind) out.push(['kind', null, f.kind === 'actual' ? 'רק מה שעבר בבנק' : 'רק צפוי']);
  // צד: שבב אחד לישות (כל השמות שלה), ה-✕ מסיר את כולם
  const seen = new Set();
  for (const k of f.parties || []) { if (seen.has(k)) continue; const e = entOf(k), ks = e ? e.keys.filter(x => f.parties.includes(x)) : [k]; ks.forEach(x => seen.add(x));
    out.push(['parties', ks, e?.label || facName(fac.parties, 'key', k) || X.pname[k] || k.replace(/^[a-z]+:/, '')]); }
  for (const k of f.party_kinds || []) out.push(['party_kinds', k, PK[k] || k]);
  out.push(...catChips(f.cats || []));
  for (const k of f.accounts || []) out.push(['accounts', k, facName(fac.accounts, 'code', k) || k]);
  for (const k of f.projects || []) out.push(['projects', k, k === 'none' ? 'בלי פרויקט' : facName(fac.projects, 'id', k) || 'פרויקט']);
  for (const k of f.loans || []) out.push(['loans', k, facName(fac.loans, 'id', k) || 'הלוואה']);
  for (const k of f.status || []) out.push(['status', k, ST[k] || k]);
  for (const k of f.source || []) out.push(['source', k, SRC[k] || k]);
  if (f.min) out.push(['min', null, `מעל ₪${Number(f.min).toLocaleString('en-US')}`]);
  if (f.max) out.push(['max', null, `עד ₪${Number(f.max).toLocaleString('en-US')}`]);
  if (f.neutral) out.push(['neutral', null, 'כולל העברות בין החשבונות']);
  return out;
}
const rangeTxt = f => RANGES.find(r => r[0] === f.range)?.[1] || plain(periodTxt(f));
const filtersTxt = f => [rangeTxt(f), ...activeChips(f).map(c => c[2]), f.q ? `"${f.q}"` : ''].filter(Boolean).join(' · ');
// ישות אחת → אפשר כרטסת
function single(f) {
  const dims = Object.keys(BY).filter(k => f[k]?.length);
  if (dims.length !== 1) return null;
  const v = f[dims[0]].map(String), ch = activeChips(f).filter(c => c[0] === dims[0]);
  if (dims[0] === 'parties' ? ch.length !== 1 : v.length !== 1) return null;   // צד = ישות אחת (גם בכמה שמות)
  return { by: BY[dims[0]], key: v[0], keys: dims[0] === 'parties' ? v : undefined, label: ch[0]?.[2] || '' };
}

// ---------- חיפוש במשפט: מנתח כללים (בלי בינה מלאכותית). מה שלא זוהה נשאר חיפוש חופשי ----------
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const STOP = new Set(['כמה', 'מה', 'את', 'של', 'על', 'עם', 'כל', 'לנו', 'אנחנו', 'היה', 'היו', 'סך', 'הכל', 'סהכ', 'סה"כ', 'זה', 'מי', 'כסף', 'שקל', 'שקלים', '₪', 'ש"ח', 'בסך', 'גם', 'או', 'עד', 'מ', 'ב', 'ל', 'אילו', 'איזה', 'אלו', 'חיוב', 'חיובים', 'החיובים', 'תנועות', 'התנועות', 'הוצאנו',
  'העברות', 'העברה', 'תנועה', 'סכום', 'סכומים', 'פירוט', 'רשימה', 'רשימת', 'תראה', 'הראה', 'תן', 'לי', 'ממי', 'למי', 'בכל', 'מכל', 'כולל', 'שלנו', 'אצלנו', 'שהיו', 'שהיה']);
// מילה כללית שנשארה מהמשפט ("ההכנסות", "לטל" כשהשם כבר נתפס) לא הופכת לחיפוש חופשי: חיפוש של מילה כזו = אפס תוצאות
const CATW = [[/שכר|משכורת/, 'payroll_net'], [/מע"?מ|מעמ/, 'vat'], [/עמל|ריבית/, 'bank_fees'], [/הלווא/, 'debt'], [/דלק|רכב/, 'vehicle_fuel'], [/ביטוח/, 'insurance'], [/תוכנ|מנוי/, 'software'], [/ציוד|תחזוק/, 'equipment_maint'], [/ב"?ל|ביטוח לאומי|מס הכנסה|ניכוי/, 'payroll_tax']];
const strip = w => w.replace(/^[והבלמש](?=[א-ת]{2,})/, '').replace(/^ה(?=[א-ת]{2,})/, '');
export function parseQuery(text, fac = {}) {
  let s = ` ${String(text || '').replace(/(\d),(?=\d{3})/g, '$1').replace(/[?!,.]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const f = {}, cut = re => { const m = s.match(re); if (m) { s = s.replace(m[0], ' '); while (re.test(s)) s = s.replace(s.match(re)[0], ' '); } return m; };
  const t = T(), y = +t.slice(0, 4);
  // אותיות שימוש לפני המילה: "ההכנסות", "ששילמנו", "והתשלומים"
  if (cut(/ [ושה]{0,2}(שילמנו|שולם|שילמתי|הוצאנו|הוצאות|יצא|יצאו|תשלומים|העברנו|הוצאה|שולמו) /)) f.dir = 'out';
  else if (cut(/ [ושה]{0,2}(קיבלנו|נכנס|נכנסו|גבינו|הכנסות|תקבולים|שילמו לנו|שילם|שילמו|הכנסה|התקבל|התקבלו) /)) f.dir = 'in';
  let m;
  if (cut(/ (באיחור|ש?מאחרים|ש?מאחר|לא שילמו) /)) { f.status = ['late']; f.dir ||= 'in'; f.range = 'all'; }
  else if (cut(/ (ש?חייבים|ש?חייב|חוב|חובות) /)) Object.assign(f, { dir: 'in', kind: 'expected', source: ['morning'], range: 'all', from: null, to: null });
  if (cut(/ בסיכון /)) f.status = ['at_risk'];
  const num = (v, k) => { let n = Number(String(v).replace(/,/g, '')); if (k) n *= 1000; return n > 0 ? n : null; };
  if ((m = cut(/ (?:מעל|יותר מ-?|לפחות|מינימום) ?₪?([\d,]+) ?(אלף|K|k)? /))) f.min = num(m[1], m[2]);
  if ((m = cut(/ (?:מתחת ל-?|פחות מ-?|עד) ?₪?([\d,]+) ?(אלף|K|k)? /))) f.max = num(m[1], m[2]);
  if ((m = cut(/ (?:ב|ב-)?(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)(?: (20[12]\d))? /))) {
    const mi = MONTHS.indexOf(m[1]), yy = m[2] ? +m[2] : y; Object.assign(f, { range: 'custom', from: ymd(yy, mi, 1), to: ymd(yy, mi + 1, 0) });
  } else if ((m = cut(/ (?:ב|ב-|בשנת |שנת )?(20[12]\d) /))) Object.assign(f, { range: 'custom', from: `${m[1]}-01-01`, to: `${m[1]}-12-31` });
  else if (cut(/ (השנה|מתחילת השנה) /)) Object.assign(f, { range: 'ytd', ...range('ytd') });
  else if (cut(/ (שנה שעברה|בשנה שעברה|אשתקד) /)) Object.assign(f, { range: 'custom', from: `${y - 1}-01-01`, to: `${y - 1}-12-31` });
  else if (cut(/ (החודש|בחודש הזה) /)) Object.assign(f, { range: 'month', ...range('month') });
  else if (cut(/ (רבעון שעבר|ברבעון שעבר) /)) Object.assign(f, { range: 'lastq', ...range('lastq') });
  else if (cut(/ (קדימה|צפוי|צפויים|הבא|הבאים|יגיע) /)) Object.assign(f, { range: '13w', ...range('13w'), kind: 'expected' });
  else if (cut(/ (תמיד|מאז ומעולם|מההתחלה) /)) Object.assign(f, { range: 'all', from: null, to: null });
  // 404: תקבולים שלא שויכו ללקוח · תנועות אשראי · הגדולים קודם
  if (cut(/ (לא שויכו|לא שוייכו|לא משויכים|לא מותאמים|בלי לקוח|ללא לקוח) /)) Object.assign(f, { party_kinds: ['unlinked'], dir: 'in', kind: 'actual', range: f.range || 'all', ...(f.from ? {} : { from: null, to: null }) });
  if (cut(/ (?:ב|ה|מה)?(כרטיס האשראי|כרטיסי האשראי|כרטיס אשראי|אשראי|כרטיס|כרטיסים) /)) f.source = ['card'];
  if (cut(/ (הגדולים|הכי גדולים|הגבוהים|הכי יקרים|הגדולות|הכי גבוהים) /)) { X.sort = 'amount'; X.order = 'desc'; }
  if (f.party_kinds) { /* כבר נקבע */ } else if (cut(/ (?:ל|מ|ה)?ספקים /)) f.party_kinds = ['supplier'];
  else if (cut(/ (?:ל|מ|ה)?לקוחות /)) { f.party_kinds = ['client']; }
  // ישות: השם המלא שמופיע במשפט, או הכי הרבה מילים (בלי ל/מ/ב בהתחלה) שמתחילות חלק מהשם. בתיקו: הגדול בכסף (הרשימה ממוינת)
  const words = s.split(' ').filter(w => w.length >= 2 && !STOP.has(w) && !/^₪?[\d.,/-]+₪?$/.test(w));   // מספר = סכום / מספר חשבונית בחיפוש, לא חלק משם
  const low = s.toLowerCase();
  const pick = (list, lbl) => {
    let best = null, sc = 0, used = [], ties = [];
    for (const x of list || []) {
      const n = String(x[lbl] || '').toLowerCase(); if (!n) continue;
      if (n.length >= 3 && low.includes(` ${n} `)) { if (1000 + n.length > sc) { best = x; sc = 1000 + n.length; used = [n]; } continue; }
      const parts = n.split(/[\s\-–,()"׳']+/).filter(Boolean); let k = 0; const u = [];
      // מילה של 2 אותיות ("טל", "גל") נספרת רק כשהיא חלק שלם מהשם
      // המיקום בשם: "טל חדר" בתחילת השם קודם ל"אלטשולר שחם … פנסיה טל חדר". תיקו רק בין שמות שהמילה בתחילתם (שתי המילים הראשונות)
      let pos = 99;
      for (const w of words) { const c = [w, strip(w)].map(c => c.toLowerCase()).find(c => (c.length >= 3 && parts.some(p => p.startsWith(c))) || (c.length === 2 && parts.includes(c)));
        if (c) { k += c.length; u.push(w); pos = Math.min(pos, parts.findIndex(p => c.length === 2 ? p === c : p.startsWith(c))); } }
      if (k) k -= Math.min(pos, 9) / 100;
      if (k > sc + 0.05) { best = x; sc = k; used = u; ties = pos <= 1 ? [x] : []; } else if (k && Math.round(k) === Math.round(sc) && pos <= 1) { if (k > sc) { best = x; sc = k; used = u; } ties.push(x); }
    }
    return best ? [best, used, sc >= 1000, sc >= 1000 ? [best] : ties] : null;
  };
  const cut2 = used => { for (const w of used) s = s.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '); };
  // צד מול פרויקט: מי שתפס יותר מהמשפט. מילת קטגוריה לבד ("ביטוח") = קטגוריה, לא ספק ששמו מתחיל בה
  const pr = pick(fac.parties, 'name'), pj = pick(fac.projects, 'name');
  const cat = CATW.find(([re, code]) => re.test(s) && (fac.cats || []).some(c => c.code === code));
  const len = x => x ? x[1].join('').length + (x[2] ? 1000 : 0) : 0;
  const catOnly = x => cat && x && !x[2] && x[1].every(w => cat[0].test(w));
  // צד: הישות שנתפסה (כל השמות שלה). חלק מהשם שמתאים בדיוק לכמה ישויות ("עזריאלי": קבוצת עזריאלי, מרכז עזריאלי חולון) = כולן, שבב לכל אחת
  if (pr && !catOnly(pr) && len(pr) >= len(pj)) { const EE = entities(fac.parties), es = [...new Set(pr[3].map(x => EE.byKey.get(x.key)).filter(Boolean))], E = EE.byKey.get(pr[0].key);
    f.parties = es.length > 1 && es.length <= 10 ? es.flatMap(e => e.keys) : E ? [...E.keys] : [pr[0].key]; X.pname[pr[0].key] = E?.label || pr[0].name; cut2(pr[1]); }
  else if (pj && !catOnly(pj)) { f.projects = [pj[0].id]; cut2(pj[1]); }
  if (!f.parties && cat) { f.cats = [cat[1]]; s = s.replace(new RegExp(`\\S*(?:${cat[0].source})\\S*`, 'g'), ' '); }   // מילה שלמה: "עמלות" לא משאיר "ות"   // 404: "תוכנה ומנויים" = כל המילים של הקטגוריה
  // חשבון: השם בלי "עו"ש" ("בנק ב׳", "בינלאומי"), הארוך קודם
  for (const a of [...(fac.accounts || [])].filter(a => a.n).sort((p, q) => q.label.length - p.label.length)) {
    const nm = a.label.replace(/עו["״׳']?ש/g, '').trim(); if (nm.length < 4) continue;
    const re = new RegExp(`(^| )[בלמה]?${nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`); if (re.test(s)) { f.accounts = [a.code]; s = s.replace(re, ' '); break; }
  }
  const rest = s.split(' ').filter(w => w && !STOP.has(w) && !STOP.has(strip(w)) && !STOP.has(w.replace(/^[והבלמש]/, '')) && !/^[לבמה]$/.test(w)
    && !(f.parties && (fac.parties || []).some(x => f.parties.includes(x.key) && nz(x.name).split(' ').includes(strip(w))))).join(' ').trim();
  if (rest) f.q = rest;
  return f;
}

// ---------- תצוגות שמורות: סינון + קיבוץ + מיון, בטלפון לכל משתמש. מוצגות בכניסה ----------
const myViews = () => rd('views') || [];
// המצב בכתובת: אותו קישור אצל שותף אחר פותח אותו מסך
// בכתובת (והיסטוריה) בלי טקסט חופשי ובלי שמות מהבנק (n:…, יכול להיות שם עובד): רק מזהים. המלא נשמר בטלפון לכל משתמש
const hashF = x => { const f = { ...x }; delete f.q; if (f.parties) { f.parties = f.parties.filter(k => /^(p|ln|k):/.test(k)); if (!f.parties.length) delete f.parties; } return f; };
const toHash = () => '#/cash/all/s:' + encodeURIComponent(JSON.stringify({ f: hashF(X.f), g: X.group, s: X.sort, o: X.order }));
// אותו מסך אצלי: מחזירים גם את החיפוש והשמות שלא נכנסו לכתובת
function fromHash(a) { try { const o = JSON.parse(decodeURIComponent(a)); if (o && typeof o.f === 'object') { const loc = rd('f'); X.f = loc && JSON.stringify(hashF(loc)) === JSON.stringify(o.f) ? loc : o.f; X.group = o.g || 'month'; X.sort = o.s || 'date'; X.order = o.o || 'desc'; return true; } } catch { /* קישור שבור */ } return false; }

// =====================================================================================================
export async function renderExplore(el, arg = '') {
  if (arg === 'ledger') return renderLedger(el);
  if (arg.startsWith('l:')) { X.led = { line: decodeURIComponent(arg.slice(2)) }; replaceHash('#/cash/all/ledger', false); return renderLedger(el); }
  if (!arg) return renderHome(el);   // 401: הכניסה = שאלות מוכנות
  if (!(arg.startsWith('s:') && fromHash(arg.slice(2)))) { X.f ||= rd('f') || blank(); X.group = rd('g') || X.group; }
  if (X.f.range && X.f.range !== 'custom') Object.assign(X.f, range(X.f.range));
  X.fac ||= rd('fac');
  const b = shell(el, 'all', () => ({ screen: 'cash_all', filters: filtersTxt(X.f) }));
  b.classList.add('xp');
  paintFrame(el, b);
  load(el, b, true);
}

function paintFrame(el, b) {
  const f = X.f, act = activeChips(f);
  b.innerHTML = `<button type="button" class="xp-up" data-up>${icon('back', 16)} שאלות</button>
    <form class="xp-top" id="xpqf" role="search">
      <label class="xp-q">${IC.search}<span class="sr">חיפוש</span><input id="xpq" type="search" enterkeyhint="search" placeholder="למשל: שילמנו לדלק השנה" value="${esc(f.q || '')}" autocomplete="off"></label>
      <button type="button" class="btn ghost xp-fb" id="xpf" aria-label="סינון">${IC.sliders}<span>סינון</span></button>
    </form>
    <div class="chips xp-bar" role="group" aria-label="מה מוצג">
      <button type="button" class="chip sm xp-rg" data-pick="range">${esc(rangeTxt(f))} ${icon('chev', 12)}</button>
      ${act.map(([k, v, t], i) => `<span class="chip sm xp-x"><button type="button" class="xp-xt" data-edit="${k}"><bdi>${esc(t)}</bdi></button><button type="button" class="xp-xx" data-rm="${i}" aria-label="להסיר ${esc(t)}">${icon('x', 14)}</button></span>`).join('')}
      ${f.q ? `<span class="chip sm xp-x"><span class="xp-xt">"<bdi>${esc(f.q)}</bdi>"</span><button type="button" class="xp-xx" data-rmq aria-label="לנקות חיפוש">${icon('x', 14)}</button></span>` : ''}
      ${act.length || f.q ? `<button type="button" class="chip sm xp-clear" data-clear>לנקות</button>` : ''}</div>
    <div id="xpsum"></div><div id="xplist"></div>`;
  const go = () => { save(); paintFrame(el, b); load(el, b, false); };
  // תוך כדי הקלדה: רק חיפוש של שם / מילה / סכום. משפט ("כמה שילמנו לX") מחכה ל-Enter והופך לשבבים, כדי שהמשפט עצמו לא יחפש ויחזיר אפס
  $('#xpq', b).oninput = e => { clearTimeout(X.qt); const v = e.target.value.trim(); X.qt = setTimeout(() => {
    if (v) { const p = parseQuery(v, X.fac || {}); if (Object.keys(p).some(k => k !== 'q') || p.q !== v) return; }
    X.f.q = v || undefined; save(); load(el, b, false); }, 350); };
  // Enter: המשפט הופך לשבבים
  $('#xpqf', b).onsubmit = e => { e.preventDefault(); clearTimeout(X.qt); const txt = $('#xpq', b).value.trim(); if (!txt) return;
    const p = parseQuery(txt, X.fac || {}); const keep = { ...X.f }; delete keep.q;
    X.f = { ...keep, ...p }; if (!p.range && !p.from) Object.assign(X.f, { range: keep.range, from: keep.from, to: keep.to });
    haptic('tap'); $('#xpq', b).blur(); go(); };
  $('#xpf', b).onclick = () => openFilters(el, b);
  $('[data-pick="range"]', b).onclick = () => pickRange(el, b);
  b.querySelectorAll('[data-edit]').forEach(x => x.onclick = () => openFilters(el, b, x.dataset.edit));
  b.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { const [k, v] = act[+x.dataset.rm];
    if (v == null) delete X.f[k]; else { const vs = Array.isArray(v) ? v.map(String) : String(v).split(','); X.f[k] = X.f[k].filter(y => !vs.includes(String(y))); if (!X.f[k].length) delete X.f[k]; } haptic('tap'); go(); });
  $('[data-rmq]', b)?.addEventListener('click', () => { delete X.f.q; go(); });
  $('[data-clear]', b)?.addEventListener('click', () => { X.f = { range: X.f.range, from: X.f.from, to: X.f.to }; go(); });
  $('[data-up]', b).onclick = () => { haptic('tap'); goUp('#/cash/all'); };
  if (X.res && X.key === key()) paintSummary(el, b, X.res);
}
const key = () => fkey(X.f) + X.group + X.sort + X.order;
const save = () => { wr('f', X.f); wr('g', X.group); replaceHash(toHash(), false); };
function pickRange(el, b) {
  sheet(`<div class="xp-fs"><h2>תקופה</h2><div class="xp-exl">${RANGES.map(([k, t]) => `<button type="button" class="btn ghost block" data-r="${k}" aria-pressed="${X.f.range === k}">${t}</button>`).join('')}</div>
    <div class="cs-cf2"><label>מ-<input type="date" id="prf" value="${esc(X.f.from || '')}"></label><label>עד<input type="date" id="prt" value="${esc(X.f.to || '')}"></label></div>
    <div class="cs-ls-act"><button type="button" class="btn ghost" data-close>ביטול</button><button type="button" class="btn primary" id="prok">להציג</button></div></div>`, (s, close) => {
    s.querySelectorAll('[data-r]').forEach(x => x.onclick = () => { X.f = { ...X.f, range: x.dataset.r, ...range(x.dataset.r) }; close(); save(); paintFrame(el, b); load(el, b, false); });
    $('#prok', s).onclick = () => { const fr = $('#prf', s).value || null, to = $('#prt', s).value || null; X.f = { ...X.f, range: fr || to ? 'custom' : 'all', from: fr, to }; close(); save(); paintFrame(el, b); load(el, b, false); };
  });
}

// =====================================================================================================
// 401 · הכניסה: חיפוש שמציע תוך כדי הקלדה + 4 שאלות מוכנות. כל כרטיס = משפט תשובה + גרף קטן + "לפרטים" לרשימה המסוננת.
// =====================================================================================================
const nz = s => String(s || '').toLowerCase().replace(/["'״׳“”„`’‘]/g, '').replace(/[\s\-–—_.,/\\:;()|+]+/g, ' ').trim();
const toks = q => nz(q).split(' ').filter(Boolean);
const hit = (hay, ts) => ts.every(t => hay.includes(t) || (t.length >= 4 && /^[ולבמהש]/.test(t) && hay.includes(t.slice(1))));
const numQ = q => /^₪?\s*\d[\d,]*(\.\d+)?\s*₪?$/.test(q.trim()) ? Number(q.replace(/[^\d.]/g, '')) : null;
// מעבר לרשימה (השכבה השנייה) עם סינון מוכן. קדימה בהיסטוריה; "שאלות" חוזר
function openList(f, group = 'month', sort = 'date', order = 'desc') {
  X.f = { ...f }; if (X.f.range && X.f.range !== 'custom') Object.assign(X.f, range(X.f.range));
  X.group = group; X.sort = sort; X.order = order; X.res = null; X.key = '';
  wr('f', X.f); wr('g', X.group); location.hash = toHash();
}
// כרטסת של צד = כל השמות של הישות
const ledOf = (by, key, label) => by === 'party' && entOf(key) ? { by, key, keys: entKeys(key), label: entOf(key).label || label } : { by, key, label };
const toLedgerGo = (by, key, label) => { X.led = { ...ledOf(by, key, label), f: { range: 'all', from: null, to: null } }; location.hash = '#/cash/all/ledger'; };
const views = () => myViews();
const KIND1 = { supplier: 'ספק', staff: 'עובדים', tax: 'מסים', bank: 'בנק', owner: 'בעלים', other: 'אחר', client: 'לקוח' };
async function renderHome(el) {
  const b = shell(el, 'all', () => ({ screen: 'cash_all_home' }));
  b.classList.add('xp', 'xh');
  X.fac ||= rd('fac');
  const sv = views();
  b.innerHTML = `<form class="xp-top xh-q" id="xhqf" role="search" autocomplete="off">
      <label class="xp-q">${IC.search}<span class="sr">חיפוש</span><input id="xhq" type="search" enterkeyhint="search" placeholder="לקוח, ספק, פרויקט, סכום" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="xhsug"></label>
      <div class="xh-sug" id="xhsug" role="listbox" hidden></div></form>
    <p class="xh-trust" id="xhtrust"></p>
    <div class="xh-cards" id="xhcards">${'<div class="card xh-c"><div class="cs-sk"><i class="skb"></i><i class="skb tall"></i></div></div>'.repeat(4)}</div>
    <button type="button" class="btn ghost block xh-all" data-all>${IC.sliders} כל התנועות · סינון</button>
    ${sv.length ? `<div class="chips xh-sv" role="group" aria-label="שמורות">${sv.map(v => `<button type="button" class="chip sm" data-sv="${esc(v.id)}">${esc(v.name)}</button>`).join('')}</div>` : ''}`;
  $('[data-all]', b).onclick = () => { haptic('tap'); openList(blank()); };
  b.querySelectorAll('[data-sv]').forEach(x => x.onclick = () => { const v = sv.find(y => y.id === x.dataset.sv); if (v) { haptic('tap'); openList(JSON.parse(JSON.stringify(v.f)), v.group, v.sort, v.order); } });
  bindSearch(b);
  const c = rd('home'); if (c) paintHome(b, c, true);
  const { data, error } = await sb.rpc('cash_explore_home').then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error) {
    if (gone(error)) { localStorage.removeItem(CK('home')); localStorage.removeItem(CK('fac')); return replaceHash('#/', true); }
    noteErr(error, 'cash_explore_home');
    if (c) { $('#xhtrust', b).insertAdjacentHTML('afterbegin', `<span class="cs-stale">${navigator.onLine ? 'לא התעדכן' : 'אין קליטה'} · מהפעם הקודמת · </span>`); return; }
    $('#xhcards', b).innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${missing(error) ? 'המסך הזה עוד לא פעיל בשרת' : navigator.onLine ? 'הנתונים לא נטענו' : 'אין קליטה כרגע'}</b>${missing(error) ? '' : `<button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button>`}</div>`;
    $('[data-retry]', b)?.addEventListener('click', () => renderHome(el)); return;
  }
  wr('home', data); paintHome(b, data);
}
const pct = (a, b) => b > 0 ? Math.round((a - b) / b * 100) : null;
const arrow = (a, b, up = 'יותר', dn = 'פחות') => { const p = pct(a, b); return p == null || Math.abs(p) < 3 ? '' : ` (${p > 0 ? up : dn} ב-<bdi dir="ltr" class="num">${Math.abs(p)}%</bdi>)`; };
function paintHome(b, d, stale = false) {
  const t = d.today || T(), O = d.owe || {}, A = d.ahead || {}, M = d.month || {};
  $('#xhtrust', b).innerHTML = `${stale ? 'מהפעם הקודמת · ' : ''}${d.bank_as_of ? `לפי הבנק עד ${dfull(d.bank_as_of)}` : ''}`;
  const top = O.top || [], tot = +O.total || 0;
  // 1. מי חייב לנו
  const c1 = `<section class="card xh-c" data-card="owe"><h2>מי חייב לנו?</h2>
    <p class="xh-a">${tot ? `${+O.parties === 1 ? 'לקוח אחד חייב' : `${nb(O.parties)} לקוחות חייבים`} לנו <b>${ils(tot)}</b>.${+O.late ? ` מזה <b class="bad">${ils(O.late)}</b> באיחור.` : ''}` : 'אף אחד לא חייב לנו כרגע.'}</p>
    ${tot ? `<div class="xh-stack" aria-hidden="true">${top.map(p => `<i style="inline-size:${(p.amount / tot * 100).toFixed(1)}%"></i>`).join('')}${tot - top.reduce((a, p) => a + +p.amount, 0) > 1 ? `<i class="rest" style="flex:1"></i>` : ''}</div>
    <div class="xh-rows">${top.map(p => `<button type="button" class="xh-r" data-party="${esc(p.key)}" data-pn="${esc(p.name || '')}"><span class="grow"><bdi>${esc(p.name || '')}</bdi></span>${+p.late ? '<span class="pill bad">באיחור</span>' : ''}<span class="xh-v">${C.money(p.amount)}</span></button>`).join('')}</div>` : ''}
    ${tot ? `<button type="button" class="xh-more" data-go="owe">לפרטים ${icon('chev', 12)}</button>` : ''}</section>`;
  // 2. מה יכנס ויצא (14 יום)
  const it = A.items || [];
  const c2 = `<section class="card xh-c" data-card="ahead"><h2>מה יכנס ויצא?</h2>
    <p class="xh-a">${+A.n ? `בשבועיים הקרובים נכנסים <b>${ils(A.in)}</b> ויוצאים <b>${ils(A.out)}</b>.` : 'אין תנועות צפויות בשבועיים הקרובים.'}</p>
    ${it.length ? `<div class="xh-rows">${it.slice(0, 5).map(r => `<button type="button" class="xh-r" data-line="${esc(r.id)}"><span class="xh-d">${r.d === t ? 'היום' : `<bdi dir="ltr" class="num">${dm(r.d)}</bdi>`}</span><span class="grow"><bdi>${esc(r.party || '')}</bdi></span><span class="xh-v${r.dir === 'in' ? ' in' : ''}">${C.money(r.dir === 'in' ? r.amount : -r.amount, r.dir === 'in')}</span></button>`).join('')}</div>` : ''}
    ${+A.n ? `<button type="button" class="xh-more" data-go="ahead">${+A.n > 5 ? `עוד ${nb(A.n - Math.min(5, it.length))} · ` : ''}לפרטים ${icon('chev', 12)}</button>` : ''}</section>`;
  // 3. לאן הלך הכסף החודש (קבוצות אנושיות; "עוד לא סווג" לא קבוצה בגרף אלא שורת כיסוי)
  const G = mergeCats((M.cats || []).map(c => ({ key: c.cat, in: 0, out: +c.now, net: 0, n: +c.n, prev: +c.prev })));
  const prevBy = {}; for (const c of M.cats || []) { const h = hgOf(c.cat)[0]; prevBy[h] = (prevBy[h] || 0) + (+c.prev || 0); }
  const bars = G.filter(g => g.key !== 'g_none' && (g.out || prevBy[g.key])).slice(0, 4), mx = Math.max(1, ...bars.map(g => Math.max(g.out, prevBy[g.key] || 0)));
  const outNow = +M.out_now || 0, outPrev = +M.out_prev || 0, sorted = (+M.n_now || 0) - (+M.unsorted_n || 0);
  const c3 = `<section class="card xh-c" data-card="where"><h2>לאן הלך הכסף?</h2>
    <p class="xh-a">${outNow ? `החודש יצאו <b>${ils(outNow)}</b>${arrow(outNow, outPrev)}${bars[0]?.out ? `. הכי הרבה: ${esc(bars[0].label)}` : ''}.` : 'החודש עוד לא יצא כסף.'}</p>
    ${bars.length ? `<div class="xh-rows">${bars.map(g => { const pv = prevBy[g.key] || 0; return `<button type="button" class="xh-bar" data-hg="${g.key}"><span class="xh-bl">${esc(g.label)}</span><span class="xh-bt"><i style="inline-size:${(g.out / mx * 100).toFixed(1)}%"></i>${pv ? `<s style="inset-inline-start:${(pv / mx * 100).toFixed(1)}%"></s>` : ''}</span><span class="xh-bv">${C.money(g.out)}</span></button>`; }).join('')}</div>
      <p class="xh-leg"><span><i></i>החודש</span><span><s></s>אותם ימים בחודש שעבר</span></p>` : ''}
    ${+M.unsorted_n ? `<button type="button" class="xh-cov" data-unsorted>${icon('alert', 14)}<span class="grow">סווגו ${nb(sorted)} מתוך ${nb(M.n_now)} תנועות החודש. ${ils(M.unsorted_out)} עוד לא סווג</span>${icon('chev', 12)}</button>` : ''}
    ${outNow ? `<button type="button" class="xh-more" data-go="where">לפרטים ${icon('chev', 12)}</button>` : ''}</section>`;
  // 4. מה השתנה מחודש שעבר (אותם ימים)
  const inNow = +M.in_now || 0, inPrev = +M.in_prev || 0;
  const movers = HG.map(g => [g, G.find(x => x.key === g[0])?.out || 0, prevBy[g[0]] || 0]).filter(([g]) => !['g_none', 'g_int'].includes(g[0])).map(([g, a, p]) => [g, a - p]).filter(x => Math.abs(x[1]) >= 500).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const mv = movers[0];
  const c4 = `<section class="card xh-c" data-card="change"><h2>מה השתנה מחודש שעבר?</h2>
    <dl class="xh-cmp"><dt>נכנס</dt><dd>${ils(inNow)} <small class="muted">מול ${ils(inPrev)}</small></dd><dt>יצא</dt><dd>${ils(outNow)} <small class="muted">מול ${ils(outPrev)}</small></dd></dl>
    <p class="xh-a">${mv ? `השינוי הגדול: ${esc(mv[0][1])}, ${mv[1] > 0 ? 'יותר' : 'פחות'} ב-${ils(Math.abs(mv[1]))}.` : 'בלי שינוי גדול.'} <small class="muted">מתחילת החודש, מול אותם ימים בחודש שעבר</small></p>
    <button type="button" class="xh-more" data-go="change">לפרטים ${icon('chev', 12)}</button></section>`;
  $('#xhcards', b).innerHTML = c1 + c2 + c3 + c4;
  const mfrom = d.month_from, pfrom = d.prev_from;
  const G0 = {
    owe: () => openList({ range: 'all', from: null, to: null, dir: 'in', kind: 'expected', source: ['morning'] }, 'party', 'date', 'asc'),
    ahead: () => openList({ range: 'custom', from: t, to: d.ahead_to || C.addDays(t, 14), kind: 'expected' }, 'week', 'date', 'asc'),
    where: () => openList({ range: 'custom', from: mfrom, to: t, dir: 'out', kind: 'actual' }, 'category'),
    change: () => openList({ range: 'custom', from: pfrom, to: t, kind: 'actual' }, 'month'),
  };
  b.querySelectorAll('[data-go]').forEach(x => x.onclick = () => { haptic('tap'); G0[x.dataset.go](); });
  b.querySelectorAll('[data-party]').forEach(x => x.onclick = () => { haptic('tap'); toLedgerGo('party', x.dataset.party, x.dataset.pn); });
  b.querySelectorAll('[data-hg]').forEach(x => x.onclick = () => { haptic('tap'); openList({ range: 'custom', from: mfrom, to: t, dir: 'out', kind: 'actual', cats: [...hgById(x.dataset.hg)[2]] }, 'party'); });
  $('[data-unsorted]', b)?.addEventListener('click', () => { haptic('tap'); openList({ range: 'custom', from: mfrom, to: t, kind: 'actual', cats: ['none'] }, 'party'); });
  b.querySelectorAll('[data-line]').forEach(x => x.onclick = async () => { haptic('tap'); const r = it.find(y => y.id === x.dataset.line); if (!r) return;
    const { openLineCard } = await import('./cash.js');
    openLineCard(b.closest('.cs')?.parentElement || b, r.id, { label: r.party, dir: r.dir, amount: r.amount, date: r.d, confidence: 'expected' }, () => { localStorage.removeItem(CK('home')); renderHome(b.closest('.cs').parentElement); }); });
}
// חיפוש בכניסה: הצעות מהרשימות (לקוחות, פרויקטים, ספקים, קטגוריות), סכום, ו"לחפש בכל התנועות"
async function facetsOnce() {
  if (X.fac) return X.fac;
  const { data } = await sb.rpc('cash_explore', { p: { limit: 1, facets: true } }).then(r => r, () => ({}));
  if (data?.facets) { X.fac = data.facets; wr('fac', data.facets); }
  return X.fac || {};
}
function suggest(q, fac) {
  const ts = toks(q), n = numQ(q), out = [];
  if (!ts.length && n == null) return out;
  // ישות אחת לכל צד, גם כשהבנק כתב אותו בכמה שמות ("אסותא באר שבע בע״מ" + "אסותא באר 12-600-…")
  const P = entities(fac.parties).list.filter(e => e.parts.some(p => hit(nz(p.name), ts))).sort((a, b) => b.n - a.n).map(e => ({ key: e.key, name: e.label, kind: e.kind, n: e.n }));
  const cl = P.filter(p => p.kind === 'client').slice(0, 3), ot = P.filter(p => p.kind !== 'client').slice(0, 3);
  for (const p of cl) out.push({ t: 'party', key: p.key, name: p.name, sub: `לקוח · ${p.n} תנועות` });
  for (const p of (fac.projects || []).filter(p => hit(nz(p.name), ts)).slice(0, 2)) out.push({ t: 'project', key: p.id, name: p.name, sub: `פרויקט · ${p.n} תנועות` });
  for (const p of ot) out.push({ t: 'party', key: p.key, name: p.name, sub: `${KIND1[p.kind] || 'ספק'} · ${p.n} תנועות` });
  for (const g of HG.filter(g => !['g_int', 'g_none'].includes(g[0]) && (hit(nz(g[1]), ts) || (fac.cats || []).some(c => g[2].includes(c.code) && hit(nz(c.name), ts)))).slice(0, 2)) out.push({ t: 'cat', key: g[0], name: g[1], sub: 'קטגוריה · מתחילת השנה' });
  if (n != null) out.unshift({ t: 'amount', key: String(n), name: `₪${n.toLocaleString('en-US')}`, sub: 'סכום, בכל התנועות' });
  if (n == null) out.push({ t: 'text', key: q.trim(), name: `לחפש "${q.trim()}"`, sub: 'בכל התנועות' });
  return out.slice(0, 8);
}
function pickSug(s) {
  haptic('tap');
  if (s.t === 'party') return toLedgerGo('party', s.key, s.name);
  if (s.t === 'project') return toLedgerGo('project', s.key, s.name);
  if (s.t === 'cat') return openList({ range: 'ytd', cats: [...hgById(s.key)[2]] }, 'party');
  return openList({ range: 'all', from: null, to: null, q: s.key });
}
function bindSearch(b) {
  const inp = $('#xhq', b), box = $('#xhsug', b); let cur = [], qt = 0, sel = -1;
  const close = () => { box.hidden = true; inp.setAttribute('aria-expanded', 'false'); sel = -1; };
  const draw = async () => {
    const q = inp.value; if (!q.trim()) { cur = []; return close(); }
    const fac = await facetsOnce(); if (inp.value !== q) return;
    cur = suggest(q, fac); sel = -1;
    box.innerHTML = cur.map((s, i) => `<button type="button" class="xh-s" role="option" data-i="${i}" aria-selected="false"><span class="grow"><b><bdi>${esc(s.name)}</bdi></b><small>${esc(s.sub)}</small></span>${icon('chev', 12)}</button>`).join('');
    box.hidden = !cur.length; inp.setAttribute('aria-expanded', String(!!cur.length));
  };
  inp.oninput = () => { clearTimeout(qt); qt = setTimeout(draw, 120); };
  inp.onfocus = () => { if (inp.value.trim()) draw(); };
  inp.onkeydown = e => { if (!cur.length || box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : cur.length - 1)) % cur.length; box.querySelectorAll('.xh-s').forEach((x, i) => x.setAttribute('aria-selected', String(i === sel))); }
    if (e.key === 'Escape') close(); };
  // pointerdown: לפני blur של השדה (באייפון click אחרי blur לא מגיע אם הרשימה נסגרה)
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.onclick = e => { const x = e.target.closest('[data-i]'); if (x) { const s = cur[+x.dataset.i]; close(); inp.blur(); pickSug(s); } };
  inp.onblur = () => setTimeout(close, 150);
  // Enter: ההצעה שנבחרה; אחרת המשפט הופך לסינון (בלי שאריות מסינון קודם)
  $('#xhqf', b).onsubmit = async e => { e.preventDefault(); clearTimeout(qt); const txt = inp.value.trim(); if (!txt) return;
    if (sel >= 0 && cur[sel]) { close(); return pickSug(cur[sel]); }
    inp.blur(); close();
    const p = parseQuery(txt, await facetsOnce());   // בלי הרשימות (Enter מיד בכניסה) השם לא היה מזוהה ונשאר חיפוש חופשי
    const keys = Object.keys(p).filter(k => !['range', 'from', 'to'].includes(k));
    if (keys.length === 1 && p.parties?.length && p.parties.every(k => entOf(k) === entOf(p.parties[0]))) return toLedgerGo('party', p.parties[0], X.pname[p.parties[0]] || '');
    if (keys.length === 1 && p.projects?.length === 1) return toLedgerGo('project', p.projects[0], (X.fac?.projects || []).find(x => x.id === p.projects[0])?.name || '');
    haptic('tap'); openList({ range: 'all', from: null, to: null, ...p }, p.parties || p.projects ? 'month' : p.cats ? 'party' : 'month'); };
}

// ---------- טעינה ----------
async function load(el, b, first) {
  const seq = ++X.seq, f = X.f, k = key();
  if (first && (!X.res || X.key !== k)) { const c = rd('last'); if (c && c.key === k) { X.key = k; X.res = c.res; X.rows = c.res.rows || []; X.next = null; paintSummary(el, b, c.res, true); } }
  if (!X.res || X.key !== k) { $('#xpsum', b).innerHTML = `<div class="cs-sk"><i class="skb"></i></div>`; $('#xplist', b).innerHTML = `<div class="sk-list">${'<span class="sk-row"></span>'.repeat(6)}</div>`; }
  const { data, error } = await sb.rpc('cash_explore', { p: params(f, { group: X.group, sort: X.sort, order: X.order, limit: 200, facets: !X.fac || first }) }).then(r => r, e => ({ error: e }));
  if (seq !== X.seq || !el.isConnected) return;
  if (error) {
    if (gone(error)) return replaceHash('#/', true);
    noteErr(error, 'cash_explore');
    if (X.res && X.key === k) { $('#xpsum', b).insertAdjacentHTML('afterbegin', `<p class="cs-stale">${navigator.onLine ? 'לא התעדכן' : 'אין קליטה'} · מהפעם הקודמת</p>`); return; }
    $('#xpsum', b).innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${missing(error) ? 'המסך הזה עוד לא פעיל בשרת' : navigator.onLine ? 'הנתונים לא נטענו' : 'אין קליטה כרגע'}</b>${missing(error) ? '' : `<button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button>`}</div>`;
    $('#xplist', b).innerHTML = '';
    $('[data-retry]', b)?.addEventListener('click', () => load(el, b, false));
    return;
  }
  if (data.facets) { const had = !!X.fac; X.fac = data.facets; wr('fac', data.facets); if (!had) { X.key = k; X.res = data; X.rows = data.rows || []; X.next = data.next || null; paintFrame(el, b); } }
  X.key = k; X.res = data; X.rows = data.rows || []; X.next = data.next || null;
  wr('last', { key: k, res: { ...data, facets: undefined, rows: X.rows.slice(0, 200) } });
  paintSummary(el, b, data);
}
async function more() {
  if (!X.next || X.busy) return false;
  X.busy = true; const seq = X.seq;
  const { data, error } = await sb.rpc('cash_explore', { p: params(X.f, { sort: X.sort, order: X.order, limit: 200, after: X.next }) }).then(r => r, e => ({ error: e }));
  X.busy = false;
  if (seq !== X.seq) return false;
  if (error) { toast(errText(error, 'לא נטען'), 2500, 'error'); return false; }
  X.rows = X.rows.concat(data.rows || []); X.next = data.next || null; return true;
}
async function all() { let n = 0; while (X.next && n++ < 200) if (!await more()) break; return X.rows; }

// ---------- סיכום + גרף + פעולות ----------
function paintSummary(el, b, d, stale = false) {
  const t = d.total || {}, one = single(X.f), wide = innerWidth >= 1024;
  if (+t.n === 0 && !stale) { $('#xpsum', b).innerHTML = ''; return paintList(el, b, wide); }   // אין תוצאות: רק הכרטיס עם "לחפש בכל התנועות"

  const exp = Number(t.in_expected) || Number(t.out_expected);
  // מיליונים בטלפון: ₪1.6M ולא "₪1,575,7…" חתוך (המספר המלא בייצוא ובמחשב)
  const tf = (v, sg) => (!wide && Math.max(Math.abs(+t.in || 0), Math.abs(+t.out || 0), Math.abs(+t.net || 0)) >= 1e6 ? C.money : ils)(v, sg);
  $('#xpsum', b).innerHTML = `${stale ? `<p class="cs-stale">מהפעם הקודמת · מתעדכן</p>` : ''}
    ${one ? `<a class="btn primary block xp-led" href="#/cash/all/ledger" data-led>${IC.book} כל התנועות של ${name(one.label)}</a>` : ''}
    <div class="card xp-sum">
      <div class="xp-tot"><div><small>נכנס</small><b class="${+t.in ? 'in' : 'zero'}">${tf(t.in)}</b></div><div><small>יצא</small><b>${tf(t.out)}</b></div><div><small>נטו</small><b>${tf(t.net, true)}</b></div></div>
      <p class="xp-meta">${+t.n === 1 ? 'שורה אחת' : `${nb(t.n)} שורות`}${exp ? ` · מזה צפוי: נכנס ${ils(t.in_expected)}, יצא ${ils(t.out_expected)}` : ''}</p>
      <div class="xp-acts"><button type="button" class="btn ghost" data-export>${IC.down} ייצוא</button><button type="button" class="btn ghost" data-savev>${IC.save} לשמור כלשונית</button></div>
    </div>
    <div class="card xp-g">
      <div class="seg xp-gs" role="group" aria-label="לקבץ לפי">${GROUPS.map(([k, tt]) => `<button type="button" data-g="${k}" aria-pressed="${X.group === k}">${tt}</button>`).join('')}</div>
      ${chart(d)}
    </div>`;
  // כרטסת = כל הזמן: התשובה משווה לשנה שעברה ומראה קדימה
  $('[data-led]', b)?.addEventListener('click', e => { e.preventDefault(); X.led = { ...one, f: { range: 'all', from: null, to: null } }; location.hash = '#/cash/all/ledger'; });
  $('[data-export]', b).onclick = () => exportMenu(el, b);
  $('[data-savev]', b).onclick = () => saveView(el, b);
  b.querySelectorAll('[data-g]').forEach(x => x.onclick = () => { haptic('tap'); X.group = x.dataset.g; save(); paintFrame(el, b); load(el, b, false); });
  b.querySelectorAll('[data-gk]').forEach(x => { x.onclick = () => drill(el, b, x.dataset.gk, x.dataset.gl); x.onkeydown = e => { if (e.key === 'Enter') x.onclick(); }; });
  paintList(el, b, wide);
}
// לחיצה על קבוצה = מסננים אליה
function drill(el, b, k, lbl) {
  const g = X.group, f = X.f;
  if (g === 'month') { const [y, m] = k.split('-').map(Number); Object.assign(f, { range: 'custom', from: ymd(y, m - 1, 1), to: ymd(y, m, 0) }); X.group = 'week'; }
  else if (g === 'week') { Object.assign(f, { range: 'custom', from: k, to: C.addDays(k, 6) }); X.group = 'party'; }
  else if (g === 'category') f.cats = [...(hgById(k)?.[2] || [k])];
  else if (g === 'party') { if (k === 'none') return; f.parties = entKeys(k); X.pname[k] = lbl; X.group = 'month'; }
  else if (g === 'account') { if (k === 'none') return; f.accounts = [k]; }
  else if (g === 'project') f.projects = [k];
  haptic('tap'); save(); paintFrame(el, b); load(el, b, false);
}
function chart(d) {
  const G = X.group === 'category' ? mergeCats(d.groups) : X.group === 'party' ? mergeParties(d.groups) : d.groups || [];
  if (!G.length) return `<p class="muted xp-none">אין תנועות כאן</p>`;
  const time = X.group === 'month' || X.group === 'week';
  if (!time) {
    const top = G.slice(0, 8), mx = Math.max(...top.map(g => Math.max(+g.in, +g.out)), 1);
    return `<div class="xp-bars">${top.map(g => { const lbl = g.label || (X.group === 'project' ? 'בלי פרויקט' : X.group === 'account' ? 'בלי חשבון' : '—');
      return `<button type="button" class="xp-hb" data-gk="${esc(g.key)}" data-gl="${esc(lbl)}"><span class="xp-bl"><bdi>${esc(lbl)}</bdi><small>${g.next && X.f.kind === 'expected' ? `הבא ${dfull(g.next)}` : nb(g.n)}</small></span>
        <span class="xp-bt">${+g.in ? `<i class="in" style="inline-size:${(g.in / mx * 100).toFixed(1)}%"></i>` : ''}${+g.out ? `<i class="out" style="inline-size:${(g.out / mx * 100).toFixed(1)}%"></i>` : ''}</span>
        <span class="xp-bv">${+g.in ? `<span class="in">${C.money(g.in)}</span>` : ''}${+g.out ? `<span>${C.money(-g.out)}</span>` : ''}</span></button>`; }).join('')}
      ${G.length > 8 || d.groups_more ? `<p class="muted small">ועוד ${nb(G.length - 8 + (d.groups_more || 0))}. הכל ברשימה ובייצוא</p>` : ''}</div>`;
  }
  // עמודות נכנס / יצא לכל חודש / שבוע. הזמן משמאל לימין גם ב-RTL (כמו גרף התזרים)
  const S = G.slice(-24), W = 340, H = 150, pad = 18, mx = Math.max(...S.map(g => Math.max(+g.in, +g.out)), 1), bw = (W - 8) / S.length, cw = Math.max(2, Math.min(14, bw / 2 - 2));
  const y = v => H - pad - (v / mx) * (H - pad - 10), today = T(), lab = g => X.group === 'month' ? monthHe(g.key) : dm(g.key), every = Math.ceil(S.length / 6);
  const fut = g => (X.group === 'month' ? g.key + '-31' : C.addDays(g.key, 6)) > today && (X.group === 'month' ? g.key + '-01' : g.key) > today;
  return `<svg class="xp-ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="נכנס ויצא לפי ${X.group === 'month' ? 'חודש' : 'שבוע'}">
    <line x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}" class="ax"/>
    ${S.map((g, i) => { const x = 4 + i * bw + bw / 2;
      return `<g class="xp-col${fut(g) ? ' fut' : ''}" data-gk="${esc(g.key)}" tabindex="0" role="button" aria-label="${esc(lab(g))}: נכנס ${Math.round(g.in)}, יצא ${Math.round(g.out)}">
        <rect x="${x - cw - 1}" y="${y(+g.in)}" width="${cw}" height="${Math.max(0, H - pad - y(+g.in))}" class="in" rx="2"/>
        <rect x="${x + 1}" y="${y(+g.out)}" width="${cw}" height="${Math.max(0, H - pad - y(+g.out))}" class="out" rx="2"/>
        <rect x="${x - bw / 2}" y="0" width="${bw}" height="${H}" fill="transparent"/>
        ${i % every === 0 ? `<text x="${x}" y="${H - 4}" text-anchor="middle">${esc(lab(g))}</text>` : ''}</g>`; }).join('')}
  </svg><p class="xp-leg"><i class="in"></i>נכנס <i class="out"></i>יצא${S.some(fut) ? ' <i class="fut"></i>צפוי' : ''}</p>`;
}

// ---------- הרשימה: שורות בטלפון, טבלה צפופה עם גלילה וירטואלית במחשב ----------
const COLS = [['תאריך', 'date'], ['למי / ממי', 'party'], ['קטגוריה'], ['חשבון'], ['פרויקט'], ['מסמך'], ['מצב'], ['סכום', 'amount']];
const pill = r => r.status === 'paid' ? '' : `<span class="pill${r.status === 'late' ? ' bad' : r.status === 'at_risk' ? ' warn' : ''}">${ST[r.status] || ''}</span>`;
function paintList(el, b, wide) {
  const box = $('#xplist', b); if (!box) return;
  if (!X.rows.length) {
    if (X.res?.total?.n !== 0) { box.innerHTML = ''; return; }
    // אין תוצאות: כפתור אחד שמחפש בכל התנועות (בלי סינון ובלי תקופה), לא מסך ריק עם ✕
    const narrowed = activeChips(X.f).length || X.f.range !== 'all';
    box.innerHTML = `<div class="card cs-empty xp-zero"><h2>${X.f.q ? `אין תוצאות ל-"<bdi>${esc(X.f.q)}</bdi>"${narrowed ? ' בסינון הזה' : ''}` : 'אין כאן תנועות'}</h2>
      ${narrowed ? `<button type="button" class="btn primary" data-wide>${IC.search} ${X.f.q ? 'לחפש בכל התנועות' : 'להציג את כל התנועות'}</button>` : ''}</div>`;
    $('[data-wide]', box)?.addEventListener('click', () => { haptic('tap'); X.f = { range: 'all', from: null, to: null, ...(X.f.q ? { q: X.f.q } : {}) }; save(); paintFrame(el, b); load(el, b, false); });
    return;
  }
  if (!wide) {
    const row = r => `<button type="button" class="xp-row" data-id="${esc(r.id)}"><span class="grow"><b>${name(r.party || r.descr)}</b>
        <small>${dfull(r.d)} · ${esc(hgName(r.cat))}${r.project ? ' · ' + name(r.project) : ''}</small></span>
        <span class="xp-ra"><span class="${r.dir === 'in' ? 'in' : ''}">${amt(r)}</span>${pill(r)}</span></button>`;
    box.innerHTML = `<div class="card xp-list">${X.rows.map(row).join('')}</div><div class="xp-sent" aria-hidden="true"></div>`;
    const io = new IntersectionObserver(async es => { if (!es[0].isIntersecting || !X.next) return; const n0 = X.rows.length;
      if (await more()) box.querySelector('.xp-list')?.insertAdjacentHTML('beforeend', X.rows.slice(n0).map(row).join('')); if (!X.next) io.disconnect(); }, { rootMargin: '600px' });
    io.observe(box.querySelector('.xp-sent'));
    box.querySelector('.xp-list').onclick = e => { const x = e.target.closest('[data-id]'); if (x) openRow(el, b, X.rows.find(r => r.id === x.dataset.id)); };
    return;
  }
  // מחשב: טבלה, כותרת דביקה, רק השורות שבחלון (גובה קבוע 40px)
  const RH = 40, cell = r => `<div class="xp-tr" role="row" data-id="${esc(r.id)}" tabindex="0">
      <span role="cell">${dfull(r.d)}</span><span role="cell" class="xp-p"><bdi>${esc(r.party || r.descr || '')}</bdi></span><span role="cell">${esc(hgName(r.cat))}</span>
      <span role="cell">${esc(r.acc_label || '')}</span><span role="cell"><bdi>${esc(r.project || '')}</bdi></span><span role="cell"><bdi>${esc(r.doc || '')}</bdi></span>
      <span role="cell">${pill(r)}</span><span role="cell" class="xp-am${r.dir === 'in' ? ' in' : ''}">${amt(r)}</span></div>`;
  box.innerHTML = `<div class="card xp-tbl" role="table" aria-rowcount="${X.res?.total?.n || X.rows.length}">
    <div class="xp-th" role="row">${COLS.map(([t, s]) => s ? `<button type="button" role="columnheader" data-sort="${s}" aria-sort="${X.sort === s ? (X.order === 'asc' ? 'ascending' : 'descending') : 'none'}">${t}${X.sort === s ? (X.order === 'asc' ? ' ↑' : ' ↓') : ''}</button>` : `<span role="columnheader">${t}</span>`).join('')}</div>
    <div class="xp-vs"><div class="xp-sp"></div><div class="xp-win" role="rowgroup"></div></div></div>`;
  const vs = $('.xp-vs', box), sp = $('.xp-sp', box), win = $('.xp-win', box);
  const draw = () => {
    sp.style.height = X.rows.length * RH + 'px';
    const top = vs.scrollTop, a = Math.max(0, Math.floor(top / RH) - 15), z = Math.min(X.rows.length, Math.ceil((top + vs.clientHeight) / RH) + 15);
    win.style.transform = `translateY(${a * RH}px)`; win.innerHTML = X.rows.slice(a, z).map(cell).join('');
    if (z > X.rows.length - 40 && X.next && !X.busy) more().then(ok => ok && draw());
  };
  let raf = 0; vs.onscroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }; draw();
  win.onclick = e => { const x = e.target.closest('[data-id]'); if (x) openRow(el, b, X.rows.find(r => r.id === x.dataset.id)); };
  win.onkeydown = e => { if (e.key === 'Enter') { const x = e.target.closest('[data-id]'); if (x) openRow(el, b, X.rows.find(r => r.id === x.dataset.id)); } };
  box.querySelectorAll('[data-sort]').forEach(x => x.onclick = () => { const s = x.dataset.sort;
    X.order = X.sort === s ? (X.order === 'asc' ? 'desc' : 'asc') : s === 'party' ? 'asc' : 'desc'; X.sort = s; save(); load(el, b, false); });
}

// ---------- כרטיס שורה ----------
function drawer(html, mount) {
  if (innerWidth < 1024) return sheet(html, (s, close) => mount(s, close));
  document.querySelector('.cs-drawer')?.remove();
  const d = document.createElement('div'); d.className = 'cs-drawer'; d.innerHTML = `<div class="cs-drawer-s" data-x></div><aside class="cs-drawer-p" role="dialog" aria-modal="true">${html}</aside>`;
  document.body.appendChild(d); const close = () => d.remove();
  d.querySelector('[data-x]').onclick = close; d.onkeydown = e => { if (e.key === 'Escape') close(); };
  mount(d, close); d.querySelector('button,a')?.focus(); return close;
}
const toLedger = toLedgerGo;
async function openRow(el, b, r) {
  if (!r) return;
  if (r.id.startsWith('cl:')) return openCardLine(el, b, r);   // 404: תנועת אשראי (הפירוט של הסליקה)
  if (!r.id.startsWith('b:')) {   // שורת תחזית: הכרטיס הקיים (עריכה משותפת), ואחרי שמירה טוענים מחדש
    const { openLineCard } = await import('./cash.js');
    return openLineCard(el, r.id, { label: r.party || r.descr, dir: r.dir, amount: r.amount, date: r.d, confidence: 'expected' }, () => { X.key = ''; if (location.hash.includes('/ledger')) renderLedger(el); else load(el, b, false); });
  }
  const row = (k, v) => v ? `<div class="xp-kv"><small>${k}</small><span>${v}</span></div>` : '';
  const body = c => `<div class="cs-card xp-card"><div class="cs-np-h"><div class="grow"><h2>${name(c.party || c.descr)}</h2><small class="muted">שורה בבנק · ${esc(c.acc_label || '')}</small></div>
      <span class="pill">${ST.paid}</span>${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <b class="cs-ls-a${c.dir === 'in' ? ' in' : ''}">${ils(c.dir === 'in' ? c.amount : -c.amount, true)}</b>
    <div class="xp-kvs">${row('תאריך', dfull(c.d))}${c.value_date && c.value_date !== c.d ? row('תאריך ערך', dfull(c.value_date)) : ''}
      ${row('בבנק כתוב', `<bdi>${esc(c.descr || '')}</bdi>${c.extended ? `<br><small class="muted"><bdi>${esc(c.extended)}</bdi></small>` : ''}`)}
      ${row('אסמכתא', c.ref ? `<bdi dir="ltr" class="num">${esc(c.ref)}</bdi>` : '')}${row('נשאר בחשבון אחרי', c.balance != null ? ils(c.balance, true) : '')}
      ${row('קטגוריה', esc(c.cat_name || ''))}${row('פרויקט', c.project ? name(c.project) : '')}${row('הלוואה', c.loan ? name(c.loan) : '')}${row('הערה', esc(c.note || ''))}
      ${(c.docs || []).map(x => row('מסמך במורנינג', `<bdi>${esc(x.doc)}</bdi> · ${dfull(x.date)} · ${ils(x.total)}${x.vat ? ` (מע"מ ${ils(x.vat)})` : ''}${x.payer ? `<br><small class="muted">${name(x.payer)}${x.project ? ' · ' + name(x.project) : ''}</small>` : ''}`)).join('')}
      ${row('סווג', c.classified_at ? `${esc(c.classified_by || 'אוטומטית')} · ${dfull(String(c.classified_at).slice(0, 10))}` : c.match_state === 'review' ? 'עוד לא סווג' : '')}
      ${row('מאיפה', c.file ? (c.file.source === 'monday' ? 'ספר הבנק הישן' : `<bdi dir="ltr">${esc(c.file.name || 'קובץ בנק')}</bdi> · ${dfull(String(c.file.at).slice(0, 10))}`) : '')}</div>
    ${c.party_key ? `<a class="btn ghost block" href="#/cash/all/ledger" data-pl>${IC.book} כל התנועות של ${name(c.party)}</a>` : ''}</div>`;
  let c = { ...r };
  drawer(body(c), (s, close) => {
    const bind = () => { s.querySelectorAll('[data-close]').forEach(x => x.onclick = close);
      s.querySelector('[data-pl]')?.addEventListener('click', e => { e.preventDefault(); close(); c.loan_id ? toLedger('loan', String(c.loan_id), c.loan) : toLedger('party', c.party_key, c.party); }); };
    bind();
    sb.rpc('cash_explore_line', { p_line_id: r.id }).then(({ data, error }) => {
      if (!s.isConnected) return;
      if (error) return toast(errText(error, 'הפרטים לא נטענו'), 3000, 'error');
      c = { ...c, ...data }; const box = s.querySelector('.xp-card'); if (box) { box.outerHTML = body(c); bind(); }
    });
  });
}

// תנועת אשראי: בית העסק, הכרטיס, הסליקה (= N תנועות), קטגוריה שאפשר לשנות (וגם "תמיד לבית העסק הזה")
function openCardLine(el, b, r) {
  const row = (k, v) => v ? `<div class="xp-kv"><small>${k}</small><span>${v}</span></div>` : '';
  const CN = { software: 'תוכנה ומנויים', vehicle_fuel: 'רכב ודלק', insurance: 'ביטוח ורישוי', equipment_maint: 'ציוד ותחזוקה', suppliers: 'ספקים', office_misc: 'משרד ושונות', bank_fees: 'עמלות', capex: 'השקעה', refunds: 'החזרים' };
  const body = c => `<div class="cs-card xp-card"><div class="cs-np-h"><div class="grow"><h2>${name(c.merchant || c.party || c.descr)}</h2><small class="muted">כרטיס אשראי${c.card ? ` · ${esc(c.card.label || '')} <bdi dir="ltr" class="num">${esc(c.card.last4 || '')}</bdi>` : ''}</small></div>
      <span class="pill">${r.kind === 'actual' ? ST.paid : 'יחויב'}</span>${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <b class="cs-ls-a">${ils(-(c.amount ?? r.amount), true)}</b>
    <div class="xp-kvs">${row('תאריך קנייה', c.purchase_date ? dfull(c.purchase_date) : '')}${row('יום חיוב', c.charge_date ? dfull(c.charge_date) : '')}
      ${row('תשלומים', c.installment ? `<bdi dir="ltr">${esc(c.installment)}</bdi>` : '')}${row('פרטים', c.details ? `<bdi>${esc(c.details)}</bdi>` : '')}
      ${row('ירד מהבנק', c.settlement ? `${dfull(c.settlement.date)} · ${ils(c.settlement.amount)} · סליקה של ${nb(c.settlement.n)} תנועות` : c.charge_date ? 'עוד לא' : '')}
      ${row('פרויקט', c.project ? `${name(c.project.name)}${c.project.state === 'proposed' ? ' <small class="muted">(הצעה)</small>' : ''}` : '')}
      ${row('קטגוריה', esc(c.cat_name || (c.categories ? 'עוד לא סווג' : '')))}</div>
    ${c.categories ? `<label class="cs-chk2"><input type="checkbox" id="xcal"><span>תמיד לבית העסק הזה</span></label>
      <div class="chips" role="group" aria-label="קטגוריה">${c.categories.filter(k => CN[k]).map(k => `<button type="button" class="chip" data-c="${k}" aria-pressed="${k === c.category}">${CN[k]}</button>`).join('')}</div>` : ''}</div>`;
  let c = { ...r };
  drawer(body(c), (s, close) => {
    const bind = () => { s.querySelectorAll('[data-close]').forEach(x => x.onclick = close);
      s.querySelectorAll('[data-c]').forEach(x => x.onclick = async () => {
        if (x.dataset.c === c.category && !s.querySelector('#xcal')?.checked) return;
        s.querySelectorAll('[data-c]').forEach(y => y.disabled = true);
        const { error } = await sb.rpc('card_review_decide', { p_key: null, p_category: x.dataset.c, p_always: !!s.querySelector('#xcal')?.checked, p_line: Number(r.id.slice(3)) });
        if (error) { s.querySelectorAll('[data-c]').forEach(y => y.disabled = false); return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
        haptic('tap'); toast('נשמר', 1600); close(); X.key = ''; load(el, b, false);
      }); };
    bind();
    sb.rpc('cash_explore_card_line', { p_line_id: r.id }).then(({ data, error }) => {
      if (!s.isConnected) return;
      if (error) return toast(errText(error, 'הפרטים לא נטענו'), 3000, 'error');
      c = { ...c, ...data }; const box = s.querySelector('.xp-card'); if (box) { box.outerHTML = body(c); bind(); }
    });
  });
}

// ---------- חלון הסינון: כל החתכים ----------
function openFilters(el, b, focus = '') {
  const f = JSON.parse(JSON.stringify(X.f)), fac = X.fac || {};
  const chk = (k, v, t, n) => `<label class="xp-ck"><input type="checkbox" data-k="${k}" value="${esc(v)}" ${(f[k] || []).map(String).includes(String(v)) ? 'checked' : ''}><span class="grow"><bdi>${esc(t)}</bdi></span>${n != null ? `<small>${nb(n)}</small>` : ''}</label>`;
  const seg = (k, opts) => `<div class="seg xp-seg" role="group">${opts.map(([v, t]) => `<button type="button" data-seg="${k}" data-v="${v}" aria-pressed="${(f[k] || '') === v}">${t}</button>`).join('')}</div>`;
  const sec = (id, t, h) => `<section data-sec="${id}"><h3 class="sh">${t}</h3>${h}</section>`;
  const html = `<div class="xp-fs"><h2>סינון</h2>
    ${sec('parties', 'ספק / לקוח', `<div class="xp-pk">${Object.entries(PK).filter(([k]) => k !== 'internal').map(([k, t]) => chk('party_kinds', k, t)).join('')}</div>
      <input type="search" id="fxp" class="xp-ps" placeholder="לחפש שם" autocomplete="off"><div class="xp-ckl" id="fxpl">${ents().list.map(e => `<label class="xp-ck" data-s="${esc(nz(e.parts.map(p => p.name).join(' ')))}"><input type="checkbox" data-k="parties" value="${esc(e.keys.join(KS))}" ${e.keys.some(k => (f.parties || []).includes(k)) ? 'checked' : ''}><span class="grow"><bdi>${esc(e.label)}</bdi></span><small>${nb(e.n)}</small></label>`).join('')}</div>`)}
    ${sec('dir', 'כיוון', seg('dir', [['', 'הכל'], ['in', 'נכנס'], ['out', 'יצא']]))}
    ${sec('kind', 'מתי', seg('kind', [['', 'הכל'], ['actual', 'עבר בבנק'], ['expected', 'צפוי']]))}
    ${sec('cats', 'קטגוריה', `<div class="xp-ckl">${HG.filter(g => g[0] !== 'g_int').map(g => [g, (fac.cats || []).filter(c => g[2].includes(c.code)).reduce((a, c) => a + (+c.n || 0), 0)]).filter(([, n]) => n)
      .map(([g, n]) => `<label class="xp-ck"><input type="checkbox" data-k="cats" value="${esc(g[2].join(','))}" ${g[2].every(c => (f.cats || []).includes(c)) ? 'checked' : ''}><span class="grow">${esc(g[1])}</span><small>${nb(n)}</small></label>`).join('')}</div>`)}
    ${sec('accounts', 'חשבון', `<div class="xp-ckl">${(fac.accounts || []).filter(a => a.n).map(a => chk('accounts', a.code, a.label, a.n)).join('')}</div>`)}
    ${(fac.projects || []).length ? sec('projects', 'פרויקט', `<div class="xp-ckl">${chk('projects', 'none', 'בלי פרויקט')}${fac.projects.map(p => chk('projects', p.id, p.name, p.n)).join('')}</div>`) : ''}
    ${(fac.loans || []).length ? sec('loans', 'הלוואה', `<div class="xp-ckl">${fac.loans.map(p => chk('loans', p.id, p.name)).join('')}</div>`) : ''}
    ${sec('status', 'מצב', `<div class="xp-pk">${Object.entries(ST).map(([k, t]) => chk('status', k, t)).join('')}</div>`)}
    ${sec('source', 'מאיפה', `<div class="xp-pk">${Object.entries(SRC).map(([k, t]) => chk('source', k, t)).join('')}</div>`)}
    ${sec('min', 'סכום', `<div class="cs-cf2"><label>מעל<input id="fxmin" inputmode="decimal" value="${esc(f.min || '')}"></label><label>עד<input id="fxmax" inputmode="decimal" value="${esc(f.max || '')}"></label></div>`)}
    ${sec('neutral', 'עוד', `<label class="xp-ck"><input type="checkbox" id="fxn" ${f.neutral ? 'checked' : ''}><span class="grow">כולל העברות בין החשבונות שלנו</span></label>`)}
    <div class="cs-ls-act xp-fa"><button type="button" class="btn ghost" data-close>ביטול</button><button type="button" class="btn primary" id="fxok">להציג</button></div></div>`;
  sheet(html, (s, close) => {
    const fs = { party_kinds: 'parties', max: 'min' }[focus] || focus; if (fs) s.querySelector(`[data-sec="${fs}"]`)?.scrollIntoView({ block: 'start' });
    s.querySelectorAll('[data-seg]').forEach(x => x.onclick = () => { f[x.dataset.seg] = x.dataset.v || null; s.querySelectorAll(`[data-seg="${x.dataset.seg}"]`).forEach(y => y.setAttribute('aria-pressed', y === x)); });
    $('#fxp', s).oninput = e => { const ts = toks(e.target.value); s.querySelectorAll('#fxpl .xp-ck').forEach(l => { l.hidden = !!ts.length && !hit(l.dataset.s || nz(l.textContent), ts); }); };
    $('#fxok', s).onclick = () => {
      const pick = k => [...s.querySelectorAll(`input[data-k="${k}"]:checked`)].map(i => i.value);
      for (const k of ['party_kinds', 'parties', 'cats', 'accounts', 'projects', 'loans', 'status', 'source']) { const v = pick(k).flatMap(x => k === 'cats' ? x.split(',') : k === 'parties' ? x.split(KS) : [x]); if (v.length) f[k] = v; else delete f[k]; }
      const n = v => { const x = Number(String(v || '').replace(/[^\d.]/g, '')); return x > 0 ? x : null; };
      f.min = n($('#fxmin', s).value); f.max = n($('#fxmax', s).value); f.neutral = $('#fxn', s).checked || undefined;
      for (const k of ['dir', 'kind', 'min', 'max', 'neutral']) if (f[k] == null) delete f[k];
      X.f = f; save(); close(); paintFrame(el, b); load(el, b, false);
    };
  });
}

// ---------- לשמור כלשונית ----------
function saveView(el, b) {
  sheet(`<div class="xp-fs"><h2>לשמור כלשונית</h2><p class="muted small">${esc(filtersTxt(X.f))} · לפי ${esc(GROUPS.find(g => g[0] === X.group)?.[1] || '')}</p><label>שם<input id="svn" maxlength="40" autocomplete="off"></label>
    ${myViews().length ? `<h3 class="sh">שלי</h3>${myViews().map(v => `<div class="xp-sv"><span class="grow">${esc(v.name)}</span><button type="button" class="chip sm" data-del="${esc(v.id)}">להסיר</button></div>`).join('')}` : ''}
    <div class="cs-ls-act"><button type="button" class="btn ghost" data-close>ביטול</button><button type="button" class="btn primary" id="svok">לשמור</button></div></div>`, (s, close) => {
    $('#svok', s).onclick = () => { const n = $('#svn', s).value.trim(); if (!n) return toast('שם ללשונית', 1800, 'error');
      const v = myViews().filter(x => x.name !== n); v.push({ id: 'u' + Date.now(), name: n, f: JSON.parse(JSON.stringify(X.f)), group: X.group, sort: X.sort, order: X.order }); wr('views', v.slice(-20));
      close(); toast('נשמר. מופיע בכניסה ל"הכל"', 1800, 'success'); paintFrame(el, b); };
    s.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { wr('views', myViews().filter(v => v.id !== x.dataset.del)); close(); paintFrame(el, b); });
  });
}

// ---------- ייצוא של מה שרואים: במכשיר בלבד ----------
function exportMenu(el, b) {
  const g = X.group, ledAll = ['party', 'category', 'account', 'project'].includes(g);
  sheet(`<div class="xp-fs"><h2>ייצוא</h2><p class="muted small">${esc(filtersTxt(X.f))} · ${nb(X.res?.total?.n)} שורות. הקובץ נוצר כאן במכשיר ולא נשלח לשום מקום.</p>
    <div class="xp-exl"><button type="button" class="btn ghost block" data-x="xlsx">Excel</button>
      <button type="button" class="btn ghost block" data-x="pdf">PDF</button>
      <button type="button" class="btn ghost block" data-x="csv">CSV</button>
      ${ledAll ? `<button type="button" class="btn ghost block" data-x="ledgers">Excel: גיליון לכל ${esc(GROUPS.find(x => x[0] === g)[1])}, עם תשובה במילים</button>` : ''}</div></div>`, (s, close) => {
    s.querySelectorAll('[data-x]').forEach(x => x.onclick = async () => {
      s.querySelectorAll('button').forEach(y => y.disabled = true); x.textContent = 'מכין…';
      try {
        if (x.dataset.x === 'ledgers') { const d = await ledgerCall({ by: g, all: true, f: X.f }); close(); return await xlsxLedgers(d, X.f); }
        await all(); close();
        if (x.dataset.x === 'xlsx') await xlsxRows(); else if (x.dataset.x === 'csv') csvRows(); else printRows();
      } catch (e) { noteErr(e, 'cash_export'); toast(errText(e, 'הייצוא נכשל'), 3000, 'error'); close(); }
    });
  });
}
const stamp = () => new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const slug = s => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const fileName = (base, ext) => `${slug(base)}-${T()}.${ext}`;
function download(blob, fn) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
// אותן עמודות כמו בטבלה, הסכום מפוצל לנכנס / יצא
const HDR = ['תאריך', 'למי / ממי', 'קטגוריה', 'חשבון', 'פרויקט', 'מסמך', 'מצב', 'נכנס', 'יצא', 'מע"מ', 'מאיפה', 'פירוט', 'הערה'];
const rowArr = r => [r.d, r.party || '', r.cat_name || '', r.acc_label || '', r.project || '', r.doc || '', ST[r.status] || '',
  r.dir === 'in' ? Number(r.amount) : null, r.dir === 'out' ? Number(r.amount) : null, r.vat != null ? Number(r.vat) : null, SRC[r.src] || '', r.descr || '', r.note || ''];
// CSV עם BOM. תא טקסט שמתחיל ב- = + - @ מקבל ' (נוסחה לא רצה באקסל)
function csvRows() {
  const q = v => { if (v == null) return ''; let s = String(v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [HDR, ...X.rows.map(rowArr)].map(a => a.map(q).join(','));
  download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName('כסף-' + rangeTxt(X.f), 'csv'));
}
// Excel: SheetJS 0.20.3 (כבר מוטמע לייבוא הבנק, נטען רק בלחיצה). מימין לשמאל, פורמט מספר, תאריך אמיתי, סינון אוטומטי.
// שורת כותרת קפואה: SheetJS הקהילתי לא כותב pane, לכן מוסיפים אותו ל-XML של הגיליון אחרי הכתיבה (CFB של אותה ספרייה)
let XL = null;
const xlsx = async () => XL ||= await import('../lib/vendor/xlsx-0.20.3.mjs');
const NUM = '#,##0.00;-#,##0.00';
const safeSheet = (s, used) => { const n = String(s || 'גיליון').replace(/[\[\]:*?/\\]/g, ' ').slice(0, 28).trim() || 'גיליון'; let k = n, i = 2; while (used.has(k)) k = `${n.slice(0, 25)} ${i++}`; used.add(k); return k; };
function fmt(XLS, ws, numCols, dateCol, from) {
  const r = XLS.utils.decode_range(ws['!ref']);
  for (let R = from; R <= r.e.r; R++) {
    for (const c of numCols) { const a = ws[XLS.utils.encode_cell({ r: R, c })]; if (a && a.t === 'n') a.z = NUM; }
    const d = dateCol >= 0 && ws[XLS.utils.encode_cell({ r: R, c: dateCol })]; if (d && typeof d.v === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.v)) { d.t = 'd'; d.v = new Date(d.v + 'T00:00:00Z'); d.z = 'dd/mm/yyyy'; }
  }
}
const wbNew = XLS => { const wb = XLS.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; return wb; };
async function writeBook(XLS, wb, freeze, fn) {
  const out = XLS.write(wb, { type: 'array', bookType: 'xlsx', compression: true, cellDates: true });
  let data = out;
  try {
    const z = XLS.CFB.read(new Uint8Array(out), { type: 'array' });
    wb.SheetNames.forEach((n, i) => { const rows = freeze[n]; if (!rows) return;
      const at = z.FullPaths.findIndex(p => p.endsWith(`/xl/worksheets/sheet${i + 1}.xml`)), e = z.FileIndex[at]; if (at < 0 || !e) return;
      const s = new TextDecoder().decode(new Uint8Array(e.content)).replace(/<sheetView ([^>]*?)\/>/, `<sheetView $1><pane ySplit="${rows}" topLeftCell="A${rows + 1}" activePane="bottomLeft" state="frozen"/></sheetView>`);
      e.content = new TextEncoder().encode(s); e.size = e.content.length; });
    data = XLS.CFB.write(z, { fileType: 'zip', type: 'array', compression: true });
  } catch (e) { noteErr(e, 'xlsx_freeze'); }   // בלי הקפאה עדיף על בלי קובץ
  download(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fn);
}
async function xlsxRows() {
  const XLS = await xlsx(), wb = wbNew(XLS), t = X.res.total, G = X.res.groups || [], gname = GROUPS.find(x => x[0] === X.group)?.[1] || '';
  const sum = [['E-Drone · כסף · סודי – שותפים בלבד'], ['מה מוצג', filtersTxt(X.f)], ['תקופה', plain(periodTxt(X.f))], ['הופק', stamp()], [],
    ['', 'נכנס', 'יצא', 'נטו', 'שורות'], ['סה"כ', +t.in, +t.out, +t.net, +t.n], ['מזה עבר בבנק', +t.in_actual, +t.out_actual, t.in_actual - t.out_actual, null],
    ['מזה צפוי', +t.in_expected, +t.out_expected, t.in_expected - t.out_expected, null], [], [`לפי ${gname}`, 'נכנס', 'יצא', 'נטו', 'שורות'],
    ...G.map(g => [X.group === 'month' ? monthLong(g.key) : X.group === 'week' ? `שבוע מ-${dm(g.key)}` : g.label || '—', +g.in, +g.out, +g.net, +g.n])];
  const s1 = XLS.utils.aoa_to_sheet(sum); fmt(XLS, s1, [1, 2, 3], -1, 5); s1['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 8 }];
  const s2 = XLS.utils.aoa_to_sheet([HDR, ...X.rows.map(rowArr)]); fmt(XLS, s2, [7, 8, 9], 0, 1);
  s2['!cols'] = [12, 28, 18, 14, 20, 18, 9, 13, 13, 11, 10, 34, 24].map(w => ({ wch: w })); s2['!autofilter'] = { ref: s2['!ref'] };
  XLS.utils.book_append_sheet(wb, s1, 'סיכום'); XLS.utils.book_append_sheet(wb, s2, 'שורות');
  await writeBook(XLS, wb, { 'שורות': 1 }, fileName('כסף-' + rangeTxt(X.f), 'xlsx'));
}
// PDF: דף הדפסה + window.print. "סודי – שותפים בלבד" בכותרת
function printDoc(html) {
  document.getElementById('xpprint')?.remove();
  const d = document.createElement('div'); d.id = 'xpprint'; d.dir = 'rtl'; d.innerHTML = html; document.body.appendChild(d);
  document.body.classList.add('xp-printing');
  const done = () => { document.body.classList.remove('xp-printing'); d.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done); setTimeout(() => window.print(), 60);
}
const pn = v => v == null || v === '' ? '' : `<bdi dir="ltr">${Number(v) < 0 ? MINUS : ''}₪${Math.abs(Math.round(Number(v))).toLocaleString('en-US')}</bdi>`;
const pd = s => s ? `<bdi dir="ltr">${+s.slice(8, 10)}.${+s.slice(5, 7)}.${s.slice(2, 4)}</bdi>` : '';
const phead = (title, sub) => `<header class="px-h"><div><b>E-Drone</b> · <bdi>${esc(title)}</bdi></div><div class="px-c">סודי – שותפים בלבד</div></header><p class="px-sub">${sub}</p>`;
function printRows() {
  const t = X.res.total, G = X.res.groups || [];
  printDoc(`<section class="px-pg">${phead('כסף', `${esc(filtersTxt(X.f))} · הופק ${esc(stamp())}`)}
    <div class="px-ans"><p>נכנס ${pn(t.in)} · יצא ${pn(t.out)} · נטו ${pn(t.net)} · ${t.n} שורות</p>${Number(t.in_expected) || Number(t.out_expected) ? `<p>מזה צפוי: נכנס ${pn(t.in_expected)}, יצא ${pn(t.out_expected)}</p>` : ''}</div>
    ${G.length ? `<table class="px-t"><thead><tr><th>לפי ${esc(GROUPS.find(x => x[0] === X.group)?.[1] || '')}</th><th>נכנס</th><th>יצא</th><th>נטו</th></tr></thead><tbody>
      ${G.map(g => `<tr><td><bdi>${esc(X.group === 'month' ? monthLong(g.key) : X.group === 'week' ? dm(g.key) : g.label || '—')}</bdi></td><td>${pn(g.in)}</td><td>${pn(g.out)}</td><td>${pn(g.net)}</td></tr>`).join('')}</tbody></table>` : ''}
    <table class="px-t px-rows"><thead><tr><th>תאריך</th><th>למי / ממי</th><th>קטגוריה</th><th>מסמך</th><th>מצב</th><th>נכנס</th><th>יצא</th></tr></thead><tbody>
      ${X.rows.map(r => `<tr><td>${pd(r.d)}</td><td><bdi>${esc(r.party || r.descr || '')}</bdi></td><td>${esc(r.cat_name || '')}</td><td><bdi>${esc(r.doc || '')}</bdi></td><td>${ST[r.status] || ''}</td>
        <td>${r.dir === 'in' ? pn(r.amount) : ''}</td><td>${r.dir === 'out' ? pn(r.amount) : ''}</td></tr>`).join('')}</tbody></table></section>`);
}

// =====================================================================================================
// כרטסת לאדם שמנהל את הכסף: תשובה במילים, ואחריה ציר זמן אחד (קדימה למעלה, היום, ואחורה)
// =====================================================================================================
async function ledgerCall({ by, key, keys, all: everything, line, f }) {
  const p = line ? { line } : { by, ...(everything ? { all: true } : { keys: keys?.length ? keys : [key] }) };
  if (f) { const q = params(f); delete q.from; delete q.to; const dim = Object.keys(BY).find(k => BY[k] === by); if (dim) delete q[dim]; if (!line) Object.assign(p, q); }
  if (f?.from) p.from = f.from; if (f?.to) p.to = f.to;
  const { data, error } = await sb.rpc('cash_ledger', { p });
  if (error) throw error;
  return data;
}
const days = n => n === 1 ? 'יום אחד' : `${n} ימים`;
const terms = t => !t ? '' : t.base === 'eom' ? `שוטף+${t.days}` : t.base === 'invoice' ? `${t.days} ימים מהחשבונית` : `${t.days} ימים`;
// המשפטים: [טקסט HTML, חשוב?]. מהנתונים בלבד; מה שאין לו נתון לא נכתב
function answer(by, g) {
  const F = g.facts || {}, out = [], y = (F.today || T()).slice(0, 4), m = Math.max(1, F.months || 1), nx = F.next;
  const nextTxt = nx ? `${nx.dir === 'in' ? 'הבא צפוי' : 'התשלום הבא'}: ${ils(nx.amount)} ב-${dfull(nx.d)}${nx.status === 'late' ? ' (באיחור)' : ''}` : '';
  const cmp = (now, ly) => ly > 0 ? ` (אשתקד באותו זמן ${ils(ly)}, ${now >= ly ? 'יותר' : 'פחות'} ב-${Math.round(Math.abs(now - ly) / ly * 100)}%)` : '';
  if (by === 'loan' && F.loan) {
    const L = F.loan;
    if (L.left != null) out.push([`נשארו ${ils(L.left)} להחזיר${L.until ? `, עד ${dfull(L.until)}` : ''}`, true]);
    if (L.monthly) out.push([`${ils(L.monthly)} בחודש${L.payments_left ? `, עוד ${nb(L.payments_left)} תשלומים` : ''}`]);
    if (+L.interest_paid) out.push([`שולמה ריבית של ${ils(L.interest_paid)} עד היום`]);
    if (nextTxt) out.push([nextTxt]);
    return out;
  }
  if (by === 'account') {
    if (F.balance_now != null) out.push([`יש עכשיו ${ils(F.balance_now, true)}${F.bank_as_of ? ` (לפי הבנק עד ${dfull(F.bank_as_of)})` : ''}`, true]);
    out.push([`מתחילת ${y}: נכנס ${ils(F.ytd_in)}, יצא ${ils(F.ytd_out)}`]);
    if (nextTxt) out.push([nextTxt]);
    return out;
  }
  const client = F.owes != null && (F.kind === 'client' || +F.ytd_in >= +F.ytd_out);
  if (client) {
    const jobs = +F.jobs_ytd ? ` על ${nb(F.jobs_ytd)} עבודות` : +F.invoices_ytd ? ` על ${nb(F.invoices_ytd)} חשבוניות` : '';
    out.push([+F.owes ? `חייב עכשיו ${ils(F.owes)}${+F.owes_n > 1 ? ` (${nb(F.owes_n)} חשבוניות)` : ''}${F.owes_oldest ? `, הכי ישנה מ-${dfull(F.owes_oldest)}` : ''}${+F.late ? `. באיחור: <b class="bad">${ils(F.late)}</b>` : ''}` : 'לא חייב לנו כלום עכשיו', true]);
    const usual = F.pays_after?.days != null ? `בדרך כלל משלם אחרי ${days(F.pays_after.days)}${F.terms ? `, סוכם ${terms(F.terms)}` : ''}` : F.terms ? `סוכם ${terms(F.terms)}` : '';
    if (nextTxt) out.push([`${nextTxt}${usual ? ` <small class="muted">(${usual})</small>` : ''}`, true]); else if (usual) out.push([usual]);
    if (+F.to_bill) out.push([`עוד ${ils(F.to_bill)} על עבודה שבוצעה ועוד לא יצאה עליה חשבונית`]);
    out.push([+F.ytd_in ? `מתחילת ${y} שילם ${ils(F.ytd_in)}${jobs}` : `מתחילת ${y} עוד לא שילם`]);
    return out;
  }
  // פרויקט: כמה הכניס, כמה עלה, מה נשאר (כל הזמן)
  if (by === 'project') {
    const a = +F.to_date_in || 0, b = +F.to_date_out || 0;
    out.push([`נכנס ${ils(a)}, יצא ${ils(b)}. ${a - b >= 0 ? "נשאר" : "חסר"} ${ils(Math.abs(a - b))}`, true]);
    if (nextTxt) out.push([nextTxt]);
    if (+F.ahead_out || +F.ahead_in) out.push([`צפוי קדימה: ${+F.ahead_in ? `נכנס ${ils(F.ahead_in)}` : ''}${+F.ahead_out && +F.ahead_in ? ', ' : ''}${+F.ahead_out ? `יוצא ${ils(F.ahead_out)}` : ''}`]);
    return out;
  }
  // ספק / קטגוריה / אחר: כמה השנה, מול אשתקד, ממוצע לחודש, הבא
  const isOut = +F.ytd_out >= +F.ytd_in, now = isOut ? +F.ytd_out : +F.ytd_in, ly = isOut ? +F.ly_out : +F.ly_in;
  out.push([`מתחילת ${y} ${isOut ? 'יצא' : 'נכנס'} ${ils(now)}${cmp(now, ly)}`, true]);
  if (now) out.push([`בממוצע ${ils(now / m)} בחודש`]);
  if (nextTxt) out.push([nextTxt, true]);
  if (+F.ahead_out || +F.ahead_in) out.push([`צפוי קדימה: ${+F.ahead_out ? `יוצא ${ils(F.ahead_out)}` : ''}${+F.ahead_out && +F.ahead_in ? ', ' : ''}${+F.ahead_in ? `נכנס ${ils(F.ahead_in)}` : ''}`]);
  return out;
}
const toDate = F => { const a = +F?.to_date_in, b = +F?.to_date_out;
  return `סה״כ עד היום: ${[a ? `נכנס ${ils(a)}` : '', b ? `יצא ${ils(b)}` : ''].filter(Boolean).join(', ') || ils(0)}${F?.first ? ` · מאז ${dfull(F.first)}` : ''}`; };
const answerTxt = (by, g) => answer(by, g).map(a => plain(a[0]));
// גרף קטן: נכנס / יצא לכל חודש, 12 אחורה ו-3 קדימה. החודש הנוכחי מסומן
function spark(series) {
  const S = series || []; if (!S.length) return '';
  const W = 300, H = 56, mx = Math.max(...S.map(s => Math.max(+s.in, +s.out)), 1), bw = W / S.length, cur = T().slice(0, 7);
  return `<svg class="xp-spark" viewBox="0 0 ${W} ${H + 12}" role="img" aria-label="נכנס ויצא לכל חודש, שנה אחורה ו-3 חודשים קדימה">
    ${S.map((s, i) => { const x = i * bw, hi = +s.in / mx * H, ho = +s.out / mx * H, f = s.m > cur;
      return `<g class="${f ? 'fut' : ''}${s.m === cur ? ' now' : ''}"><rect x="${x + 1}" y="${H - hi}" width="${bw / 2 - 1.5}" height="${hi}" class="in" rx="1"/><rect x="${x + bw / 2 + .5}" y="${H - ho}" width="${bw / 2 - 1.5}" height="${ho}" class="out" rx="1"/>
        ${i % 3 === 0 ? `<text x="${x + bw / 2}" y="${H + 10}" text-anchor="middle">${esc(monthHe(s.m))}</text>` : ''}</g>`; }).join('')}</svg>`;
}
// כמה כרטסות של אותה ישות → אחת: הסכומים מתחברים, התנועות יחד, "הבא" = הקרוב מהיום, החשבוניות / תנאי התשלום מהלקוח המקושר
function mergeLedgers(L, label) {
  const F = L.map(g => g.facts || {}), sum = k => F.reduce((a, f) => a + (+f[k] || 0), 0), tot = k => L.reduce((a, g) => a + (+g[k] || 0), 0);
  const big = [...L].sort((a, b) => (+b.in + +b.out) - (+a.in + +a.out))[0], cl = F.find(f => f.owes != null), today = F[0].today || T();
  const ms = new Map();
  for (const f of F) for (const x of f.months_series || []) { const y = ms.get(x.m) || ms.set(x.m, { m: x.m, in: 0, out: 0 }).get(x.m); y.in += +x.in || 0; y.out += +x.out || 0; }
  const by = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const facts = { ...(big.facts || {}), ...(cl || {}), today, months: F[0].months, kind: (cl || big.facts || {}).kind,
    first: F.map(f => f.first).filter(Boolean).sort()[0] || null,
    next: F.map(f => f.next).filter(Boolean).sort((a, b) => (a.d < today) - (b.d < today) || by(a.d, b.d))[0] || null,
    last: F.map(f => f.last).filter(Boolean).sort((a, b) => by(b.d, a.d))[0] || null,
    months_series: [...ms.values()].sort((a, b) => by(a.m, b.m)) };
  for (const k of ['ytd_in', 'ytd_out', 'ytd_n', 'ly_in', 'ly_out', 'to_date', 'to_date_in', 'to_date_out', 'ahead_in', 'ahead_out']) facts[k] = sum(k);
  if (cl) { for (const k of ['owes', 'owes_n', 'late', 'late_n', 'to_bill', 'jobs_ytd', 'invoices_ytd']) facts[k] = sum(k); facts.owes_oldest = F.map(f => f.owes_oldest).filter(Boolean).sort()[0] || null; }
  return { key: big.key, label: label || big.label, opening: tot('opening'), in: tot('in'), out: tot('out'), closing: tot('closing'), n: tot('n'), rows: L.flatMap(g => g.rows || []), facts };
}
async function renderLedger(el) {
  const L = X.led;
  if (!L) { replaceHash('#/cash/all', true); return; }
  L.f ||= { range: 'all', from: null, to: null };
  el.innerHTML = `<div class="cs xp xp-lp"><header class="phead">${backBtn('#/cash/all')}<h1 class="grow">${L.label ? name(L.label) : 'כל התנועות'}</h1></header><div id="xpl"><div class="cs-sk"><i class="skb"></i><i class="skb tall"></i></div></div></div>`;
  const box = $('#xpl', el);
  let d;
  try { d = await ledgerCall({ ...L }); }
  catch (e) {
    if (!el.isConnected) return;
    if (gone(e)) return replaceHash('#/', true); noteErr(e, 'cash_ledger');
    box.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('alert', 28)}</span><b>${missing(e) ? 'המסך הזה עוד לא פעיל בשרת' : navigator.onLine ? 'לא נטען' : 'אין קליטה כרגע'}</b><button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button></div>`;
    $('[data-retry]', box)?.addEventListener('click', () => renderLedger(el)); return;
  }
  if (!el.isConnected) return;
  if (L.keys?.length > 1 && d.ledgers?.length > 1) d = { ...d, ledgers: [mergeLedgers(d.ledgers, L.label)] };   // ישות בכמה שמות = כרטסת אחת
  const g = d.ledgers?.[0];
  if (L.line && d.by === 'party' && g && entKeys(g.key).length > 1) { Object.assign(L, ledOf('party', g.key, g.label), { line: null }); return renderLedger(el); }   // הצד של השורה בכמה שמות
  if (L.line) { Object.assign(L, { by: d.by, key: g?.key, label: g?.label, line: null }); $('h1', el).innerHTML = name(g?.label || 'כל התנועות'); }
  if (!g) { box.innerHTML = `<div class="card cs-empty"><h2>אין תנועות</h2><p class="muted">${periodTxt(L.f)}</p></div>`; return; }
  const ans = answer(L.by, g), today = T();
  const rows = [...g.rows].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);   // קדימה למעלה, ואחורה
  const cut = rows.findIndex(r => r.d <= today && r.kind === 'actual');
  const sub = r => [r.ref && r.ref !== r.descr && r.descr !== g.label ? r.descr : '', L.by !== 'party' && r.party !== g.label ? r.party : '', L.by !== 'category' && !String(g.label || '').includes(r.cat_name || '\u0000') ? r.cat_name : ''].filter(Boolean)[0] || '';
  const item = r => `<button type="button" class="xp-tl${r.kind === 'expected' ? ' fut' : ''}" data-id="${esc(r.id)}"><span class="xp-tld">${dfull(r.d)}</span>
      <span class="grow"><b><bdi>${esc(r.ref || r.descr || '')}</bdi></b>${sub(r) ? `<small><bdi>${esc(sub(r))}</bdi></small>` : ''}</span>
      <span class="xp-ra"><span class="${+r.in ? 'in' : ''}">${ils(+r.in ? +r.in : -r.out, true)}</span>${r.kind === 'expected' ? pill({ status: r.status === 'paid' ? 'expected' : r.status }) : ''}</span></button>`;
  const kindW = L.by === 'party' ? ({ client: 'לקוח', supplier: 'ספק', bank: 'בנק', staff: 'עובדים', tax: 'מסים' }[g.facts?.kind] || 'ספק / לקוח') : BYHE[L.by] || '';
  box.innerHTML = `<div class="card xp-ans"><small class="muted">${esc(kindW)}</small>
      ${ans.map(([t, big]) => `<p class="${big ? 'big' : ''}">${t}</p>`).join('')}
      ${spark(g.facts?.months_series)}
      <p class="xp-meta">${toDate(g.facts)}</p>
      <div class="xp-acts"><button type="button" class="btn ghost" data-lx="xlsx">${IC.down} Excel</button><button type="button" class="btn ghost" data-lx="pdf">${IC.down} PDF</button></div></div>
    <div class="card xp-tls">${rows.map((r, i) => (i === cut && cut > 0 ? `<div class="xp-today" role="separator"><span>היום</span></div>` : '') + item(r)).join('')}${d.truncated ? '<p class="muted small">מוצגות 5,000 התנועות האחרונות</p>' : ''}</div>`;
  box.querySelector('[data-lx="xlsx"]').onclick = () => xlsxLedgers(d, L.f).catch(e => toast(errText(e, 'הייצוא נכשל'), 3000, 'error'));
  box.querySelector('[data-lx="pdf"]').onclick = () => printLedgers(d, L.f);
  box.querySelector('.xp-tls').onclick = e => { const x = e.target.closest('[data-id]'); if (!x) return; const r = g.rows.find(y => y.id === x.dataset.id); if (!r) return;
    openRow(el, box, { id: r.id, d: r.d, dir: +r.in ? 'in' : 'out', amount: +r.in || +r.out, party: r.party, descr: r.descr, acc_label: r.acc_label, cat_name: r.cat_name }); };
}
// Excel של כרטסת: כל גיליון נפתח בתשובה במילים, ואז התנועות (תאריך, מה, נכנס, יצא, מצב)
async function xlsxLedgers(d, f) {
  const XLS = await xlsx(), wb = wbNew(XLS), used = new Set(), freeze = {};
  if (!(d.ledgers || []).length) return toast('אין תנועות', 2000);
  if (d.ledgers.length > 1) {
    const idx = XLS.utils.aoa_to_sheet([['E-Drone · סודי – שותפים בלבד'], ['מה מוצג', `כל ${BYHE[d.by] || ''} · ${plain(periodTxt(f))}`], ['הופק', stamp()], [],
      ['שם', 'נכנס', 'יצא', 'נטו', 'תנועות', 'בקצרה'], ...d.ledgers.map(g => [g.label, +g.in, +g.out, g.in - g.out, +g.n, answerTxt(d.by, g)[0] || ''])]);
    fmt(XLS, idx, [1, 2, 3], -1, 5); idx['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 60 }];
    const nm = safeSheet('כולם', used); XLS.utils.book_append_sheet(wb, idx, nm); freeze[nm] = 5;
  }
  for (const g of d.ledgers) {
    const ans = answerTxt(d.by, g), rows = [...g.rows].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
    const aoa = [[g.label], ...ans.map(a => [a]), [plain(toDate(g.facts))],
      [`הופק ${stamp()} · סודי – שותפים בלבד`], [], ['תאריך', 'מה', 'פירוט', 'נכנס', 'יצא', 'מצב'],
      ...rows.map(r => [r.d, r.ref || r.descr || '', r.ref && r.descr !== r.ref ? r.descr || '' : '', +r.in || null, +r.out || null, r.kind === 'expected' ? ST[r.status] || 'צפוי' : 'עבר'])];
    const head = aoa.length - rows.length;
    const ws = XLS.utils.aoa_to_sheet(aoa); fmt(XLS, ws, [3, 4], 0, head); ws['!cols'] = [12, 30, 34, 14, 14, 10].map(w => ({ wch: w }));
    ws['!autofilter'] = { ref: XLS.utils.encode_range({ s: { r: head - 1, c: 0 }, e: { r: aoa.length - 1, c: 5 } }) };
    const nm = safeSheet(g.label, used); XLS.utils.book_append_sheet(wb, ws, nm); freeze[nm] = head;
  }
  await writeBook(XLS, wb, freeze, fileName(d.ledgers.length > 1 ? `כל-${BYHE[d.by] || ''}` : `תנועות-${d.ledgers[0].label}`, 'xlsx'));
}
function printLedgers(d, f) {
  printDoc(d.ledgers.map(g => { const rows = [...g.rows].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
    return `<section class="px-pg">${phead(g.label, `${periodTxt(f)} · הופק ${esc(stamp())}`)}
    <div class="px-ans">${answer(d.by, g).map(([t, big]) => `<p class="${big ? 'big' : ''}">${t}</p>`).join('')}<p>${plain(toDate(g.facts))}</p></div>
    <table class="px-t px-rows"><thead><tr><th>תאריך</th><th>מה</th><th>נכנס</th><th>יצא</th><th></th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.kind === 'expected' ? 'fut' : ''}"><td>${pd(r.d)}</td><td><bdi>${esc(r.ref || r.descr || '')}</bdi></td><td>${+r.in ? pn(r.in) : ''}</td><td>${+r.out ? pn(r.out) : ''}</td><td>${r.kind === 'expected' ? ST[r.status] || 'צפוי' : ''}</td></tr>`).join('')}</tbody></table></section>`; }).join(''));
}
