// סיבת דחייה בלחיצה: תגיות סיבה במקום הקלדה. "אחר" פותח שדה טקסט (חובה רק בו). מחזיר את הסיבה, או null בביטול
import { sheet, $, $$, esc } from './core.js';

export const REJECT = {
  shift: ['לא תואם לנוכחות', 'חסר פירוט', 'בקשה כפולה'],
  absence: ['יום שטח משובץ', 'חסר כוח אדם', 'הודעה מאוחרת מדי'],
};
export function reasonSheet(title, chips, { ok = 'דחייה' } = {}) {
  return new Promise(res => {
    let pick = null;
    const close = sheet(`<h3>${esc(title)}</h3><div class="chips big" id="rsc">${[...chips, 'אחר'].map(c => `<button type="button" class="chip" data-rs="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
      <input type="text" id="rsv" placeholder="מה הסיבה?" hidden>
      <div class="row-btns"><button class="btn ghost" id="rsx">ביטול</button><button class="btn primary" id="rso">${esc(ok)}</button></div>`, sh => {
      const v = $('#rsv', sh);
      $$('[data-rs]', sh).forEach(b => b.onclick = () => { pick = b.dataset.rs; $$('[data-rs]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); v.hidden = pick !== 'אחר'; if (!v.hidden) v.focus(); });
      $('#rso', sh).onclick = () => {
        if (!pick) { const c = $('#rsc', sh); c.classList.remove('need'); void c.offsetWidth; c.classList.add('need'); return; }
        const x = pick === 'אחר' ? v.value.trim() : pick; if (!x) return v.focus();
        close(); res(x); };
      $('#rsx', sh).onclick = () => { close(); res(null); };
      v.onkeydown = e => { if (e.key === 'Enter') $('#rso', sh).click(); };
    });
  });
}
