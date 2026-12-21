// תיק לקוח (db/202, 202b): ארבע רמות — קבוצה (clients.kind=group) ← חברה / ישות משפטית (company, המזמין) ← אתר (sites.client_id)
// ← מקבל שירות באתר (sites.end_client_id → kind=end_client). כרטיס קבוצה מרכז הכל: חברות, אתרים, לידים / הצעות, עבודות, ואנשי קשר מכל הרמות
// עם תג רמה. אנשי קשר של הקבוצה (כספים, תיאום) מוצגים גם בכל חברה שתחתיה. פרטי הארגון נערכים כאן (שותפים, client_save).
// תפעול: בלי כסף ובלי אנשי קשר מסחריים (RLS). לקוח שאוחד לאתר (archived_at) לא ברשימה; הכרטיס שלו מפנה לאתר.
// rc181 (ADR 0014, ל1): כרטיס משותף אחד לכל הענפים, בחלקים לפי הרשאה — #/client/<id>/<חלק>. "לקוחות" בשכבה המשותפת של התפריט.
//   כללי · אנשים · אתרים · עבודות: מנהל (שותף, admin, ops_manager) ונציג (הלקוחות שלו, rep_client_ok; עבודות דרך client_jobs, בלי כסף).
//   עסקאות: מי שיש לו מכירות (שותף / נציג; נציג רואה רק את שלו, בלי סכומים). admin שאינו שותף ותפעול: בלי (אביחי: גיא לא רואה מכירות).
//   כסף (פרטי חיוב, client_billing): can_see_money() בלבד. ההגנה עצמה ב-RLS; כאן רק לא מציגים.
import { sb, isManager, isPartner, isRep, hasSales, seesMoney, icon, $, $$, esc, backBtn, dm, stLabel, isOpenProject, navButtons, navUrls, isoDay, sheet, toast, replaceHash, loadFail } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { projPhase } from '../lib/handoff.js';
// כסף לא מוצג למי שאין לו כספים (מנהל תפעול): משפטים בטקסט חופשי ממאנדי עם סכום/מע״מ/חשבונית/תנאי תשלום יורדים (הרקע: lib/bgnote.js)
const SITE_SEL = 'id,slug,name,address,contact_name,contact_phone,lat,lng,client_id,end_client_id,buildings(id,code,name,sort,specs(status))';   // 439: קוד ושם מבנה
const intl = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? d : d.replace(/^0/, '972'); };
const local = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? '0' + d.slice(3) : d; };
// sector_values() בשרת (198) — אותה רשימה
export const SECTORS = ['מסחר וקניונים', 'משרדים', 'תעשייה', 'לוגיסטיקה', 'מוסדות ציבור', 'בריאות', 'מגורים', 'מלונאות ותיירות', 'תשתיות ואנרגיה', 'ביטחון', 'אחר'];
const KINDS = [['group', 'קבוצה'], ['company', 'חברה'], ['end_client', 'מקבל שירות']];
const kindName = k => (KINDS.find(x => x[0] === (k || 'company')) || [])[1];

const ARCH = 'group_mm5052gw';
const range = p => { const f = p.actual_from || p.planned_from, t = p.actual_to || p.planned_to; return f ? (t && t !== f ? `${dm(f)}–${dm(t)}` : dm(f)) : ''; };
const yr = p => (p.actual_from || p.planned_from || '').slice(0, 4);
const works = n => n === 1 ? 'עבודה אחת' : `${n} עבודות`;
const webHref = w => /^https?:\/\//i.test(w) ? w : 'https://' + w;
const n1 = (n, one, many) => n === 1 ? one : `${n} ${many}`;

// עץ: קבוצה ← חברות (רשימה שטוחה, ≈150 שורות)
export function tree(all) {
  const by = new Map(all.map(c => [c.id, c])), kids = new Map();
  all.forEach(c => { if (c.parent_id && by.has(c.parent_id)) { if (!kids.has(c.parent_id)) kids.set(c.parent_id, []); kids.get(c.parent_id).push(c); } });
  const down = id => (kids.get(id) || []).flatMap(k => [k.id, ...down(k.id)]);
  const up = id => { const out = []; let p = by.get(id)?.parent_id; while (p && by.has(p) && out.length < 4) { out.push(by.get(p)); p = by.get(p).parent_id; } return out; };
  return { by, kids, down, up, root: id => up(id).at(-1) || by.get(id) };
}

// מי נכנס לתיק הלקוח (הרשימה והכרטיס): מנהל או מי שיש לו מכירות. נציג רואה רק את הלקוחות שלו (RLS clients_rep_read)
export const canClients = () => isManager() || hasSales();
// 402: נציג (לא מנהל / שותף) לא נכנס למסך האתר (#/site מחזיר אותו למכירות) — בלי קישור לשם. האפיון שלו בכרטיס הליד (393)
const siteOk = () => isManager() || isPartner();
export const SECTIONS = [['general', 'כללי'], ['people', 'אנשים'], ['sites', 'אתרים'], ['deals', 'עסקאות'], ['jobs', 'עבודות'], ['money', 'כסף']];
const secOk = k => k === 'deals' ? hasSales() : k === 'money' ? seesMoney() : SECTIONS.some(x => x[0] === k);
// קישור לכרטיס מענף: ישר לחלק שלו (לא קיים / אין הרשאה → כללי)
export const clientHref = (id, sec = '') => `#/client/${id}${sec ? '/' + sec : ''}`;

export async function renderClients(el) {
  if (!canClients()) { el.innerHTML = '<div class="empty-line">אין לך גישה למסך הזה</div>'; return; }
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1>לקוחות</h1></header><div class="skel tall"></div>`;
  const { data, error: e0 } = await sb.from('clients').select('id,name,grp,kind,parent_id,monday_group,archived_at,projects(id,monday_group,status_label,closed_summary,planned_from,actual_from),sites(id),opportunities!opportunities_client_id_fkey(id)').neq('monday_group', 'group_mm56d34v').is('archived_at', null).order('name');
  if (e0 || !el.isConnected) { if (e0) el.innerHTML = loadFail('#/menu', 'לקוחות'); return; }   // שגיאה ≠ "אין לקוחות"
  const A = data || [], T = tree(A);
  const used = c => (c.projects || []).length || (c.sites || []).length || (c.opportunities || []).length || T.kids.has(c.id) || c.kind === 'group';
  const C = A.filter(c => used(c) || T.up(c.id).length);   // קבוצה: כל החברות שתחתיה, גם בלי עבודות
  // מקטע = הקבוצה; אחרת grp (קבוצה ממאנדי שעוד לא קושרה); מקבלי שירות בנפרד; אחרת "חברות"
  const groups = new Map();
  C.forEach(c => { const r = T.root(c.id), k = c.kind === 'end_client' ? 'end' : r.kind === 'group' ? 'id:' + r.id : c.grp ? 'grp:' + c.grp : '';
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
  const today = new Date().toLocaleDateString('en-CA');
  const row = c => { const ps = c.projects || [], ds = ps.map(p => p.actual_from || p.planned_from).filter(Boolean).sort();
    const next = ds.find(d => d >= today), last = ds.filter(d => d < today).at(-1), live = ps.filter(isOpenProject).length, nk = T.down(c.id).length;
    const meta = [c.kind === 'group' ? 'קבוצה' : '', nk ? n1(nk, 'חברה אחת', 'חברות') : '', (c.sites || []).length ? n1(c.sites.length, 'אתר אחד', 'אתרים') : '', next ? `הבאה ${dm(next)}` : last ? `אחרונה ${dm(last)}` : '', ps.length ? works(ps.length) : '', (c.opportunities || []).length ? n1(c.opportunities.length, 'ליד אחד', 'לידים') : ''].filter(Boolean).join(' · ');
    return `<a class="lrow${T.up(c.id).length ? ' cl-sub' : ''}" href="#/client/${c.id}" data-n="${esc(c.name)}"><span class="grow"><b>${esc(c.name)}</b>${meta ? `<small>${meta}</small>` : ''}</span>${live ? `<span class="pill ok">${live === 1 ? 'פעיל' : live + ' פעילות'}</span>` : ''}<span class="chev">${icon('chev', 18)}</span></a>`; };
  const label = k => k.startsWith('id:') ? T.by.get(k.slice(3))?.name || '' : k === 'end' ? 'מקבלי שירות באתרים' : k ? 'קבוצת ' + k.slice(4) : 'חברות';
  const head = k => k.startsWith('id:') ? `<h3 class="sh"><a href="#/client/${k.slice(3)}">${esc(label(k))}</a></h3>` : k || groups.size > 1 ? `<h3 class="sh">${esc(label(k))}</h3>` : '';
  const order = k => (k.startsWith('id:') ? 0 : k.startsWith('grp:') ? 1 : k === 'end' ? 3 : 2);
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1 class="grow">לקוחות</h1><span class="count">${C.length}</span>${isPartner() ? `<button class="chip sm" id="cnew" type="button">${icon('plus', 14)} ארגון</button>` : ''}</header>
    <div class="stack lg"><input type="search" class="search" id="cq" placeholder="חיפוש קבוצה, חברה או לקוח">
      ${[...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]) || label(a[0]).localeCompare(label(b[0]), 'he')).map(([k, cs]) => `<section class="stack cgrp" data-g="${esc(label(k))}">${head(k)}<div class="list">${cs.sort((x, y) => T.up(x.id).length - T.up(y.id).length || x.name.localeCompare(y.name, 'he')).map(row).join('')}</div></section>`).join('')
        || '<div class="empty-line">אין לקוחות</div>'}</div>`;
  $('#cq').oninput = e => { const q = e.target.value.trim();
    $$('.cgrp', el).forEach(g => { const gm = q && g.dataset.g.includes(q); $$('[data-n]', g).forEach(a => a.hidden = q && !gm && !a.dataset.n.includes(q)); g.hidden = !$$('[data-n]:not([hidden])', g).length; }); };
  $('#cnew') && ($('#cnew').onclick = () => clientSheet({}, A, id => { location.hash = '#/client/' + id; }));
}

// עריכת פרטי ארגון (שותפים). c = {} → חדש. parent0 = קבוצה מוצעת. השרת אוכף: רק קבוצה היא אם, קבוצה לא תחת קבוצה
export function clientSheet(c, all, onSaved, parent0 = null, kind0 = null) {
  let kind = c.kind || kind0 || 'company';
  const groupsOf = () => all.filter(x => (x.kind === 'group') && x.id !== c.id).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const par = c.id ? c.parent_id : parent0;
  sheet(`<h3>${c.id ? 'פרטי הארגון' : 'ארגון חדש'}</h3>
    <label class="field">שם<input id="kn" value="${esc(c.name || '')}" autocomplete="off"></label>
    <div class="field"><span>סוג</span><div class="chips" id="kk">${KINDS.map(([k, l]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === kind}">${l}</button>`).join('')}</div>
      <small class="muted" id="kkh"></small></div>
    <label class="field" id="kpw">קבוצה<select id="kp"><option value="">בלי קבוצה</option>${groupsOf().map(x => `<option value="${x.id}"${x.id === par ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <div class="row"><label class="field grow">ח״פ<input id="kh" inputmode="numeric" dir="ltr" value="${esc(c.hp || '')}"></label>
      <label class="field grow">סקטור<select id="ks"><option value="">לא מסווג</option>${SECTORS.map(x => `<option${x === c.sector ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
    <label class="field">אתר אינטרנט<input id="kw" type="url" inputmode="url" dir="ltr" value="${esc(c.website || '')}" placeholder="example.co.il"></label>
    <label class="field">הערות<textarea id="kt" rows="3">${esc(c.notes || '')}</textarea></label>
    <div id="kdup"></div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="kok">שמירה</button></div>`, (s, close) => {
    const HELP = { group: 'מעל כמה חברות (למשל קבוצת עזריאלי). אנשי כספים ותיאום שלה מוצגים בכל חברה ואתר תחתיה', company: 'הישות שמוציאה הזמנת עבודה ומקבלת חשבונית', end_client: 'מי שמקבל את השירות באתר כשהוא לא המזמין (למשל בסיס)' };
    const paint = () => { $$('#kk [data-k]', s).forEach(b => b.setAttribute('aria-pressed', b.dataset.k === kind)); $('#kkh', s).textContent = HELP[kind]; $('#kpw', s).hidden = kind === 'group'; };
    $$('#kk [data-k]', s).forEach(b => b.onclick = () => { kind = b.dataset.k; paint(); }); paint();
    const save = async force => {
      const b = $('#kok', s); if (b.disabled) return;
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const p = { name: $('#kn', s).value.trim(), kind, parent_id: kind === 'group' ? null : $('#kp', s).value || null, hp: $('#kh', s).value.trim(), sector: $('#ks', s).value, website: $('#kw', s).value.trim(), notes: $('#kt', s).value.trim() };
      if (!p.name) return toast('חסר שם');
      if (c.id) p.id = c.id; if (force) p.force = true;
      b.disabled = true; const { data, error } = await sb.rpc('client_save', { p }); b.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
      if (data?.dup) { $('#kdup', s).innerHTML = `<div class="ct-dup"><b>כבר קיים: ${esc(data.dup.name)}</b><div class="row-btns"><a class="btn sm" href="#/client/${data.dup.id}" id="kgo">לפתוח אותו</a><button class="btn ghost sm" id="kf">לשמור בכל זאת</button></div></div>`;
        $('#kgo', s).onclick = close; $('#kf', s).onclick = () => save(true); return; }
      if (data?.ok === false) return toast((data.missing || []).map(m => m.label).join(', ') || 'לא נשמר', 2600, 'error');
      close(); toast('נשמר', 1200, 'success'); onSaved && onSaved(data.id);
    };
    $('#kok', s).onclick = () => save(false);
  });
}

// חברה תחת הקבוצה: קיימת (בלי קבוצה) עוברת לכאן, שם חדש = חברה חדשה. השרת אוכף
function addChildSheet(c, all, onSaved) {
  const opts = all.filter(x => x.id !== c.id && x.kind !== 'group' && !x.parent_id).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  sheet(`<h3>חברה ב${esc(c.name)}</h3><label class="field">שם החברה<input id="an" list="anl" autocomplete="off"><datalist id="anl">${opts.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></label>
    <small class="muted">חברה קיימת עוברת לקבוצה. שם חדש: נפתחת חברה (ח״פ אפשר אחר כך)</small>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="aok">שמירה</button></div>`, (s, close) => {
    $('#aok', s).onclick = async () => { const n = $('#an', s).value.trim(); if (!n) return;
      const ex = opts.find(x => x.name.trim() === n);
      const { data, error } = await sb.rpc('client_save', { p: ex ? { id: ex.id, parent_id: c.id } : { name: n, kind: 'company', parent_id: c.id } });
      if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
      if (data?.dup) return toast(`כבר קיים: ${data.dup.name} — בחרו אותו מהרשימה`, 2800, 'error');
      if (data?.ok === false) return toast((data.missing || []).map(m => m.label).join(', ') || 'לא נשמר', 2600, 'error');
      close(); toast('נשמר', 1200, 'success'); onSaved(); };
  });
}

// אתר: הבעלים / המפעיל (sites.client_id), מקבל השירות (end_client_id) ואנשי הקשר של שניהם. שותפים משנים את מקבל השירות
async function siteSheet(s, names, onChange) {
  const CT = await import('../lib/contacts.js');
  const end = s.end_client_id ? { id: s.end_client_id, name: names[s.end_client_id] || '' } : null;
  sheet(`<h3>${esc(s.name)}</h3>
    <div class="cl-facts">${s.client_id ? `<span class="cl-own">בעלים / מפעיל: <a href="#/client/${s.client_id}">${esc(names[s.client_id] || '')}</a></span>` : ''}${s.address ? `<span>${esc(s.address)}</span>` : ''}</div>
    <div class="sx-ln cl-end"><span class="grow">${end ? `<a href="#/client/${end.id}"><b>${esc(end.name)}</b></a><small>מקבל השירות באתר</small>` : '<span class="muted">מקבל שירות: המזמין עצמו</span>'}</span>
      ${isPartner() ? `<button class="chip sm" id="sen" type="button">${end ? 'החלפה' : 'הוספה'}</button>` : ''}</div>
    <div id="sef" hidden><label class="field">מקבל השירות<input id="sei" placeholder="למשל: בסיס, רשות, דייר" autocomplete="off"></label></div>
    <div id="sorg"></div>
    ${s.lat ? navButtons(s.lat, s.lng, s.address || s.name) : ''}
    <div id="sagr"></div><div id="sct"></div>
    <div class="row-btns">${s.slug && siteOk() ? `<a class="btn ghost" href="#/site/${esc(s.slug)}">לאתר</a>` : ''}<button class="btn ghost" data-close>סגירה</button></div>`, (sh, close) => {
    // 209: ארגונים באתר ותפקידם (site_orgs). כשנטען — מחליף את שורות הבעלים ומקבל השירות
    CT.renderSiteOrgs?.($('#sorg', sh), { siteId: s.id, names, onChange }).then(ok => { if (ok) [$('.cl-own', sh), $('.cl-end', sh), $('#sef', sh)].forEach(x => x && x.remove()); });
    import('../lib/agreements.js').then(m => m.siteAgreementRow($('#sagr', sh), s.id)).catch(() => {});   // 210: הסכם שירות
    const tags = { ['s:' + s.id]: 'אתר', ...(end ? { [end.id]: 'מקבל שירות' } : {}) };
    CT.renderContacts($('#sct', sh), { siteId: s.id, clientIds: end ? [end.id] : null, siteIds: [s.id], names: { ...names, ['s:' + s.id]: s.name }, org: end?.name || names[s.client_id] || '', tags, title: 'אנשי קשר באתר',
      empty: s.contact_phone ? `<div class="lrow ctc"><span class="grow"><b>${esc(s.contact_name || '')}</b><small><bdi dir="ltr">${esc(local(s.contact_phone))}</bdi></small></span><a class="ct-ib" href="tel:${local(s.contact_phone)}" aria-label="חיוג">${icon('M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', 18)}</a><a class="ct-ib wa" href="https://wa.me/${intl(s.contact_phone)}" target="_blank" rel="noopener" aria-label="וואטסאפ">${icon('chat', 18)}</a></div>` : '' });
    $('#sen', sh) && ($('#sen', sh).onclick = () => { $('#sef', sh).hidden = false; const inp = $('#sei', sh); inp.focus();
      CT.orgField(inp, { kinds: ['end_client', 'company'], add: 'end_client', onPick: async x => { if (!x?.client) return;
        const { error } = await sb.rpc('site_org_save', { p_site: s.id, p: { end_client_id: x.client.id } });
        if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error'); close(); toast('נשמר', 1200, 'success'); onChange && onChange(); } }); });
  });
}

// ---------- כרטיס לקוח: חלקים לפי הרשאה ----------
const CLIENT_COLS = 'id,name,hp,grp,kind,parent_id,website,sector,monday_item_id,archived_at,archived_reason,merged_site_id';   // 254: בלי clients.contacts (עותק מאנדי). 402: בלי notes — clientNotes (bgnote.js)
const PROJ_COLS = 'id,name,site_id,client_id,status_label,monday_group,closed_summary,planned_from,planned_to,actual_from,actual_to,field_days_actual,work_days(day,status)';
const BILL = [['acct_contact', 'איש קשר בהנהלת חשבונות'], ['invoice_email', 'מייל לחשבוניות', 'email'], ['pay_terms', 'תנאי תשלום'], ['submit_method', 'אופן הגשת חשבונית'],
  ['vendor_portal', 'פורטל ספקים'], ['vendor_no', 'מספר ספק'], ['address', 'כתובת לחשבונית'], ['setup_status', 'סטטוס הקמה']];

export async function renderClient(el, id, sec0 = '') {
  if (!canClients()) { el.innerHTML = '<div class="empty-line">אין לך גישה למסך הזה</div>'; return; }
  const sec = secOk(sec0) ? sec0 : 'general';
  const back0 = isManager() || isPartner() ? '#/clients' : '#/sales';
  el.innerHTML = `<header class="phead">${backBtn(back0)}<h1>תיק לקוח</h1></header><div class="skel tall"></div>`;
  const [{ data: c }, { data: all }] = await Promise.all([sb.from('clients').select(CLIENT_COLS).eq('id', id).maybeSingle(), sb.from('clients').select('id,name,parent_id,grp,kind').is('archived_at', null).order('name').limit(3000)]);
  if (!c) { el.innerHTML = `<header class="phead">${backBtn(back0)}<h1>תיק לקוח</h1></header><div class="empty-line">הלקוח לא נמצא</div>`; return; }
  c.notes = await (await import('../lib/bgnote.js')).clientNotes(id).catch(() => '');   // 402: שותף — המלא (לעריכה); אחרים — בלי משפטי כסף
  // לקוח שאוחד לאתר: לא נמחק — הפניה לאתר ולחברה שלו
  if (c.archived_at) {
    const { data: ms } = c.merged_site_id ? await sb.from('sites').select('id,slug,name,client_id').eq('id', c.merged_site_id).maybeSingle() : { data: null };
    // 432: לקוח שאוחד ללקוח אחר → לתיק המאוחד (עמודה נפרדת: לפני המיגרציה השאילתה נכשלת בשקט, והכרטיס לא נשבר)
    const mc = c.merged_site_id ? null : (await sb.from('clients').select('merged_client_id').eq('id', id).maybeSingle()).data?.merged_client_id;
    el.innerHTML = `<header class="phead">${backBtn(back0)}<h1 class="grow">${esc(c.name)}</h1></header><div class="card stack tight"><b>${esc(c.archived_reason || 'בארכיון')}</b>
      ${ms ? `<div class="row-btns">${ms.client_id ? `<a class="btn" href="#/client/${ms.client_id}">לחברה של האתר</a>` : ''}${ms.slug && siteOk() ? `<a class="btn ghost" href="#/site/${esc(ms.slug)}">לאתר</a>` : ''}</div>` : ''}
      ${mc ? `<div class="row-btns"><a class="btn" href="#/client/${esc(mc)}">לתיק המאוחד</a></div>` : ''}</div>`;
    return;
  }
  const M = isManager(), repOnly = !M && !isPartner();   // נציג: עבודות דרך client_jobs (projects פתוח לו רק לפי שיבוץ)
  const A = all || [], T = tree(A), ids = [id, ...T.down(id)], kids = T.kids.get(id) || [], ups = T.up(id);
  const names = Object.fromEntries(A.map(x => [x.id, x.name])); names[id] = c.name;
  const isGroup = c.kind === 'group';
  const [{ data: ps }, { data: sites }, { data: sib }, jobs] = await Promise.all([
    repOnly ? Promise.resolve({ data: [] }) : sb.from('projects').select(PROJ_COLS).in('client_id', ids),
    sb.from('sites').select(SITE_SEL).or(`client_id.in.(${ids.join(',')}),end_client_id.eq.${id}`).eq('is_active', true).is('merged_into', null),
    c.grp && !c.parent_id && !kids.length ? sb.from('clients').select('id,name').eq('grp', c.grp).neq('id', id).is('archived_at', null).order('name') : Promise.resolve({ data: [] }),
    repOnly ? sb.rpc('client_jobs', { p_client: id }).then(r => r.data || [], () => []) : Promise.resolve(null)]);
  // נציג: אותה צורה כמו projects, בלי כסף (השרת כבר החליף סטטוס כספי ב"הסתיים") ובלי קישור לפרויקט
  const J = jobs ? jobs.map(j => ({ id: j.id, name: j.name, site_id: j.site_id, client_id: j.client_id, status_label: j.phase, planned_from: j.date_from, planned_to: j.date_to, field_days_actual: j.field_days, _site: j.site_name, _ro: true })) : null;
  // 203: עבודות באתרים שהארגון מקבל בהם שירות (end_client_id) — הפרויקט רשום על המזמין, לא עליו
  const endSites = (sites || []).filter(x => x.end_client_id === id && !ids.includes(x.client_id)).map(x => x.id);
  if (!repOnly && endSites.length) { const { data: pe } = await sb.from('projects').select(PROJ_COLS).in('site_id', endSites);
    const have = new Set((ps || []).map(x => x.id)); (pe || []).forEach(x => { if (!have.has(x.id)) (ps || []).push(x); }); }
  const P = (J || ps || []).sort((a, b) => ((b.actual_from || b.planned_from || '') > (a.actual_from || a.planned_from || '') ? 1 : -1));
  // אתרים: של הארגון / החברות שתחתיו / שהוא מקבל בהם שירות + אתרים של הפרויקטים; פרויקט בלי אתר — תחת "בלי אתר"
  const S = new Map((sites || []).map(s => [s.id, { ...s, projects: [] }]));
  const noSite = [];
  for (const p of P) { if (p.site_id && !S.has(p.site_id)) S.set(p.site_id, { id: p.site_id, name: p._site || '', projects: [], _ro: !!p._ro }); (p.site_id ? S.get(p.site_id).projects : noSite).push(p); }
  const missing = [...S.values()].filter(s => !s.name).map(s => s.id);
  if (missing.length) { const { data: ms } = await sb.from('sites').select(SITE_SEL).in('id', missing); (ms || []).forEach(m => Object.assign(S.get(m.id), m)); }
  // 439: לקוח → אתר → מבנים. מכירות: ליד כל מבנה מספרי ההצעות שמכסות אותו (quote_buildings; RLS של opp_quotes). שרת בלי 439 = בלי מספרים
  const bIds = [...S.values()].flatMap(s => (s.buildings || []).map(b => b.id)), bDocs = new Map();
  if (hasSales() && bIds.length) { const { data: QB } = await sb.from('quote_buildings').select('building_id,opp_quotes(doc_no)').in('building_id', bIds).is('removed_at', null).then(r => r, () => ({ data: [] }));
    for (const x of QB || []) { const n = x.opp_quotes?.doc_no; if (!n) continue; if (!bDocs.has(x.building_id)) bDocs.set(x.building_id, []); bDocs.get(x.building_id).push(n); } }
  const bSort = (a, b) => (a.sort ?? 99) - (b.sort ?? 99) || String(a.code || '').localeCompare(String(b.code || ''), 'he', { numeric: true });
  const bLine = s => { const B = (s.buildings || []).filter(b => b.name || b.code).slice().sort(bSort); if (!B.length) return '';
    return `<span class="sx-bl cl-bl">${B.map(b => { const d = bDocs.get(b.id) || []; return `<span class="sx-b${d.length ? ' q' : ''}">${esc(b.name || b.code)}${d.length ? ` · הצעה <bdi dir="ltr">${esc([...new Set(d)].join(', '))}</bdi>` : ''}</span>`; }).join('')}</span>`; };
  const endIds = [...new Set([...S.values()].map(s => s.end_client_id).filter(x => x && !ids.includes(x)))];
  if (endIds.some(x => !names[x])) { const { data: en } = await sb.from('clients').select('id,name').in('id', endIds); (en || []).forEach(x => { names[x.id] = x.name; }); }
  // היסטוריה: דוחות ביקור + החתמות של כל העבודות — ציר זמן אחד (נציג: רק העבודות עצמן)
  const pids = repOnly ? [] : P.map(p => p.id), pname = new Map(P.map(p => [p.id, p.name]));
  const [{ data: vs }, { data: sg }] = pids.length ? await Promise.all([
    sb.from('project_visits').select('id,project_id,kind,visit_date,rating').in('project_id', pids),
    sb.from('project_signoffs').select('id,project_id,signer_name,created_at,rating,full_ok').in('project_id', pids)]) : [{ data: [] }, { data: [] }];
  const { KIND: VK } = await import('./visits.js');
  const H = [...(vs || []).map(v => ({ d: v.visit_date, t: VK[v.kind] || 'ביקור', s: pname.get(v.project_id), href: `#/visit/${v.id}`, r: v.rating })),
    ...(sg || []).map(x => ({ d: isoDay(new Date(x.created_at)), t: 'החתמת לקוח' + (x.signer_name ? ' · ' + x.signer_name : ''), s: pname.get(x.project_id), href: `#/p/${x.project_id}`, r: x.rating })),
    ...(repOnly ? [] : P).filter(p => p.actual_from || p.planned_from).map(p => ({ d: p.actual_from || p.planned_from, t: isOpenProject(p) ? 'עבודה מתוכננת' : 'עבודה', s: p.name, href: `#/p/${p.id}` }))]
    .sort((a, b) => (a.d < b.d ? 1 : -1));
  const rates = [...(vs || []), ...(sg || [])].map(x => x.rating).filter(Boolean), avg = rates.length ? rates.reduce((t, x) => t + x, 0) / rates.length : 0;
  const days = p => Math.max(Number(p.field_days_actual || 0), (p.work_days || []).filter(w => w.status === 'done').length);
  const who = cid => ids.length > 1 && cid && cid !== id ? names[cid] : '';
  const prow = p => { const tag = p._ro ? 'div' : 'a', href = p._ro ? '' : ` href="#/p/${p.id}"`;
    return `<${tag} class="lrow"${href}><span class="grow"><b>${esc(p.name)}</b><small>${[who(p.client_id), range(p), isOpenProject(p) ? (p._ro ? '' : projPhase(p).t) : days(p) ? `${days(p)} ימי שטח` : ''].filter(Boolean).map(esc).join(' · ')}</small></span><span class="pill ${p.monday_group === ARCH ? '' : String(p.status_label || '').startsWith('הסתיים') || p.status_label === 'שולם ✓' ? 'ok' : 'lime'}">${p.monday_group === ARCH ? 'ארכיון' : esc(stLabel(p.status_label))}</span></${tag}>`; };
  const active = P.filter(isOpenProject);
  const years = [...new Set(P.map(yr).filter(Boolean))];
  const crumbs = ups.length ? `<div class="cl-up">${ups[0].kind === 'group' ? 'בקבוצה' : 'חלק מ'}: ${ups.slice().reverse().map(u => `<a href="#/client/${u.id}">${esc(u.name)}</a>`).join(' ‹ ')}</div>` : '';
  const facts = [`<span class="pill">${kindName(c.kind)}</span>`, c.hp ? `<span>ח״פ <bdi dir="ltr">${esc(c.hp)}</bdi></span>` : '', c.sector ? `<span>${esc(c.sector)}</span>` : '', c.website ? `<a href="${esc(webHref(c.website))}" target="_blank" rel="noopener"><bdi dir="ltr">${esc(c.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</bdi></a>` : ''].filter(Boolean);
  const city = a => { const t = String(a || '').split(',').map(x => x.trim()).filter(Boolean); return t.length > 1 ? t[t.length - 1] : t[0] || ''; };
  // אתרים: האתר עצמו (כתובת, אפיון, ניווט). העבודות — בחלק "עבודות"
  const siteRow = s => { const B = s.buildings || [], dn = B.filter(b => (b.specs?.[0] || b.specs)?.status === 'done').length, touched = B.some(b => ((b.specs?.[0] || b.specs)?.status || 'new') !== 'new');
    const en = s.end_client_id && s.end_client_id !== id ? names[s.end_client_id] : '', own = s.client_id && s.client_id !== id ? names[s.client_id] : '';
    const nu = s.lat ? navUrls(s.lat, s.lng, s.address || s.name) : null, np = s.projects.length, ro = s._ro || !s.slug && !s.address && !s.lat;
    return `<div class="lrow cl-site"${ro ? '' : ` data-site="${s.id}" role="button" tabindex="0"`}><span class="grow"><b>${esc(s.name)}</b>${own || en || s.address || np ? `<small>${[own, en ? 'מקבל שירות: ' + en : '', city(s.address), np ? works(np) : ''].filter(Boolean).map(esc).join(' · ')}</small>` : ''}${bLine(s)}</span>
      ${s.slug && touched ? (siteOk() ? `<a class="pill ${dn === B.length ? 'ok' : dn ? 'warn' : ''}" href="#/site/${esc(s.slug)}" data-stop>אפיון ${dn}/${B.length}</a>` : `<span class="pill ${dn === B.length ? 'ok' : dn ? 'warn' : ''}">אפיון ${dn}/${B.length}</span>`) : ''}${nu ? `<a class="ct-ib" href="${nu.waze}" target="_blank" rel="noopener" aria-label="ניווט ל${esc(s.name)}" data-stop>${icon('pin', 18)}</a>` : ''}${ro ? '' : `<span class="chev">${icon('chev', 18)}</span>`}</div>`; };
  const liveP = P.filter(p => p.monday_group !== ARCH), archP = P.filter(p => p.monday_group === ARCH);
  const kpis = (() => { const k = [[isGroup ? 0 : ids.length - 1, 'חברות'], [S.size, 'אתרים'], [P.length, 'עבודות'], [active.length, 'פעילות עכשיו'], [avg ? avg.toFixed(1) + '★' : 0, 'שביעות רצון']].filter(([v]) => v); return k.length > 1 ? `<div class="kpis">${k.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div>` : ''; })();
  const tabs = SECTIONS.filter(([k]) => secOk(k));
  const pane = (k, html) => `<div class="stack lg cl-pane" data-pane="${k}"${k === sec ? '' : ' hidden'}>${html}</div>`;
  el.innerHTML = `<header class="phead">${backBtn(ups[0] ? '#/client/' + ups[0].id : back0)}<h1 class="grow">${esc(c.name)}</h1><button type="button" class="hbtn" data-forms="client:${c.id}" aria-label="טופס">${icon('clipboard', 20)}</button>${isPartner() ? '<button class="chip sm" id="cedit" type="button">עריכה</button><button class="chip sm" id="cmore" type="button" aria-label="עוד פעולות">⋯</button>' : ''}</header>
    <div class="stack lg">
      <div id="cbg"></div>
      ${kpis}<div id="cfm"></div>
      <div class="tabs scroll-x cl-tabs" role="tablist" aria-label="חלקי התיק">${tabs.map(([k, l]) => `<button type="button" role="tab" data-sec="${k}" aria-selected="${k === sec}">${l}</button>`).join('')}</div>
      ${pane('general', `${crumbs || facts.length > 1 ? `<div class="card stack tight cl-info">${crumbs}<div class="cl-facts">${facts.join('')}</div></div>` : `<div class="cl-facts cl-kind">${facts.join('')}</div>`}
        ${isGroup ? `<section class="stack"><div class="sh-row"><h3 class="sh grow">חברות בקבוצה</h3>${kids.length ? `<span class="count">${kids.length}</span>` : ''}${isPartner() ? `<button class="chip sm" id="ckid" type="button">${icon('plus', 14)} חברה</button>` : ''}</div>
          ${kids.length ? `<div class="list">${kids.map(k => { const ns = (sites || []).filter(s => s.client_id === k.id).length; return `<a class="lrow" href="#/client/${k.id}"><span class="grow"><b>${esc(k.name)}</b><small>${[kindName(k.kind), ns ? n1(ns, 'אתר אחד', 'אתרים') : ''].filter(Boolean).join(' · ')}</small></span><span class="chev">${icon('chev', 18)}</span></a>`; }).join('')}</div>` : '<div class="empty-line">עוד אין חברות</div>'}</section>` : ''}
        ${hasSales() ? '<section class="stack cl-tl" id="ctl"><div class="skel"></div></section>' : ''}<div id="cws"></div>${hasSales() ? '<div id="cinfo"></div>' : ''}
        ${(sib || []).length ? `<section class="stack"><h3 class="sh">עוד בקבוצת ${esc(c.grp)} (ממאנדי)</h3><div class="list">${sib.map(x => `<a class="lrow" href="#/client/${x.id}"><span class="grow">${esc(x.name)}</span><span class="chev">${icon('chev', 18)}</span></a>`).join('')}</div></section>` : ''}`)}
      ${pane('people', '<div id="cctc"></div>')}
      ${pane('sites', S.size ? `<div class="list cl-sites">${[...S.values()].map(siteRow).join('')}</div>` : '<div class="empty-line">עוד אין אתרים</div>')}
      ${secOk('deals') ? pane('deals', '<div id="copps"><div class="skel"></div></div>') : ''}
      ${pane('jobs', `${liveP.length ? `<section class="stack"><div class="sh-row"><h3 class="sh grow">עבודות</h3><span class="count">${liveP.length}</span></div><div class="list">${liveP.map(prow).join('')}</div></section>` : ''}
        ${archP.length ? `<details class="fold"><summary><span class="sh">עבודות בארכיון</span><span class="count">${archP.length}</span></summary><div class="list">${archP.map(prow).join('')}</div></details>` : ''}
        ${!P.length ? '<div class="empty-line">עוד אין עבודות</div>' : ''}
        ${H.length > 2 || (vs || []).length || (sg || []).length ? `<details class="fold"${H.length <= 6 ? ' open' : ''}><summary><span class="sh">היסטוריה</span><span class="count">${H.length}</span></summary><div class="list ctl">${H.map(h => `<a class="lrow" href="${h.href}"><span class="cdt">${dm(h.d)}${years.length > 1 ? `<small>${h.d.slice(0, 4)}</small>` : ''}</span><span class="grow"><b>${esc(h.t)}</b><small>${esc(h.s || '')}</small></span>${h.r ? `<span class="muted small">${'★'.repeat(h.r)}</span>` : ''}</a>`).join('')}</div></details>` : ''}`)}
      ${secOk('money') ? pane('money', '<div id="cbill"><div class="skel"></div></div>') : ''}
    </div>`;
  const re = () => renderClient(el, id, $('.cl-tabs [aria-selected="true"]', el)?.dataset.sec || sec);
  // מעבר בין חלקים: בלי טעינה מחדש, הכתובת מתעדכנת (קישור / רענון נפתחים באותו חלק)
  $$('[data-sec]', el).forEach(b => b.onclick = () => { const k = b.dataset.sec;
    $$('[data-sec]', el).forEach(x => x.setAttribute('aria-selected', x === b)); $$('[data-pane]', el).forEach(x => { x.hidden = x.dataset.pane !== k; });
    replaceHash(clientHref(id, k === 'general' ? '' : k), false); });
  $('#cedit') && ($('#cedit').onclick = () => clientSheet(c, A, re));
  // 432: "⋯" — איחוד לקוח כפול (שותפים)
  $('#cmore') && ($('#cmore').onclick = () => sheet(`<h3>${esc(c.name)}</h3><div class="sx-stlist"><button type="button" class="lrow" id="cmrg"><span class="grow"><b>לאחד עם לקוח אחר</b></span><span class="chev">${icon('chev', 18)}</span></button></div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button></div>`, (sh, close) => { $('#cmrg', sh).onclick = () => { close(); mergeSheet(c, A); }; }));
  import('../lib/forms.js').then(m => m.formsBox($('#cfm', el), 'client', c.id)).catch(() => {});   // 470
  import('../lib/bgnote.js').then(m => m.bgNote($('#cbg', el), c)).catch(() => {});   // v183: רקע על הלקוח בראש התיק (עריכה במקום)
  $('#ckid') && ($('#ckid').onclick = () => addChildSheet(c, A, re));
  $$('[data-site]', el).forEach(b => { b.onclick = e => { if (!e.target.closest('[data-stop]')) siteSheet(S.get(b.dataset.site), names, re); }; b.onkeydown = e => { if (e.key === 'Enter') b.onclick(e); }; });
  // אנשי קשר מכל הרמות, עם תג: הקבוצה (גם בכרטיס חברה שתחתיה), החברות, האתרים ומקבלי השירות. מי רואה איזה איש קשר: RLS (contact_access)
  const siteIds = [...S.keys()], sn = Object.fromEntries([...S.values()].map(s => ['s:' + s.id, s.name]));
  const grp = ups.find(u => u.kind === 'group');
  const tags = { ...Object.fromEntries(ids.map(x => [x, x === id ? kindName(c.kind) : kindName(T.by.get(x)?.kind)])), ...(grp ? { [grp.id]: 'קבוצה' } : {}),
    ...Object.fromEntries(siteIds.map(x => ['s:' + x, 'אתר'])), ...Object.fromEntries(endIds.map(x => [x, 'מקבל שירות'])) };
  import('../lib/contacts.js').then(m => m.renderContacts($('#cctc'), { clientId: id, clientIds: [...ids, ...(grp ? [grp.id] : []), ...endIds], siteIds, names: { ...names, ...sn }, org: c.name, tags }));
  if (secOk('deals')) import('./sales.js').then(async m => { await m.clientOpps($('#copps'), ids, names, siteIds); const b = $('#copps'); if (b && !b.innerHTML.trim()) b.innerHTML = '<div class="empty-line">אין עסקאות</div>'; });
  if (isPartner()) import('../lib/agreements.js').then(m => m.whitespaceFold($('#cws'), id)).catch(() => {});   // 210: הזדמנויות בקבוצה
  if (hasSales()) import('./leadinfo.js').then(m => m.clientInfo($('#cinfo', el), id)).catch(() => {});
  if (hasSales()) clientTimeline($('#ctl', el), c, ids);   // 407: "כל המידע" (הצעות, אפיונים, פרויקטים, לידים, קבצים)
  if (secOk('money')) billing($('#cbill'), id, re, ids);
}

// 15/12 (call-log): ציר זמן אחד לכל הלידים והאתרים של הלקוח, ומעליו מצב הקשר. "תיעוד שיחה" = על ליד של הלקוח או "כללי"
async function clientTimeline(box, c, ids) {
  if (!box) return;
  const [CL, TL] = await Promise.all([import('./calllog.js'), import('../lib/timeline.js')]);
  CL.setClientCtx({ id: c.id, name: c.name });
  const draw = async () => {
    let D; try { D = await TL.loadTimeline({ client: c.id }); } catch { if (box.isConnected) box.innerHTML = '<div class="empty-line">ההיסטוריה לא נטענה</div>'; return; }
    const { data: K } = await sb.from('contacts').select('id,name').in('client_id', ids).limit(300);
    if (!box.isConnected) return;
    const T = TL.build(D, { names: Object.fromEntries((K || []).map(k => [k.id, k.name.split(' ')[0]])) });
    const head = `<div class="sh-row"><h3 class="sh grow">היסטוריה עם הלקוח</h3><button type="button" class="chip sm" id="ctlog">${icon('plus', 14)} תיעוד שיחה</button></div>${TL.stateBlock(T)}`;
    TL.render(box, T, { head, empty: 'עוד אין שיחות, הצעות או עבודות', canDone: () => false });
    $('#ctlog', box).onclick = () => CL.callSheet({ client: c.id, client_name: c.name, title: c.name }, { done: draw });
  };
  const on = e => { if (!box.isConnected) return removeEventListener('edrone:calllog', on); if (e.detail?.client === c.id || !e.detail?.opp) draw(); };
  addEventListener('edrone:calllog', on);
  draw();
}

// 432: איחוד לקוח כפול ("Gt center נתיבות" → "GT Center"). בוחרים את הלקוח השני ואיזה מהשניים נשאר; מוצג מה יעבור (ספירות מהשרת)
// ומה חוסם, ורק אז "לאחד" + אישור. הלקוח שמתאחד לא נמחק: ארכיון "אוחד ל: …". client_merge_preview / client_merge — שותפים, דורש קליטה
const MERGE_L = [['opps', 'עסקאות', 'עסקה אחת'], ['projects', 'פרויקטים', 'פרויקט אחד'], ['sites', 'אתרים', 'אתר אחד'], ['contacts', 'אנשי קשר', 'איש קשר אחד'], ['tasks', 'משימות', 'משימה אחת'],
  ['companies', 'חברות', 'חברה אחת'], ['agreements', 'הסכמי שירות', 'הסכם שירות אחד'], ['billing', 'פרטי חיוב', 'פרטי חיוב'], ['quotes', 'הצעות מורנינג', 'הצעת מורנינג אחת'], ['aliases', 'שמות בבנק', 'שם אחד בבנק']];
const LEFT_L = [['fin_docs', 'מסמכי מורנינג', 'מסמך מורנינג אחד'], ['bank_lines', 'שורות בנק', 'שורת בנק אחת'], ['forecast_lines', 'שורות תזרים', 'שורת תזרים אחת'], ['payment_terms', 'תנאי תשלום', 'תנאי תשלום'],
  ['stock_moves', 'תנועות מלאי', 'תנועת מלאי אחת'], ['purchase_events', 'אירועי רכש', 'אירוע רכש אחד']];
const mcount = (o, L) => L.filter(([k]) => o?.[k]).map(([k, pl, one]) => o[k] === 1 && one !== pl ? one : `${o[k]} ${pl}`);
const mfold = s => String(s || '').toLowerCase().replace(/["'״׳`.,\-]/g, ' ').replace(/\s+/g, ' ').trim();
function mergeSheet(c, all) {
  const me0 = mfold(c.name).split(' ').filter(w => w.length > 1);
  const sim = x => { const w = mfold(x.name).split(' '); return me0.filter(t => w.includes(t)).length; };
  const L = (all || []).filter(x => x.id !== c.id).map(x => ({ ...x, s: sim(x) })).sort((a, b) => b.s - a.s || a.name.localeCompare(b.name, 'he'));
  const ck = globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
  let pk = null, keep = 'other', pv = null, seq = 0, armed = false;   // אישור בשתי לחיצות באותו חלון (חלון אישור נפרד היה מחליף את הבחירה)
  sheet(`<h3>לאחד עם לקוח אחר</h3><div class="sx-subh">${esc(c.name)}</div>
    <input type="search" class="search" id="mgq" placeholder="חיפוש לקוח" autocomplete="off" aria-label="חיפוש לקוח"><div class="list sx-dupl" id="mgl"></div>
    <div id="mgk"></div><div id="mgp"></div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="mgok" disabled>לאחד</button></div>`, (sh, close) => {
    const dir = () => keep === 'other' ? { from: c, into: pk } : { from: pk, into: c };
    const paint = () => { const ok = $('#mgok', sh), d = pk && dir();
      ok.disabled = !(pv && pv.ok); ok.textContent = d ? (armed ? `כן, לאחד ל${d.into.name}` : `לאחד ל${d.into.name}`) : 'לאחד';
      ok.classList.toggle('danger', armed); ok.classList.toggle('primary', !armed);
      $('#mgk', sh).innerHTML = pk ? `<div class="field"><span>מי נשאר</span><div class="chips" id="mgkk">${[['other', pk.name], ['this', c.name]].map(([k, l]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === keep}">${esc(l)}</button>`).join('')}</div></div>` : '';
      $$('#mgkk [data-k]', sh).forEach(b => b.onclick = () => { keep = b.dataset.k; load(); });
      const P = $('#mgp', sh);
      if (!pk) { P.innerHTML = ''; return; }
      if (!pv) { P.innerHTML = '<div class="skel"></div>'; return; }
      if (pv.err) { P.innerHTML = `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(pv.err)}</span></div>`; return; }
      const mv = mcount(pv.move, MERGE_L), lf = mcount(pv.left, LEFT_L);
      P.innerHTML = pv.problem ? `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(pv.problem)}</span></div>`
        : `<div class="card stack tight"><div><b>יעבור ל${esc(d.into.name)}:</b> ${mv.length ? esc(mv.join(' · ')) : 'אין הפניות'}</div>
          ${armed ? `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(d.from.name)} יעבור לארכיון. אין ביטול מהמסך</span></div>` : `<div class="muted small">${esc(d.from.name)} יעבור לארכיון (לא נמחק)</div>`}${lf.length ? `<div class="muted small">נשאר כהיסטוריה על ${esc(d.from.name)}: ${esc(lf.join(' · '))}</div>` : ''}</div>`; };
    const load = async () => { pv = null; armed = false; paint(); const my = ++seq, d = dir();
      const { data, error } = await sb.rpc('client_merge_preview', { p_from: d.from.id, p_into: d.into.id });
      if (my !== seq) return;
      pv = error ? { err: errText(error, 'לא נטען') } : data; paint(); };
    const draw = () => { const qq = mfold($('#mgq', sh).value); const hits = L.filter(x => !qq || mfold(x.name).includes(qq)).slice(0, 40);
      $('#mgl', sh).innerHTML = hits.map(x => { const on = pk?.id === x.id; return `<button type="button" class="lrow${on ? ' sx-on' : ''}" data-c="${x.id}" aria-pressed="${on}"><span class="grow"><b>${esc(x.name)}</b>${x.kind && x.kind !== 'company' ? `<small>${esc(kindName(x.kind))}</small>` : ''}</span>${on ? icon('check', 18) : ''}</button>`; }).join('') || '<div class="empty-line">לא נמצא לקוח בשם הזה</div>';
      $$('[data-c]', sh).forEach(b => b.onclick = () => { pk = L.find(x => x.id === b.dataset.c); draw(); load(); }); };
    $('#mgq', sh).oninput = draw; draw(); paint();
    $('#mgok', sh).onclick = async e => {
      if (!pk || !pv?.ok) return;
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const d = dir();
      if (!armed) { armed = true; paint(); return; }
      e.target.disabled = true;
      const { data, error } = await sb.rpc('client_merge', { p_from: d.from.id, p_into: d.into.id, p_ck: ck });
      if (error || !data?.ok) { e.target.disabled = false; return toast(errText(error, 'לא אוחד'), 3000, 'error'); }
      close(); toast(`אוחד ל${d.into.name}`, 2000, 'success'); location.hash = '#/client/' + d.into.id; };
  });
}

// חלק "כסף": פרטי החיוב של הלקוח (client_billing, can_see_money בלבד). 255: האפליקציה הבעלים, השמירה דרך client_billing_save
async function billing(box, id, onSaved, ids = [id]) {
  if (!box) return;
  const { data: b, error } = await sb.from('client_billing').select('client_id,acct_contact,invoice_email,pay_terms,submit_method,vendor_portal,po_required,vendor_no,address,card_contact,setup_status,source,updated_at').eq('client_id', id).maybeSingle();
  if (error) { box.innerHTML = '<div class="empty-line">פרטי החיוב לא נטענו</div>'; return; }
  const r = b || {}, cc = r.card_contact || {};
  const ln = (l, v) => v ? `<div class="lrow kv"><span class="grow"><small>${esc(l)}</small><b>${v}</b></span></div>` : '';
  const rows = [...BILL.map(([k, l, t]) => ln(l, r[k] ? (t === 'email' ? `<bdi dir="ltr">${esc(r[k])}</bdi>` : esc(r[k])) : '')),
    ln('חובת הזמנת רכש', r.po_required == null ? '' : r.po_required ? 'כן' : 'לא'),
    ln('איש קשר בתיק', [cc.name && esc(cc.name), cc.phone && `<bdi dir="ltr">${esc(cc.phone)}</bdi>`, cc.email && `<bdi dir="ltr">${esc(cc.email)}</bdi>`].filter(Boolean).join(' · '))].filter(Boolean);
  box.innerHTML = `<section class="stack" id="caw" hidden></section><section class="stack"><div class="sh-row"><h3 class="sh grow">פרטי חיוב</h3>${r.source === 'monday' ? '<small class="muted">מתיק הלקוח במאנדי</small>' : ''}<button class="chip sm" id="cbe" type="button">עריכה</button></div>
    ${rows.length ? `<div class="menu">${rows.join('')}</div>` : '<div class="empty-line">עוד אין פרטי חיוב</div>'}</section>`;
  awaiting($('#caw', box), ids);
  $('#cbe', box).onclick = () => sheet(`<h3>פרטי חיוב</h3>
    ${BILL.map(([k, l, t]) => `<label class="field">${esc(l)}<input data-bk="${k}" value="${esc(r[k] || '')}"${t === 'email' ? ' type="email" inputmode="email" dir="ltr"' : ''} autocomplete="off"></label>`).join('')}
    <div class="field"><span>חובת הזמנת רכש</span><div class="chips" id="bpo">${[['', 'לא ידוע'], ['true', 'כן'], ['false', 'לא']].map(([v, l]) => `<button type="button" class="chip" data-po="${v}" aria-pressed="${String(r.po_required ?? '') === v}">${l}</button>`).join('')}</div></div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="bok">שמירה</button></div>`, (s, close) => {
    let po = r.po_required ?? null;
    $$('[data-po]', s).forEach(x => x.onclick = () => { po = x.dataset.po === '' ? null : x.dataset.po === 'true'; $$('[data-po]', s).forEach(y => y.setAttribute('aria-pressed', y === x)); });
    $('#bok', s).onclick = async () => { const btn = $('#bok', s); if (btn.disabled) return;
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const p = Object.fromEntries($$('[data-bk]', s).map(x => [x.dataset.bk, x.value.trim()])); p.po_required = po;
      btn.disabled = true; const { error: e } = await sb.rpc('client_billing_save', { p_client: id, p }); btn.disabled = false;
      if (e) return toast(errText(e, 'לא נשמר'), 2600, 'error');
      close(); toast('נשמר', 1200, 'success'); onSaved && onSaved(); };
  });
}

// 438: "ממתין לתשלום" בתיק הלקוח — חשבונית נשלחה, עוד לא שולם (fin_awaiting_payment, שותפים). אין = הקטע מוסתר. שרת בלי 438 = מוסתר
async function awaiting(box, ids) {
  if (!box) return;
  const { data, error } = await sb.rpc('fin_awaiting_payment', { p_clients: ids }).then(r => r, e => ({ error: e }));
  if (error || !data || !box.isConnected || !(data.rows || []).length) return;
  const n = v => `<bdi dir="ltr">${v}</bdi>`, ils = v => n('₪' + Math.round(+v).toLocaleString('he-IL'));
  box.hidden = false;
  box.innerHTML = `<div class="sh-row"><h3 class="sh grow">ממתין לתשלום</h3><span class="count">${data.rows.length}</span>${data.sum ? `<small class="muted">${ils(data.sum)}</small>` : ''}</div>
    <div class="list">${data.rows.map(r => `<a class="lrow" href="${r.opp ? '#/opp/' + r.opp : '#/p/' + r.project}"><span class="grow"><b>${esc(r.n || 'עבודה')}</b><small>חשבונית נשלחה ${dm(r.on)} · ${n(r.days)} ימים${r.a != null ? ' · ' + ils(r.a) : ''}</small></span><span class="pill warn">ממתין לתשלום</span><span class="chev">${icon('chev', 18)}</span></a>`).join('')}</div>`;
}
