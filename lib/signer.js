// מי חתם: לקוח, או עובד שלנו שחתם במקומו (21/12: 3 מ-12 "אישורי לקוח" היו "אוריאל"). דוח ללקוח לא מציג את זה כאישור לקוח, ומסך ההחתמה לא מקבל.
// שם פרטי לבד של עובד = עובד. לקוח עם אותו שם פרטי: כותבים שם מלא, וזה עובר.
import { sb } from './core.js';
const norm = s => String(s || '').replace(/["'׳״.,\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
let P = null;
export async function staffNames() { if (P) return P; const { data } = await sb.from('profiles').select('full_name').eq('is_active', true).then(r => r, () => ({})); return data?.length ? (P = data.map(x => norm(x.full_name)).filter(Boolean)) : []; }
export function isStaffSigner(name, names) {
  const n = norm(name); if (!n) return false;
  if (/לקוח\s+(לא|אינו|איננו)|אין\s+לקוח|בלי\s+לקוח/.test(n)) return true;
  return names.some(f => n === f || n === f.split(' ')[0]);
}
