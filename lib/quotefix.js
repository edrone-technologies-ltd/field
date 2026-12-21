// הצעה שחוברה לליד הלא נכון (474). "לא של הליד הזה" = יורדת מהליד עם סיבה, ולא מוצעת לו שוב. לפני חיבור ידני: אזהרה אם המקום בהצעה שונה.
import { sb, sheet, $, $$, esc, toast, dm, haptic, confirmBox } from './core.js';
import { errText } from './audit.js';

// Q = [{ quote?, doc?, t }]. הצעה אחת = ישר לסיבה
export function notHere(opp, Q, after) {
  let pick = Q.length === 1 ? 0 : -1;
  const which = Q.length > 1
    ? `<div class="field">איזו?<div class="chips big" id="nhq">${Q.map((x, i) => `<button type="button" class="chip" data-i="${i}" aria-pressed="false">${esc(x.t)}</button>`).join('')}</div></div>`
    : `<p><b>${esc(Q[0].t)}</b></p>`;
  sheet(`<h3>הצעה לא של הליד הזה</h3>${which}
    <label class="field">של מי היא?<input type="text" id="nhr" maxlength="200" placeholder="למשל: מבנה אחר באותה עיר"></label>
    <small class="muted">ההצעה תרד מהליד. אפשר לחבר אותה אחר כך לליד הנכון.</small>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="nhok">להוריד מהליד</button></div>`, (s, close) => {
    $$('#nhq [data-i]', s).forEach(b => b.onclick = () => { pick = +b.dataset.i; $$('#nhq [data-i]', s).forEach(z => z.setAttribute('aria-pressed', z === b)); });
    $('#nhok', s).onclick = async e => {
      const b = e.currentTarget, r = $('#nhr', s).value.trim();
      if (pick < 0) return toast('איזו הצעה?');
      if (r.length < 2) { $('#nhr', s).focus(); return toast('של מי היא? כמה מילים'); }
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      b.disabled = true;
      const { error } = await sb.rpc('quote_not_here', { p_opp: opp, p_quote: Q[pick].quote || null, p_doc: Q[pick].doc || null, p_reason: r }).then(x => x, x => ({ error: x }));
      if (error) { b.disabled = false; return toast(errText(error, 'לא ירדה — נסו שוב'), 4500, 'error'); }
      haptic('success'); close(); toast('ירדה מהליד', 1800, 'success'); after?.();
    };
  });
}

// true = אפשר לחבר (המקום מתאים, לא ידוע, או שהאדם אישר)
export async function placeOk(doc, opp) {
  const { data } = await sb.rpc('quote_fit', { p_doc: doc, p_opp: opp }).then(r => r, () => ({}));
  if (data?.fit !== false) return true;
  return confirmBox('זו הצעה של מקום אחר?', { body: `${data.client || ''}: ${data.desc || ''} (${data.date ? dm(data.date) : ''}). המקום לא מופיע בליד הזה.`, ok: 'לחבר בכל זאת' });
}
