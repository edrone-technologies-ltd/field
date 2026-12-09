// כשירות ליום שטח (db/233). החלטת אביחי 09/12: לא חוסמים. אזהרה + "מאשר בכל זאת" עם שם, שנרשם ביומן.
// השרת מחליט מי מאשר (מנהל / שותף: can_override). צוות רואה את האזהרה בלבד. בלי קליטה / שגיאה = לא מציגים כלום (לא תוקעים את המסך).
// אדום רק לממצא אמיתי שלא אושר. אחרי אישור: כתום, עם מי ומתי. בלי כפתור ראשי (הכפתור הראשי של המסך נשאר אחד).
import { sb, esc, icon, toast } from './core.js';
import { errText } from './audit.js';

export async function dayReadiness(id) {
  if (!id || !navigator.onLine) return null;
  const { data, error } = await sb.rpc('work_day_readiness', { p_work_day: id });
  return error ? null : data;
}
// יש מה להראות שעוד לא אושר
export const needsLook = r => !!r?.issues?.length && !r.override?.covers;

const when = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

export function readinessHtml(r) {
  if (!r?.issues?.length) return '';
  const ok = r.override?.covers, bad = !ok && r.bad > 0, n = r.issues.length;
  return `<div class="rdy ${bad ? 'bad' : 'warn'}" role="status">
    <div class="arow ${bad ? 'bad' : 'warn'}"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>${ok ? 'אושר בכל זאת' : n === 1 ? 'בעיית כשירות ליום הזה' : `${n} בעיות כשירות ליום הזה`}</b>
      <small>${ok ? esc(`${r.override.by || 'מנהל'} · ${when(r.override.at)}${r.override.note ? ' · ' + r.override.note : ''}`) : 'השמירה לא נחסמה'}</small></span></div>
    <ul class="rdy-l">${r.issues.map(i => `<li class="${i.lvl === 'bad' && !ok ? 'bad' : 'warn'}">${esc(i.t)}</li>`).join('')}</ul>
    ${r.can_override && !ok ? `<div class="rdy-o"><input class="grow" maxlength="300" placeholder="למה בכל זאת · הצוות רואה, בלי פרטים אישיים" aria-label="סיבה" autocomplete="off"><button type="button" class="btn ghost sm">מאשר בכל זאת</button></div>` : ''}
  </div>`;
}

// ממלא את host. r מוכן מראש (אם כבר נטען) או נטען כאן. מחזיר את מה שהשרת החזיר
export async function readinessBox(host, id, r) {
  if (!host) return null;
  r = r === undefined ? await dayReadiness(id).catch(() => null) : r;
  if (!host.isConnected) return r;
  host.innerHTML = readinessHtml(r);
  const b = host.querySelector('.rdy-o button');
  if (b) b.onclick = async () => { if (b.disabled) return; b.disabled = true;
    const { error } = await sb.rpc('work_day_readiness_override', { p_work_day: id, p_note: host.querySelector('.rdy-o input')?.value.trim() || null });
    if (error) { b.disabled = false; return toast(errText(error, 'האישור לא נשמר — נסו שוב'), 4000); }
    toast('נרשם: מאשר בכל זאת', 1800, 'success'); readinessBox(host, id); };
  return r;
}
