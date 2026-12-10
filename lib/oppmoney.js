// db/393: est_value ו-winner_amount כבר לא נקראים מהטבלה opportunities (select לפי עמודה).
// opp_money מחזיר אותם לשותף לכל ליד שהוא רואה, ולנציג רק בליד שהוא אחראי עליו (קרדיט בלבד: בלי סכום).
// שרת לפני 393 (אין opp_money): קריאה ישירה מהטבלה, כמו קודם.
import { sb } from './core.js';

export async function oppMoney(rows) {
  const L = [].concat(rows || []).filter(r => r && r.id);
  if (!L.length) return rows;
  const ids = [...new Set(L.map(r => r.id))], M = new Map();
  for (let i = 0; i < ids.length; i += 1000) {
    const part = ids.slice(i, i + 1000);
    let { data, error } = await sb.rpc('opp_money', { p_ids: part });
    if (error && /opp_money|PGRST202|42883/.test(`${error.code} ${error.message}`)) {
      data = [];
      for (let j = 0; j < part.length; j += 150) {
        const r = await sb.from('opportunities').select('id,est_value,winner_amount').in('id', part.slice(j, j + 150));
        data.push(...(r.data || []));
      }
    }
    (data || []).forEach(x => M.set(x.id, x));
  }
  L.forEach(r => { const m = M.get(r.id); r.est_value = m?.est_value ?? null; r.winner_amount = m?.winner_amount ?? null; });
  return rows;
}
