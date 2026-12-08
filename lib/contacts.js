// אנשי קשר (db/202): ספר אחד לקבוצה / חברה / אתר / מקבל שירות (202b). לכל איש קשר תפקיד חופשי + שכבה (מקבל החלטה · רכש · תפעול באתר · כספים · אחר).
// כל כתיבה דרך contact_save (כפילות טלפון/מייל, הרשאות, יומן) ו-opp_set_contact (איש הקשר הראשי / באתר בליד). אין מחיקה — "לא פעיל".
// שותפים: הכל. נציג: רק בליד שבאחריותו. תפעול: השכבות המסחריות לא מגיעות אליו בכלל (RLS) ולא מוצעות לו כאן.
// שינוי שם / תפקיד / טלפון / מייל / פעיל של איש קשר בתיק לקוח ממאנדי עולה לשם (to-monday pushContacts), כמו קודם.
import { sb, isManager, isPartner, isRep, sheet, icon, $, $$, esc, toast } from './core.js';
import { errText } from './audit.js';

// שלושת התפקידים בליד (202b): המזמין (contact_id) · איש הקשר באתר (site_contact_id) · כספים / חשבוניות (finance_contact_id)
export const SLOTS = [['main', 'איש קשר אצל המזמין'], ['site', 'איש קשר באתר'], ['finance', 'כספים / חשבוניות']];
export const slotName = k => (SLOTS.find(x => x[0] === k) || [])[1] || '';
export const LAYERS = [['decision', 'מקבל החלטה'], ['procurement', 'רכש / התקשרות'], ['site_ops', 'תפעול / אחזקה באתר'], ['finance', 'כספים / תשלומים'], ['other', 'אחר']];
const COMMERCIAL = ['decision', 'procurement', 'finance'];
export const layerName = k => (LAYERS.find(x => x[0] === k) || [])[1] || '';
const ORDER = { decision: 0, procurement: 1, finance: 2, site_ops: 3, other: 4 };
const sales = () => isPartner() || isRep();

const digits = p => String(p || '').replace(/\D/g, '');
export const intl = p => { const d = digits(p); return d.startsWith('972') ? d : d.replace(/^0/, '972'); };
export const local = p => { const d = digits(p); return d.startsWith('972') ? '0' + d.slice(3) : d; };
const I_TEL = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
const I_WA = 'M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z';
// חיוג · וואטסאפ (או מייל כשאין טלפון), 44px
export const callBtns = c => c?.phone ? `<a class="ct-ib" href="tel:${local(c.phone)}" aria-label="חיוג ל${esc(c.name || '')}" data-stop>${icon(I_TEL, 18)}</a><a class="ct-ib wa" href="https://wa.me/${intl(c.phone)}" target="_blank" rel="noopener" aria-label="וואטסאפ ל${esc(c.name || '')}" data-stop>${icon(I_WA, 18)}</a>`
  : c?.email ? `<a class="ct-ib" href="mailto:${esc(c.email)}" aria-label="מייל" data-stop>${icon('send', 18)}</a>` : '';
const sub = (c, place) => [c.role, place, c.active === false ? 'לא פעיל' : ''].filter(Boolean).join(' · ');
export const phoneTxt = c => c?.phone || c?.email ? `<small class="ct-num"><bdi dir="ltr">${esc([c.phone && local(c.phone), c.email].filter(Boolean).join(' · '))}</bdi></small>` : '';

// כרטיס איש קשר (vCard) — נפתח בטלפון כ"איש קשר חדש"
function saveToPhone(c, org) {
  const v = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${c.name}`, `N:;${c.name};;;`, org ? `ORG:${org}` : '', c.role ? `TITLE:${c.role}` : '',
    c.phone ? `TEL;TYPE=CELL:+${intl(c.phone)}` : '', c.email ? `EMAIL:${c.email}` : '', `NOTE:${[org, c.site].filter(Boolean).join(' · ')} (E-Drone)`, 'END:VCARD'].filter(Boolean).join('\r\n');
  const url = URL.createObjectURL(new Blob([v], { type: 'text/vcard;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `${c.name}.vcf`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// שכבה לפי מילים בתפקיד (הצעה בלבד, כמו המילוי ב-202)
export const guessLayer = (role, site) => { const r = String(role || '');
  if (/מנכ["״]?ל|סמנכ|בעלים|יו["״]?ר|דירקטור|CEO/i.test(r)) return 'decision';
  if (/רכש|התקשרות|הסכמי/.test(r)) return 'procurement';
  if (/כספים|חשבונות|הנה["״]?ח|גבי|תשלומ/.test(r)) return 'finance';
  if (/תפעול|אחזקה|ניקיון|אב בית|קב["״]?ט|ביטחון|באתר|בנכס/.test(r) || site) return 'site_ops';
  return ''; };

const missTxt = d => (d?.missing || []).map(m => m.label || m.code).join(', ');

// עריכה / הוספה. ctx: { opp, slot ('main'|'site'), places: [{key:'c:<id>'|'s:<id>', label}], place (ברירת מחדל), title, onSaved(id) }
export function contactSheet(c = {}, ctx = {}) {
  const layers = sales() ? LAYERS : LAYERS.filter(x => !COMMERCIAL.includes(x[0]));
  let layer = c.layer || (c.id ? '' : ctx.slot === 'finance' ? 'finance' : guessLayer(c.role, ctx.slot === 'site')), slot = ctx.slot || '';
  const places = ctx.places || [];
  const cur = c.id ? (c.site_id ? 's:' + c.site_id : c.client_id ? 'c:' + c.client_id : '') : ctx.place || places[0]?.key || '';
  sheet(`<h3>${esc(ctx.title || (c.id ? 'עריכת איש קשר' : 'איש קשר חדש'))}</h3>
    <label class="field">שם<input id="cn" value="${esc(c.name || '')}" autocomplete="off" enterkeyhint="next"></label>
    <label class="field">תפקיד<input id="cr" value="${esc(c.role || '')}" placeholder="למשל: מנהל אחזקה, קב״ט, סמנכ״ל תפעול" enterkeyhint="next"></label>
    <div class="field"><span>שכבה</span><div class="chips ct-lay" role="radiogroup">${layers.map(([k, l]) => `<button type="button" class="chip" data-l="${k}" aria-pressed="${layer === k}">${l}</button>`).join('')}</div></div>
    <label class="field">טלפון<input id="cp" type="tel" inputmode="tel" dir="ltr" value="${esc(c.phone ? local(c.phone) : '')}"></label>
    <label class="field">מייל<input id="ce" type="email" inputmode="email" dir="ltr" value="${esc(c.email || '')}"></label>
    ${places.length > 1 ? `<label class="field">שייך ל<select id="cpl">${places.map(p => `<option value="${esc(p.key)}"${p.key === cur ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>` : ''}
    ${ctx.opp ? `<div class="field"><span>בליד הזה</span><div class="chips" id="csl">${SLOTS.filter(([k]) => k !== 'finance' || sales()).map(([k, l]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="${slot === k}">${l}</button>`).join('')}</div></div>` : ''}
    <label class="field">הערה<input id="co" value="${esc(c.note || '')}" placeholder="למשל: זמין רק בבקרים, דרכו מתאמים כניסה"></label>
    ${c.id && c.phone ? '<button type="button" class="btn ghost sm" id="cvc">שמירה באנשי הקשר בטלפון</button>' : ''}
    ${c.id ? `<label class="tog"><span>פעיל</span><span class="sw"><input type="checkbox" id="ca" ${c.active !== false ? 'checked' : ''}><i></i></span></label>` : ''}
    <div id="cdup"></div>
    <div class="row-btns">${ctx.onSwap ? '<button class="btn ghost" id="csw" type="button">איש קשר אחר</button>' : ''}<button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="cs">שמירה</button></div>`, (s, close) => {
    $('#csw', s) && ($('#csw', s).onclick = () => { close(); ctx.onSwap(); });
    $('#cvc', s) && ($('#cvc', s).onclick = () => saveToPhone({ ...c, site: c.sites?.name }, ctx.org || c.clients?.name || ''));
    $$('.ct-lay [data-l]', s).forEach(b => b.onclick = () => { layer = layer === b.dataset.l ? '' : b.dataset.l; $$('.ct-lay [data-l]', s).forEach(y => y.setAttribute('aria-pressed', y.dataset.l === layer)); });
    $$('#csl [data-s]', s).forEach(b => b.onclick = () => { slot = slot === b.dataset.s ? '' : b.dataset.s; $$('#csl [data-s]', s).forEach(y => y.setAttribute('aria-pressed', y.dataset.s === slot)); });
    $('#cr', s).onblur = () => { if (!layer && !c.id) { const g = guessLayer($('#cr', s).value, slot === 'site'); if (g && layers.some(x => x[0] === g)) { layer = g; $$('.ct-lay [data-l]', s).forEach(y => y.setAttribute('aria-pressed', y.dataset.l === layer)); } } };
    const save = async (force = false) => {
      const btn = $('#cs', s); if (btn.disabled) return;
      if (!navigator.onLine) return toast('שמירת איש קשר דורשת קליטה', 2400, 'error');
      const p = { name: $('#cn', s).value.trim(), role: $('#cr', s).value.trim(), layer, phone: $('#cp', s).value.trim(), email: $('#ce', s).value.trim(), note: $('#co', s).value.trim() };
      if (!p.name) return toast('חסר שם');
      if (c.id) { p.id = c.id; p.active = $('#ca', s).checked; }
      const pl = $('#cpl', s)?.value || (c.id ? '' : cur);
      if (pl && (!c.id || pl !== cur)) { p.client_id = pl.startsWith('c:') ? pl.slice(2) : null; p.site_id = pl.startsWith('s:') ? pl.slice(2) : null; }
      if (!c.id && c.source_url) p.source_url = c.source_url;   // מקור (פרסום) — לא עובר לצוות באפיון
      if (ctx.opp) p.opp = ctx.opp; if (slot) p.slot = slot; if (force) p.force = true;
      btn.disabled = true;
      const { data, error } = await sb.rpc('contact_save', { p });
      btn.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר — נסו שוב'), 2600, 'error');
      if (data?.dup) {
        const d = data.dup;
        $('#cdup', s).innerHTML = `<div class="ct-dup"><b>כבר קיים: ${esc(d.name)}</b><small>${esc([d.role, d.client].filter(Boolean).join(' · '))}</small>
          <div class="row-btns">${ctx.opp && slot ? '<button class="btn sm" id="cdu">להשתמש בו בליד</button>' : ''}<button class="btn ghost sm" id="cdf">לשמור בכל זאת</button></div></div>`;
        $('#cdf', s).onclick = () => save(true);
        $('#cdu', s) && ($('#cdu', s).onclick = async () => { const r = await sb.rpc('opp_set_contact', { p_opp: ctx.opp, p_slot: slot, p_contact: d.id });
          if (r.error) return toast(errText(r.error, 'לא נשמר'), 2600, 'error'); close(); toast('עודכן', 1200, 'success'); ctx.onSaved && ctx.onSaved(d.id); });
        return;
      }
      if (data?.ok === false) return toast(missTxt(data) || 'לא נשמר', 2600, 'error');
      close(); toast('נשמר', 1200, 'success'); ctx.onSaved && ctx.onSaved(data?.id);
    };
    $('#cs', s).onclick = () => save(false);
  });
}

// בחירת איש קשר לליד מתוך אנשי הקשר של הלקוח (כל הרמות) והאתר. slot: 'main' | 'site'
export async function pickContact({ opp, slot, clientIds = [], siteId = null, current = null, places = [], onSaved, tags = {} }) {
  const q = sb.from('contacts').select('id,name,role,layer,phone,email,active,client_id,site_id,clients(name),sites(name)').eq('active', true).order('name').limit(200);
  const or = [clientIds.length ? `client_id.in.(${clientIds.join(',')})` : '', siteId ? `site_id.eq.${siteId}` : ''].filter(Boolean).join(',');
  const { data } = or ? await q.or(or) : { data: [] };
  const first = c => (slot === 'finance' ? c.layer !== 'finance' : slot === 'site' ? c.layer !== 'site_ops' : false) ? 1 : 0;
  const L = (data || []).sort((a, b) => first(a) - first(b) || (ORDER[a.layer] ?? 5) - (ORDER[b.layer] ?? 5) || String(a.name).localeCompare(b.name, 'he'));
  const title = slotName(slot);
  sheet(`<h3>${title}</h3>
    <div class="list ct-pick">${L.map((c, i) => `<button type="button" class="lrow${c.id === current ? ' sx-on' : ''}" data-i="${i}"><span class="grow"><b>${esc(c.name)}</b><small>${esc([sub(c, [c.site_id ? tags['s:' + c.site_id] : tags[c.client_id], c.sites?.name || c.clients?.name].filter(Boolean).join(' ')), layerName(c.layer)].filter(Boolean).join(' · '))}</small></span>${c.id === current ? icon('check', 18) : ''}</button>`).join('') || '<div class="empty-line">אין עדיין אנשי קשר</div>'}
      <button class="addrow" type="button" id="cpn">${icon('plus', 18)} איש קשר חדש</button></div>
    <div class="row-btns">${current ? '<button class="btn ghost" id="cpx">בלי איש קשר</button>' : ''}<button class="btn ghost" data-close>סגירה</button></div>`, (s, close) => {
    const set = async id => { const { error } = await sb.rpc('opp_set_contact', { p_opp: opp, p_slot: slot, p_contact: id });
      if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error'); close(); toast('עודכן', 1200, 'success'); onSaved && onSaved(id); };
    $$('[data-i]', s).forEach(b => b.onclick = () => set(L[+b.dataset.i].id));
    $('#cpx', s) && ($('#cpx', s).onclick = () => set(null));
    $('#cpn', s).onclick = () => { close(); contactSheet({}, { opp, slot, places, onSaved }); };
  });
}

// רשימה: siteId — אנשי האתר + הכלליים של הלקוח. clientId — כל אנשי הלקוח. clientIds/siteIds/names — חברה עם כל הרמות (קבוצות לפי שכבה)
// tags (202b): רמה לכל ארגון / אתר — {'<clientId>': 'קבוצה', 's:<siteId>': 'אתר', ...}; מוצג ליד השם
export async function renderContacts(box, { siteId = null, clientId = null, clientIds = null, siteIds = [], names = {}, org = '', title = 'אנשי קשר', empty = '', tags = {} } = {}) {   // empty = מה מוצג כשאין
  if (!box) return;
  const W = isManager() || sales();   // מי שמוסיף/עורך כאן (השרת מחליט סופית)
  let q = sb.from('contacts').select('*, sites(name), clients(name)').order('active', { ascending: false }).order('name');
  if (clientIds?.length) q = q.or([`client_id.in.(${clientIds.join(',')})`, siteIds.length ? `site_id.in.(${siteIds.join(',')})` : ''].filter(Boolean).join(','));
  else q = siteId ? (clientId ? q.or(`site_id.eq.${siteId},and(client_id.eq.${clientId},site_id.is.null)`) : q.eq('site_id', siteId)) : q.eq('client_id', clientId);
  const { data } = await q;
  const L = (data || []).filter(c => c.active || W);
  const multi = (clientIds?.length || 0) > 1;
  const tag = c => c.site_id ? tags['s:' + c.site_id] : tags[c.client_id];
  const place = c => [tag(c), c.site_id ? (siteId === c.site_id ? '' : c.sites?.name) : siteId && !tags[c.client_id] ? 'כללי ללקוח' : multi || siteId ? (names[c.client_id] || c.clients?.name) : ''].filter(Boolean).join(' · ');
  const row = c => `<div class="lrow ctc ${c.active ? '' : 'off'}" ${W ? `data-e="${c.id}" role="button" tabindex="0"` : ''}>
      <span class="grow"><b>${esc(c.name)}</b><small>${esc(sub(c, place(c)))}</small>${phoneTxt(c)}</span>
      ${callBtns(c)}${W ? '' : `<button class="ct-ib" data-v="${c.id}" aria-label="שמירה בטלפון">${icon('plus', 16)}</button>`}</div>`;
  // קבוצות לפי שכבה כשיש כמה שכבות (חברה / לקוח עם כמה אנשים); אחרת רשימה אחת
  const groups = [...LAYERS, ['', 'לא סווג']].map(([k, l]) => [l, L.filter(c => (c.layer || '') === k)]).filter(g => g[1].length);
  const grouped = groups.length > 1 && L.length > 3;
  const list = items => `<div class="list">${items.map(row).join('')}</div>`;
  box.innerHTML = L.length || W || empty ? `<section class="stack ct-sec"><div class="sh-row"><h3 class="sh grow">${esc(title)}</h3>${L.length ? `<span class="count">${L.length}</span>` : ''}${W ? `<button class="chip sm" data-add type="button">${icon('plus', 14)} איש קשר</button>` : ''}</div>
      ${L.length ? (grouped ? groups.map(([l, items]) => `<div class="ct-grp"><small class="ct-gh">${esc(l)}</small>${list(items)}</div>`).join('') : list(L)) : empty || '<div class="empty-line">אין אנשי קשר</div>'}
      </section>` : '';
  $$('[data-stop]', box).forEach(a => a.onclick = e => e.stopPropagation());
  const byId = id => L.find(c => c.id === id);
  $$('[data-v]', box).forEach(b => b.onclick = e => { e.stopPropagation(); const c = byId(b.dataset.v); saveToPhone({ ...c, site: c.sites?.name }, org); });
  const redraw = () => renderContacts(box, { siteId, clientId, clientIds, siteIds, names, org, title, empty, tags });
  // לאן אפשר לשייך: הלקוח / החברות בעץ, והאתר
  const places = [...(clientIds?.length ? clientIds : clientId ? [clientId] : []).map(id => ({ key: 'c:' + id, label: [tags[id], names[id] || (siteId ? 'כללי ללקוח' : org || 'הלקוח')].filter(Boolean).join(' · ') })),
    ...(siteId ? [{ key: 's:' + siteId, label: 'האתר' }] : []), ...siteIds.map(id => ({ key: 's:' + id, label: names['s:' + id] || 'אתר' }))];
  const open = c => contactSheet(c, { places, place: siteId ? 's:' + siteId : places[0]?.key, org, onSaved: redraw });
  $$('[data-e]', box).forEach(r => { r.onclick = () => open(byId(r.dataset.e)); r.onkeydown = e => { if (e.key === 'Enter') open(byId(r.dataset.e)); }; });
  const a = $('[data-add]', box); if (a) a.onclick = () => open({});
}

// ---------- 202b: ארגונים — קבוצה ← חברה ← אתר ← מקבל שירות ----------
export const KIND = { group: 'קבוצה', company: 'חברה', end_client: 'מקבל שירות', site: 'אתר' };
let ORGS = null;
// שותפים: כל הארגונים והאתרים (בלי מאוחדים / ארכיון). נטען פעם אחת למסך
export async function loadOrgs(force = false) {
  if (ORGS && !force) return ORGS;
  const [{ data: C }, { data: S }] = await Promise.all([
    sb.from('clients').select('id,name,kind,parent_id,hp').is('archived_at', null).order('name').limit(3000),
    sb.from('sites').select('id,name,client_id,end_client_id,address').eq('is_active', true).is('merged_into', null).order('name').limit(3000)]);
  ORGS = { C: C || [], S: S || [], by: new Map((C || []).map(c => [c.id, c])) };
  return ORGS;
}
const nrm = t => String(t || '').toLowerCase().replace(/["״׳'`\-–—.,()]/g, ' ').replace(/\s+/g, ' ').trim();
// השורה הקטנה מתחת לשם: סוג · הורה
export const orgSub = (O, x) => x.type === 'site' ? ['אתר', O.by.get(x.client_id)?.name].filter(Boolean).join(' · ')
  : [KIND[x.kind] || 'חברה', x.parent_id && O.by.get(x.parent_id)?.name, x.hp ? 'ח״פ ' + x.hp : ''].filter(Boolean).join(' · ');
// הצעות בזמן הקלדה מתחת לשדה. kinds: מה מציעים ('group','company','end_client','site'). add: סוג לפתיחה בשורה אחת (שם בלבד) או ''
// onPick({type:'client'|'site', id, name, client?, site?}) — אתר מביא גם את החברה שלו
export function orgField(input, { kinds = ['group', 'company', 'site'], add = 'company', onPick, near = null } = {}) {
  const box = document.createElement('div'); box.className = 'org-sug'; box.hidden = true; box.setAttribute('role', 'listbox');
  input.closest('.field')?.after(box) || input.after(box);
  input.setAttribute('autocomplete', 'off'); input.removeAttribute('list');
  let O = null, items = [];
  const show = async () => {
    O = O || await loadOrgs(); const q = nrm(input.value);
    if (!q) { box.hidden = true; return; }
    const hit = n => nrm(n).includes(q);
    const C = O.C.filter(c => kinds.includes(c.kind || 'company') && hit(c.name)).map(c => ({ type: 'client', ...c }));
    const S = kinds.includes('site') ? O.S.filter(s => hit(s.name)).map(s => ({ type: 'site', ...s })) : [];
    const w = x => (nrm(x.name).startsWith(q) ? 0 : 1) + (near && (x.client_id === near || x.parent_id === near || x.id === near) ? -2 : 0);
    items = [...C, ...S].sort((a, b) => w(a) - w(b) || a.name.localeCompare(b.name, 'he')).slice(0, 8);
    const exact = items.some(x => nrm(x.name) === q);
    box.innerHTML = items.map((x, i) => `<button type="button" class="lrow" role="option" data-i="${i}"><span class="grow"><b>${esc(x.name)}</b><small>${esc(orgSub(O, x))}</small></span></button>`).join('')
      + (add && isPartner() && !exact ? `<button type="button" class="addrow" data-add>${icon('plus', 16)} ${esc(KIND[add])} חדשה: <b>${esc(input.value.trim())}</b></button>` : '');
    box.hidden = !box.innerHTML;
  };
  const pick = x => { box.hidden = true; input.value = x.name;
    const client = x.type === 'site' ? O.by.get(x.client_id) || null : x, site = x.type === 'site' ? x : null;
    onPick && onPick({ type: x.type, id: x.id, name: x.name, client, site }); };
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-i]'); if (b) return pick(items[+b.dataset.i]);
    if (!e.target.closest('[data-add]')) return;
    if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
    const { data, error } = await sb.rpc('client_save', { p: { name: input.value.trim(), kind: add } });
    if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
    if (data?.ok === false && !data.dup) return toast(missTxt(data) || 'לא נשמר', 2600, 'error');
    O = await loadOrgs(true); const c = O.by.get(data.dup?.id || data.id) || { id: data.dup?.id || data.id, name: input.value.trim(), kind: add };
    toast(data.dup ? 'כבר קיים · נבחר' : 'נפתח · ח״פ אפשר להוסיף אחר כך', 1800, 'success'); pick({ type: 'client', ...c });
  });
  input.addEventListener('input', () => { show(); onPick && onPick(null); });
  input.addEventListener('focus', show);
  input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 120));
  return { show };
}
