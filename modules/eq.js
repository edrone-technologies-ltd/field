// כרטיס כלי מה-QR (#/eq/<id>): הטלפון סורק את המדבקה במצלמה הרגילה ונפתח כאן. לכל משתמש פעיל, בלי מודול ציוד.
// מצב מהשער האחד (asset_card → fleet_gate, db/340–341), דיווח תקלה בתוך הכרטיס (תגית → תמונה → שליחה), תקלות שלא נסגרו ו"מאשר" למדווח.
// #/eq/print[/<id>] — מדבקות להדפסה (מנהל).
import { sb, state, isManager, can, cache, enqueue, $, $$, esc, icon, toast, backBtn } from '../lib/core.js';
import { gateHtml, releaseSheet, faultForm, bindFaultForm } from '../lib/fleet.js';

const KIND1 = { drone: 'רחפן', battery: 'סוללה', vehicle: 'רכב', trailer: 'נגרר', pump: 'משאבה', tank: 'מיכל מים', generator: 'גנרטור', filter: 'מערכת סינון', heater: 'דוד חימום', other: 'פריט' };
const ST = { open: ['פתוחה', 'warn'], deferred: ['עם מגבלה', 'warn'], fixed: ['טופלה · ממתינה לאישור', 'ok'] };
const isId = s => /^[0-9a-f-]{36}$/.test(s || '');
const when = t => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });

export async function renderEq(el, id, sub) {
  if (id === 'print') return renderPrint(el, sub);
  el.innerHTML = `<header class="phead">${backBtn('#/')}<h1 class="grow">ציוד</h1></header><div id="eqc" class="stack lg"><div class="skel tall"></div></div>`;
  if (!isId(id)) { $('#eqc').innerHTML = '<div class="empty-line">הקוד לא מוכר. סרקו שוב את המדבקה</div>'; return; }
  const ck = 'eq:' + id;
  let C = null;
  if (navigator.onLine) { const { data, error } = await sb.rpc('asset_card', { p_eid: id }); if (!error && data) { C = data; cache.set(ck, C).catch(() => {}); } }
  if (!C) C = await cache.get(ck).catch(() => null);
  if (!C) { $('#eqc').innerHTML = `<div class="empty-line">${navigator.onLine ? 'הכלי לא נמצא' : 'אין קליטה. הכרטיס ייטען כשתחזור'}</div>`; return; }
  draw(el, C, id);
}

function draw(el, C, id) {
  const e = C.e, g = C.gate, M = isManager(), I = C.issues || [];
  el.querySelector('h1').textContent = e.name;
  if (!el.querySelector('[data-forms]')) el.querySelector('.phead').insertAdjacentHTML('beforeend', `<button type="button" class="hbtn" data-forms="equipment:${id}" aria-label="טופס">${icon('clipboard', 20)}</button>`);
  const blocked = !!g?.blocked;
  const sub = [KIND1[e.kind] || '', e.model, e.serial ? 'מס׳ ' + e.serial : '', e.plate].filter(Boolean).join(' · ');
  $('#eqc').innerHTML = `
    <div class="card stack">
      <div class="eqhero"><span class="eqdot ${blocked ? 'bad' : g?.warn?.length ? 'warn' : ''}" aria-hidden="true"></span><span class="grow"><b>${blocked ? 'לא כשיר' : 'כשיר'}</b><small class="muted">${esc(sub)}</small></span></div>
      ${blocked || g?.warn?.length ? `<div class="alist">${gateHtml(g)}</div>` : ''}
      ${C.release ? `<small class="muted">שוחרר לשירות ${esc(when(C.release.at))}${C.release.by ? ' · ' + esc(C.release.by) : ''}: ${esc(C.release.reason)}</small>` : ''}
      ${C.can_release && blocked && g.block.some(x => x.k === 'grounded') ? '<button class="btn ghost block" id="eqrel">שחרור לשירות</button>' : ''}
    </div>
    ${faultForm(e)}
    ${I.length ? `<section><h3 class="sh">כבר דווח</h3><div class="list">${I.map(i => `<div class="lrow" ${M ? `role="button" tabindex="0" data-iss="${i.id}"` : ''}><span class="grow"><b>${esc(String(i.body || '').replace(e.name + ': ', ''))}</b>
      <small>${esc([i.by, when(i.at), i.grounds ? 'לא כשיר' : '', i.limit ? 'מגבלה: ' + i.limit : '', i.resolution || ''].filter(Boolean).join(' · '))}</small></span>
      ${i.status === 'fixed' && i.mine ? `<button class="chip" data-ok="${i.id}">${icon('check', 14)} מאשר</button>` : `<span class="pill ${ST[i.status]?.[1] || ''}">${ST[i.status]?.[0] || ''}</span>`}</div>`).join('')}</div></section>` : ''}
    ${can('equipment') ? `<a class="btn ghost block" href="#/equipment/${id}">${icon('drone', 18)} הכרטיס המלא</a>` : ''}`;
  const again = () => renderEq(el, id);
  bindFaultForm($('#eqf'), e, { after: () => setTimeout(again, navigator.onLine ? 900 : 0) });
  const r = $('#eqrel'); if (r) r.onclick = () => releaseSheet(e, again);
  // "מאשר" מהמדווח: טופלה → נסגרה. בתור, עובד גם בלי קליטה
  $$('[data-ok]').forEach(b => b.onclick = async ev => { ev.stopPropagation(); if (b.disabled) return; b.disabled = true;
    await enqueue({ kind: 'rpc', fn: 'issue_confirm', args: { p_issue: b.dataset.ok }, qk: 'issue_confirm:' + b.dataset.ok });
    toast('תודה · התקלה נסגרה', 1800, 'success'); setTimeout(again, 700); });
  $$('[data-iss]').forEach(b => b.onclick = ev => { if (ev.target.closest('[data-ok]')) return;
    import('../lib/issue.js').then(m => m.openIssue(b.dataset.iss, { here: 'eq:' + id, after: again })); });
}

// מדבקות: QR שמקודד כתובת לכרטיס (#/eq/<id>). הדפסה מהדפדפן, 4 בשורה
async function renderPrint(el, one) {
  el.innerHTML = `<header class="phead noprint">${backBtn('#/equipment')}<h1 class="grow">מדבקות QR</h1></header><div id="qrp" class="stack lg"><div class="skel tall"></div></div>`;
  if (!isManager()) { $('#qrp').innerHTML = '<div class="empty-line">למנהל התפעול</div>'; return; }
  const [{ data, error }, { qrSvg }] = await Promise.all([
    sb.from('equipment').select('id,name,kind,serial').order('kind').order('name'), import('../lib/qr.js')]);
  if (error) { $('#qrp').innerHTML = '<div class="empty-line">לא נטען. נסו שוב</div>'; return; }
  const rows = (data || []).filter(r => !one || r.id === one), base = location.origin + location.pathname + '#/eq/';
  $('#qrp').innerHTML = `<div class="small muted noprint">סורקים במצלמה של הטלפון. נפתח כרטיס הכלי עם "דיווח תקלה". ${rows.length} מדבקות.</div>
    <button class="btn primary block noprint" id="qrgo">הדפסה</button>
    <div class="qrprint"><div class="qrgrid">${rows.map(r => `<div class="qrlab">${qrSvg(base + r.id, { label: r.name })}<b>${esc(r.name)}</b><small>${esc([KIND1[r.kind], r.serial].filter(Boolean).join(' · '))}</small><small>סורקים · מדווחים תקלה</small></div>`).join('')}</div></div>`;
  $('#qrgo').onclick = () => print();
}
