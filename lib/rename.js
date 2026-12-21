// תיקון שם (479): ליד / אתר / עבודה. השרת בודק הרשאה ושומר את השם הקודם.
import { sb, ask, toast } from './core.js';
import { errText } from './audit.js';

const T = { opp: 'שם הליד', site: 'שם האתר', project: 'שם העבודה' };
export async function renameItem(kind, id, current) {
  const v = await ask(T[kind] || 'שם', { value: current || '', ok: 'שמירה', hint: 'השם הקודם נשמר בהיסטוריה' });
  if (v == null || v.trim() === (current || '').trim()) return null;
  const { data, error } = await sb.rpc('rename_item', { p_kind: kind, p_id: id, p_name: v }).then(r => r, e => ({ error: e }));
  if (error) { toast(errText(error, 'לא נשמר'), 3000, 'error'); return null; }
  toast('השם עודכן', 1400, 'success');
  return data?.new || v.trim();
}
