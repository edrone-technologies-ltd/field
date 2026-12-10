// תזרים לפי חשבון + "איזון": עד 3 המלצות, מחושבות כאן בצורה דטרמיניסטית (בלי מודל שפה). האפליקציה לא מזיזה כסף:
// המלצה היא תזכורת, עם "בוצע" / "לא רלוונטי" (נשמר בטלפון, 14 יום). מקור החשבונות: cash_accounts (db/381).
// סדר: העברה בין חשבונות כשחשבון עומד לעבור את המסגרת והשני יכול לכסות (דחוף), ואחר כך לפי ההשפעה על השפל:
//   לחייב עכשיו (bill_now) · מעקב אחרי לקוח שמאחר מעבר לרגיל · דחיית תשלום בתוך המרווח · ניכיון רק כשבלעדיו נשארים מתחת לרצפה, עם העלות.
import { state } from './core.js';
import { model, addDays, diffDays, todayIL } from './cash.js';

export const DISC_RATE = 0.012;   // ניכיון: ברירת מחדל. הערך בפועל מהשרת (fin_cash_setting 'discount_rate_month', 382)
let SRV = null;   // cash_reco_states: סימונים משותפים לשלושת השותפים + שיעור הניכיון
export const setServer = r => { if (r && Array.isArray(r.items)) SRV = r; };
const rate = () => Number(SRV?.discount_rate_month) > 0 ? Number(SRV.discount_rate_month) : DISC_RATE;
const short = s => String(s || '').replace(/\s*[·(].*$/, '').replace(/ עו"ש| עו״ש/, '').trim();
export const accName = a => a ? (a.bank === 'leumi' ? 'לאומי' : a.bank === 'fibi' ? 'בינלאומי' : short(a.label)) : '';

// מבט של חשבון אחד: השורות שלו, הפתיחה שלו, "רצפה" = סוף המסגרת (נזיל 0)
export function acctView(v, A, code, acctOf) {
  const a = A.accounts.find(x => x.code === code); if (!a) return null;
  return { ...v, acct: a, opening_liquid: Number(a.opening) || 0, credit_limit: Number(a.credit_limit) || 0, compare_terms: null,
    lines: v.lines.filter(l => acctOf(l.id) === code),
    weeks: v.weeks.map(w => ({ ...w, floor: 0, range_low: null, range_high: null, cushion_target: null })) };
}
function daily(av, moves = {}) {
  const wk0 = av.weeks[0].start, by = new Map();
  for (const l of av.lines) { const d = moves[l.id] || l.date; by.set(d, (by.get(d) || 0) + (l.dir === 'in' ? l.amount : -l.amount)); }
  // מסגרת לפי תאריך (db/384): ירידת מסגרת מורידה את הנזיל של החשבון באותו יום
  for (const s of av.acct?.limit_steps || []) if (s && s.date) by.set(s.date, (by.get(s.date) || 0) + (Number(s.delta) || 0));
  let liq = Number(av.opening_liquid) || 0; const out = [];
  for (let i = 0; i < 91; i++) { const d = addDays(wk0, i); liq += by.get(d) || 0; out.push({ d, liq }); }
  return out;
}
const prevBday = (d, today) => { let x = addDays(d, -1); for (let i = 0; i < 4; i++) { const w = new Date(x + 'T12:00:00Z').getUTCDay(); if (w === 5 || w === 6) x = addDays(x, -1); else break; } return x < today ? today : x; };
const up5 = n => Math.ceil(n / 5000) * 5000;

const DK = () => 'edrone-cash-recs:' + (state.user?.id || '');
// מוסתר = סומן (אצל כל שותף, מהשרת) או בטלפון הזה עד שהשרת מאשר; 14 יום
export function dismissed() {
  const now = Date.now(), out = {};
  for (const x of SRV?.items || []) { const at = Date.parse(x.at); if (x.state !== 'open' && now - at < 14 * 864e5) out[x.key] = { s: x.state, at }; }
  try { for (const [k, x] of Object.entries(JSON.parse(localStorage.getItem(DK()) || '{}'))) if (now - x.at < 14 * 864e5 && !out[k]) out[k] = x; } catch { /* */ }
  return out;
}
export function dismiss(key, s) { const o = dismissed(); o[key] = { s, at: Date.now() }; try { localStorage.setItem(DK(), JSON.stringify(o)); } catch { /* */ } }

// המלצות. v = cash_view, A = cash_accounts (או null), acctOf = id -> code, moves = מה-אם פעיל (ההמלצות נמדדות מולו)
export function plan(v, A, acctOf, moves = {}) {
  const today = v.today || todayIL(), base = model(v, moves), low0 = base.low.above_floor, out = [];
  const lineAt = id => base.lines.find(l => l.id === id);
  const dLow = mm => model(v, { ...moves, ...mm }).low.above_floor - low0;
  // 1. העברה בין חשבונות
  const accs = (A?.accounts || []).filter(a => !a.restricted && a.kind !== 'deposit');
  if (accs.length > 1) {
    const S = accs.map(a => { const av = acctView(v, A, a.code, acctOf), d = daily(av, moves).filter(x => x.d >= today);
      return { a, av, d, min: Math.min(...d.map(x => x.liq)), cross: d.find(x => x.liq < 0) }; });
    // כמה צריך: הבור של החשבון ב-30 הימים מהחריגה הראשונה (לא כל 13 השבועות). מאיפה: חשבון שנשאר חיובי באותו חלון גם אחרי ההעברה
    for (const x of S.filter(s => s.cross)) {
      const end = addDays(x.cross.d, 30), win = s => s.d.filter(q => q.d <= end);
      const hole = Math.min(...win(x).map(q => q.liq));
      const y = S.filter(s => s !== x).map(s => ({ ...s, wmin: Math.min(...win(s).map(q => q.liq)) })).filter(s => s.wmin > 5000).sort((p, q) => q.wmin - p.wmin)[0]; if (!y) continue;
      const need = up5(-hole + 5000), amt = Math.min(need, Math.floor(y.wmin / 5000) * 5000); if (amt < 5000) continue;
      const by = prevBday(x.cross.d, today);
      const why = x.av.lines.filter(l => l.dir === 'out' && l.date >= x.cross.d && l.date <= addDays(x.cross.d, 2)).sort((p, q) => q.amount - p.amount).slice(0, 2).map(l => short(l.label));
      out.push({ key: `xfer:${y.a.code}>${x.a.code}:${x.cross.d}`, kind: 'transfer', urgent: true, amount: amt, from: accName(y.a), to: accName(x.a), by,
        before: why, gain: 0, cost: 0, partial: amt < need, sort: 1e12 + amt });
    }
  }
  // 2. לחייב עכשיו
  for (const x of (v.levers || []).filter(x => x.kind === 'bill_now' && Number(x.delta_low) > 0))
    out.push({ key: 'bill:' + (x.line_ids || []).join(','), kind: 'bill', amount: Number(x.amount), by: today, gain: Number(x.delta_low), cost: 0, sort: Number(x.delta_low) });
  // 3. לקוח שמאחר מעבר לרגיל
  for (const l of base.lines.filter(l => l.dir === 'in' && l.confidence !== 'actual' && l.due_date && l.source?.type === 'morning_doc')) {
    // השרת (db/387) מחשב late_days: מכבד מועד שהוזז בהסכמה ותנאי תשלום מוסכמים. בלי השדה (שרת ישן): החישוב הקודם
    const late = l.late_days != null ? Number(l.late_days) : diffDays(today, l.due_date) - (Number(l.payer_delay_days) || 0);
    if (late < 3) continue;
    const protect = -dLow({ [l.id]: addDays(l.date, 28) });
    out.push({ key: `late:${l.id}`, kind: 'late', label: short(l.label), days: late, amount: l.amount, by: today, gain: Math.max(0, protect), cost: 0, sort: Math.max(0, protect) * 0.9 });
  }
  // 4. דחיית תשלום שאפשר להזיז, בתוך המרווח (המנוף של השרת: עד שבוע אחרי השפל)
  for (const x of (v.levers || []).filter(x => x.kind === 'move' && x.line_id)) {
    const l = lineAt(x.line_id); if (!l || l.can_move === false || moves[l.id]) continue;
    const to = addDays(base.low.date, 7), g = dLow({ [l.id]: to }); if (g <= 0) continue;
    out.push({ key: `move:${l.id}:${to}`, kind: 'move', line: l.id, label: short(l.label), to, amount: l.amount, by: addDays(l.date, -3) < today ? today : addDays(l.date, -3), gain: g, cost: 0, sort: g });
  }
  // 5. ניכיון: רק אם אחרי כל השאר עדיין מתחת לרצפה
  const pos = out.filter(r => r.kind === 'bill' || r.kind === 'move').reduce((s, r) => s + r.gain, 0);
  if (low0 + pos < 0) {
    const c = base.lines.filter(l => l.dir === 'in' && l.source?.type === 'morning_doc' && l.date > base.low.date).sort((p, q) => q.amount - p.amount)[0];
    if (c) { const now = addDays(today, 3), g = dLow({ [c.id]: now });
      if (g > 0) out.push({ key: `disc:${c.id}`, kind: 'discount', label: short(c.label), amount: c.amount, by: today, gain: g,
        cost: Math.round(c.amount * rate() * Math.max(1, Math.ceil(diffDays(c.date, now) / 30))), sort: g * 0.5 }); }
  }
  const dz = dismissed();
  return out.filter(r => !dz[r.key]).sort((p, q) => q.sort - p.sort).slice(0, 3);
}

// היום הראשון (מהיום) שבו החשבון עובר את סוף המסגרת, או null
export function firstCross(av, moves = {}) { const t = av.today || todayIL(); return daily(av, moves).find(x => x.d >= t && x.liq < 0)?.d || null; }
