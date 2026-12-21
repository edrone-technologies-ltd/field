// אנשי הקשר של המתחם מכל שורת יום, מהיום ומהפרויקט (469): האתר, הליד שממנו נפתח הפרויקט, והלקוח. חיוג ווואטסאפ בלחיצה אחת.
// pplBtn = האייקון בשורה. ה-data-ppl נתפס פעם אחת ב-app.js, לפני הקישור של השורה עצמה.
import { sb, isManager, sheet, icon, $, esc } from './core.js';
import { callBtns, phoneTxt, contactSheet } from './contacts.js';

const TEL = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
export const pplBtn = (pid, name = '') => pid ? `<span class="ppl-b" role="button" tabindex="0" data-ppl="${esc(pid)}" aria-label="אנשי קשר${name ? ' · ' + esc(name) : ''}">${icon(TEL, 18)}</span>` : '';
const row = c => `<div class="lrow ctc"><span class="grow"><b>${esc(c.name || 'איש קשר')}</b>${c.role ? `<small>${esc(c.role)}</small>` : ''}${c.dnc ? '<small class="err">לא ליצור קשר</small>' : phoneTxt(c)}</span>${c.dnc ? '' : callBtns(c)}</div>`;
export async function loadPeople(pid) { const { data, error } = await sb.rpc('place_people_list', { p_project: pid }).then(r => r, e => ({ error: e })); return error ? null : data; }
export function peopleHtml(d) {
  const P = d?.people || [], near = P.filter(c => c.rk < 3), far = P.filter(c => c.rk === 3);
  if (!P.length) return '<div class="empty-line">אין איש קשר למתחם</div>';
  // בלי איש קשר למתחם עצמו: אנשי הלקוח גלויים. יש: הם מקופלים (ללקוח גדול יש עשרים)
  return `${near.length ? `<div class="list">${near.map(row).join('')}</div>` : ''}${!far.length ? '' : !near.length && far.length < 5 ? `<div class="list">${far.map(row).join('')}</div>` : `<details class="fold ppl-m"${near.length ? '' : ' open'}><summary><span class="sh">עוד אצל הלקוח</span><span class="count">${far.length}</span></summary><div class="list">${far.map(row).join('')}</div></details>`}`;
}
export function peopleSheet(pid) {
  sheet(`<h3 id="ppl-h">אנשי קשר</h3><div id="ppl-l"><div class="skel"></div></div><div class="row-btns" id="ppl-f"><button class="btn ghost" data-close>סגירה</button></div>`, async (s, close) => {
    const d = await loadPeople(pid), box = $('#ppl-l', s); if (!box?.isConnected) return;
    if (!d) { box.innerHTML = `<div class="empty-line">אנשי הקשר לא נטענו</div><button type="button" class="btn block" id="ppl-r">לנסות שוב</button>`; $('#ppl-r', s).onclick = () => { close(); setTimeout(() => peopleSheet(pid), 200); }; return; }
    $('#ppl-h', s).textContent = `אנשי קשר · ${d.name || ''}`; box.innerHTML = peopleHtml(d);
    if (isManager() && d.site) { $('#ppl-f', s).insertAdjacentHTML('beforeend', `<button type="button" class="btn" id="ppl-a">${icon('plus', 18)} איש קשר</button>`);
      $('#ppl-a', s).onclick = () => { close(); contactSheet({}, { places: [{ key: 's:' + d.site, label: 'האתר' }, ...(d.client ? [{ key: 'c:' + d.client, label: 'כללי ללקוח' }] : [])], place: 's:' + d.site, onSaved: () => peopleSheet(pid) }); }; }
  });
}
