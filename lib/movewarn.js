// הזזה / העברה של יום (db/300): אזהרה מהשרת (EDW01, למשל "לא זמין") = שואלים "להעביר בכל זאת?" וקוראים שוב עם force.
// חסימה אמיתית (רישיון מטיס) חוזרת כשגיאה רגילה. ביטול בשאלה = { cancelled: true }, בלי הודעה.
import { sb, confirmBox } from './core.js';

export async function rpcWarn(fn, args) {
  const r = await sb.rpc(fn, args);
  if (r.error?.code !== 'EDW01') return r;
  if (!(await confirmBox('להעביר בכל זאת?', { body: r.error.message, ok: 'להעביר בכל זאת' }))) return { data: null, error: null, cancelled: true };
  return sb.rpc(fn, { ...args, force: true });
}
