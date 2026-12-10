// v183 (דיווח 10/12): "רקע" על הלקוח — מלל חופשי אחד שמרכז את הרקע של המקום והערות כלליות.
// שדה קיים: clients.notes (מקום אחד), מוצג בראש כרטיס הלקוח, העסקה והפרויקט. מקופל אחרי 3 שורות עם "עוד".
// עריכה במקום, בלי מסך נוסף: שותפים (client_save, אותה הרשאה כמו "עריכה" בתיק הלקוח; השרת אוכף is_sales).
// כסף: מי שלא רואה כסף מקבל את הטקסט בלי משפטים עם סכומים (hideMoneyText, אותו כלל כמו בתיק הלקוח).
import { sb, isPartner, hideMoneyText, $, esc, icon, toast } from './core.js';
import { errText } from './audit.js';

export function bgNote(box, client, { onSaved } = {}) {
  if (!box || !client?.id) return;
  const can = isPartner();
  let txt = client.notes || '', open = false;
  const draw = () => {
    const show = hideMoneyText(txt);
    if (!show) { box.innerHTML = can ? `<button type="button" class="addrow bgn-add" data-bge>${icon('plus', 18)} רקע על הלקוח</button>` : ''; bind(); return; }
    box.innerHTML = `<section class="bgn" aria-label="רקע על הלקוח"><div class="bgn-h"><span class="grow">רקע</span>${can ? `<button type="button" class="bgn-ed" data-bge aria-label="עריכת הרקע">${icon('pen', 16)}</button>` : ''}</div>
      <div class="bgn-t${open ? '' : ' clamp3'}" dir="auto">${esc(show)}</div><button type="button" class="bgn-more" hidden>${open ? 'פחות' : 'עוד'}</button></section>`;
    const t = $('.bgn-t', box), m = $('.bgn-more', box);
    // "עוד" רק כשבאמת נחתך (נמדד אחרי הציור)
    requestAnimationFrame(() => { if (!t.isConnected) return; m.hidden = !open && t.scrollHeight <= t.clientHeight + 2; });
    m.onclick = () => { open = !open; draw(); };
    bind();
  };
  const bind = () => { const e = $('[data-bge]', box); if (e) e.onclick = edit; };
  const edit = () => {
    box.innerHTML = `<section class="bgn ed"><div class="bgn-h"><span class="grow">רקע על <bdi>${esc(client.name || 'הלקוח')}</bdi></span></div>
      <textarea class="bgn-ta" rows="4" maxlength="4000" dir="auto" aria-label="רקע על הלקוח">${esc(txt)}</textarea>
      <div class="bgn-btns"><button type="button" class="btn ghost sm" data-x>ביטול</button><button type="button" class="btn sm" data-s>שמירה</button></div></section>`;
    const ta = $('.bgn-ta', box), sv = $('[data-s]', box);
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(320, ta.scrollHeight + 2) + 'px'; };
    ta.oninput = grow; grow(); ta.focus();
    $('[data-x]', box).onclick = draw;
    sv.onclick = async () => {
      if (sv.disabled) return;
      if (!navigator.onLine) return toast('שמירה דורשת קליטה', 2400, 'error');
      const v = ta.value.trim();
      if (v === (txt || '').trim()) return draw();
      sv.disabled = true;
      const { data, error } = await sb.rpc('client_save', { p: { id: client.id, notes: v } });
      sv.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 2800, 'error');
      if (data?.ok === false) return toast((data.missing || []).map(m => m.label).join(', ') || 'לא נשמר', 2800, 'error');
      txt = v; client.notes = v || null; open = false; draw(); toast('נשמר', 1200, 'success'); onSaved?.(v);
    };
  };
  draw();
}
