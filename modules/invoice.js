// הכנת חשבונית (471): כל מה שמקלידים במורנינג, במקום אחד, בהעתקה. מה שחסר נשאל מאחראי הליד בטופס. שותפים בלבד (השרת אוכף). כאן לא נוצר מסמך.
import { sb, isPartner, $, $$, esc, icon, toast, sheet, backBtn, isoDay, dm, haptic, skeleton } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const num = n => Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 });
export async function renderInvoice(el, id) {
  const head = `<header class="phead">${backBtn('#/')}<h1 class="grow">הכנת חשבונית</h1></header>`;
  if (!isPartner()) { el.innerHTML = head + '<div class="empty-line">חשבוניות: שותפים בלבד</div>'; return; }
  el.innerHTML = head + skeleton('list', 5);
  const { data: d, error } = await sb.rpc('invoice_prep_list', { p_project: id }).then(r => r, e => ({ error: e })); if (!el.isConnected) return;
  if (error || !d) { el.innerHTML = head + `<div class="oops" role="alert"><b>${esc(error ? errText(error, 'לא נטען') : 'העבודה לא נמצאה')}</b><button class="btn primary" id="ivr">לנסות שוב</button></div>`; $('#ivr', el).onclick = () => renderInvoice(el, id); return; }
  const days = d.days || [], when = days.length > 1 ? `${dm(days[0])}–${dm(days[days.length - 1])}` : days[0] ? dm(days[0]) : d.done ? dm(d.done) : '';
  const desc = [d.work, d.site || d.name].filter(Boolean).join(' · ') + (when ? ` · בוצע ${when}` : '');
  const rows = [['על שם', d.payer], ['ח.פ.', d.hp], ['מייל', d.email], ['תיאור', desc], ['סכום לפני מע״מ', d.amount != null ? num(d.amount) : null, d.amount != null ? String(d.amount) : null], ['מספר הזמנה', d.po], ['תנאי תשלום', d.terms], ['לכתוב גם', d.note], ['פורטל ספקים', d.portal]];
  const need = new Set(['על שם', 'ח.פ.', 'מייל', 'סכום לפני מע״מ', ...(d.missing.includes('מספר הזמנה') ? ['מספר הזמנה'] : [])]);
  const fill = d.opp ? `lead/${d.opp}` : `project/${d.id}`;
  el.innerHTML = `${head}<div class="fm-at">${esc(d.name)}</div><div class="stack lg iv">
    ${d.invoiced ? `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span><b>כבר יצאה חשבונית${d.inv_no ? ' ' + esc(d.inv_no) : ''}</b></span></div>` : ''}
    ${d.maybe?.length && !d.invoiced ? `<div class="card stack tight iv-may"><b>רגע, אולי החשבונית כבר יצאה</b>${d.maybe.map(c => `<div class="mn-d"><span class="grow"><b>${esc(c.no)} · ₪${num(c.net)}</b><small>${esc([c.payer, dm(c.on), c.why].filter(Boolean).join(' · '))}</small></span><button type="button" class="btn sm" data-ln="${c.doc}" data-w="${esc(c.why)}">זו החשבונית</button></div>`).join('')}</div>` : ''}
    ${d.missing.length && !d.invoiced ? `<div class="card stack tight iv-miss"><b>חסר: ${esc(d.missing.join(', '))}</b>${d.ask ? `<small>${esc(d.ask.who || '')} התבקש להשלים ב-${dm(isoDay(new Date(d.ask.at)))}</small>` : ''}<div class="row-btns">${d.ask ? '' : '<button type="button" class="btn ghost" id="iva">לבקש מאחראי הליד</button>'}<button type="button" class="btn" id="ivf">למלא עכשיו</button></div></div>` : ''}
    ${d.pay_open ? '<div class="note"><b>יש שינוי תשלום שעוד לא הוחלט.</b> כדאי לחכות להחלטה לפני שמוציאים.</div>' : ''}${d.signed ? '' : '<div class="note">אין חתימת לקוח על העבודה.</div>'}
    <div class="list">${rows.filter(([k, v]) => v || need.has(k)).map(([k, v, raw]) => v ? `<button type="button" class="lrow iv-r" data-cp="${esc(raw ?? v)}"><span class="grow"><small>${k}</small><b>${esc(v)}</b></span><span class="iv-c">העתקה</span></button>` : `<div class="lrow iv-r"><span class="grow"><small>${k}</small><b class="err">חסר</b></span></div>`).join('')}</div>
    ${d.from_form ? `<small class="muted">הפרטים מהטופס של ${esc(d.from_form.who || '')}, ${dm(isoDay(new Date(d.from_form.at)))}</small>` : ''}
    <div class="row-btns"><a class="btn ghost" href="#/p/${d.id}">לפרויקט</a>${d.invoiced ? '' : '<button type="button" class="btn primary" id="ivs">החשבונית נשלחה</button>'}</div></div>`;
  $$('[data-cp]', el).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.cp); haptic('tap'); $('.iv-c', b).textContent = 'הועתק'; b.classList.add('ok'); } catch { toast('לא הועתק'); } });
  $$('[data-ln]', el).forEach(b => b.onclick = async () => { b.disabled = true; const m = await import('./money.js'); if (await m.linkDoc(+b.dataset.ln, id, b.dataset.w)) renderInvoice(el, id); else b.disabled = false; });
  const go = m => { m.catch?.(() => toast('לא נפתח — נסו שוב')); };
  const f = $('#ivf', el); if (f) f.onclick = () => go(import('../lib/forms.js').then(async m => { const [c, r] = fill.split('/'); if (!await m.fillForm('invoice_details', c, r, Object.fromEntries(Object.entries({ payer: d.payer, hp: d.hp, email: d.email, amount: d.amount, po: d.po }).filter(([, v]) => v != null)))) toast('הטופס לא נטען'); }));
  const a = $('#iva', el); if (a) a.onclick = async () => { a.disabled = true; const { data, error: e } = await sb.rpc('invoice_ask', { p_project: id }).then(r => r, x => ({ error: x })); if (e) { a.disabled = false; return toast(errText(e, 'לא נשלח'), 3500, 'error'); } toast(data ? `${data} קיבל את הבקשה` : 'אין מה להשלים', 2200, 'success'); renderInvoice(el, id); };
  const s = $('#ivs', el); if (s) s.onclick = () => { const td = isoDay(); sheet(`<h3>החשבונית נשלחה ללקוח</h3><label class="field">תאריך השליחה<input type="date" id="imd" value="${td}" max="${td}"></label><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="imok">נשלחה</button></div>`, (sh, close) => {
    $('#imok', sh).onclick = async ev => { const k = ev.currentTarget; k.disabled = true; const { error: e } = await sb.rpc('invoice_mark_set', { p_project: id, p_on: $('#imd', sh).value || td }).then(r => r, z => ({ error: z })); if (e) { k.disabled = false; return toast(errText(e, 'לא נשמר'), 3000, 'error'); } close(); toast('נשלחה · ממתין לתשלום', 1800, 'success'); renderInvoice(el, id); }; }); };
}
