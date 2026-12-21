// אזור מוגבל לטיסה (477): בקשה לכל גוף מפקח → הוגשה → אושרה / נדחתה → אישור סמנכ״ל התפעול. יום רחפן לא יוצא בלי זה (השרת אוכף).
import { sb, $, $$, esc, icon, toast, sheet, backBtn, isoDay, dm, skeleton } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const ST = { needed: ['warn', 'להגיש'], submitted: ['', 'הוגשה · ממתין לתשובה'], approved: ['ok', 'אושרה'], rejected: ['bad', 'נדחתה'], not_needed: ['', 'לא נדרש'] };
const ACT = { submit: 'הוגשה', approve: 'אושרה', reject: 'נדחתה', not_needed: 'לא נדרש', reopen: 'נפתחה מחדש', add: 'נוסף גוף', go: 'אושר ביצוע', go_revoke: 'האישור בוטל' };

export async function renderAirspace(el, site) {
  const head = `<header class="phead">${backBtn('#/')}<h1 class="grow">אזור מוגבל לטיסה</h1></header>`;
  el.innerHTML = head + skeleton('list', 4);
  const { data: d, error } = await sb.rpc('airspace_status', { p_site: site }).then(r => r, e => ({ error: e })); if (!el.isConnected) return;
  if (error || !d) { el.innerHTML = head + `<div class="oops" role="alert"><b>${esc(error ? errText(error, 'לא נטען') : 'האתר לא נמצא')}</b><button class="btn primary" id="asr">לנסות שוב</button></div>`; $('#asr', el).onclick = () => renderAirspace(el, site); return; }
  const g = d.gate || {}, live = d.permits.filter(p => p.status !== 'not_needed'), off = d.permits.filter(p => p.status === 'not_needed');
  const allOk = g.restricted && g.approved === g.n;
  const row = p => { const [t, l] = ST[p.status] || ['', p.status];
    const sub = [p.ref_no && 'אסמכתא ' + p.ref_no, p.submitted_on && 'הוגשה ' + dm(p.submitted_on), p.valid_until && 'בתוקף עד ' + dm(p.valid_until), p.note].filter(Boolean).join(' · ');
    const btns = !d.can_edit ? '' : p.status === 'needed' || p.status === 'rejected' ? `<button type="button" class="btn sm primary" data-a="submit" data-id="${p.id}">הוגשה</button>`
      : p.status === 'submitted' ? `<button type="button" class="btn sm" data-a="approve" data-id="${p.id}">אושרה</button><button type="button" class="btn sm ghost" data-a="reject" data-id="${p.id}">נדחתה</button>`
      : p.status === 'not_needed' || p.status === 'approved' ? `<button type="button" class="btn sm ghost" data-a="reopen" data-id="${p.id}">לפתוח מחדש</button>` : '';
    const more = d.can_edit && ['needed', 'submitted'].includes(p.status) ? `<button type="button" class="chip" data-a="not_needed" data-id="${p.id}">לא נדרש</button>` : '';
    return `<div class="lrow as-r"><span class="grow stack tight"><b>${esc(p.authority)} <span class="pill ${t}">${l}</span></b>${sub ? `<small>${esc(sub)}</small>` : ''}${btns || more ? `<span class="row-btns">${btns}${more}</span>` : ''}</span></div>`; };
  el.innerHTML = `${head}<div class="fm-at">${esc(d.site.name)}${d.project ? ` · <a href="#/p/${d.project.id}">${esc(d.project.name)}</a>` : ''}</div><div class="stack lg">
    <div class="empty-card ${g.ok ? 'ok' : g.rejected ? 'bad' : 'warn'}" role="status"><span class="ei">${icon(g.ok ? 'check' : 'alert', 24)}</span><span><b>${esc(g.s || '')}</b>
      <small>${g.ok ? 'יום רחפן יכול לצאת לדרך' : 'יום רחפן לא יוצא לדרך עד שכל הגופים אישרו ו' + esc(d.vp || 'סמנכ״ל התפעול') + ' אישר ביצוע'}</small></span></div>
    <div class="sec"><h3>בקשות לפי גוף מפקח</h3><div class="list">${live.map(row).join('') || '<div class="empty-line">אין בקשות פתוחות</div>'}</div>
      ${d.can_edit ? '<div class="row"><input id="asn" placeholder="גוף מפקח נוסף" maxlength="60" aria-label="גוף מפקח נוסף"><button type="button" class="btn ghost" id="asa">הוספה</button></div>' : ''}
      ${off.length ? `<details><summary class="muted">לא נדרש (${off.length})</summary><div class="list">${off.map(row).join('')}</div></details>` : ''}</div>
    ${g.restricted ? `<div class="sec"><h3>אישור ביצוע · ${esc(d.vp || 'סמנכ״ל התפעול')}</h3>
      ${g.go ? `<div class="lrow"><span class="grow"><b>אושר ביצוע</b><small>${esc(g.go_by || '')} · ${dm(isoDay(new Date(g.go_at)))}</small></span>${d.can_go ? '<button type="button" class="btn sm ghost" id="asx">ביטול האישור</button>' : ''}</div>`
        : d.can_go ? `<button type="button" class="btn primary block" id="asg" ${allOk ? '' : 'disabled'}>לאשר ביצוע באזור המוגבל</button>${allOk ? '' : '<small class="muted">אפשר לאשר אחרי שכל הגופים אישרו</small>'}`
        : `<div class="empty-line">${allOk ? 'ממתין לאישור של ' + esc(d.vp || 'סמנכ״ל התפעול') : 'אחרי שכל הגופים יאשרו, ' + esc(d.vp || 'סמנכ״ל התפעול') + ' מאשר ביצוע'}</div>`}</div>` : ''}
    ${d.log.length ? `<details class="sec"><summary class="muted">היסטוריה</summary><div class="list">${d.log.map(x => `<div class="lrow"><span class="grow"><b>${esc(ACT[x.act] || x.act)}</b><small>${esc([x.note, x.by, dm(isoDay(new Date(x.at)))].filter(Boolean).join(' · '))}</small></span></div>`).join('')}</div></details>` : ''}
  </div>`;
  const done = async (pr, ok) => { const { error: e } = await pr.then(r => r, x => ({ error: x })); if (e) { toast(errText(e, 'לא נשמר'), 3200, 'error'); return false; } toast(ok, 1800, 'success'); renderAirspace(el, site); return true; };
  const td = isoDay();
  $$('[data-a]', el).forEach(b => b.onclick = () => {
    const a = b.dataset.a, id = b.dataset.id;
    if (a === 'reopen') return done(sb.rpc('airspace_set', { p_id: id, p_act: a }), 'נפתח מחדש');
    const f = { submit: `<label class="field">מספר אסמכתא / בקשה<input id="aref" maxlength="60" placeholder="לא חובה"></label><label class="field">תאריך הגשה<input type="date" id="adt" value="${td}" max="${td}"></label>`,
      approve: `<label class="field">בתוקף עד<input type="date" id="adt" min="${td}"></label><label class="field">מספר אישור<input id="aref" maxlength="60" placeholder="לא חובה"></label>`,
      reject: '', not_needed: '' }[a];
    const nt = a === 'reject' ? 'מה נאמר?' : a === 'not_needed' ? 'למה לא נדרש?' : 'הערה';
    sheet(`<h3>${esc(ST[a === 'submit' ? 'submitted' : a === 'approve' ? 'approved' : a === 'reject' ? 'rejected' : 'not_needed'][1])}</h3>${f}<label class="field">${nt}<textarea id="ant" maxlength="400"></textarea></label>
      <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="aok">שמירה</button></div>`, (sh, close) => {
      $('#aok', sh).onclick = async ev => { const k = ev.currentTarget; k.disabled = true;
        const ok = await done(sb.rpc('airspace_set', { p_id: id, p_act: a, p_ref: $('#aref', sh)?.value || null, p_date: $('#adt', sh)?.value || null, p_note: $('#ant', sh).value || null }), 'נשמר');
        if (ok) close(); else k.disabled = false; }; });
  });
  const add = $('#asa', el); if (add) add.onclick = () => { const v = $('#asn', el).value.trim(); if (v) done(sb.rpc('airspace_add', { p_site: site, p_authority: v }), 'נוסף'); };
  const go = $('#asg', el); if (go) go.onclick = () => sheet(`<h3>אישור ביצוע באזור מוגבל</h3><p>כל הגופים אישרו. יום רחפן באתר הזה יוכל לצאת לדרך.</p><label class="field">הערה<textarea id="gnt" maxlength="400" placeholder="לא חובה"></textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="gok">מאשר ביצוע</button></div>`, (sh, close) => {
    $('#gok', sh).onclick = async ev => { ev.currentTarget.disabled = true; if (await done(sb.rpc('airspace_go_set', { p_site: site, p_note: $('#gnt', sh).value || null, p_revoke: false }), 'אושר ביצוע')) close(); }; });
  const x = $('#asx', el); if (x) x.onclick = () => sheet(`<h3>ביטול אישור הביצוע</h3><label class="field">למה?<textarea id="xnt" maxlength="400"></textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>חזרה</button><button class="btn danger" id="xok">ביטול האישור</button></div>`, (sh, close) => {
    $('#xok', sh).onclick = async ev => { ev.currentTarget.disabled = true; if (await done(sb.rpc('airspace_go_set', { p_site: site, p_note: $('#xnt', sh).value || null, p_revoke: true }), 'האישור בוטל')) close(); else ev.currentTarget.disabled = false; }; });
}
