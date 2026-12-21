// יום זז או בוטל (471): הלקוח צריך לדעת. נפתח מיד אחרי ההזזה, ומי שדוחה — השורה מחכה ב"מחכה לך" עד שסומן שהלקוח עודכן.
// האפליקציה לא שולחת: וואטסאפ נפתח עם הנוסח, השליחה בלחיצה של האדם. הסיבה הפנימית לא נכתבת ללקוח (it-security 09/12).
import { sb, state, sheet, $, esc, toast, dm, HE_DOW, haptic } from './core.js';
import { errText } from './audit.js';
import { callBtns, phoneTxt } from './contacts.js';

const first = n => String(n || '').split(/\s+/)[0], dw = d => `יום ${HE_DOW[new Date(d + 'T12:00').getDay()]} ${dm(d)}`;
export function tellText(D, me = '') {
  const one = D.days.length === 1, x = D.days[0], line = y => y.to ? `${dw(y.from)} עבר ל${dw(y.to)}` : `${dw(y.from)} לא יתקיים, ונחזור עם מועד חדש`;
  return `שלום${D.contact?.name ? ' ' + first(D.contact.name) : ''}, ${me ? `כאן ${me} מ-` : ''}E-Drone. ` + (one ? (x.to ? `יום העבודה ב${D.name} עבר מ${dw(x.from)} ל${dw(x.to)}${x.at ? `, הגעה בסביבות ${String(x.at).slice(0, 5)}` : ''}.` : `יום העבודה ב${D.name} שתוכנן ל${dw(x.from)} לא יתקיים, ונחזור אליכם עם מועד חדש.`) : `ימי העבודה ב${D.name} עודכנו:\n${D.days.map(y => '• ' + line(y)).join('\n')}\n`) + (D.days.some(y => y.to) ? ' אם המועד לא מתאים, נשמח לשמוע.' : '') + ' תודה!';
}
// מחזיר true אם יש מה לספר. אין (הלקוח יודע, רחוק, או שרת בלי 471) = שקט
export async function tellClient(pid, after) {
  if (!pid) return false;
  const { data: D } = await sb.rpc('day_notice_list', { p_project: pid }).then(r => r, () => ({})); if (!D?.days?.length) return false;
  const c = D.contact, ids = D.days.map(x => x.id);
  sheet(`<h3>לעדכן את הלקוח</h3>${c ? `<div class="lrow ctc"><span class="grow"><b>${esc(c.name || 'איש קשר')}</b>${c.role ? `<small>${esc(c.role)}</small>` : ''}${phoneTxt(c)}</span>${callBtns({ ...c }).replace(/<a class="ct-ib wa".*$/, '')}</div>` : '<div class="empty-line">אין איש קשר עם טלפון למתחם</div>'}
    <label class="field">ההודעה<textarea id="dt-t" rows="5" dir="rtl">${esc(tellText(D, first(state.profile?.full_name)))}</textarea></label>
    <div id="dt-1"><button class="btn primary block" id="dt-wa">לפתוח בוואטסאפ</button><div class="row-btns"><button class="btn ghost" id="dt-c">הלקוח כבר יודע</button><button class="btn ghost" data-close>אחר כך</button></div></div>
    <div id="dt-2" hidden><div class="row-btns"><button class="btn ghost" id="dt-no">עוד לא</button><button class="btn primary" id="dt-ok">שלחתי</button></div></div>`, (s, close) => {
    const told = async (how, b) => { b.disabled = true; const { error } = await sb.rpc('day_client_told', { p_project: pid, p_days: ids, p_how: how }).then(r => r, e => ({ error: e }));
      if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב'), 3500, 'error'); } haptic('success'); close(); toast('נרשם: הלקוח עודכן', 1800, 'success'); after?.(); };
    $('#dt-wa', s).onclick = () => { const d = String(c?.phone || '').replace(/\D/g, '').replace(/^0/, '972'); window.open(`https://wa.me/${d.length >= 11 ? d : ''}?text=${encodeURIComponent($('#dt-t', s).value.trim())}`, '_blank', 'noopener'); $('#dt-1', s).hidden = true; $('#dt-2', s).hidden = false; };
    $('#dt-ok', s).onclick = e => told('wa', e.currentTarget); $('#dt-c', s).onclick = e => told('call', e.currentTarget); $('#dt-no', s).onclick = close;
  });
  return true;
}
