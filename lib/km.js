// 403: ק"מ ברכב ביום שטח. מספר אחד במקלדת מספרים גדולה: ביציאה (מד הרכב עכשיו) ובסגירה (מד הרכב בסוף), המרחק מחושב לבד.
// השרת (day_km) בודק שוב. 405: מרחק מעל km_rules.confirm (1,000) או שלילי = "זה נכון? X ק״מ ביום" ורק אחרי אישור נשלח p_confirm
// (השרת שומר km_confirmed; בלי אישור הוא דוחה). מעל km_rules.max (5,000) = חסימה. כאן אותן בדיקות לפני שנכנס לתור, כדי שלא יידחה אחר כך.
// רכב: הרכב של היום, אחרת בוחרים (רכב אחד בצי = נבחר לבד). "בלי רכב החברה" = לא נרשם ק"מ ליום (לא חוסם יציאה / סגירה).
import { sb, $, $$, esc, sheet, haptic, cache, confirmBox } from './core.js';

const nfi = n => Number(n).toLocaleString('he-IL');
export async function vehicles() {
  try {
    const { data, error } = await sb.from('equipment').select('id,name,plate,odometer_km').eq('kind', 'vehicle').order('name');
    if (error) throw error;
    const L = (data || []).filter(v => !/^\s*(zz|qa\b)/i.test(v.name || ''));
    cache.set('vehicles', L).catch(() => {}); return L;
  } catch { return (await cache.get('vehicles').catch(() => null)) || []; }
}

// day: work_days (km_start, km_end, vehicle_id) · end: false = יציאה, true = סגירה · rules: app_settings.km_rules
// מחזיר { km, vehicle_id, confirmed } · 'skip' (בלי רכב החברה) · null (ביטול). confirmed = המשתמש אישר אזהרה (מרחק חריג / מתחת למד הקודם)
export function askKm(day, end, V, rules = {}) {
  const lim = +rules.confirm || 1000, max = +rules.max || 5000;
  let vid = day.vehicle_id || (V.length === 1 ? V[0].id : null);
  const veh = () => V.find(v => v.id === vid);
  const hint = () => end ? (day.km_start != null ? `ביציאה: ${nfi(day.km_start)}` : '') : veh()?.odometer_km != null ? `בפעם הקודמת: ${nfi(veh().odometer_km)}` : '';
  return new Promise(res => {
    sheet(`<h3>${end ? 'ק״מ בסיום היום' : 'ק״מ ביציאה'}</h3>
      ${V.length > 1 && !(end && day.vehicle_id) ? `<div class="chips" id="kmv">${V.map(v => `<button type="button" class="chip" data-v="${v.id}" aria-pressed="${v.id === vid}">${esc(v.name)}</button>`).join('')}</div>` : V.length ? `<div class="small muted">${esc(veh()?.name || '')}</div>` : ''}
      <label class="field km-f">מד הק״מ ברכב<input id="kmn" class="km-big" type="number" inputmode="numeric" pattern="[0-9]*" min="0" max="2000000" dir="ltr" autocomplete="off" enterkeyhint="done"></label>
      <div class="km-hint small muted" id="kmh">${esc(hint())}</div><div class="km-err" id="kme" role="alert" hidden></div>
      <div class="row-btns"><button class="btn ghost" type="button" id="kmskip">בלי רכב החברה</button><button class="btn primary" type="button" id="kmok">${end ? 'שמירה' : 'יוצאים'}</button></div>`, (sh, close) => {
      const inp = $('#kmn', sh), err = t => { const e = $('#kme', sh); e.textContent = t || ''; e.hidden = !t; if (t) { haptic('warn'); inp.setAttribute('aria-invalid', 'true'); } else inp.removeAttribute('aria-invalid'); };
      setTimeout(() => inp.focus(), 80);
      $$('#kmv [data-v]', sh).forEach(b => b.onclick = () => { vid = b.dataset.v; $$('#kmv [data-v]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); $('#kmh', sh).textContent = hint(); err(''); });
      inp.oninput = () => { err(''); if (end && day.km_start != null && inp.value) { const d = +inp.value - day.km_start; $('#kmh', sh).textContent = d >= 0 ? `${nfi(d)} ק״מ היום` : hint(); } };
      inp.onkeydown = e => { if (e.key === 'Enter') $('#kmok', sh).click(); };
      $('#kmskip', sh).onclick = () => { close(); res('skip'); };
      $('#kmok', sh).onclick = async () => {
        const km = inp.value === '' ? NaN : Math.round(+inp.value);
        if (!Number.isFinite(km) || km < 0 || km > 2000000) return err('מספר הק״מ שמופיע ברכב');
        if (V.length && !vid) return err('באיזה רכב?');
        let confirmed = false;
        // המרחק של היום מהצד שכבר רשום (סגירה מול יציאה, או יציאה מאוחרת מול סגירה)
        const d = end ? (day.km_start != null ? km - day.km_start : null) : (day.km_end != null ? day.km_end - km : null);
        if (d != null) {
          if (Math.abs(d) > max) return err(`${nfi(d)} ק״מ ביום — לא אפשרי. לבדוק את המספר`);
          if (d < 0 || d > lim) {
            if (!(await confirmBox(`זה נכון? ${d < 0 ? `מינוס ${nfi(-d)}` : nfi(d)} ק״מ ביום`, { body: d < 0 ? `פחות מ${end ? 'ביציאה' : 'בסיום'} (${nfi(end ? day.km_start : day.km_end)}). אם הרכב הוחלף או שהמד אופס — לאשר.` : `יותר מ-${nfi(lim)} ק״מ ביום. המספר נכון?`, ok: 'נכון' }))) return;
            confirmed = true;
          }
        }
        const last = veh()?.odometer_km;
        if (!end && last != null && km < last) {
          if (!(await confirmBox(`פחות מהפעם הקודמת (${nfi(last)})?`, { body: 'המספר נכון?', ok: 'נכון' }))) return;
          confirmed = true;
        }
        close(); res({ km, vehicle_id: vid, confirmed });
      };
    });
  });
}
