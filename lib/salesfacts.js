// עובדות לתמונת המכירות ולרשימת הלידים (14/12). אותה ספירה בשני המסכים: המספר בגרף = השורות שנפתחות בלחיצה.
// לכל ליד: נפתח (created_at) · זכייה / הפסד ומתי (opp_stage_log, 207) · עד איזה שלב הגיע.
// סגירה שהתאריך שלה לא מדויק (approx: הייבוא ממאנדי) = בלי תאריך: נספרת רק ב"הכל", לא בחודש מסוים.
import { sb } from './core.js';
import { PERIODS, periodFrom, monName } from './statusview.js';

export const FUN = [['new', 'נפתחו'], ['qualify', 'בירור'], ['spec', 'אפיון / ניסיון'], ['quote', 'הצעה'], ['won', 'זכייה']];
// קוד שלב (כולל קודים ישנים ביומן) → מקום במשפך
const RANK = { new: 0, contact: 1, survey_wait: 1, spec: 2, spec_done: 2, sub_quote: 2, pilot: 2, pilot_wait: 2, pilot_ok: 2, pilot_done: 2, quote: 3, quote_sent: 3, discuss: 3, won: 4, handed: 4 };
const WON = ['won', 'handed'];
const ilDay = t => { try { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); } catch { return String(t || '').slice(0, 10); } };

// יומן השלבים, בדפים של 1000. null = אין (שרת לפני 207 / בלי קליטה) → לפי תאריך הכניסה לשלב הנוכחי
let LOG = null;
async function stageLog() {
  if (LOG && Date.now() - LOG.at < 6e4) return LOG.L;
  if (!navigator.onLine) return LOG?.L || null;
  const L = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await sb.from('opp_stage_log').select('opp_id,from_stage,to_stage,at,source,approx').neq('source', 'remap').order('id', { ascending: true }).range(i * 1000, i * 1000 + 999);
    if (error) return LOG?.L || null;
    L.push(...(data || [])); if ((data || []).length < 1000) break;
  }
  LOG = { at: Date.now(), L }; return L;
}
// norm = הקוד הנוכחי של הליד (sales.js)
export async function facts(O, norm) {
  const L = await stageLog(), by = new Map();
  for (const e of L || []) { if (!by.has(e.opp_id)) by.set(e.opp_id, []); by.get(e.opp_id).push(e); }
  const m = new Map();
  for (const o of O) {
    const E = by.get(o.id) || [], s = norm(o), won = WON.includes(s), lost = s === 'lost', sure = E.filter(e => !e.approx);
    const when = (f, last) => { const x = sure.filter(f).map(e => e.at).sort(); return x.length ? ilDay(last ? x[x.length - 1] : x[0]) : E.length || !o.stage_at ? '' : ilDay(o.stage_at); };
    const rank = Math.max(0, RANK[s] ?? 0, RANK[o.hold_from] ?? 0, ...E.flatMap(e => [RANK[e.from_stage] ?? 0, RANK[e.to_stage] ?? 0]).map(r => won ? r : Math.min(r, 3)));
    m.set(o.id, { open: ilDay(o.created_at), won, lost, wonAt: won ? when(e => WON.includes(e.to_stage)) : '', lostAt: lost ? when(e => e.to_stage === 'lost', true) : '', rank });
  }
  return m;
}
const inWin = (d, p, mo) => mo === '-' ? !d : mo ? d.slice(0, 7) === mo : !p || p === 'all' ? true : !!d && d >= periodFrom(p);
// הקידוח מהגרף לרשימה. ev: o נפתחו · w זכייה · l הפסד · d הוכרעו. mo = חודש ("-" = בלי תאריך) · f = הגיעו לשלב במשפך · lr = סיבת הפסד
export function drill(o, x, { p = '', mo = '', ev = '', f = '', lr = '' }) {
  if (!x || o.dup_of) return false;
  const w = x.won && inWin(x.wonAt, p, mo), l = x.lost && inWin(x.lostAt, p, mo);
  if (ev === 'w' ? !w : ev === 'l' ? !l : ev === 'd' ? !(w || l) : !inWin(x.open, p, mo)) return false;
  if (f && x.rank < FUN.findIndex(z => z[0] === f)) return false;
  return !lr || (lr === '-' ? !o.lost_code || o.lost_code === 'unknown' : o.lost_code === lr);
}
let LR = null;
export async function lossLabels() {
  if (LR) return LR;
  const { data, error } = await sb.from('opp_loss_reasons').select('code,label'); if (error) return {};
  return (LR = Object.fromEntries((data || []).map(x => [x.code, x.label])));
}
// מה מסונן, במילים: "זכייה · נובמבר", "הגיעו להצעה · חצי שנה"
export function drillText({ p, mo, ev, f, lr }, labels = {}) {
  const T = mo === '-' ? 'בלי תאריך סגירה' : mo ? monName(mo) : p && p !== 'all' ? (PERIODS.find(x => x[0] === p)?.[1] || '') : '';
  const W = lr ? `הפסד: ${lr === '-' ? 'לא סווג' : labels[lr] || lr}` : f && f !== 'new' ? `הגיעו ל${FUN.find(x => x[0] === f)?.[1] || ''}` : { o: 'נפתחו', w: 'זכייה', l: 'הפסד', d: 'הוכרעו' }[ev] || 'נפתחו';
  return [W, T].filter(Boolean).join(' · ');
}
