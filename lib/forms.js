// טפסים (470): בחירת טופס מכל חלון. data-forms="ctx:ref" על כפתור = נתפס פעם אחת ב-app.js. ההקשר קובע מה נשאב לטופס.
import { sb, sheet, icon, esc, $, $$, dm, isoDay } from './core.js';

export const CTX = { none: 'מהתפריט', day: 'יום שטח', project: 'פרויקט', lead: 'ליד', client: 'לקוח', equipment: 'ציוד' };
export const ROLES = { all: 'כולם', crew: 'עובד שטח', crew_lead: 'ראש צוות', ops_manager: 'מנהל תפעול', surveyor: 'סוקר', sales: 'מכירות', partner: 'שותפים' };
export const OWNERS = { ops: 'תפעול', rep: 'אחראי הליד', quote: 'מי שמוציא הצעות', finance: 'כספים', survey: 'סוקר', crew_lead: 'ראש הצוות', me: 'מי שמילא' };
export const TYPES = { text: 'טקסט', long: 'טקסט ארוך', number: 'מספר', date: 'תאריך', choice: 'בחירה אחת', multi: 'כמה בחירות', yesno: 'כן / לא', photo: 'תמונות' };
// מה אפשר לשאוב מהחלון, ומאיזה
export const SRC = { place: ['מתחם', 'text'], client: ['לקוח', 'text'], address: ['כתובת', 'text'], contact: ['איש קשר', 'text'], contact_phone: ['טלפון של איש הקשר', 'text'], work: ['העבודה', 'long'], service: ['שירות', 'text'],
  day: ['תאריך היום', 'date'], crew_lead: ['ראש צוות', 'text'], crew: ['הצוות', 'text'], goal: ['יעד היום', 'long'], equipment: ['ציוד', 'text'], serial: ['מספר סידורי', 'text'], rep: ['אחראי הליד', 'text'], amount: ['סכום לפני מע״מ', 'number'], me: ['מי ממלא', 'text'], today: ['תאריך המילוי', 'date'] };
export const SRC_BY = { none: ['me', 'today'], day: ['place', 'client', 'address', 'contact', 'contact_phone', 'work', 'service', 'day', 'crew_lead', 'crew', 'goal', 'equipment', 'serial', 'me', 'today'],
  project: ['place', 'client', 'address', 'contact', 'contact_phone', 'work', 'service', 'rep', 'amount', 'me', 'today'], lead: ['place', 'client', 'address', 'contact', 'contact_phone', 'work', 'service', 'rep', 'amount', 'me', 'today'],
  client: ['client', 'contact', 'contact_phone', 'me', 'today'], equipment: ['equipment', 'serial', 'me', 'today'] };

// אותו כלל כמו form_when בשרת
export const whenOk = (w, a) => (Array.isArray(w) ? w : []).every(c => (c.in || []).some(v => Array.isArray(a[c.f]) ? a[c.f].includes(v) : String(a[c.f] ?? '') === v));
export const valTxt = (f, v) => v == null ? '' : f.type === 'date' ? dm(v) : f.type === 'photo' ? (v === 1 ? 'תמונה אחת' : `${v} תמונות`) : Array.isArray(v) ? v.join(', ') : f.type === 'number' ? Number(v).toLocaleString('he-IL') : String(v);

export async function formsFor(ctx) { const { data, error } = await sb.rpc('forms_list', ctx ? { p_ctx: ctx } : {}).then(r => r, e => ({ error: e })); return error ? null : (data || []).filter(f => f.active || !ctx); }
let INIT = null;
export const takeInit = () => { const i = INIT; INIT = null; return i; };
// key = מזהה או מפתח מובנה. init = תשובות שכבר ידועות (תקלה שעצרה את היום)
export async function fillForm(key, ctx, ref, init = null) {
  const L = await formsFor(ctx), f = (L || []).find(x => x.key === key || x.id === key); if (!f) return false;
  INIT = init; location.hash = `#/form/new/${f.id}/${ctx}${ref ? '/' + ref : ''}`; return true;
}
export function chooseForm(ctx, ref) {
  sheet(`<h3>איזה טופס?</h3><div id="fmc"><div class="skel"></div><div class="skel"></div></div><button class="btn ghost block" data-close>סגירה</button>`, async (s, close) => {
    const L = await formsFor(ctx), b = $('#fmc', s); if (!b?.isConnected) return;
    if (!L) { b.innerHTML = '<div class="empty-line">הטפסים לא נטענו. אין קליטה?</div>'; return; }
    b.innerHTML = L.length ? `<div class="list">${L.map(f => `<a class="lrow" href="#/form/new/${f.id}/${ctx}${ref ? '/' + ref : ''}"><span class="mic">${icon('clipboard', 18)}</span><span class="grow"><b>${esc(f.title)}</b>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</span></a>`).join('')}</div>` : '<div class="empty-line">אין טופס שמתאים למסך הזה</div>';
    $$('a', b).forEach(a => a.addEventListener('click', () => close()));
  });
}
export const subRow = s => { const o = s.open || [];
  return `<a class="lrow" href="#/form/${s.id}"><span class="grow"><b>${esc([s.title, s.place].filter(Boolean).join(' · '))}</b><small>${esc([dm(isoDay(new Date(s.at))), (s.who || '').split(' ')[0]].filter(Boolean).join(' · '))}</small>${s.void ? '' : o.length ? `<small class="fm-now">אצל ${esc([...new Set(o.map(x => x.who).filter(Boolean))].join(' ו'))}: ${esc(o[0].title)}${o.length > 1 ? ` ועוד ${o.length - 1}` : ''}</small>` : ''}</span>${s.void ? '<span class="pill">בוטל</span>' : o.length ? '' : `<span class="pill ok">${s.n ? 'טופל' : 'נשמר'}</span>`}</a>`; };
// הטפסים של הפרויקט / הליד / הלקוח, בתוך התיק שלו. אין טפסים = אין כלום
export async function formsBox(box, ctx, ref) {
  if (!box) return; const { data } = await sb.rpc('form_subs_list', { p_ctx: ctx, p_ref: ref }).then(r => r, () => ({})); if (!box.isConnected || !(data || []).length) return;
  const open = data.filter(x => !x.void && x.open.length), rest = data.filter(x => !open.includes(x));
  box.innerHTML = `<section class="stack tight"><div class="sh-row"><h3 class="sh">טפסים</h3><span class="count">${data.length}</span></div>${open.length ? `<div class="list">${open.map(subRow).join('')}</div>` : ''}${rest.length ? `<details class="fold"${open.length ? '' : ' open'}><summary><span class="sh">הסתיימו</span><span class="count">${rest.length}</span></summary><div class="list">${rest.map(subRow).join('')}</div></details>` : ''}</section>`;
}
