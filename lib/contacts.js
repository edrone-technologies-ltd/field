// אנשי קשר (db/202): ספר אחד לקבוצה / חברה / אתר / מקבל שירות (202b). לכל איש קשר תפקיד חופשי + שכבה (מקבל החלטה · רכש · תפעול באתר · כספים · אחר).
// כל כתיבה דרך contact_save (כפילות טלפון/מייל, הרשאות, יומן) ו-opp_set_contact (איש הקשר הראשי / באתר בליד). אין מחיקה — "לא פעיל".
// שותפים: הכל. נציג: רק בליד שבאחריותו. תפעול: השכבות המסחריות לא מגיעות אליו בכלל (RLS) ולא מוצעות לו כאן.
// שינוי שם / תפקיד / טלפון / מייל / פעיל של איש קשר בתיק לקוח ממאנדי עולה לשם (to-monday pushContacts), כמו קודם.
import { sb, state, isManager, isPartner, isRep, sheet, icon, $, $$, esc, toast, dm } from './core.js';
import { errText } from './audit.js';

// שלושת התפקידים בליד (202b): המזמין (contact_id) · איש הקשר באתר (site_contact_id) · כספים / חשבוניות (finance_contact_id)
export const SLOTS = [['main', 'איש קשר אצל המזמין'], ['site', 'איש קשר באתר'], ['finance', 'כספים / חשבוניות']];
export const slotName = k => (SLOTS.find(x => x[0] === k) || [])[1] || '';
export const LAYERS = [['decision', 'מקבל החלטה'], ['procurement', 'רכש / התקשרות'], ['site_ops', 'תפעול / אחזקה באתר'], ['finance', 'כספים / תשלומים'], ['other', 'אחר']];
const COMMERCIAL = ['decision', 'procurement', 'finance'];
export const layerName = k => (LAYERS.find(x => x[0] === k) || [])[1] || '';
const ORDER = { decision: 0, procurement: 1, finance: 2, site_ops: 3, other: 4 };
const sales = () => isPartner() || isRep();
// ui172 (212 + החלטת אביחי): אנשי כספים — שותפים בלבד. נציג לא מסמן שכבת כספים, לא משבצת כספים ולא תפקיד כספים בעסקה. רכש = אנשים שמוכרים להם, פתוח לנציג
const repOk = k => !isRep() || k !== 'finance';
// ui172: הודעות השרת לנציג (contact_save / opp_contact_role / opp_set_contact) בניסוח ידידותי
const ctErr = (e, fb) => { const m = String(e?.message || '');
  if (/לא בתחום שלך/.test(m)) return 'איש הקשר משותף עם ליד אחר · לקריאה בלבד';
  if (/רק שותף|שותפים בלבד/.test(m)) return 'שמור לשותפים';
  return errText(e, fb); };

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
  if (ctx.readOnly) return contactView(c, ctx);
  const layers = (sales() ? LAYERS : LAYERS.filter(x => !COMMERCIAL.includes(x[0]))).filter(x => repOk(x[0]));
  let layer = c.layer || (c.id ? '' : ctx.slot === 'finance' ? 'finance' : guessLayer(c.role, ctx.slot === 'site')), slot = ctx.slot || '';
  if (!c.id && layer && !layers.some(x => x[0] === layer)) layer = '';   // ניחוש "כספים" לנציג — בלי שכבה, לא שגיאה בשמירה
  if (!repOk(slot)) slot = '';
  const places = ctx.places || [];
  const cur = c.id ? (c.site_id ? 's:' + c.site_id : c.client_id ? 'c:' + c.client_id : '') : ctx.place || places[0]?.key || '';
  sheet(`<h3>${esc(ctx.title || (c.id ? 'עריכת איש קשר' : 'איש קשר חדש'))}</h3>
    <label class="field">שם<input id="cn" value="${esc(c.name || '')}" autocomplete="off" enterkeyhint="next"></label>
    <label class="field">תפקיד<input id="cr" value="${esc(c.role || '')}" placeholder="למשל: מנהל אחזקה, קב״ט, סמנכ״ל תפעול" enterkeyhint="next"></label>
    <div class="field"><span>שכבה</span><div class="chips ct-lay" role="radiogroup">${layers.map(([k, l]) => `<button type="button" class="chip" data-l="${k}" aria-pressed="${layer === k}">${l}</button>`).join('')}</div></div>
    <label class="field">טלפון<input id="cp" type="tel" inputmode="tel" dir="ltr" value="${esc(c.phone ? local(c.phone) : '')}"></label>
    <label class="field">מייל<input id="ce" type="email" inputmode="email" dir="ltr" value="${esc(c.email || '')}"></label>
    ${places.length > 1 ? `<label class="field">שייך ל<select id="cpl">${places.map(p => `<option value="${esc(p.key)}"${p.key === cur ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>` : ''}
    ${ctx.opp ? `<div class="field"><span>בליד הזה</span><div class="chips" id="csl">${SLOTS.filter(([k]) => (k !== 'finance' || sales()) && repOk(k)).map(([k, l]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="${slot === k}">${l}</button>`).join('')}</div></div>` : ''}
    <label class="field">הערה<input id="co" value="${esc(c.note || '')}" placeholder="למשל: זמין רק בבקרים, דרכו מתאמים כניסה"></label>
    ${c.id && c.phone ? '<button type="button" class="btn ghost sm" id="cvc">שמירה באנשי הקשר בטלפון</button>' : ''}
    ${c.id ? `<button type="button" class="ct-rm" id="ca">${c.active === false ? 'החזר לרשימה' : 'הסר מהרשימה'}</button>` : ''}
    ${c.id && c.active !== false && !c.moved_to_id && isPartner() ? '<button type="button" class="ct-rm" id="cmv">עבר לארגון אחר</button>' : ''}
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
      if (c.id) { p.id = c.id; p.active = c.active !== false; }
      const pl = $('#cpl', s)?.value || (c.id ? '' : cur);
      if (pl && (!c.id || pl !== cur)) { p.client_id = pl.startsWith('c:') ? pl.slice(2) : null; p.site_id = pl.startsWith('s:') ? pl.slice(2) : null; }
      if (!c.id && c.source_url) p.source_url = c.source_url;   // מקור (פרסום) — לא עובר לצוות באפיון
      if (ctx.opp) p.opp = ctx.opp; if (slot) p.slot = slot; if (force) p.force = true;
      btn.disabled = true;
      const { data, error } = await sb.rpc('contact_save', { p });
      btn.disabled = false;
      if (error) return toast(ctErr(error, 'לא נשמר — נסו שוב'), 2600, 'error');
      if (data?.dup) {
        const d = data.dup;
        $('#cdup', s).innerHTML = `<div class="ct-dup"><b>כבר קיים: ${esc(d.name)}</b><small>${esc([d.role, d.client].filter(Boolean).join(' · '))}</small>
          <div class="row-btns">${ctx.opp && slot ? '<button class="btn sm" id="cdu">להשתמש בו בליד</button>' : ''}<button class="btn ghost sm" id="cdf">לשמור בכל זאת</button></div></div>`;
        $('#cdf', s).onclick = () => save(true);
        $('#cdu', s) && ($('#cdu', s).onclick = async () => { const r = await sb.rpc('opp_set_contact', { p_opp: ctx.opp, p_slot: slot, p_contact: d.id });
          if (r.error) return toast(ctErr(r.error, 'לא נשמר'), 2600, 'error'); close(); toast('עודכן', 1200, 'success'); ctx.onSaved && ctx.onSaved(d.id); });
        return;
      }
      if (data?.ok === false) return toast(missTxt(data) || 'לא נשמר', 2600, 'error');
      close(); toast('נשמר', 1200, 'success'); ctx.onSaved && ctx.onSaved(data?.id);
    };
    $('#cs', s).onclick = () => save(false);
    // הסרה = לא פעיל (אין מחיקה). הגיליון נסגר מיד, ו"בטל" בהודעה מחזיר
    $('#ca', s) && ($('#ca', s).onclick = () => { close(); setActive(c, c.active === false, ctx.onSaved); });
    $('#cmv', s) && ($('#cmv', s).onclick = () => { close(); moveSheet(c, ctx.onSaved); });
  });
}
// ui172 (212): נציג ואיש קשר שהוא לא "שלו" (נראה דרך תפקיד בעסקה, לא במשבצת בליד שלו ולא נוצר על ידו) — כרטיס לקריאה, בלי שדות עריכה
function contactView(c, ctx = {}) {
  sheet(`<h3>${esc(c.name || '')}</h3>
    <div class="lrow ctc"><span class="grow"><b>${esc(c.role || layerName(c.layer) || 'איש קשר')}</b><small>${esc([c.role ? layerName(c.layer) : '', c.active === false ? 'לא פעיל' : '', 'לקריאה בלבד'].filter(Boolean).join(' · '))}</small>${phoneTxt(c)}</span>${callBtns(c)}</div>
    ${c.note ? `<p class="small">${esc(c.note)}</p>` : ''}
    <div class="row-btns">${c.phone ? '<button type="button" class="btn ghost" id="cvc">שמירה בטלפון</button>' : ''}<button class="btn ghost" data-close>סגירה</button></div>`, s => {
    $('#cvc', s) && ($('#cvc', s).onclick = () => saveToPhone({ ...c, site: c.sites?.name }, ctx.org || c.clients?.name || ''));
  });
}
// פעיל / לא פעיל דרך contact_save (202): אותם שדות, רק active משתנה. אחרי הסרה — "בטל" ל-8 שניות
async function setActive(c, on, after) {
  if (!c?.id) return;
  if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
  const p = { id: c.id, name: c.name, role: c.role || '', layer: c.layer || '', phone: c.phone || '', email: c.email || '', note: c.note || '', active: on };
  const { data, error } = await sb.rpc('contact_save', { p });
  if (error || data?.ok === false) return toast(error ? ctErr(error, 'לא נשמר') : missTxt(data) || 'לא נשמר', 2600, 'error');
  after && after(c.id);
  toast(on ? `${c.name} חזר לרשימה` : `${c.name} הוסר מהרשימה`, on ? 1600 : 8000, 'success');
  if (on) return;
  const u = document.createElement('button'); u.type = 'button'; u.className = 'undo'; u.textContent = 'בטל';
  u.onclick = () => { $('#toast').hidden = true; setActive(c, true, after); };
  $('#toast')?.append(u);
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
      if (error) return toast(ctErr(error, 'לא נשמר'), 2600, 'error'); close(); toast('עודכן', 1200, 'success'); onSaved && onSaved(id); };
    $$('[data-i]', s).forEach(b => b.onclick = () => set(L[+b.dataset.i].id));
    $('#cpx', s) && ($('#cpx', s).onclick = () => set(null));
    $('#cpn', s).onclick = () => { close(); contactSheet({}, { opp, slot, places, onSaved }); };
  });
}

// רשימה: siteId — אנשי האתר + הכלליים של הלקוח. clientId — כל אנשי הלקוח. clientIds/siteIds/names — חברה עם כל הרמות (קבוצות לפי שכבה)
// tags (202b): רמה לכל ארגון / אתר — {'<clientId>': 'קבוצה', 's:<siteId>': 'אתר', ...}; מוצג ליד השם
export async function renderContacts(box, { siteId = null, clientId = null, clientIds = null, siteIds = [], names = {}, org = '', title = 'אנשי קשר', empty = '', tags = {} } = {}) {   // empty = מה מוצג כשאין
  if (!box) return;
  const W = isManager() || isPartner();   // מי שמוסיף/עורך כאן (השרת מחליט סופית). ui172: נציג — רק מתוך ליד שבאחריותו (contact_save דוחה בלי ליד)
  let q = sb.from('contacts').select('*, sites(name), clients(name)').order('active', { ascending: false }).order('name');
  if (clientIds?.length) q = q.or([`client_id.in.(${clientIds.join(',')})`, siteIds.length ? `site_id.in.(${siteIds.join(',')})` : ''].filter(Boolean).join(','));
  else q = siteId ? (clientId ? q.or(`site_id.eq.${siteId},and(client_id.eq.${clientId},site_id.is.null)`) : q.eq('site_id', siteId)) : q.eq('client_id', clientId);
  const { data } = await q;
  const L = (data || []).filter(c => c.active), OFF = W ? (data || []).filter(c => !c.active) : [];   // לא פעילים: קיפול בתחתית, רק למי שעורך
  // 209: מי שעבר לארגון אחר — "עבר ל-Y" (לא פעיל) / "לפני כן: X" (ברשומה החדשה)
  const linkIds = [...new Set((data || []).flatMap(c => [c.moved_to_id, c.prev_contact_id]).filter(Boolean))];
  const LINK = new Map(linkIds.length ? ((await sb.from('contacts').select('id,clients(name)').in('id', linkIds)).data || []).map(x => [x.id, x.clients?.name || '']) : []);
  const hist = c => c.moved_to_id ? ['עבר ל' + (LINK.get(c.moved_to_id) || 'ארגון אחר'), c.left_at ? dm(c.left_at) : ''].filter(Boolean).join(' · ')
    : c.prev_contact_id && LINK.get(c.prev_contact_id) ? 'לפני כן: ' + LINK.get(c.prev_contact_id) : '';
  const multi = (clientIds?.length || 0) > 1;
  const tag = c => c.site_id ? tags['s:' + c.site_id] : tags[c.client_id];
  // declutter r2: מקום אחד. אתר → שם האתר (בלי התג "אתר"); ארגון אחר בעץ → תג רמה + שם; הארגון של המסך עצמו → כלום
  const place0 = c => c.site_id ? (siteId === c.site_id ? '' : names['s:' + c.site_id] || c.sites?.name || tag(c))
    : siteId && !tags[c.client_id] ? 'כללי ללקוח' : c.client_id === clientId ? '' : multi || siteId ? [tag(c), names[c.client_id] || c.clients?.name].filter(Boolean).join(' ') : '';
  const place = c => { const pl = place0(c); return pl && String(c.role || '').includes(pl) ? '' : pl; };   // התפקיד כבר אומר את המקום ("מנהל — קניון X")
  const row = c => `<div class="lrow ctc ${c.active ? '' : 'off'}" ${W ? `data-e="${c.id}" role="button" tabindex="0"` : ''}>
      <span class="grow"><b>${esc(c.name)}</b><small>${esc([sub(c, place(c)), hist(c)].filter(Boolean).join(' · '))}</small>${phoneTxt(c)}</span>
      ${callBtns(c)}${W ? `<span class="chev ct-ed" aria-hidden="true">${icon('chev', 18)}</span>` : `<button class="ct-ib" data-v="${c.id}" aria-label="שמירה בטלפון">${icon('plus', 16)}</button>`}</div>`;
  // קבוצות לפי שכבה כשיש כמה שכבות (חברה / לקוח עם כמה אנשים); אחרת רשימה אחת
  const groups = [...LAYERS, ['', 'לא סווג']].map(([k, l]) => [l, L.filter(c => (c.layer || '') === k)]).filter(g => g[1].length);
  const grouped = groups.length > 1 && L.length > 3;
  const list = items => `<div class="list">${items.map(row).join('')}</div>`;
  box.innerHTML = L.length || W || empty ? `<section class="stack ct-sec"><div class="sh-row"><h3 class="sh grow">${esc(title)}</h3>${L.length ? `<span class="count">${L.length}</span>` : ''}${W ? `<button class="chip sm" data-add type="button">${icon('plus', 14)} איש קשר</button>` : ''}</div>
      ${L.length ? (grouped ? groups.map(([l, items]) => `<div class="ct-grp"><small class="ct-gh">${esc(l)}</small>${list(items)}</div>`).join('') : list(L)) : empty || '<div class="empty-line">אין אנשי קשר</div>'}
      ${OFF.length ? `<details class="fold ct-off"><summary><span class="sh">לא פעילים</span><span class="count">${OFF.length}</span></summary><div class="list">${OFF.map(c => `<div class="lrow ctc off"><span class="grow"><b>${esc(c.name)}</b><small>${esc([c.role, place(c), hist(c)].filter(Boolean).join(' · '))}</small></span>${c.moved_to_id ? '' : `<button type="button" class="chip sm" data-on="${c.id}">החזר</button>`}</div>`).join('')}</div></details>` : ''}
      </section>` : '';
  $$('[data-stop]', box).forEach(a => a.onclick = e => e.stopPropagation());
  const byId = id => L.find(c => c.id === id) || OFF.find(c => c.id === id);
  $$('[data-v]', box).forEach(b => b.onclick = e => { e.stopPropagation(); const c = byId(b.dataset.v); saveToPhone({ ...c, site: c.sites?.name }, org); });
  const redraw = () => renderContacts(box, { siteId, clientId, clientIds, siteIds, names, org, title, empty, tags });
  // לאן אפשר לשייך: הלקוח / החברות בעץ, והאתר
  const places = [...(clientIds?.length ? clientIds : clientId ? [clientId] : []).map(id => ({ key: 'c:' + id, label: [tags[id], names[id] || (siteId ? 'כללי ללקוח' : org || 'הלקוח')].filter(Boolean).join(' · ') })),
    ...(siteId ? [{ key: 's:' + siteId, label: 'האתר' }] : []), ...siteIds.map(id => ({ key: 's:' + id, label: names['s:' + id] || 'אתר' }))];
  const open = c => contactSheet(c, { places, place: siteId ? 's:' + siteId : places[0]?.key, org, onSaved: redraw });
  $$('[data-e]', box).forEach(r => { r.onclick = () => open(byId(r.dataset.e)); r.onkeydown = e => { if (e.key === 'Enter') open(byId(r.dataset.e)); }; });
  const a = $('[data-add]', box); if (a) a.onclick = () => open({});
  $$('[data-on]', box).forEach(b => b.onclick = e => { e.stopPropagation(); b.disabled = true; setActive(byId(b.dataset.on), true, redraw); });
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

// ---------- 209: אנשים בעסקה (opp_contacts) · ארגונים באתר (site_orgs) · מעבר ארגון ----------
// תפקיד יושב על הקשר עסקה↔אדם, לא על האדם. שלוש המשבצות (ראשי / באתר / כספים) מסונכרנות בשרת, לכן כאן רשימה אחת בלי כפילויות.
export const ROLES = [['decision', 'מחליט / חותם'], ['champion', 'תומך אצל הלקוח'], ['user', 'משתמש / אתר'], ['procurement', 'רכש'], ['finance', 'כספים'], ['security', 'ביטחון / גישה']];
export const roleName = k => (ROLES.find(x => x[0] === k) || [])[1] || '';
const ROLE_I = Object.fromEntries(ROLES.map(([k], i) => [k, i]));
const LAYER_ROLE = { decision: 'decision', procurement: 'procurement', finance: 'finance', site_ops: 'user' };
const MISS = [['decision', 'חסר חותם'], ['champion', 'חסר תומך אצל הלקוח']];
const CLOSED = ['won', 'handed', 'lost'];
const avl = n => `<span class="sx-av" aria-hidden="true">${esc(String(n || '?').trim().slice(0, 1) || '?')}</span>`;
const tagsOf = rs => rs.map(r => `<span class="sx-tag${r === 'champion' ? ' ok' : ''}">${esc(roleName(r))}</span>`).join(' ');
const roleRpc = (opp, contact, role, on) => sb.rpc('opp_contact_role', { p_opp: opp, p_contact: contact, p_role: role, p_on: on });

// הרשימה בכרטיס הליד. מחזיר false כש-209 עוד לא בשרת (הקורא משאיר את שלוש השורות הישנות)
// ctx: { opp, canEdit, stage, clientIds, siteId, tags, places, payer ({id,name,def}|null), onChange }
export async function renderOppPeople(box, ctx) {
  if (!box) return false;
  const { data, error } = await sb.from('opp_contacts').select('contact_id,role,contacts(id,name,role,layer,phone,email,note,active,client_id,site_id,moved_to_id,created_by)')
    .eq('opp_id', ctx.opp).is('removed_at', null);
  if (error) return false;
  const P = new Map();
  for (const x of data || []) { if (!x.contacts) continue;   // איש קשר שהקורא לא רואה (נציג) — לא מוצג
    const p = P.get(x.contact_id) || { c: x.contacts, roles: [] }; p.roles.push(x.role); P.set(x.contact_id, p); }
  const L = [...P.values()].map(p => ({ ...p, roles: p.roles.sort((a, b) => ROLE_I[a] - ROLE_I[b]) }))
    .sort((a, b) => (a.c.active === false) - (b.c.active === false) || ROLE_I[a.roles[0]] - ROLE_I[b.roles[0]] || String(a.c.name).localeCompare(b.c.name, 'he'));
  const has = r => L.some(p => p.c.active !== false && p.roles.includes(r));
  const miss = ctx.stage && CLOSED.includes(ctx.stage) ? [] : MISS.filter(([r]) => !has(r));
  const E = ctx.canEdit;
  // ui172 (212): נציג עורך איש קשר רק אם הוא במשבצת של ליד שבאחריותו או שהוא יצר אותו (contact_save). כל השאר — כרטיס לקריאה.
  // "משותף עם ליד של אחר" לא נראה מכאן — שם נשאר כפתור, והשגיאה בניסוח ידידותי (ctErr)
  const RO = new Set();
  if (E && isRep()) {
    const me = state.user?.id, slots = new Set((ctx.slots || []).filter(Boolean));
    const cand = L.filter(p => p.c.created_by !== me && !(ctx.mine && slots.has(p.c.id))).map(p => p.c.id);
    if (cand.length) {
      const ids = cand.join(','), { data: mine, error: e2 } = await sb.from('opportunities').select('contact_id,site_contact_id,finance_contact_id').eq('type', 'lead').eq('owner_id', me)
        .or(`contact_id.in.(${ids}),site_contact_id.in.(${ids}),finance_contact_id.in.(${ids})`).limit(200);
      const own = new Set((mine || []).flatMap(x => [x.contact_id, x.site_contact_id, x.finance_contact_id]));
      if (!e2) cand.filter(id => !own.has(id)).forEach(id => RO.add(id));
    }
  }
  const row = (p, i) => `<div class="sx-ln${E ? ' sx-lnb' : ''}"${E ? ` data-pe="${i}" role="button" tabindex="0"` : ''}>${avl(p.c.name)}
      <span class="grow"><b>${esc(p.c.name)}</b><small>${esc([p.c.role, p.c.active === false ? (p.c.moved_to_id ? 'עבר ארגון' : 'לא פעיל') : ''].filter(Boolean).join(' · '))}</small><span class="op-tags">${tagsOf(p.roles)}</span></span>
      ${callBtns(p.c)}${E ? `<button class="chip sm" data-pr="${i}" type="button" aria-label="תפקידים של ${esc(p.c.name)}">תפקיד</button>` : ''}</div>`;
  const payer = !has('finance') && ctx.payer?.def ? `<div class="sx-ln">${avl(ctx.payer.name)}<span class="grow"><b>${esc(ctx.payer.name)}</b><small>כספים · ברירת מחדל מ${ctx.payer.def === 'group' ? 'הקבוצה' : 'המזמין'}</small></span>${callBtns(ctx.payer)}</div>` : '';
  box.innerHTML = `<div class="op-h"><b>אנשים בעסקה</b>${miss.length ? `<span class="op-miss">${miss.map(([r, l]) => E ? `<button type="button" class="sx-tag warn" data-mr="${r}">${l}</button>` : `<span class="sx-tag warn">${l}</span>`).join(' ')}</span>` : ''}</div>
    ${L.map(row).join('') || (E ? '' : '<div class="sx-ln"><span class="grow muted">אין עדיין</span></div>')}${payer}
    ${E ? `<button class="addrow sx-add" type="button" data-padd>${icon('plus', 18)} אדם בעסקה</button>` : ''}`;
  $$('[data-stop], .ct-ib', box).forEach(a => a.addEventListener('click', e => e.stopPropagation()));
  const re = () => ctx.onChange && ctx.onChange();
  const edit = p => contactSheet(p.c, { opp: ctx.opp, places: ctx.places, onSaved: re, readOnly: RO.has(p.c.id) });
  $$('[data-pe]', box).forEach(r => { const p = L[+r.dataset.pe]; r.onclick = () => edit(p); r.onkeydown = e => { if (e.key === 'Enter') edit(p); }; });
  $$('[data-pr]', box).forEach(b => b.onclick = e => { e.stopPropagation(); roleSheet(L[+b.dataset.pr], ctx); });
  $$('[data-mr]', box).forEach(b => b.onclick = () => pickPerson(ctx, L, b.dataset.mr));
  $('[data-padd]', box) && ($('[data-padd]', box).onclick = () => pickPerson(ctx, L, ''));
  return true;
}

// תפקידים של אדם בעסקה: נגיעה = הוספה / הסרה, נשמר מיד
function roleSheet(p, ctx) {
  const on = new Set(p.roles); let dirty = false;
  sheet(`<h3>${esc(p.c.name)}</h3><p class="small muted">מה התפקיד שלו בעסקה הזו? אפשר כמה.</p>
    <div class="chips" id="prl">${ROLES.filter(([k]) => repOk(k) || on.has(k)).map(([k, l]) => `<button type="button" class="chip" data-r="${k}" aria-pressed="${on.has(k)}">${l}</button>`).join('')}</div>
    <div class="row-btns"><button class="btn primary" data-close>סיום</button></div>`, (s, close) => {
    $$('[data-r]', s).forEach(b => b.onclick = async () => {
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const k = b.dataset.r, want = !on.has(k); b.disabled = true;
      const { error } = await roleRpc(ctx.opp, p.c.id, k, want);
      b.disabled = false;
      if (error) return toast(ctErr(error, 'לא נשמר'), 2600, 'error');
      want ? on.add(k) : on.delete(k); b.setAttribute('aria-pressed', want); dirty = true;
    });
    const done = () => { close(); if (dirty) ctx.onChange && ctx.onChange(); };
    $$('[data-close]', s).forEach(b => b.onclick = done);
  });
}

// הוספת אדם: מאנשי הארגונים והאתר של הליד. role = תפקיד מבוקש ("חסר אלוף"), אחרת לפי השכבה, אחרת בחירה
async function pickPerson(ctx, L, role) {
  const inDeal = new Set(L.map(p => p.c.id));
  const q = sb.from('contacts').select('id,name,role,layer,phone,email,active,client_id,site_id,clients(name),sites(name)').eq('active', true).order('name').limit(200);
  const or = [ctx.clientIds?.length ? `client_id.in.(${ctx.clientIds.join(',')})` : '', ctx.siteId ? `site_id.eq.${ctx.siteId}` : ''].filter(Boolean).join(',');
  const { data } = or ? await q.or(or) : { data: [] };
  const C = (data || []).filter(c => !inDeal.has(c.id) || role);
  const add = async c => {
    const r = role || LAYER_ROLE[c.layer];
    if (!r || !repOk(r)) return roleSheet({ c, roles: [] }, ctx);
    const { error } = await roleRpc(ctx.opp, c.id, r, true);
    if (error) return toast(ctErr(error, 'לא נשמר'), 2600, 'error');
    toast(`${c.name} · ${roleName(r)}`, 1400, 'success'); ctx.onChange && ctx.onChange();
  };
  sheet(`<h3>${role ? roleName(role) : 'אדם בעסקה'}</h3>
    <div class="list ct-pick">${C.map((c, i) => `<button type="button" class="lrow" data-i="${i}"><span class="grow"><b>${esc(c.name)}</b><small>${esc([c.role, (ctx.tags || {})[c.site_id ? 's:' + c.site_id : c.client_id], c.sites?.name || c.clients?.name].filter(Boolean).join(' · '))}</small></span>${inDeal.has(c.id) ? '<span class="sx-tag">בעסקה</span>' : ''}</button>`).join('') || '<div class="empty-line">אין עוד אנשי קשר בארגון</div>'}
      <button class="addrow" type="button" id="ppn">${icon('plus', 18)} איש קשר חדש</button></div>
    <div class="row-btns"><button class="btn ghost" data-close>סגירה</button></div>`, (s, close) => {
    $$('[data-i]', s).forEach(b => b.onclick = () => { close(); add(C[+b.dataset.i]); });
    $('#ppn', s).onclick = () => { close(); contactSheet({}, { opp: ctx.opp, places: ctx.places, onSaved: async id => {
      if (!id) return ctx.onChange && ctx.onChange();
      const { data: c } = await sb.from('contacts').select('id,name,role,layer').eq('id', id).maybeSingle();
      c ? add(c) : ctx.onChange && ctx.onChange(); } }); };
  });
}

// "עבר לארגון אחר": הרשומה הישנה נשארת אצל הארגון הקודם (לא פעיל), נפתחת רשומה בארגון החדש ומשימת מעקב לאחראי
function moveSheet(c, after) {
  let to = null;
  sheet(`<h3>${esc(c.name)} עבר לארגון אחר</h3>
    <p class="small muted">נשאר בהיסטוריה של ${esc(c.clients?.name || 'הארגון הקודם')}. ייפתח לו כרטיס בארגון החדש, ומשימת מעקב: ליד חם?</p>
    <label class="field">לאיזה ארגון<input id="mvo" placeholder="חיפוש חברה" autocomplete="off"></label>
    <label class="field">התפקיד שם<input id="mvr" placeholder="למשל: מנהל אחזקה" enterkeyhint="done"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="mvs">שמירה</button></div>`, (s, close) => {
    orgField($('#mvo', s), { kinds: ['group', 'company', 'end_client'], add: 'company', onPick: x => { to = x?.client || null; } });
    $('#mvs', s).onclick = async () => {
      if (!to) return toast('לבחור ארגון מהרשימה');
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const b = $('#mvs', s); b.disabled = true;
      const { data, error } = await sb.rpc('contact_move', { p_contact: c.id, p: { client_id: to.id, role: $('#mvr', s).value.trim() } });
      b.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
      if (data?.ok === false) return toast(missTxt(data) || 'לא נשמר', 2600, 'error');
      close(); toast(`נשמר · נפתחה משימת מעקב${data.open_opps ? ` · עדיין מופיע ב-${data.open_opps} לידים פתוחים` : ''}`, 3200, 'success');
      after && after(data.id);
    };
  });
}

// ---------- ארגונים באתר ----------
export const SITE_ROLES = [['owner', 'בעלים / מפעיל'], ['manager', 'ניהול / אחזקה'], ['payer', 'משלם'], ['recipient', 'מקבל שירות']];
const sroleName = k => (SITE_ROLES.find(x => x[0] === k) || [])[1] || '';
// מחזיר false כש-209 עוד לא בשרת. ctx: { siteId, names, onChange }
export async function renderSiteOrgs(box, ctx) {
  if (!box) return false;
  const { data, error } = await sb.from('site_orgs').select('client_id,role').eq('site_id', ctx.siteId).is('removed_at', null);
  if (error) return false;
  const ids = [...new Set((data || []).map(x => x.client_id))], names = { ...(ctx.names || {}) };
  const need = ids.filter(id => !names[id]);
  if (need.length) ((await sb.from('clients').select('id,name').in('id', need)).data || []).forEach(c => { names[c.id] = c.name; });
  const O = ids.map(id => ({ id, name: names[id] || 'ארגון', roles: (data || []).filter(x => x.client_id === id).map(x => x.role)
    .sort((a, b) => SITE_ROLES.findIndex(r => r[0] === a) - SITE_ROLES.findIndex(r => r[0] === b)) }))
    .sort((a, b) => SITE_ROLES.findIndex(r => r[0] === a.roles[0]) - SITE_ROLES.findIndex(r => r[0] === b.roles[0]));
  const E = isPartner();
  box.innerHTML = `<section class="stack ct-sec"><div class="sh-row"><h3 class="sh grow">ארגונים באתר</h3>${E ? `<button class="chip sm" data-oadd type="button">${icon('plus', 14)} ארגון</button>` : ''}</div>
    <div id="soadd" hidden><label class="field">ארגון<input id="soi" placeholder="חיפוש חברה" autocomplete="off"></label></div>
    <div class="list">${O.map((o, i) => `<div class="lrow"><span class="grow"><a class="so-a" href="#/client/${o.id}/sites"><b>${esc(o.name)}</b></a><span class="op-tags">${o.roles.map(r => `<span class="sx-tag">${esc(sroleName(r))}</span>`).join(' ')}</span></span>${E ? `<button class="chip sm" data-or="${i}" type="button">תפקיד</button>` : ''}</div>`).join('') || '<div class="empty-line">אין ארגונים משויכים</div>'}</div></section>`;
  const re = () => { renderSiteOrgs(box, ctx); ctx.onChange && ctx.onChange(); };
  $$('[data-or]', box).forEach(b => b.onclick = () => siteRoleSheet(ctx.siteId, O[+b.dataset.or], re));
  $('[data-oadd]', box) && ($('[data-oadd]', box).onclick = () => { $('#soadd', box).hidden = false; const inp = $('#soi', box); inp.focus();
    orgField(inp, { kinds: ['group', 'company', 'end_client'], add: 'company', onPick: x => { if (x?.client) siteRoleSheet(ctx.siteId, { id: x.client.id, name: x.client.name, roles: [] }, re); } }); });
  return true;
}
function siteRoleSheet(siteId, o, after) {
  const on = new Set(o.roles); let dirty = false;
  sheet(`<h3>${esc(o.name)}</h3><p class="small muted">מה התפקיד שלו באתר? אפשר כמה.</p>
    <div class="chips">${SITE_ROLES.map(([k, l]) => `<button type="button" class="chip" data-r="${k}" aria-pressed="${on.has(k)}">${l}</button>`).join('')}</div>
    <div class="row-btns"><button class="btn primary" data-close>סיום</button></div>`, (s, close) => {
    $$('[data-r]', s).forEach(b => b.onclick = async () => {
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const k = b.dataset.r, want = !on.has(k); b.disabled = true;
      const { error } = await sb.rpc('site_org_role', { p_site: siteId, p_client: o.id, p_role: k, p_on: want });
      b.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
      want ? on.add(k) : on.delete(k); b.setAttribute('aria-pressed', want); dirty = true;
    });
    $$('[data-close]', s).forEach(b => b.onclick = () => { close(); if (dirty) after && after(); });
  });
}
