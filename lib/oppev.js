// db/402: גוף אירוע (opp_events.body / data) כבר לא נקרא מהטבלה. opp_events_read מחזיר את ציר הזמן באותה נראות כמו ה-RLS:
// מי שרואה כסף בליד (שותף, או הנציג האחראי) — הטקסט המלא; נציג בקרדיט בלבד — בלי משפטי כסף. html ממאנדי כבר מנוקה בשרת.
// שרת לפני 402 (אין opp_events_read): קריאה ישירה כמו קודם, וניקוי ה-html כאן.
import { sb } from './core.js';

const missing = e => e && /opp_events_read|PGRST202|42883/.test(`${e.code} ${e.message}`);
// אותו ניקוי כמו html_text בשרת (לשרת ישן בלבד)
export const htmlText = s => (s == null || !/<[a-zA-Z/!][^>]*>|&(nbsp|amp|lt|gt|quot|#39);/.test(s)) ? s
  : String(s).replace(/<\s*(br|\/p|\/div|\/li|\/tr|\/h[1-6])\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();

export async function oppEvents({ opp = null, kind = null, clientOk = false, since = null, limit = 200 } = {}) {
  const { data, error } = await sb.rpc('opp_events_read', { p_opp: opp, p_kind: kind, p_client_ok: clientOk, p_since: since, p_limit: limit });
  if (!missing(error)) return { data: data || [], error };
  let q = sb.from('opp_events').select('*,who:by(full_name)').order('at', { ascending: false }).limit(limit);
  if (opp) q = q.eq('opp_id', opp);
  if (kind) q = q.eq('kind', kind);
  if (clientOk) q = q.eq('data->>client_ok', 'true');
  if (since) q = q.gte('at', since);
  const r = await q;
  return { data: (r.data || []).map(e => ({ ...e, body: htmlText(e.body) })), error: r.error };
}
