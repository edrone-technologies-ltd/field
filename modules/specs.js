// מודול אפיונים: אתרים ← מבנים ← טופס אפיון למבנה שלם.
import { sb, state, can, isManager, isPartner, isRep, cache, enqueue, signedUrls, pendingPhotos, $, $$, esc, nf, toast, zoom, contactCard, bindCopy, icon, ask, dm, navButtons, sheet, replaceHash, goUp, thumbUrls , folderGrid, coverArt, coverFor, backBtn, confirmBox, isoDay, dayLabel, heAnd } from '../lib/core.js';
import { mon, seesMoney, hasSales } from '../lib/core.js';
import { hideMoneyText } from '../lib/core.js';
import { shrink } from '../lib/store.js';
import { airBtn } from '../lib/wx.js';
import { errText } from '../lib/audit.js';
import * as MIC from '../lib/mic.js';
// כסף לא מוצג למי שאין לו כספים (מנהל תפעול): משפטים בטקסט חופשי ממאנדי עם סכום/מע״מ/חשבונית/תנאי תשלום יורדים
const noMoney = t => hideMoneyText(t) || null;   // core.js — אותו כלל בכל האפליקציה

const WASHED = ['עד חצי שנה', 'חצי שנה עד שנה', 'שנה עד שנתיים', 'מעל שנתיים', 'לא נשטף מעולם', 'לא ידוע'];
const DENS = ['נמוכה', 'בינונית', 'גבוהה'];
const MAT = ['Assert Lemon', 'Topax', 'מסיר צמנט', 'מים בלבד', 'אחר'];
const MAT_DEF = 'Assert Lemon', MAT_HEAVY = 'Topax';   // חלונות/חזיתות → Assert Lemon; עובש ולכלוך כבד → Topax; מסיר צמנט — רק בחריג
const METHOD = ['רחפן', 'סנפלינג', 'משולב'];
const TOGS = [['docking', 'אזורי עגינה'], ['secure_storage', 'אחסון ציוד מאובטח']];
// שטח ולוגיסטיקה (specs.site_ops, 096) — זורם לתכנית: מכלית/גנרטור/תיאומים = משימות הכנה ביום 1, סיכונים = דגשים
const OPS1 = [['water', 'מים', ['ברז באתר', 'הידרנט', 'מכלית']], ['power', 'חשמל', ['שקע באתר', 'גנרטור']],
  ['access', 'גישה לרכב', ['עד המבנה', 'חניה קרובה', 'רחוק — סחיבה']], ['launch', 'נקודת המראה', ['קרקע', 'גג', 'חניון']]];
const PERMITS = ['אישור כניסה', 'ביטחון / קב״ט', 'ועד / הנהלה', 'סגירת מדרכה', 'עבודה בגובה', 'ליווי באתר'];
const HAZ = ['הולכי רגל', 'קווי חשמל', 'עצים', 'גגונים / זכוכית', 'רכבים חונים', 'כביש סמוך', 'דיירים / חלונות'];
const AIR = ['פתוח', 'נדרש תיאום', 'מוגבל'];
const AIR_L = { 'מוגבל': 'אזור אסור / מוגבל' };
// 477: אזור אסור / מוגבל: כל גוף מפקח = בקשה נפרדת שמוגשת בביצוע, ואישור סמנכ״ל התפעול לפני יום רחפן
export const AIR_AUTH = ['רת״א', 'חיל האוויר', 'רשות שדות התעופה', 'משטרה', 'גורם ביטחוני באתר', 'נמל / רשות הספנות'];
const FACES = ['צפון', 'מזרח', 'דרום', 'מערב'];
const WINDOW = ['רגיל', 'רק בוקר', 'רק אחה״צ', 'אחרי שעות פעילות'];
const fmtD = v => v ? `${nf(v)} ${v === 1 ? 'יום' : 'ימים'}` : 'ימים?';
const HEB = 'אבגדהוזחטיכלמנסעפצקרשת';
export const optLabel = i => `אפשרות ${HEB[i] || i + 1}׳`;   // אפשרויות הצעה: א׳ = ההצעה הבסיסית
const STAT = { new: ['', 'לא מולא'], draft: ['warn', 'טיוטה'], done: ['ok', 'הושלם'] };
// 435: אפיון שזוהה כבוצע (ימים / תמונות / הערות) והסוקר עוד לא סימן "הושלם" — הליד כבר עבר ל"אפיון בוצע"; "סיום אפיון" מוריד את הדגל
const statOf = x => x?.auto_unapproved && x.status !== 'done' ? ['warn', 'בוצע, לא אושר ע״י הסוקר'] : STAT[x?.status || 'new'];
async function markAuto(data) {
  const ids = (data?.buildings || []).map(b => b.spec?.id).filter(Boolean); if (!ids.length) return;
  const { data: A } = await sb.from('spec_survey_auto').select('spec_id').in('spec_id', ids).then(r => r, () => ({ data: [] }));   // לפני 435: אין טבלה = אין דגל
  const S = new Set((A || []).map(x => x.spec_id)); data.buildings.forEach(b => { if (b.spec) b.spec.auto_unapproved = S.has(b.spec.id); });
}

// ---------- נתונים (עם מטמון לעבודה בלי קליטה) ----------
const SITES_SEL = 'id,slug,name,subtitle,cover_path,contact_name,contact_phone,group_word,classification,kind,site_lead_private(lead_group,lead_stage,lead_owner),visit_date,service,merged_into,monday_spec_item_id,lat,lng,buildings(id,specs(status,days_expected)),projects(status_label,monday_group,closed_summary)';
let hasArch = true, hasSV = true, hasVW = true;   // לפני מיגרציה 147 אין sites.archived_at, לפני 157 אין שעת סיור, לפני 165 אין כמה מאפיינים — בודקים פעם אחת לטעינה, ואז בלי
async function fetchSites() {
  try {
    const q = () => sb.from('sites').select(SITES_SEL + (hasArch ? ',archived_at' : '') + (hasSV ? ',visit_time,visit_by' : '') + (hasSV && hasVW ? ',visit_with' : '')).eq('is_active', true).order('name');
    let { data, error } = await q();
    if (error && hasVW && /visit_with/.test(error.message || '')) { hasVW = false; ({ data, error } = await q()); }
    if (error && hasSV && /visit_(time|by)/.test(error.message || '')) { hasSV = false; ({ data, error } = await q()); }
    if (error && hasArch && /archived_at/.test(error.message || '')) { hasArch = false; ({ data, error } = await q()); }
    if (error) throw error;
    data = [...new Map(data.map(x => [x.id, leadPriv(x)])).values()];   // אתר אחד = שורה אחת
    await cache.set('sites', data); return data;
  } catch { return (await cache.get('sites')) || []; }
}
// sites בלי select('*'): מ-db/184 ל-authenticated יש SELECT לפי עמודה, וכל העמודות חוץ מ-spec_margin (מרווח, שותפים בלבד דרך site_spec_margins).
// עמודה חדשה ב-sites: להוסיף כאן וגם grant select (col) on public.sites to authenticated במיגרציה שלה.
const SITE_COLS = 'id,slug,name,subtitle,client_id,address,lat,lng,contact_name,contact_phone,classification,access_notes,group_word,cover_path,is_active,created_at,kind,monday_lead_id,lead_stage,lead_group,visit_date,lead_owner,lead_notes,scope_text,geo_source,geo_at,geo_by,map_path,monday_spec_item_id,spec_pushed_at,spec_photos_synced,spec_facade_synced,merged_into,service,pilot_project_item,geo_query,geo_tried_at,access_auto,archived_at,archived_reason,archived_by,visit_time,visit_by,visit_dirty,visit_pushed,visit_pushed_at,visit_with,end_client_id';
const SITE_FULL = SITE_COLS + ',site_lead_private(lead_notes,lead_stage,lead_group,lead_owner),buildings(*,plan_images(*),specs(*))';   // כולל sites.service — מה מוצג בטופס. מידע הליד בטבלה נפרדת (db/150): RLS מחזיר רק למנהל
const leadPriv = x => { Object.assign(x, { lead_notes: null, lead_stage: null, lead_group: null, lead_owner: null }, [].concat(x.site_lead_private || [])[0] || {}); delete x.site_lead_private; return x; };
const prepSite = data => { leadPriv(data); data.buildings.sort((a, b) => a.sort - b.sort);
  data.buildings.forEach(b => { b.plan_images.sort((x, y) => x.sort - y.sort); b.spec = b.specs?.[0] || b.specs || null; }); return data; };
// 434: בטבלה הסכום בטקסט החופשי שמור מוסווה ([סכום]). לשותף בלבד: המקור, לשדות שעדיין תואמים (text_private_for). שרת בלי 434: נשאר כמו שהוא
async function origFor(sites) {
  if (!isPartner() || !sites.length) return;
  const put = async (tbl, list) => {
    for (let i = 0; i < list.length; i += 200) {
      const part = list.slice(i, i + 200);
      const { data, error } = await sb.rpc('text_private_for', { p_tbl: tbl, p_ids: part.map(x => x.id) });
      if (error) return;
      const m = new Map((data || []).map(r => [r.row_id, r.patch]));
      part.forEach(x => { if (m.has(x.id)) Object.assign(x, m.get(x.id)); });
    }
  };
  try {
    await put('sites', sites);
    await put('specs', sites.flatMap(s => s.buildings.map(b => b.spec).filter(Boolean)));
  } catch { /* בלי קליטה / שרת ישן: הטקסט המוסווה */ }
}
async function fetchSite(slug) {
  try {
    const { data, error } = await sb.from('sites').select(SITE_FULL).eq(/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(slug) ? 'id' : 'slug', slug).single();   // קישור לפי מזהה (שולחן ניהול, Ctrl+K) עובד גם הוא
    if (error) throw error;
    prepSite(data); await origFor([data]); await markAuto(data); await cache.set('site:' + slug, data); return data;
  } catch { return await cache.get('site:' + slug); }
}
// עבודה בלי קליטה: פרטי הלידים שלפני סיור נשמרים בטלפון מראש (שאילתה אחת, אותו מטמון של fetchSite)
async function prefetchSites(slugs) {
  if (!navigator.onLine || !slugs.length) return;
  try {
    const { data, error } = await sb.from('sites').select(SITE_FULL).in('slug', slugs);
    if (error) throw error;
    const list = (data || []).map(prepSite); await origFor(list);
    for (const x of list) await cache.set('site:' + x.slug, x);
  } catch { /* בלי קליטה — נשאר מה שיש */ }
}

// ---------- רשימת אפיונים: רק "לסיור ואפיון" ו"ממתין להצעה" ----------
// המקום של כל אתר נקבע בשרת מעובדות באפליקציה (spec_place, db/183) — לא מהקבוצה במאנדי. כל פריט במקום אחד:
// הצעה שנשלחה ← מכירות · הצעות במעקב; פרויקט פתוח ← תפעול; הסתיים ← פרויקטים; סגור ← ארכיון; ליד בלי סיור ← לידים חדשים.
// אפיון ריק לא מוצג (ולא נמחק). מה שלא כאן נמצא בחיפוש: "איפה הוא?" מראה את המקום עם קישור.
const PLACE = { survey: 'לסיור ואפיון', await_quote: 'ממתין להצעה', new: 'מכירות · לידים חדשים', quotes: 'מכירות · הצעות',
  await_client: 'מכירות · ממתין להחלטת לקוח', hold: 'מכירות · בהמתנה', archive: 'מכירות · ארכיון', project: 'תפעול · פרויקטים',
  finished: 'פרויקטים · הסתיימו', idle: 'אתר בלי פעילות פתוחה' };
const IN_SPECS = ['survey', 'await_quote'];
const SALES_PLACE = new Set(['new', 'quotes', 'await_client', 'hold', 'archive']);
async function fetchPlaces() {
  try { const { data, error } = await sb.rpc('spec_places'); if (error) throw error; await cache.set('spec_places', data); return data || []; }
  catch { return (await cache.get('spec_places')) || null; }   // null = אין מהשרת ואין מטמון → חישוב מקומי חלקי
}
export async function renderSites(el) {
  el.innerHTML = `<header class="phead"><a class="back" href="#/menu" aria-label="חזרה">${icon('back', 20)}</a><h1>אפיונים</h1></header>
    <input type="search" class="search" id="sq" placeholder="חיפוש ליד, לקוח או אתר"><div id="sl" class="stack lg"><div class="skel"></div><div class="skel"></div></div>`;
  const HUB = import('../lib/hub.js');
  let [sites, places, hub] = await Promise.all([fetchSites(), fetchPlaces(), HUB.then(m => m.loadHub()).catch(() => [])]);
  // 496: אפיון מוכר לפי כל השמות שלו (הליד, הלקוח, איש הקשר), לא רק לפי שם האתר
  const { hubFind, nameOf, specDone } = await HUB, HR = new Map(); (hub || []).forEach(r => { if (r.site && (!HR.has(r.site) || HR.get(r.site).stage === 'lost')) HR.set(r.site, r); });
  const known = s => { const r = HR.get(s.id); return r ? nameOf(r) : ''; };
  let urls = await signedUrls('plans', sites.map(s => s.cover_path).filter(Boolean));
  const spec = b => b.specs?.[0] || b.specs;
  const st = s => { const n = s.buildings.length, done = s.buildings.filter(b => spec(b)?.status === 'done').length, draft = s.buildings.some(b => spec(b)?.status === 'draft'); return { n, done, draft }; };
  const draft = s => s.buildings.some(b => spec(b)?.status === 'draft');
  // לפני מיגרציה 183 / בלי קליטה ובלי מטמון: רק העובדות שיש בטלפון (בלי הזדמנויות והצעות). אפיון שלא התחיל = לא מוצג
  const closedP = x => x.monday_group === 'group_mm5052gw' || /^הסתיים|שולם|פיילוט הסתיים/.test(x.status_label || '') || x.closed_summary;
  const local = s => { const { n, done, draft } = st(s), P = s.projects || [];
    if (s.archived_at) return 'archive'; if (P.some(x => !closedP(x))) return 'project'; if (P.length) return 'finished';
    if (n && done === n) return 'await_quote'; if (draft || done || s.visit_date) return 'survey'; return s.kind === 'lead' ? 'new' : 'idle'; };
  let P = new Map((places || []).map(x => [x.site_id, x]));
  const placeOf = s => s.merged_into ? 'merged' : places ? P.get(s.id)?.place || null : local(s);
  const GROUPS = [['survey', 'לסיור ואפיון'], ['await_quote', 'ממתין להצעה']];
  // תאריך הסיור כתווית: היום / מחר / עבר בלי אפיון
  const today = new Date().toLocaleDateString('en-CA'), tmrw = new Date(Date.now() + 864e5).toLocaleDateString('en-CA');
  const visitPill = d => !d ? null : d === today ? ['סיור היום', 'ok'] : d === tmrw ? ['סיור מחר', 'ok'] : d < today ? ['סיור עבר', 'warn'] : ['סיור ' + dm(d), ''];
  const folder = (s, k) => { const { n, done, draft } = st(s), lead = s.kind === 'lead';
    const vp = k === 'survey' && lead && !done && !draft ? visitPill(s.visit_date) : null;
    // בתהליך → ישר לטופס; הושלם → סיכום האתר
    // אפיון שעוד לא התחיל: לחיצה פותחת קודם "קביעת תאריך / לאפיין עכשיו" (דיווח טל 01/11)
    const plan = canPlanVisit() && k === 'survey' && notStarted(s) && s.visit_date !== today;   // ביום הסיור: ישר לטופס, בלי חלון ביניים
    return { href: lead && n === 1 && !done ? `#/b/${s.slug}/${s.buildings[0].id}` : '#/site/' + s.slug, data: plan ? `data-sv="${esc(s.slug)}"` : '', img: coverFor(s, s.cover_path && urls[s.cover_path]), title: known(s) || s.name,
      sub: lead ? [known(s) && known(s) !== s.name ? s.name : '', s.contact_name, s.service].filter(Boolean).join(' · ') : `${n} מבנים`,
      pill: vp ? vp[0] : n > 1 ? `${done}/${n}` : k === 'await_quote' ? 'בוצע' : draft || done ? 'בתהליך' : '',
      tone: vp ? vp[1] : k === 'await_quote' ? 'ok' : done || draft ? 'warn' : '' }; };
  // "איפה הוא?" — פריט שחיפשו ונמצא במקום אחר: המקום וקישור (מכירות: רק להנהלה). ליד חדש — אפשר לקבוע סיור מכאן
  const admin = state.salesAccess === 'partner' || state.salesAccess === 'rep';   // מכירות: שותפים ואיש מכירות (my_sales_access)
  const where = (q, shown) => {
    const all = places || sites.map(s => ({ site_id: s.id, slug: s.slug, name: s.name, place: placeOf(s), ref_slug: s.slug }));
    const hid = new Set(hubFind(hub || [], q).map(r => r.site)), hits = all.filter(x => !shown.has(x.site_id) && ((x.name || '').includes(q) || hid.has(x.site_id)) && x.place && x.place !== 'merged').slice(0, 12);
    if (!hits.length) return '';
    return `<section class="stack"><div class="sh-row"><h3 class="sh">איפה הוא?</h3><span class="count">${hits.length}</span></div><div class="list">${hits.map(x => {
      const merged = x.ref_slug && x.ref_slug !== x.slug, s = sites.find(y => y.id === x.site_id);
      const href = IN_SPECS.includes(x.place) || !SALES_PLACE.has(x.place) || (s && s.buildings.some(b => spec(b)?.status === 'done')) ? '#/site/' + (x.ref_slug || x.slug) : admin ? (x.place === 'quotes' ? '#/sales/quotes' : '#/sales/funnel') : '';
      const sv = x.place === 'new' && canPlanVisit() && s && !merged;
      const sub = (merged ? 'אוחד לאתר אחר · ' : '') + (PLACE[x.place] || '');
      return `<${href ? `a href="${esc(href)}"` : 'div'} class="item"><span class="t"><b>${esc((s && known(s)) || x.name)}</b><small>${esc([s && known(s) && known(s) !== x.name ? x.name : '', sub].filter(Boolean).join(' · '))}</small></span>${sv ? `<button class="chip" type="button" data-svw="${esc(s.slug)}">קביעת סיור</button>` : href ? `<span class="chev">${icon('chev', 18)}</span>` : ''}</${href ? 'a' : 'div'}>`; }).join('')}</div></section>`;
  };
  const draw = q => {
    const hit = q ? new Set(hubFind(hub || [], q).map(r => r.site)) : null, list = sites.filter(s => !q || hit.has(s.id) || (s.name + ' ' + (s.contact_name || '')).includes(q));
    const shown = new Set();
    // 496: אפיון שהסתיים לא נעלם כשהעבודה עוברת לפיילוט / הצעה / פרויקט
    const since = new Date(Date.now() - 14 * 864e5).toISOString(), rec = q ? [] : [...HR.values()].filter(r => specDone(r) && r.spec.at >= since).sort((a, b) => b.spec.at.localeCompare(a.spec.at)).slice(0, 8);
    const recent = rec.length ? `<section class="stack"><div class="sh-row"><h3 class="sh">אופיינו לאחרונה</h3><span class="count">${rec.length}</span></div><div class="list">${rec.map(r => `<a class="lrow" href="${r.spec.b ? `#/b/${esc(r.slug)}/${esc(r.spec.b)}` : '#/site/' + esc(r.slug)}"><span class="grow"><b>${esc(nameOf(r))}</b><small>${esc([dm(isoDay(new Date(r.spec.at))), r.spec.days ? Math.ceil(r.spec.days - 1e-3) + ' ימי עבודה' : '', r.opp && !r.q?.at ? 'עוד בלי הצעה' : ''].filter(Boolean).join(' · '))}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div></section>` : '';
    const html = recent + GROUPS.map(([k, t]) => { const g = list.filter(s => placeOf(s) === k); g.forEach(s => shown.add(s.id)); if (!g.length) return '';
      // לסיור: בתהליך קודם, אחר כך לפי תאריך הסיור הקרוב (סיורים שעברו בסוף הרשימה של המתוזמנים)
      if (k === 'survey') { const key = s => draft(s) ? '0' : !s.visit_date ? '3' : s.visit_date >= today ? '1' + s.visit_date : '2' + s.visit_date; g.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0); }
      return `<section class="stack"><div class="sh-row"><h3 class="sh">${t}</h3><span class="count">${g.length}</span></div>${folderGrid(g.map(x => folder(x, k)))}</section>`; }).join('');
    $('#sl').innerHTML = (html + (q ? where(q, shown) : '')) || `<div class="empty-line">${q ? 'לא נמצא' : 'אין אפיונים פתוחים'}</div>`;
    // אחרי קביעת סיור המקום והטופס השתנו בשרת (ensure_spec) — טוענים שוב את שניהם
    const plan = (slug, href) => { const s = sites.find(x => x.slug === slug); if (s) visitSheet(s, href, async () => { cache.set('sites', sites); draw($('#sq').value.trim());
      if (!navigator.onLine) return; [sites, places] = await Promise.all([fetchSites(), fetchPlaces()]); P = new Map((places || []).map(x => [x.site_id, x]));
      urls = await signedUrls('plans', sites.map(x => x.cover_path).filter(Boolean)); draw($('#sq').value.trim()); }); };
    $$('[data-sv]', $('#sl')).forEach(a => a.onclick = e => { e.preventDefault(); plan(a.dataset.sv, a.getAttribute('href')); });
    $$('[data-svw]', $('#sl')).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); plan(b.dataset.svw, '#/site/' + b.dataset.svw); });
  };
  $('#sq').oninput = e => draw(e.target.value.trim());
  draw('');
  // הקרובים לסיור קודם (עם תאריך סיור), עד 15
  const near = sites.filter(s => s.kind === 'lead' && placeOf(s) === 'survey').sort((a, b) => (a.visit_date || '9') < (b.visit_date || '9') ? -1 : 1).slice(0, 15);
  setTimeout(() => prefetchSites(near.map(s => s.slug)), 1200);
}


// ---------- סיור אפיון: קביעת תאריך לפני האפיון (דיווח טל 01/11, db/157) ----------
// התאריך נכנס ללוח השיבוץ כסיור (לא יום שטח), נדחף ל"תאריך סיור אפיון" בליד במאנדי, ומי ששובץ מקבל התראה.
// "לאפיין עכשיו" = מה שהיה עד היום (הטופס נפתח מיד)
const canPlanVisit = () => isManager() || can('specs');
const notStarted = s => !!s.buildings.length && s.buildings.every(b => { const x = b.specs?.[0] || b.specs; return !x || x.status === 'new'; });
const HM = t => t ? String(t).slice(0, 5) : '';
let surveyorsP = null;   // מי יכול לאפיין — מהשרת (spec_surveyors → can_do_specs: מודול אפיונים לפי תפקיד או אישית, db/157). נטען פעם אחת
const surveyors = () => surveyorsP ||= sb.rpc('spec_surveyors').then(r => r.data || [], () => []);
// תפוס באותו יום (יום שטח / היעדרות) — רמז ליד השם, לא חסימה
async function busyOn(d) {
  const [{ data: w }, { data: a }] = await Promise.all([
    sb.from('work_days').select('crew_lead_id,work_day_crew(user_id)').eq('day', d).neq('status', 'cancelled').then(r => r, () => ({ data: [] })),
    sb.from('absences').select('user_id').in('status', ['pending', 'approved']).lte('date_from', d).gte('date_to', d).then(r => r, () => ({ data: [] }))]);
  const m = new Map(); (a || []).forEach(x => m.set(x.user_id, 'בהיעדרות'));
  (w || []).forEach(x => [x.crew_lead_id, ...(x.work_day_crew || []).map(c => c.user_id)].forEach(u => u && !m.has(u) && m.set(u, 'ביום שטח')));
  return m;
}
// db/194: "סיור אפיון: חובה לבחור סוקר" (hint visit_by_required) → הנוסח של המסך, לא ההודעה הגולמית
const visitByErr = e => !!e && (e.hint === 'visit_by_required' || /חובה לבחור סוקר|visit_by_required/.test(String(e.message || '')));
async function visitSheet(s, href, after) {
  const T = await surveyors(), me = state.profile?.id;
  // שם פרטי; כששניים חולקים אותו שם פרטי — גם האות הראשונה של שם המשפחה ("נועה כ׳")
  const fn = u => (u?.full_name || '').split(' ')[0], dup = u => T.filter(x => fn(x) === fn(u)).length > 1;
  const label = u => !u ? '' : dup(u) ? `${fn(u)} ${((u.full_name || '').split(' ')[1] || '').slice(0, 1)}׳`.replace(/ ׳$/, '') : fn(u);
  const first = id => label(T.find(u => u.id === id));
  // מי מאפיין (db/165: כמה). לפני המיגרציה — visit_by בלבד
  const withOf = () => s.visit_with?.length ? s.visit_with : s.visit_by ? [s.visit_by] : [];
  const names = ids => heAnd(ids.map(first).filter(Boolean));
  const when = () => [dayLabel(s.visit_date), HM(s.visit_time), names(withOf())].filter(Boolean).join(' · ');
  // לאפיין עכשיו: ליד בלי טופס (monday-sync כבר לא יוצר טופס ריק לכל ליד, db/183) — הטופס נפתח כאן, ואז ישר אליו
  const now = async close => { close();
    if (s.buildings?.length || !navigator.onLine) { location.hash = href; return; }
    const { data: b, error } = await sb.rpc('ensure_spec', { site: s.id });
    location.hash = !error && b ? `#/b/${s.slug}/${b}` : href; };
  // שלב 1: שתי אפשרויות (או התאריך שנקבע + שינוי)
  const choose = () => sheet(`<h3>${esc(s.name)}</h3>
    ${s.visit_date ? `<div class="svwhen"><span class="mic">${icon('clipboard', 19)}</span><span class="grow"><small>סיור אפיון</small><b>${esc(when())}</b></span><button class="chip" type="button" id="svch">שינוי</button></div>`
      : `<button class="btn primary block" type="button" id="svch">${icon('calendar', 18)} קביעת תאריך אפיון</button>`}
    <button class="btn ${s.visit_date ? 'primary' : 'ghost'} block" type="button" id="svnow">${icon('clipboard', 18)} לאפיין עכשיו</button>`, (sh, close) => {
    $('#svnow', sh).onclick = () => now(close);
    $('#svch', sh).onclick = () => form();
  });
  // שלב 2: תאריך, שעה, מי (לא חובה)
  const form = () => {
    const t0 = isoDay(); let picks = [...withOf()];   // לפי סדר הבחירה — הראשון נשמר גם כ-visit_by
    sheet(`<h3>קביעת תאריך אפיון</h3><div class="small muted">${esc(s.name)}</div>
      <div class="row"><label class="field grow">תאריך<input type="date" id="svd" min="${t0}" value="${esc(s.visit_date && s.visit_date >= t0 ? s.visit_date : '')}"></label>
        <label class="field grow">שעה<input type="time" id="svt" step="900" value="${esc(HM(s.visit_time))}"></label></div>
      ${T.length ? `<div class="field"><span>מי יוצא לסיור <span class="muted">· אפשר כמה</span></span><div class="chips" id="svw" role="group">${T.map(u => `<button type="button" class="chip" data-u="${esc(u.id)}" aria-pressed="${picks.includes(u.id)}"><span>${esc(label(u))}</span><small class="why"></small></button>`).join('')}</div></div>` : ''}
      <small class="svneed" id="svneed" hidden>${icon('alert', 13)}<span>בחר מי יוצא לסיור</span></small>
      <div class="row-btns">${s.visit_date ? '<button class="btn ghost" type="button" id="svrm">הסרת התאריך</button>' : '<button class="btn ghost" data-close>ביטול</button>'}<button class="btn primary" type="button" id="svok">שמירה</button></div>`, (sh, close) => {
      // תאריך בלי סוקר = לא נשמר (השרת דוחה מ-194). הכפתור מושבת וההסבר גלוי
      const gate = () => { const need = !!$('#svd', sh).value && !picks.length; $('#svok', sh).disabled = need; $('#svneed', sh).hidden = !need; };
      const hint = async () => { const d = $('#svd', sh).value; $$('.why', sh).forEach(x => x.textContent = ''); if (!d) return;
        const m = await busyOn(d).catch(() => new Map()); if ($('#svd', sh)?.value !== d) return;
        $$('[data-u]', sh).forEach(c => { const w = m.get(c.dataset.u); $('.why', c).textContent = w ? ' · ' + w : ''; }); };
      $('#svd', sh).onchange = () => { hint(); gate(); }; $('#svd', sh).oninput = gate; hint(); gate();
      $$('[data-u]', sh).forEach(c => c.onclick = () => { const u = c.dataset.u;
        if (picks.includes(u)) picks = picks.filter(x => x !== u); else if (picks.length >= 4) return toast('עד 4 מאפיינים לסיור'); else picks.push(u);
        c.setAttribute('aria-pressed', picks.includes(u)); gate(); });
      const save = async (d, btn) => {
        if (!navigator.onLine) return toast('קביעת תאריך דורשת קליטה');
        if (btn.disabled) return; btn.disabled = true;
        const t = d ? $('#svt', sh).value || null : null, us = d ? [...picks] : [];
        // לפני מיגרציה 165 — הגרסה עם מאפיין אחד
        const { error } = await sb.rpc('set_spec_visit', hasVW ? { s: s.id, d, t, us } : { s: s.id, d, t, u: us[0] || null });
        if (error) { btn.disabled = false; if (visitByErr(error)) { gate(); return toast('בחר מי יוצא לסיור', 3000, 'error'); } return toast(errText(error, 'לא נשמר — נסו שוב'), 4000); }
        const before = withOf(), told = us.filter(u => u !== me && !before.includes(u));   // השרת מודיע רק למי שנוסף
        if (d) await sb.rpc('ensure_spec', { site: s.id }).then(() => {}, () => {});   // סיור ← טופס מוכן (לפני 183 אין פונקציה — מתעלמים)
        Object.assign(s, { visit_date: d, visit_time: t, visit_with: hasVW ? us : us.slice(0, 1), visit_by: us[0] || null }); close(); after?.();
        toast(!d ? 'התאריך הוסר' : told.length ? `נקבע · ${names(told)} ${told.length > 1 ? 'קיבלו' : 'קיבל'} הודעה` : 'נקבע · מופיע בלוח השיבוץ', 2400, 'success');
      };
      $('#svok', sh).onclick = e => { const d = $('#svd', sh).value; if (!d) return toast('בחרו תאריך'); if (!picks.length) return gate();
        if (new Date(d + 'T12:00').getDay() === 6) return toast('לא עובדים בשבת'); save(d, e.currentTarget); };
      const rm = $('#svrm', sh); if (rm) rm.onclick = () => save(null, rm);   // הפיך — קובעים שוב באותו מקום
    }, { back: choose });
  };
  choose();
}

// ---------- מיקום האתר (כפתור אחד לאתר) — לתחזית ולמתכנן השמש בביצוע ----------
// ---------- מפת אתר (תצ״א / מפת מתחם): אחת לאתר, בראש העמוד ----------
// אתר מסווג (ADR 0008, שלב 0): בלי מצלמה ובלי העלאת מפה באפיון, והקואורדינטות לא יוצאות ל-OSRM ולתחזית בדיוק מלא. לא מוחקים מה שכבר קיים
const restricted = s => s?.classification === 'restricted';
const canShoot = s => can('specs') && !restricted(s);
const siteMapHtml = s => (s.map_path || canShoot(s)) ? `<div class="card sitemap" id="sitemap"><div class="skel"></div></div>` : '';
async function bindSiteMap(s, after) {
  const box = $('#sitemap'); if (!box) return;
  const url = s.map_path ? (await signedUrls('plans', [s.map_path]))[s.map_path] : '';
  box.innerHTML = url ? `<button class="smimg" type="button"><img src="${esc(url)}" alt="מפת האתר"></button><div class="row"><b class="grow">מפת האתר</b>${canShoot(s) ? '<label class="chip">החלפה<input type="file" accept="image/*" hidden></label>' : ''}</div>`
    : !canShoot(s) ? '' : `<label class="row addmap"><span class="mic">${icon('pin', 19)}</span><span class="grow"><b>מפת האתר</b></span><span class="chip">העלאה</span><input type="file" accept="image/*" hidden></label>`;
  const im = $('.smimg', box); if (im) im.onclick = () => zoom(url, 'מפת האתר · ' + s.name);
  const inp = $('input[type=file]', box);
  if (inp) inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (!navigator.onLine) return toast('העלאת מפה דורשת קליטה');
    toast('מעלה…');
    try {
      const blob = await shrink(f, 2400), path = `${s.id}/site-map-${Date.now()}.jpg`;
      const { error } = await sb.storage.from('plans').upload(path, blob, { contentType: 'image/jpeg' }); if (error) throw error;
      const { error: e2 } = await sb.rpc('set_site_map', { s: s.id, path }); if (e2) throw e2;
      s.map_path = path; await cache.set('site:' + s.slug, s); toast('המפה נשמרה'); after ? after() : bindSiteMap(s);
    } catch (e) { toast(errText(e, 'ההעלאה נכשלה — נסו שוב')); }
  };
}

// ---------- כלי אתר בשורה אחת: מפה · ניווט ותחזית · מחיר. כל אחד נפתח בלחיצה — לא תופס את המסך ----------
function siteTools(s, opts = {}) {
  const t = [];
  if (s.map_path || !restricted(s)) t.push(`<button class="stile" type="button" data-st="map">${s.map_path ? '<span class="stimg" id="stmap"></span>' : `<span class="mic">${icon('photo', 19)}</span>`}<b>מפת האתר</b>${s.map_path ? '' : '<small>אין עדיין · העלאה</small>'}</button>`);
  t.push(`<button class="stile ${s.lat ? '' : 'todo'}" type="button" data-st="loc"><span class="mic ${s.lat ? 'ok' : ''}">${icon('pin', 19)}</span><b>${s.lat ? 'ניווט ותחזית' : 'שמירת מיקום'}</b>${s.lat ? '<small>Waze · Maps · 4 ימים</small>' : ''}</button>`);
  if (isManager()) t.push(`<button class="stile" type="button" data-st="task"><span class="mic">${icon('send', 19)}</span><b>משימה לצוות</b><small>${s.contact_name ? 'ליצור קשר עם ' + esc(s.contact_name.split(' ')[0]) : 'מעקב על הליד'}</small></button>`);
  if (isManager() && s.kind === 'lead') t.push(`<button class="stile" type="button" data-st="merge"><span class="mic">${icon('folder', 19)}</span><b>שיוך לאתר קיים</b></button>`);
  if ((can('finance') || isRep()) && opts.price) t.push(`<button class="stile" type="button" data-st="price"><span class="mic">${icon('cash', 19)}</span><b>הערכת מחיר</b><small>${opts.days ? nf(opts.days) + ' ימי עבודה' : 'אחרי הזנת ימים'}</small></button>`);
  return `<div class="stools">${t.join('')}</div>`;
}
function bindSiteTools(s, opts = {}) {
  const box = $('.stools'); if (!box) return;
  if (s.map_path) signedUrls('plans', [s.map_path]).then(u => { const e = $('#stmap'); if (e && u[s.map_path]) e.style.backgroundImage = `url("${u[s.map_path]}")`; });
  $$('[data-st]', box).forEach(b => b.onclick = async () => {
    const k = b.dataset.st;
    if (k === 'map') {
      if (s.map_path) { const u = await signedUrls('plans', [s.map_path]); if (u[s.map_path]) return zoom(u[s.map_path], 'מפת האתר · ' + s.name); }
      sheet(`<h3>מפת האתר</h3>${siteMapHtml(s)}<button class="btn ghost block" data-close>סגירה</button>`, () => bindSiteMap(s, () => location.reload()), { back: null });
    }
    if (k === 'loc') sheet(`<h3>${esc(s.name)}</h3>${siteLocHtml(s)}${s.map_path && canShoot(s) ? `<button class="btn ghost block" id="mapre">${icon('photo', 18)} החלפת מפת האתר</button>` : ''}<button class="btn ghost block" data-close>סגירה</button>`, sh => {
      bindSiteLoc(s); const m = $('#mapre', sh); if (m) m.onclick = () => sheet(`<h3>מפת האתר</h3>${siteMapHtml(s)}<button class="btn ghost block" data-close>סגירה</button>`, () => bindSiteMap(s, () => location.reload()));
    });
    // ליד שכבר אופיין כאתר (או שיש לו פרויקט) — מאחדים לרשומה אחת: הליד יוצא מהרשימות והאפיון מתקשר אליו במאנדי
    if (k === 'merge') {
      const { data: all } = await sb.from('sites').select('id,slug,name,kind,buildings(id)').neq('kind', 'lead').eq('is_active', true).order('name');
      const words = s.name.split(/[\s—–\-,()]+/).filter(w => w.length > 2);
      const score = x => words.filter(w => x.name.includes(w)).length;
      const list = (all || []).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
      return sheet(`<h3 class="sh">שיוך ${esc(s.name)}</h3><input type="search" class="search" id="mq" placeholder="חיפוש אתר">
        <div class="list" id="ml">${list.map(x => `<button class="lrow" data-to="${x.id}" data-slug="${esc(x.slug)}" data-n="${esc(x.name)}"><span class="grow"><b>${esc(x.name)}</b><small>${(x.buildings || []).length} מבנים</small></span></button>`).join('')}</div>`, (sh, close) => {
        $('#mq', sh).oninput = e => $$('[data-n]', sh).forEach(r => r.hidden = e.target.value && !r.dataset.n.includes(e.target.value.trim()));
        $$('[data-to]', sh).forEach(r => r.onclick = async () => {
          if (!(await confirmBox(`לאחד את הליד עם "${r.dataset.n}"?`, { ok: 'איחוד' }))) return;
          r.disabled = true; const { error } = await sb.rpc('merge_lead', { lead: s.id, target: r.dataset.to });
          if (error) { r.disabled = false; return toast(errText(error, 'האיחוד נכשל — נסו שוב')); }
          close(); toast(mon('אוחד — הליד יתעדכן במאנדי', 'אוחד')); location.hash = '#/site/' + r.dataset.slug; });
      });
    }
    if (k === 'task') return (await import('./tasks.js')).newTask({ site: s, title: s.kind === 'lead' ? `ליצור קשר${s.contact_name ? ' עם ' + s.contact_name : ''} ולתאם פגישת אפיון` : '' });
    if (k === 'price') sheet(`<div class="card" id="price"></div><button class="btn ghost block" data-close>סגירה</button>`, () => priceCard(s, opts.days, opts.opts));
  });
}

function siteLocHtml(s) {
  return `<div class="card siteloc" id="siteloc">${s.lat ? `<div class="row"><span class="mic ok">${icon('pin', 19)}</span><span class="grow"><b>מיקום האתר נשמר</b><small class="muted">${s.geo_source === 'manual' ? 'נשמר בשטח' : s.geo_source === 'map' ? 'ננעץ במפה' : 'משוער'}${s.geo_at ? ' · ' + new Date(s.geo_at).toLocaleDateString('he-IL') : ''} · <a href="https://www.google.com/maps?q=${s.lat},${s.lng}" target="_blank" rel="noopener">מפה</a></small></span><button class="chip" id="locset">עדכון</button></div>${navButtons(s.lat, s.lng)}<div id="wx3" class="wx3"></div>`
    : `<div class="row"><span class="mic">${icon('pin', 19)}</span><span class="grow"><b>שמירת מיקום האתר</b></span></div>
      <div class="row-btns"><button class="btn primary" id="locset">אני באתר</button><button class="btn ghost" id="locmap">${icon('pin', 16)} מהמפה</button></div>`}${s.lat ? '<button class="more" type="button" id="locmap">תיקון במפה</button>' : ''}${airBtn('sm')}</div>`;
}
function bindSiteLoc(s) {
  const redraw = () => { const c = $('#siteloc'); if (c) { c.outerHTML = siteLocHtml(s); bindSiteLoc(s); } };
  const mb = $('#locmap'); if (mb) mb.onclick = () => pickOnMap(s, redraw);
  const b = $('#locset'); if (!b) { if (s.lat) wx3(s); return; }
  b.onclick = () => {
    if (!navigator.geolocation) return toast('הטלפון לא תומך במיקום');
    b.disabled = true; b.textContent = 'מאתר…';
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: la, longitude: ln, accuracy } = pos.coords;
      if (accuracy > 300) toast(`דיוק נמוך (${Math.round(accuracy)} מ׳) — כדאי לנסות בחוץ`, 3500);
      const { error } = await sb.rpc('set_site_location', { s: s.id, la, ln, acc: Math.round(accuracy) });
      if (error) { b.disabled = false; b.textContent = 'שמירה'; return toast(errText(error, 'המיקום לא נשמר — נסו שוב')); }
      Object.assign(s, { lat: la, lng: ln, geo_source: 'manual', geo_at: new Date().toISOString() }); toast('מיקום האתר נשמר'); redraw();
    }, () => { b.disabled = false; b.textContent = 'שמירה'; toast('לא התקבלה הרשאת מיקום'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  if (s.lat) wx3(s);
}
// נעיצת מיקום במפה: אותו רכיב כמו בליד (lib/place.js, 461): כתובת או קישור מגוגל / וויז, סיכה, ניווט
async function pickOnMap(s, done) {
  if (restricted(s) && s.lat) return toast('אתר מוגבל — המיקום כבר שמור');   // אריחי מפה ולוויין ממורכזים על האתר = אותה דליפה כמו OSRM
  (await import('../lib/place.js')).placeSheet({ title: s.name, address: s.address || '', lat: s.lat, lng: s.lng }, async p => (await sb.rpc('set_site_location', { s: s.id, la: p.lat, ln: p.lng, acc: null, src: 'map' })).error,
    p => { Object.assign(s, { lat: p.lat, lng: p.lng, geo_source: 'map', geo_at: new Date().toISOString() }); done(); });
}
// תחזית 3 ימים לאתר (רוח ומשבים בשעות העבודה)
async function wx3(s) {
  const box = $('#wx3'); if (!box) return;
  try {
    const rd = x => restricted(s) ? Math.round(+x * 10) / 10 : x;   // אתר מסווג: רמת עיר בלבד
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${rd(s.lat)}&longitude=${rd(s.lng)}&hourly=wind_speed_10m,wind_gusts_10m,precipitation&timezone=Asia%2FJerusalem&forecast_days=4`);
    const h = (await r.json()).hourly; const days = {};
    h.time.forEach((t, i) => { const d = t.slice(0, 10), hr = +t.slice(11, 13); if (hr < 6 || hr > 17) return; const x = days[d] ||= { w: 0, g: 0, r: 0 }; x.w = Math.max(x.w, h.wind_speed_10m[i]); x.g = Math.max(x.g, h.wind_gusts_10m[i]); x.r += h.precipitation[i] || 0; });
    box.innerHTML = Object.entries(days).slice(0, 4).map(([d, x]) => { const bad = x.g >= 35 || x.w >= 25 || x.r >= 2;
      return `<div class="wxd ${bad ? 'bad' : ''}"><b>${new Date(d + 'T12:00').toLocaleDateString('he-IL', { weekday: 'short' })}</b><small>משבים ${Math.round(x.g)}</small>${x.r >= 0.5 ? `<small>גשם ${x.r.toFixed(1)}</small>` : ''}</div>`; }).join('');
  } catch { box.innerHTML = ''; }
}


// ---------- הערכת מחיר (הרשאת כספים בלבד) — לפי הפרמטרים החיים מלוח התמחור במאנדי ----------
const BASE = [31.2203, 34.8041]; // המשרד — תוצרת הארץ 3, באר שבע (db/134)
async function roadKm(lat, lng, noNet = false) {   // noNet: אתר מסווג — קו אווירי בלבד, בלי OSRM
  if (!noNet) try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${BASE[1]},${BASE[0]};${lng},${lat}?overview=false`);
    const j = await r.json(); if (j.routes?.[0]) return { km: j.routes[0].distance / 1000, est: false };
  } catch {}
  const R = 6371, dl = (lat - BASE[0]) * Math.PI / 180, dg = (lng - BASE[1]) * Math.PI / 180;
  const a = Math.sin(dl / 2) ** 2 + Math.cos(BASE[0] * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dg / 2) ** 2;
  return { km: 2 * R * Math.asin(Math.sqrt(a)) * 1.3, est: true }; // קו אוויר × 1.3 כשאין ניתוב
}
export function estimate(P, days, km, margin) {
  const daily = (P.rate_stas + P.rate_uriel) * P.hours_day + P.material_day + P.fuel_day + P.overhead_month / P.days_month / (P.crews || 1);
  const far = km > P.lodging_km;
  const travel = far ? km * 2 * P.km_cost + P.lodging_day * days : km * 2 * P.km_cost * days;
  const cost = daily * days + travel;
  return { daily, travel, far, cost, price: cost / (1 - margin / 100) };
}
// אפשרויות הצעה באתר: שורה לכל אפשרות (א׳ = הבסיס). ימי האתר לאפשרות = שאר המבנים לפי הבסיס + המבנה הזה לפי האפשרות
function siteOpts(s, siteDays) {
  const many = s.buildings.length > 1;
  return s.buildings.flatMap(b => {
    const live = (Array.isArray(b.spec?.variants) ? b.spec.variants : []).filter(v => !v.archived); if (!live.length) return [];
    const bd = Number(b.spec.days_expected || 0), pre = many ? b.name + ' · ' : '';
    const vd = v => Number(v.days ?? (v.facade_days || []).reduce((t, x) => t + (Number(x.d) || 0), 0)) || 0;
    return [{ l: pre + optLabel(0) + (b.spec.base_name ? ' · ' + b.spec.base_name : ''), d: bd, site: siteDays }, ...live.map((v, i) => ({ l: pre + optLabel(i + 1) + (v.name ? ' · ' + v.name : ''), d: vd(v), site: siteDays - bd + vd(v) }))];
  });
}
// 397: מחשבון v2 כברירת מחדל (שותף: רצפה / מטרה / תרומה; נציג: מחיר בלבד). הקודם נשאר במתג עד אישור אביחי.
async function priceCard(s, days, opts = []) {
  const box = $('#price'); if (!box) return;
  const old = can('finance') && localStorage.getItem('calc_old') === '1';
  if (!old) return (await import('./calc2.js')).calcCard(box, s, days, opts, can('finance') ? () => { localStorage.setItem('calc_old', '1'); priceCard(s, days, opts); } : null);
  return priceCardOld(s, days, opts);
}
async function priceCardOld(s, days, opts = []) {
  const box = $('#price'); if (!box) return;
  const { data } = await sb.from('pricing_params').select('key, value');
  if (!data?.length) { box.remove(); return; }
  const P = Object.fromEntries(data.map(x => [x.key, Number(x.value)]));
  if (!days) { box.innerHTML = `<div class="row"><span class="mic">${icon('cash', 19)}</span><span class="grow"><b>הערכת מחיר</b><small class="muted">חסרים ימי עבודה</small></span></div>`; return; }
  if (!s.lat) { box.innerHTML = `<div class="row"><span class="mic">${icon('cash', 19)}</span><span class="grow"><b>הערכת מחיר</b><small class="muted">חסר מיקום אתר</small></span></div>`; return; }
  const d = await roadKm(s.lat, s.lng, restricted(s));
  let m = Math.round(P.margin <= 1 ? P.margin * 100 : P.margin);
  const draw = () => {
    const e = estimate(P, days, d.km, m);
    box.innerHTML = `<div class="row"><span class="mic">${icon('cash', 19)}</span><span class="grow"><b>הערכת מחיר</b><small class="muted">${nf(days)} ימים · ${Math.round(d.km)} ק״מ מב״ש${d.est ? ' (משוער)' : ''}${e.far ? ' · כולל לינה' : ''}</small></span></div>
      <div class="kpis"><div class="kpi"><b>₪${nf(Math.round(e.price))}</b><span>מחיר לפני מע״מ</span></div><div class="kpi"><b>₪${nf(Math.round(e.cost))}</b><span>עלות מלאה</span></div><div class="kpi"><b>₪${nf(Math.round(e.price / days))}</b><span>ליום</span></div></div>
      <div class="row pmargin"><small class="grow muted">מרווח</small><div class="stepper"><button type="button" data-m="-5">−</button><b class="sval">${m}%</b><button type="button" data-m="5">+</button></div></div>
      <div class="row"><small class="grow muted">יום ₪${nf(Math.round(e.daily))} · נסיעה${e.far ? '+לינה' : ''} ₪${nf(Math.round(e.travel))}</small><button class="chip sm" type="button" id="c2new">מחשבון חדש</button></div>
      ${opts.length ? `<div class="list optsum">${opts.map(o => { const od = Math.ceil(o.site - 1e-3); return `<div class="lrow optrow"><span class="grow">${esc(o.l)}<small class="muted"> · ${fmtD(od)}</small></span><b>${od > 0 ? '₪' + nf(Math.round(estimate(P, od, d.km, m).price)) : '—'}</b></div>`; }).join('')}</div>` : ''}`;
    $$('[data-m]', box).forEach(b => b.onclick = () => { m = Math.min(80, Math.max(0, m + Number(b.dataset.m))); draw(); });
    $('#c2new', box).onclick = () => { localStorage.removeItem('calc_old'); priceCard(s, days, opts); };
  };
  draw();
}

// ---------- אתר: מבנים + צ׳אט ----------
export async function renderSite(el, slug, tab = 'b', go = false) {
  el.innerHTML = `<div class="skel"></div>`;
  const s = await fetchSite(slug);
  if (!s) { el.innerHTML = `<header class="phead">${backBtn('#/specs')}<h1 class="grow">אפיונים</h1></header><div class="empty-line">האתר לא נמצא</div>`; return; }
  const n = s.buildings.length, done = s.buildings.filter(b => b.spec?.status === 'done').length;
  if (go) return replaceHash(n === 1 && !done ? `#/b/${slug}/${s.buildings[0].id}` : '#/site/' + slug);   // 22/12: מהרשימה ומהליד ישר לטופס. ב-87 מתוך 94 אתרים יש מבנה אחד
  const days = s.buildings.reduce((t, b) => t + Number(b.spec?.days_expected || 0), 0);
  const thumbs = await signedUrls('plans', s.buildings.map(b => b.plan_images[0]?.storage_path).filter(Boolean));
  const opts = siteOpts(s, days);
  el.innerHTML = `<header class="phead">${backBtn('#/specs')}<h1 class="grow">${esc(s.name)}</h1>${s.classification === 'restricted' ? '<span class="pill warn">אתר מוגבל</span>' : ''}</header><div id="shub" hidden></div>
    ${s.client_id && (seesMoney() || hasSales()) ? '<div id="sbg"></div>' : ''}${s.end_client_id ? '<div class="small muted ho-ec" id="secl" hidden></div>' : ''}<div id="sctc"></div><div id="sagr"></div><div id="sbrief"></div><div id="slph"></div>
    ${siteTools(s, { price: true, days: Math.ceil(days - 1e-3) })}
    <div class="kpis"><div class="kpi"><b>${done}/${n}</b><span>מבנים הושלמו</span></div><div class="kpi"><b>${days ? nf(Math.ceil(days - 1e-3)) : '—'}</b><span>ימי עבודה${days % 1 ? ` (${nf(days)} עוגל)` : ''}</span></div>
      ${(a => a ? `<div class="kpi"><b>${nf(a)}</b><span>מ״ר לפי התכנית</span></div>` : `<div class="kpi"><b>${s.buildings.length - done}</b><span>נשארו לאפיון</span></div>`)(s.buildings.reduce((t, b) => t + Number(b.facade_area_m2 || 0), 0))}</div>
    ${opts.length ? `<div class="menu optsum">${opts.map(o => `<div class="lrow optrow"><span class="grow">${esc(o.l)}</span><b>${fmtD(o.d)}</b></div>`).join('')}</div>` : ''}
    <div class="sigline" id="sig"></div>
    <div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'b'}" data-t="b">מבנים</button><button role="tab" aria-selected="${tab === 'c'}" data-t="c">צ׳אט אפיון</button></div>
    <div id="tabbody"></div>`;
  import('../lib/hub.js').then(m => m.hubStrip($('#shub', el), { site: s.id }, { here: 'site' })).catch(() => {});   // 496
  bindCopy(el); bindSiteTools(s, { days: Math.ceil(days - 1e-3), opts });
  import('../lib/contacts.js').then(async m => { await m.renderContacts($('#sctc'), { siteId: s.id, clientId: s.client_id, org: s.name, empty: s.contact_name || s.contact_phone ? contactCard(s.contact_name, s.contact_phone) : '' }); const c = $('#sctc'); if (c) bindCopy(c); });
  import('../lib/audit.js').then(m => m.signature($('#sig'), { site_id: s.id }));
  // 203: מקבל השירות באתר (sites.end_client_id, 202) — שורה אחת. מי שלא רואה את הארגון — לא מוצג
  if (s.end_client_id) sb.from('clients').select('id,name').eq('id', s.end_client_id).maybeSingle().then(({ data: ec }) => { const x = $('#secl'); if (!x || !ec?.name) return;
    x.innerHTML = `מקבל שירות: ${isManager() ? `<a href="#/client/${ec.id}/sites">${esc(ec.name)}</a>` : esc(ec.name)}`; x.hidden = false; }).catch(() => {});
  siteBrief($('#sbrief'), s);
  import('../lib/leadphotos.js').then(m => m.photoStrip($('#slph', el), { site: s.id })).catch(() => {});   // 461: מה שהלקוח שלח
  // דיווח 8f7b8f9a: רקע על הלקוח גם בראש האתר — אותו מקור (clients.notes דרך bgnote.js) ואותה הרשאה כמו בכרטיס הפרויקט (לא למנהל תפעול)
  if ($('#sbg', el) && navigator.onLine) sb.from('clients').select('id,name').eq('id', s.client_id).maybeSingle().then(({ data: c }) => { if (c && $('#sbg', el)) import('../lib/bgnote.js').then(m => m.bgNote($('#sbg', el), c)).catch(() => {}); }, () => {});
  import('../lib/agreements.js').then(m => m.siteAgreementRow($('#sagr'), s.id)).catch(() => {});   // 210: מועד הבא / הסכם שירות
  $$('.tabs button', el).forEach(b => b.onclick = () => replaceHash(`#/site/${slug}${b.dataset.t === 'c' ? '/chat' : ''}`));
  const body = $('#tabbody');
  if (tab === 'c') { const { renderWorkChat } = await import('./chat.js'); return renderWorkChat(body, { site: s }); }   // "לפני ביצוע" של האתר (db/133)
  import('./chat.js').then(async m => { const n = m.unreadOf(await m.workUnread(), { site: s }); const t = el.querySelector('.tabs [data-t="c"]'); if (n && t) t.insertAdjacentHTML('beforeend', m.ubadge(n)); }).catch(() => {});
  const groups = [...new Set(s.buildings.map(b => b.group_label || ''))];
  body.innerHTML = groups.map(g => `${g ? `<h3 class="sh">${esc(s.group_word)} ${esc(g)}</h3>` : ''}<div class="list">${
    s.buildings.filter(b => (b.group_label || '') === g).map(b => {
      const [c, t] = statOf(b.spec);
      const meta = [b.facade_area_m2 ? nf(b.facade_area_m2) + ' מ״ר' : null, b.floors ? nf(b.floors) + ' קומות' : null, b.spec?.days_expected ? nf(b.spec.days_expected) + ' ימים' : null].filter(Boolean).join(' · ');
      const th = b.plan_images[0] && thumbs[b.plan_images[0].storage_path];
      return `<button class="item" data-b="${b.id}">${th ? `<img src="${esc(th)}" alt="">` : ''}<span class="t"><b>${esc(b.name)}</b><small>${esc(b.subtitle ? b.subtitle + ' · ' : '')}${meta}</small></span><span class="pill ${c}">${t}</span></button>`;
    }).join('')}</div>`).join('');
  body.insertAdjacentHTML('beforeend', `<button class="btn ghost block addb" id="addb">${icon('plus', 18)} הוספת מבנה</button>`);
  // פעולה אחת ברורה: המבנה הבא לאפיון (טיוטה קודם, אחר כך לפי הסדר)
  const nxt = can('specs') && (s.buildings.find(b => b.spec?.status === 'draft') || s.buildings.find(b => b.spec?.status !== 'done'));
  if (nxt) body.insertAdjacentHTML('afterbegin', `<a class="btn primary block" href="#/b/${esc(slug)}/${nxt.id}">${nxt.spec?.status === 'draft' ? 'המשך אפיון' : 'אפיון'} · ${esc(nxt.name)}</a>`);
  $('#addb').onclick = async () => { const n = await ask('שם המבנה', { placeholder: 'למשל: בניין B, אגף מזרחי', ok: 'הוספת מבנה' }); if (!n || $('#addb').disabled) return; $('#addb').disabled = true;
    const { data, error } = await sb.rpc('add_building', { s: s.id, n }); if (error) { $('#addb').disabled = false; return toast(errText(error, 'המבנה לא נוסף — נסו שוב')); } location.hash = `#/b/${slug}/${data}`; };
  $$('[data-b]', body).forEach(b => b.onclick = () => location.hash = `#/b/${slug}/${b.dataset.b}`);
}

// ---------- הערות לאפיון (db/188 site_briefs, אביחי 07/12) ----------
// נתונים יבשים מהאתר (ומ-lead_notes כשמותר: מנהלים) + הערות המבקש. בלי opportunities (תפעול והסוקר לא קוראים).
// מי קורא הערות — RLS (שותפים, ops_manager, הסוקר, הכותב). 0 שורות או טבלה שעוד לא קיימת → בלי שורת הערות, בלי הודעת שגיאה
const noteLine = (t, k) => (String(t || '').match(new RegExp('^' + k + ':\\s*(.+)$', 'm')) || [])[1]?.trim() || '';
async function siteBrief(box, s) {
  if (!box) return;
  // db/195 site_chat: הערות לאפיון (kind=brief) + השיחה הפנימית של הליד/ים (kind=msg), רק מה שמותר לי. שרת בלי 195 → site_briefs כמו קודם
  const briefs = () => sb.from('site_briefs').select('id,site_id,opp_id,body,by,by_name,at').eq('site_id', s.id).order('at', { ascending: false }).then(r => r.error ? [] : r.data || [], () => []);
  const [cl, SC] = await Promise.all([
    s.client_id ? sb.from('clients').select('name').eq('id', s.client_id).maybeSingle().then(r => r.data?.name || '', () => '') : '',
    !navigator.onLine ? null : sb.rpc('site_chat', { p_site: s.id }).then(r => r.error ? null : r.data || [], () => null)]);
  const B = SC ? SC.filter(x => x.kind === 'brief').map(x => ({ id: x.id, opp_id: x.opp_id, body: x.body, by: x.author_id, by_name: x.author_name, at: x.created_at })).reverse()
    : navigator.onLine ? await briefs() : [];
  const C = (SC || []).filter(x => x.kind === 'msg');
  if (!box.isConnected) return;
  const ln = s.lead_notes || '', kc = noteLine(ln, 'איש קשר').split(' · ');
  const phone = s.contact_phone || kc.find(x => /\d{6}/.test(x)) || '', raw = String(phone).replace(/\D/g, '');
  const cn = s.contact_name || (kc[0] && !/\d{6}/.test(kc[0]) ? kc[0] : '');
  const D = [['לקוח', cl], ['איש קשר', (cn || phone) && [cn && esc(cn), phone && `<a class="sbtel" href="tel:+972${raw.replace(/^0/, '')}"><bdi dir="ltr">${esc(phone)}</bdi></a>`].filter(Boolean).join(' · '), true],
    ['כתובת', s.address || noteLine(ln, 'כתובת')], ['שירות', s.service || noteLine(ln, 'שירות')], ['היקף', noMoney(s.scope_text || noteLine(ln, 'היקף'))],
    ['שטח משוער', noteLine(ln, 'שטח משוער')]].filter(x => x[1]);
  // נתונים יבשים לבד: רק באתר ליד (שלפני סיור). באתר רגיל החלון מופיע רק כשיש הערות
  if (!B.length && !C.length && !(s.kind === 'lead' && D.length)) { box.innerHTML = ''; return; }
  const when = x => x.at ? dm(isoDay(new Date(x.at))) : '';
  const note = x => `<div class="lrow kv"><span class="grow"><small>${esc([x.by_name, when(x)].filter(Boolean).join(' · '))}</small><div class="pre">${esc(noMoney(x.body) || '')}</div></span></div>`;
  box.innerHTML = `<section class="sbrief"><h3 class="sh">הערות לאפיון${isPartner() ? `<button type="button" class="chip sm" id="sbadd">+ הערה</button>` : ''}</h3><div class="menu">
    ${D.length ? `<div class="lrow"><dl class="sbd">${D.map(([k, v, h]) => `<dt>${k}</dt><dd>${h ? v : esc(v)}</dd>`).join('')}</dl></div>` : ''}
    ${B.length ? note(B[0]) : ''}</div>
    ${B.length > 1 ? `<details class="fold"><summary><span class="sh">גרסאות קודמות (${B.length - 1})</span></summary><div class="menu">${B.slice(1).map(note).join('')}</div></details>` : ''}
    ${C.length ? `<details class="fold sbchat"><summary><span class="sh">שיחה מהמכירות (${C.length})</span></summary><div class="menu">${C.map((x, i) => {
      const many = new Set(C.map(y => y.opp_id)).size > 1, head = many && (i === 0 || C[i - 1].opp_id !== x.opp_id) ? `<div class="sbopp">${esc(String(x.opp_title || '').split(':')[0])}</div>` : '';
      return `${head}<div class="lrow kv"><span class="grow"><small>${esc([x.author_name, x.created_at ? dm(isoDay(new Date(x.created_at))) : ''].filter(Boolean).join(' · '))}${x.created_at ? ` · <bdi dir="ltr" class="mono">${esc(new Date(x.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jerusalem' }))}</bdi>` : ''}</small><div class="pre" dir="auto">${esc(noMoney(x.body) || '')}</div></span></div>`; }).join('')}</div></details>` : ''}</section>`;
  $('#sbadd', box) && ($('#sbadd', box).onclick = async () => {
    const v = await ask('הערות לאפיון', { multiline: true, value: B[0]?.body || '', ok: 'שמירה' }); if (!v || !v.trim()) return;
    const { data, error } = await sb.rpc('site_brief_add', { p_site: s.id, p_body: v.trim() });
    if (error) return toast(errText(error, 'לא נשמר'), 2600, 'error');
    if (data?.ok === false) return toast((data.missing || []).map(m => m.label || m.code).join(', ') || 'לא נשמר', 2400, 'error');
    toast(data?.dup ? 'אין שינוי' : 'נשמר', 1400, 'success'); siteBrief(box, s); });
}

// ---------- טופס אפיון ----------
export async function renderBuilding(el, slug, bid) {
  const s = await fetchSite(slug); const b = s?.buildings.find(x => x.id === bid);
  if (!b) { el.innerHTML = `<header class="phead">${backBtn(s ? '#/site/' + slug : '#/specs')}<h1 class="grow">אפיון</h1></header><div class="empty-line">המבנה לא נמצא</div>`; return; }
  const spec = b.spec; let form = { ...spec, floors: spec.floors ?? (b.floors != null ? Math.round(b.floors) : null) }; let dirty = false;
  const editable = can('specs');
  const shoot = editable && !restricted(s);   // אתר מסווג: בלי מצלמה (חזית, אתר, מכשולים)
  // שטח ולוגיסטיקה: מה שסומן פעם כ"הידרנטים"/"מקור חשמל" ממלא מראש את הבחירה החדשה
  // מבנה נוסף באותו אתר: המים/הגישה/התיאומים בדרך כלל זהים — ממלאים מהמבנה שכבר אופיין
  const sib = !Object.keys(spec.site_ops || {}).length && s.buildings.map(x => x.spec?.site_ops).find(o => o && Object.keys(o).length);
  const OPS = form.site_ops = { ...(spec.site_ops || {}), ...(sib && editable ? sib : {}) };
  if (!OPS.water && spec.hydrants) OPS.water = 'הידרנט';
  if (!OPS.power && spec.power) OPS.power = 'שקע באתר';
  OPS.permits = [...(OPS.permits || [])]; OPS.hazards = [...(OPS.hazards || [])]; OPS.air_auth = [...(OPS.air_auth || [])];
  if (form.method == null && !/מידול|מיפוי/.test(s.service || '')) form.method = 'רחפן';
  if (form.work_window == null) form.work_window = 'רגיל';
  // מה רלוונטי לפי השירות באתר: מידול ומיפוי — בלי שדות שטיפה; פנלים/יריעות — בלי ספירה לפי חזיתות
  const svc = s.service || '', WASH = !/מידול|מיפוי/.test(svc);
  // ברירת מחדל לחומר — רק כשהשדה ריק (בחירה של הסוקר לא נדרסת)
  if (editable && WASH && form.material == null && !/פנלים|סולאר/.test(svc)) form.material = MAT_DEF;   // נשמר עם השינוי הראשון / סיום — פתיחה בלבד לא הופכת לטיוטה
  const plans = await signedUrls('plans', b.plan_images.map(p => p.storage_path));
  const chips = (k, opts) => `<div class="chips">${opts.map(o => `<button type="button" class="chip" data-g="${k}" data-v="${esc(o)}" aria-pressed="${form[k] === o}">${esc(o)}</button>`).join('')}</div>`;
  const [sc, st] = statOf(spec);
  // חזיתות לספירת ימים: גיליונות "חזית …" מהתכנית; אם אין — 4 כיווני מצפן. הכיוון נגזר מהשם (לתכנון לפי השמש)
  const dirOf = t => FACES.find(f => String(t || '').includes(f)) || null;
  const imgs = b.plan_images.filter(p => /חזית/.test(p.title || ''));
  const FAC = imgs.length ? imgs.map(p => ({ id: p.id, title: p.title, dir: dirOf(p.title), img: true })) : FACES.map(f => ({ id: f, title: 'חזית ' + f, dir: f }));
  const FD = new Map((Array.isArray(spec.facade_days) ? spec.facade_days : []).map(x => [x.k, { ...x }]));  // k → {k,t,dir,d}
  // חזית שנטענה מהאפיון לא נעלמת בשמירה, גם עם d=0 ובלי כיוון/הערה (ADR 0007: k יציב — אולי כבר יש לה סימונים, תמונות או משימה)
  const LOADED = new Set(FD.keys());
  const fget = k => FD.get(k)?.d || 0;
  const FACON = !/פנלים|סולאר|יריעות|הצללה/.test(svc) || [...FD.values()].some(x => x.d > 0);
  const titleOf = k => FAC.find(f => f.id === k)?.title || (FACES.includes(k) ? 'חזית ' + k : 'חזית מצילום');
  const dirOfKey = k => FAC.find(f => f.id === k)?.dir || FD.get(k)?.dir || (FACES.includes(k) ? k : null);
  const counter = k => `<div class="fcount${fget(k) ? ' set' : ''}" data-fk="${esc(k)}"><button type="button" data-d="-0.5" aria-label="פחות">−</button><b>${fmtD(fget(k))}</b><button type="button" data-d="0.5" aria-label="יותר">+</button></div>`;
  // כיוון של תמונת חזית: תווית קטנה (לא לשוניות). לחיצה פותחת בחירה — רק למי שעורך
  const ARW = { 'צפון': '↑', 'מזרח': '→', 'דרום': '↓', 'מערב': '←' };
  const dirTxt = d => d ? `<span class="ar" aria-hidden="true">${ARW[d]}</span>${d}` : 'כיוון?';
  const dirTag = k => { const d = FD.get(k)?.dir;
    return editable ? `<button type="button" class="ftag${d ? '' : ' none'}" data-tk="${esc(k)}" aria-label="כיוון החזית: ${d || 'לא סומן'}"><span>${dirTxt(d)}</span></button>`
      : d ? `<span class="ftag ro"><span>${dirTxt(d)}</span></span>` : ''; };
  // הערה לחזית (v149): מתחת לתמונה ברכבת. לחיצה פותחת את גיליון פרטי החזית (כיוון · ימים · הערה)
  const noteTag = k => { const n = FD.get(k)?.n || '';
    return editable ? `<button type="button" class="fnote${n ? '' : ' none'}" data-nk="${esc(k)}">${n ? esc(n) : `${icon('pen', 14)}<span>הערה</span>`}</button>`
      : n ? `<div class="fnote ro">${esc(n)}</div>` : ''; };
  const bindNotes = root => $$('[data-nk]', root).forEach(x => x.onclick = () => facDetails([x.dataset.nk], 0));
  const one = s.kind === 'lead' && s.buildings.length === 1;
  // אפשרויות הצעה (specs.variants, 154): ההצעה הבסיסית = א׳; כל אפשרות = ימים לפי חזית + הערות. לפני המיגרציה — לא מוצג ולא נשלח
  const VARS = 'variants' in spec, BASEN = 'base_name' in spec;   // base_name = שם לאפשרות א׳ (154)
  const V = (Array.isArray(spec.variants) ? spec.variants : []).map(v => ({ ...v, facade_days: (v.facade_days || []).map(x => ({ ...x })) }));
  // ברירות מחדל מההיקף בליד: "מבנים A+B+C" / "3 מבנים" → יצירת המבנים בלחיצה; "15 קומות" → מילוי מראש (לא נשמר עד שמירה)
  const scope = one ? String(s.scope_text || '') : '';
  const bl = scope.match(/(?:מבנים|בניינים)\s*:?\s*([A-Za-zא-ת0-9]{1,2}(?![A-Za-zא-ת0-9])(?:\s*[+,\/&]\s*[A-Za-zא-ת0-9]{1,2}(?![A-Za-zא-ת0-9]))+)/);
  const bn = +(scope.match(/(\d{1,2})\s*(?:מבנים|בניינים)/)?.[1] || 0);
  // "מבנים A+B, 12 קומות" — המספר שאחריו "קומות" אינו מבנה
  const NAMES = bl ? bl[1].split(/\s*[+,\/&]\s*/).map(x => x.trim()).filter(x => !new RegExp(`(^|[^\\w])${x}\\s*קומות`).test(scope)).map(x => 'מבנה ' + x) : bn >= 2 && bn <= 30 ? Array.from({ length: bn }, (_, i) => 'מבנה ' + (i + 1)) : [];
  const fl0 = +(scope.match(/(\d{1,3})\s*קומות/)?.[1] || 0);
  if (editable && form.floors == null && fl0 > 0 && fl0 <= 200) { form.floors = fl0; dirty = true; }
  const ctx = [one ? null : s.name + (b.group_label ? ' · ' + s.group_word + ' ' + b.group_label : ''), b.subtitle].filter(Boolean).join(' · ');
  el.innerHTML = `<header class="phead"><a class="back" id="bk" data-hard="1" href="javascript:void 0" aria-label="חזרה ל${esc(s.name)}">${icon('back', 20)}</a><h1 class="grow">${esc(one ? s.name : b.name)}</h1><span class="pill ${sc}" id="stp">${st}</span></header>
    ${ctx ? `<div class="muted">${esc(ctx)}</div>` : ''}
    ${editable ? '<div class="ready" id="ready"></div>' : ''}
    <div id="blph"></div>
    ${s.kind === 'lead' ? `<div class="menu">${[['שלב', s.lead_stage], ['היקף', noMoney(s.scope_text)], ['אחראי', s.lead_owner], ['תאריך סיור', s.visit_date ? dm(s.visit_date) + (s.visit_time ? ' · ' + String(s.visit_time).slice(0, 5) : '') : null], ['הערות מהליד', noMoney(s.lead_notes)]].filter(x => x[1]).map(([k, v]) => `<div class="lrow kv"><span class="grow"><small>${k}</small><b>${esc(v)}</b></span></div>`).join('')}
      ${NAMES.length > 1 && editable ? `<button class="lrow" type="button" id="splitb"><span class="grow"><b>יצירת ${NAMES.length} מבנים</b><small>${esc(NAMES.join(' · '))}</small></span><span class="chev">${icon('plus', 18)}</span></button>` : ''}
      <a class="lrow" href="#/site/${esc(slug)}"><span class="grow"><b>${s.buildings.length > 1 ? `כל המבנים בליד (${s.buildings.length})` : 'הוספת מבנה'}</b></span><span class="chev">${icon('chev', 18)}</span></a></div>` : !b.facade_area_m2 && b.plan_source !== 'plans' ? '' : `
    <div class="kpis"><div class="kpi"><b>${b.facade_area_m2 ? nf(b.facade_area_m2) : 'למדידה'}</b><span>${b.facade_area_m2 ? 'מ״ר לפי התכנית' : 'שטח חזיתות'}</span></div>
      <div class="kpi"><b>${b.floors ? nf(b.floors) : '—'}</b><span>קומות</span></div><div class="kpi"><b>${b.plan_source === 'plans' ? b.plan_images.length : 'סקיצה'}</b><span>${b.plan_source === 'plans' ? 'חזיתות בתכנית' : 'מקור'}</span></div></div>`}
    <div class="sigline" id="sig"></div>
    ${b.office_note ? `<div class="note">${esc(b.office_note)}</div>` : ''}
    ${contactCard(s.contact_name, s.contact_phone)}
    ${s.kind === 'lead' && s.buildings.length === 1 ? siteTools(s) : ''}
    ${b.plan_images.length ? `<h3 class="sh">${b.plan_source === 'plans' ? 'החזיתות מהתכנית' : 'מיקום בסקיצה'}</h3>
      <div class="facades">${b.plan_images.map((p, i) => `<div class="fc"><button class="fcimg" data-i="${i}"><img loading="lazy" src="${esc(plans[p.storage_path])}" alt="${esc(p.title)}"></button><div><b>${esc(p.title)}</b>${esc(p.dims_text || '')}${p.area_m2 ? ' · ' + nf(p.area_m2) + ' מ״ר' : ''}</div>${FAC.some(f => f.id === p.id) ? counter(p.id) : ''}</div>`).join('')}</div>` : ''}
    ${!imgs.length && FACON ? `<h3 class="sh">ימים לפי חזית</h3>
      <div class="fnav" id="fnav" hidden></div><div class="facades" id="facs"></div>` : ''}
    <fieldset class="fset" ${editable ? '' : 'disabled'}>
    <div class="sec"><h3>הערכת ביצוע</h3>
      <div class="field">קומות במבנה
        <div class="stepper"><button type="button" id="fm" aria-label="פחות קומות">−</button><input class="days grow" id="floors" type="number" inputmode="numeric" step="1" min="0" max="200" value="${esc(form.floors ?? '')}"><button type="button" id="fp" aria-label="יותר קומות">+</button></div></div>
      ${'area_m2' in spec && (!b.facade_area_m2 || spec.area_m2 != null) ? `<label class="field" for="area">שטח חזיתות (מ״ר)<input id="area" type="number" inputmode="decimal" step="1" min="0" value="${esc(form.area_m2 ?? '')}"></label>` : ''}
      <div class="field">ימי עבודה צפויים למבנה<small id="dsrc"></small>
        <div class="stepper"><button type="button" id="dm">−</button><input class="days grow" id="days" type="number" inputmode="decimal" step="0.5" min="0" value="${esc(form.days_expected ?? '')}"><button type="button" id="dp">+</button></div></div>
      <div class="small muted" id="rate"></div>
      ${VARS ? '<div class="opts" id="opts"></div>' : ''}
      <div class="field">שעות עבודה באתר ${chips('work_window', WINDOW)}</div>
      <div class="field">שיטת ביצוע ${chips('method', METHOD)}</div>
      ${WASH ? `<div class="field">מתי נשטף לאחרונה ${chips('washed_last', WASHED)}</div>
      <div class="field">רמת לכלוך וצפיפות ${chips('density', DENS)}</div>
      <div class="field">חומר ניקוי ${chips('material', MAT)}
        <div class="chips"><button type="button" class="chip" id="heavy" aria-pressed="${form.material === MAT_HEAVY}">${icon('alert', 15)} עובש / לכלוך כבד</button></div></div>
      <div class="note" id="dirtNote" ${['מעל שנתיים', 'לא נשטף מעולם'].includes(form.washed_last) ? '' : 'hidden'}>לא נשטף מעל שנתיים — כדאי להוסיף ימים</div>` : ''}
    </div>
    <div class="sec" id="secops"><h3>שטח ולוגיסטיקה</h3>
      ${OPS1.map(([k, l, o]) => `<div class="field">${l}<div class="chips">${o.map(v => `<button type="button" class="chip" data-op="${k}" data-v="${esc(v)}" aria-pressed="${OPS[k] === v}">${esc(v)}</button>`).join('')}</div></div>`).join('')}
      <div class="field">לתאם מראש<div class="chips">${PERMITS.map(v => `<button type="button" class="chip" data-opm="permits" data-v="${esc(v)}" aria-pressed="${OPS.permits.includes(v)}">${esc(v)}</button>`).join('')}</div></div>
      <div class="field">סיכונים ומכשולים<div class="chips">${HAZ.map(v => `<button type="button" class="chip" data-opm="hazards" data-v="${esc(v)}" aria-pressed="${OPS.hazards.includes(v)}">${esc(v)}</button>`).join('')}</div></div>
      <div class="field">מרחב אווירי · אזור אסור לטיסה?<div class="chips">${AIR.map(v => `<button type="button" class="chip" data-op="air" data-v="${esc(v)}" aria-pressed="${OPS.air === v}">${esc(AIR_L[v] || v)}</button>`).join('')}</div>${airBtn('sm')}
        <div id="airAuth" class="stack" ${OPS.air === 'מוגבל' ? '' : 'hidden'}><small class="muted">אילו גופים מפקחים על האזור? כל גוף = בקשה נפרדת שתוגש לפני הביצוע</small>
          <div class="chips">${[...new Set([...AIR_AUTH, ...OPS.air_auth])].map(v => `<button type="button" class="chip" data-opm="air_auth" data-v="${esc(v)}" aria-pressed="${OPS.air_auth.includes(v)}">${esc(v)}</button>`).join('')}</div>
          <div class="row"><input id="airOther" placeholder="גוף נוסף" maxlength="60" aria-label="גוף מפקח נוסף"><button type="button" class="btn sm ghost" id="airAdd">הוספה</button></div></div></div>
      <div class="field">עוד באתר
        <div class="chips">${TOGS.map(([k, l]) => `<label class="chip tchip" for="t_${k}"><input type="checkbox" id="t_${k}" ${form[k] ? 'checked' : ''} hidden>${l}</label>`).join('')}</div></div>
      <div id="obstBox" ${form.obstacles || OPS.hazards.length ? '' : 'hidden'} class="stack">
        <label class="field" for="obstacles_text">פירוט המכשולים<textarea id="obstacles_text" placeholder="עצים, גגונים, חניה, קווי חשמל…">${esc(form.obstacles_text || '')}</textarea></label>
        <div class="field">צילום המכשולים<div class="photos" id="ph_obstacle"></div></div>
      </div>
    </div>
    <div class="sec"><h3>תמונות והערות</h3>
      <div class="field">תמונות מהאתר<div class="photos" id="ph_site"></div></div>
      <label class="field" for="notes"><span>הערות מיוחדות <small class="muted small">· גלוי לאיש המכירות</small></span><textarea id="notes">${esc(form.notes || '')}</textarea></label>
      <label class="field" for="highlights"><span>דגשים להצעה <small class="muted small">· גלוי לאיש המכירות</small></span><textarea id="highlights" placeholder="הגבלות גישה, שעות עבודה, אזורים בעייתיים">${esc(form.highlights || '')}</textarea></label>
      ${isPartner() ? `<label class="field" for="inotes" id="inotesf" hidden><span>הערות פנימיות (שותפים בלבד) <small class="muted small">· לא מוצג לאיש המכירות ולצוות</small></span><textarea id="inotes" placeholder="עלויות, מרווח, שיקולי תמחור"></textarea></label>` : ''}
    </div></fieldset>
    ${editable ? '' : '<div class="empty-line">צפייה בלבד</div>'}`;
  const bar = document.createElement('div'); bar.className = 'bar';
  bar.innerHTML = editable ? `<button class="btn" id="sv">שמירה</button><button class="btn primary" id="dn">סיום אפיון</button>` : '';
  if (editable) el.appendChild(bar);

  $$('.fcimg', el).forEach(f => f.onclick = () => { const p = b.plan_images[+f.dataset.i]; zoom(plans[p.storage_path], p.title + ' · ' + (p.dims_text || '')); });
  bindCopy(el);
  // שמירה אוטומטית (כמו בתכנית): כל שינוי נשמר בתור אחרי הפסקה קצרה
  let tm = null;
  const auto = () => { clearTimeout(tm); tm = setTimeout(() => { tm = null; if (dirty && editable) save(false, true); }, 900); };
  const set = (k, v) => { form[k] = v; dirty = true; auto(); };
  const NPH = { site: 0, obstacle: 0, facade: 0 };
  // מיקום האתר נשמר לבד מהשטח (צילום / סיום) כשהדיוק טוב — בלי "אני באתר"
  const geoSilent = (wait = 0) => new Promise(res => {
    if (s.lat || !editable || !navigator.geolocation) return res(false);
    const t = wait ? setTimeout(() => res(false), wait) : 0; if (!wait) res(false);
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: la, longitude: ln, accuracy } = pos.coords;
      if (s.lat || !(accuracy < 100) || la < 29 || la > 34 || ln < 34 || ln > 36) { clearTimeout(t); return res(false); }
      await enqueue({ kind: 'rpc', fn: 'set_site_location', args: { s: s.id, la, ln, acc: Math.round(accuracy) } });
      Object.assign(s, { lat: la, lng: ln, geo_source: 'manual', geo_at: new Date().toISOString() }); await cache.set('site:' + slug, s); ready();
      clearTimeout(t); res(true);
    }, () => { clearTimeout(t); res(false); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
  $$('.chip[data-g]', el).forEach(c => c.onclick = () => {
    const g = c.dataset.g; set(g, form[g] === c.dataset.v ? null : c.dataset.v);
    $$(`.chip[data-g="${g}"]`, el).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === form[g]));
    if (g === 'washed_last') $('#dirtNote').hidden = !['מעל שנתיים', 'לא נשטף מעולם'].includes(form[g]);
    if (g === 'material' && $('#heavy')) $('#heavy').setAttribute('aria-pressed', form.material === MAT_HEAVY);
  });
  // לחיצה אחת: עובש / לכלוך כבד → Topax (ורמת לכלוך גבוהה אם לא סומנה). לחיצה שנייה מחזירה לברירת המחדל
  const hv = $('#heavy'); if (hv) hv.onclick = () => {
    const on = form.material !== MAT_HEAVY; set('material', on ? MAT_HEAVY : MAT_DEF);
    if (on && form.density == null) set('density', 'גבוהה');
    $$('.chip[data-g="material"], .chip[data-g="density"]', el).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === form[x.dataset.g]));
    hv.setAttribute('aria-pressed', on);
  };
  const days = $('#days');
  // בדיקת מציאות: קצב שנגזר מהמספרים של הסוקר עצמו (שטח ÷ ימים) — לא מספר מומצא
  const rate = () => { const a = Number(b.facade_area_m2 || form.area_m2), d = Number(days.value); $('#rate').textContent = a && d ? `≈ ${nf(Math.round(a / d))} מ״ר חזית ליום עבודה` : ''; ready(); };
  days.oninput = () => { set('days_expected', days.value === '' ? null : Number(days.value)); rate(); optA(); }; rate();
  // מונה ימים על כל חזית: הסה״כ למבנה = סכום החזיתות (כשסופרים לפי חזיתות, הסה״כ נעול)
  const syncTotal = (init = false) => {
    const vals = [...FD.values()].map(x => Number(x.d)).filter(v => v > 0), sum = vals.reduce((t, v) => t + v, 0);
    days.readOnly = !!vals.length; $('#dm').disabled = $('#dp').disabled = !!vals.length; $('#dsrc').textContent = vals.length ? 'סכום החזיתות' : '';
    // בפתיחת המסך רק מציגים — שמירה מסומנת רק כשהמשתמש באמת שינה משהו
    if (vals.length) { days.value = sum; if (init) form.days_expected = sum; else set('days_expected', sum); rate(); }
    const dirs = [...FD.values()].filter(x => x.d > 0).map(x => dirOfKey(x.k)).filter(Boolean);
    form.facades = vals.length && dirs.length ? [...new Set(dirs)] : null;
    // נשמר כמערך מסודר לפי סדר הכרטיסים, עם כותרת וכיוון — מנוע התכנית קורא אותו כמו שהוא
    // n = הערה לחזית (שורה אחת, v149) — נכנסת לתכנית העבודה שנגזרת מהאפיון
    form.facade_days = [...FD.values()].filter(x => x.d > 0 || x.dir || x.n || LOADED.has(x.k)).map(x => ({ ...x, k: x.k, t: titleOf(x.k), dir: dirOfKey(x.k), d: x.d || 0, ...(x.n ? { n: x.n } : {}) }));
    optA();
  };
  const bindFac = (root, onDir) => {
    $$('.fcount', root).forEach(c => $$('button', c).forEach(btn => btn.onclick = e => {
      e.stopPropagation(); if (!editable) return; const k = c.dataset.fk;
      const v = Math.max(0, fget(k) + Number(btn.dataset.d));
      if (v) FD.set(k, { ...(FD.get(k) || { k }), d: v }); else if (FD.has(k)) FD.get(k).d = 0;
      $('b', c).textContent = fmtD(v); c.classList.toggle('set', v > 0); dirty = true; syncTotal(); auto(); onDir?.();
    }));
    $$('.ftag[data-tk]', root).forEach(t => t.onclick = () => pickDir(t.dataset.tk, onDir));
  };
  // בחירת כיוון בחלון. אפיון שהושלם: הבחירה נעולה עד לחיצה על "עריכה" — צפייה לא משנה בטעות
  const pickDir = (k, onDir) => {
    if (!editable) return;
    const cur = FD.get(k)?.dir, lock = spec.status === 'done';
    sheet(`<h3>כיוון החזית</h3><div class="dirpick">${FACES.map(f => `<button type="button" class="chip" data-v="${f}" aria-pressed="${cur === f}" ${lock ? 'disabled' : ''}><span class="ar" aria-hidden="true">${ARW[f]}</span>${f}</button>`).join('')}</div>
      ${lock ? `<button type="button" class="btn block" id="dpe">${icon('pen', 18)} עריכה</button>` : ''}<button type="button" class="btn ghost block" data-close>סגירה</button>`, (sh, close) => {
      const e = $('#dpe', sh); if (e) e.onclick = () => { $$('.dirpick button', sh).forEach(x => x.disabled = false); e.remove(); };
      $$('.dirpick button', sh).forEach(x => x.onclick = () => { close(); if (x.dataset.v === cur) return;
        FD.set(k, { ...(FD.get(k) || { k, d: 0 }), dir: x.dataset.v }); dirty = true; syncTotal(); auto(); onDir?.(); });
    });
  };
  bindFac(el); syncTotal(true);
  // תמונות חזית של הסוקר (כולל ממתינות בתור) + כרטיסי מצפן כשאין תמונות
  async function drawFacades() {
    const box = $('#facs'); if (!box) return;
    let rows = [];
    try { const { data } = await sb.from('photos').select('id,storage_path').eq('spec_id', spec.id).eq('kind', 'facade').order('created_at'); rows = data || []; } catch {}
    const urls = await thumbUrls('field', rows.map(r => r.storage_path));
    const pend = await pendingPhotos(m => m.spec_id === spec.id && m.kind === 'facade');
    // החדשה ביותר ראשונה, צמודה לכפתור הצילום (אוריאל 03/11). רק סדר תצוגה; בשרת לפי created_at כמו קודם
    const cards = [...rows.map(r => ({ id: r.id, src: urls[r.storage_path].t, full: urls[r.storage_path].f })), ...pend.map(p => ({ id: p.photoId, src: URL.createObjectURL(p.blob) }))].reverse();
    NPH.facade = cards.length; ready();
    // כרטיס מצפן לכל כיוון שעוד אין לו צילום — סופרים ימים גם בלי צילום לכל חזית
    const covered = () => new Set(cards.map(c => FD.get(c.id)?.dir).filter(Boolean)), cv = covered();
    const hideC = (f, cs) => cs.has(f) && !(fget(f) > 0);
    box.innerHTML = (shoot ? `<label class="fc addfc">${icon('plus', 22)}<b>צילום חזית</b><input type="file" accept="image/*" capture="environment" multiple></label>` : '')
      + cards.map(c => `<div class="fc" data-pk="${esc(c.id)}"><button class="fcimg" type="button" data-z="${esc(c.id)}"><img src="${esc(c.src)}" data-full="${esc(c.full || c.src)}" alt=""></button>${noteTag(c.id)}${dirTag(c.id)}${counter(c.id)}</div>`).join('')
      + FACES.map(f => `<div class="fc compass" data-cf="${esc(f)}" ${hideC(f, cv) ? 'hidden' : ''}><div class="cmp">${esc(f)}</div><div><b>חזית ${esc(f)}</b></div>${counter(f)}</div>`).join('');
    // הגדלה = גלריה של תמונות החזית בלבד, לפי סדר הרכבת, עם הכיוון בכותרת
    $$('[data-z]', box).forEach(i => i.onclick = () => {
      const g = cards.map(c => ({ src: c.full || c.src, title: [FD.get(c.id)?.dir ? 'חזית ' + FD.get(c.id).dir : b.name, FD.get(c.id)?.n].filter(Boolean).join(' · ') })), k = cards.findIndex(c => c.id === i.dataset.z);
      zoom(g[k].src, g[k].title, g); });
    // ניווט לפי כיוון מעל הרכבת: גלילה לתמונה הראשונה של הכיוון; לחיצה חוזרת = הבאה באותו כיוון. לא כותב כלום
    let at = { f: null, i: -1 };
    const drawNav = () => { const nb = $('#fnav'); if (!nb) return;
      const of = f => cards.filter(c => FD.get(c.id)?.dir === f);
      nb.hidden = cards.length < 2;
      nb.innerHTML = FACES.map(f => { const n = of(f).length; return `<button type="button" data-nf="${f}" ${n ? '' : 'disabled'} aria-label="${f}: ${n} תמונות"><span>${f}</span><span class="n">${n}</span></button>`; }).join('');
      $$('[data-nf]', nb).forEach(x => x.onclick = () => { const f = x.dataset.nf, L = of(f); if (!L.length) return;
        at = { f, i: at.f === f ? (at.i + 1) % L.length : 0 };
        const card = box.querySelector(`[data-pk="${CSS.escape(L[at.i].id)}"]`); if (!card) return;
        card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
        $$('.hl', box).forEach(c => c.classList.remove('hl')); void card.offsetWidth; card.classList.add('hl');
        $$('[data-nf]', nb).forEach(y => y.setAttribute('aria-current', y === x)); });
    };
    drawNav();
    const onDir = () => { const c2 = covered(); $$('[data-cf]', box).forEach(x => x.hidden = hideC(x.dataset.cf, c2));
      $$('.ftag[data-tk]', box).forEach(t => { const d = FD.get(t.dataset.tk)?.dir; t.classList.toggle('none', !d); t.firstElementChild.innerHTML = dirTxt(d); t.setAttribute('aria-label', 'כיוון החזית: ' + (d || 'לא סומן')); });
      drawNav(); };
    bindFac(box, onDir); bindNotes(box);
    // אחרי עדכון מחוץ לכרטיס (גיליון הפרטים): המונה של הכרטיס מתחלף, התווית/המצפן/הניווט מתעדכנים
    facFresh = k => { const c = box.querySelector(`[data-pk="${CSS.escape(k)}"]`);
      if (c) { const t = document.createElement('template'); t.innerHTML = counter(k); c.querySelector('.fcount')?.replaceWith(t.content.firstElementChild); bindFac(c, onDir);
        const nt = document.createElement('template'); nt.innerHTML = noteTag(k); const old = c.querySelector('.fnote'), nw = nt.content.firstElementChild;
        if (old && nw) old.replaceWith(nw); else if (old) old.remove(); else if (nw) c.querySelector('.fcimg')?.after(nw); bindNotes(c); }
      onDir(); };
    const inp = $('input[type=file]', box);
    if (inp) inp.onchange = async () => {
      const added = [];
      for (const f of [...inp.files]) {
        try { const blob = await shrink(f), photoId = crypto.randomUUID();
          await enqueue({ kind: 'photo', blob, photoId, path: `${state.user.id}/spec/${spec.id}/${photoId}.jpg`, meta: { spec_id: spec.id, building_id: b.id, site_id: s.id, kind: 'facade' } });
          FD.set(photoId, { k: photoId, d: 0 }); added.push(photoId);
        } catch { toast('תמונה אחת לא נשמרה'); }
      }
      dirty = true; if (spec.status === 'new') form.status = 'draft'; await save(false, true); await drawFacades(); geoSilent();
      // מיד אחרי הצילום: הרכבת גוללת לתמונה החדשה, ונפתח גיליון קצר של כיוון + ימים לתמונה הזו (טל ואוריאל, fb1e54f4)
      if (added.length) facDetails(added, 0); else { const fb = $('#facs'); if (fb) fb.scrollLeft = 0; }
    };
  }
  let facFresh = null;
  // גיליון פרטי חזית לתמונה שצולמה עכשיו: אותם שדות כמו בכרטיס (FD: dir + d), שמירה/דילוג. כמה תמונות — אחת אחרי השנייה
  const facDetails = (ids, i) => {
    const k = ids[i], box = $('#facs'); if (!k || !box || !editable) return;
    const card = box.querySelector(`[data-pk="${CSS.escape(k)}"]`);
    if (card) { card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
      $$('.hl', box).forEach(c => c.classList.remove('hl')); void card.offsetWidth; card.classList.add('hl'); }
    let dir = FD.get(k)?.dir || null, d = fget(k), n = FD.get(k)?.n || '';
    const src = card?.querySelector('img')?.getAttribute('src');
    const go = j => setTimeout(() => facDetails(ids, j), 200);
    sheet(`<div class="fdet">${src ? `<img class="fdimg" src="${esc(src)}" alt="">` : ''}<div class="grow"><h3 class="sh">פרטי החזית</h3>${ids.length > 1 ? `<small class="muted"><bdi dir="ltr" class="fdn">${i + 1}/${ids.length}</bdi></small>` : ''}</div></div>
      <div class="field">כיוון<div class="dirpick">${FACES.map(f => `<button type="button" class="chip" data-v="${f}" aria-pressed="${dir === f}"><span class="ar" aria-hidden="true">${ARW[f]}</span>${f}</button>`).join('')}</div></div>
      <div class="field">ימי עבודה לחזית<div class="stepper"><button type="button" data-dd="-0.5" aria-label="פחות">−</button><b class="sval grow" id="fdv">${fmtD(d)}</b><button type="button" data-dd="0.5" aria-label="יותר">+</button></div></div>
      <label class="field">הערה<input type="text" id="fdnote" maxlength="80" enterkeyhint="done" autocomplete="off" value="${esc(n)}" placeholder="מרפסות בקומה 3, גישה מהחניה"></label>
      <div class="row-btns"><button type="button" class="btn ghost" id="fdskip">דילוג</button><button type="button" class="btn primary" id="fdok">שמירה</button></div>`, (sh, close) => {
      $$('.dirpick button', sh).forEach(x => x.onclick = () => { dir = dir === x.dataset.v ? null : x.dataset.v; $$('.dirpick button', sh).forEach(y => y.setAttribute('aria-pressed', y.dataset.v === dir)); });
      $$('[data-dd]', sh).forEach(x => x.onclick = () => { d = Math.max(0, d + Number(x.dataset.dd)); $('#fdv', sh).textContent = fmtD(d); });
      const next = () => { close(); if (ids[i + 1]) go(i + 1); };
      $('#fdskip', sh).onclick = next;
      const ni = $('#fdnote', sh); ni.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#fdok', sh).click(); } };
      $('#fdok', sh).onclick = () => { n = ni.value.replace(/\s+/g, ' ').trim();
        if (dir !== (FD.get(k)?.dir || null) || d !== fget(k) || n !== (FD.get(k)?.n || '')) { const x = { ...(FD.get(k) || { k }), dir, d }; if (n) x.n = n; else delete x.n; FD.set(k, x); dirty = true; syncTotal(); auto(); facFresh?.(k); }
        next(); };
    }, i ? { back: () => go(i - 1) } : undefined);
  };
  drawFacades();
  $('#dm').onclick = () => { days.value = Math.max(0, (Number(days.value) || 0) - 0.5); days.oninput(); };
  $('#dp').onclick = () => { days.value = (Number(days.value) || 0) + 0.5; days.oninput(); };
  const fl = $('#floors');
  fl.oninput = () => set('floors', fl.value === '' ? null : Math.max(0, Math.min(200, Math.round(Number(fl.value)))));
  $('#fm').onclick = () => { fl.value = Math.max(0, (Number(fl.value) || 0) - 1); fl.oninput(); };
  $('#fp').onclick = () => { fl.value = Math.min(200, (Number(fl.value) || 0) + 1); fl.oninput(); };
  ['obstacles_text', 'notes', 'highlights'].forEach(k => $('#' + k).oninput = e => set(k, e.target.value));
  // 393: הערות פנימיות (שותפים בלבד) — טבלה נפרדת spec_private, לא בטופס ולא בתור. שרת בלי 393: השדה נשאר מוסתר.
  const inf = $('#inotesf'), ino = $('#inotes');
  if (inf && ino && spec.id) {
    sb.from('spec_private').select('internal_notes').eq('spec_id', spec.id).maybeSingle().then(({ data, error }) => {
      if (error || !ino.isConnected) return; ino.value = data?.internal_notes || ''; inf.hidden = false; });
    let it = null, last = null;
    const put = async () => { it = null; const v = ino.value; if (v === last) return;
      const { error } = await sb.rpc('spec_private_set', { p_spec: spec.id, p_text: v });
      if (error) toast(navigator.onLine ? 'ההערה הפנימית לא נשמרה' : 'הערה פנימית נשמרת רק עם קליטה', 2600, 'error'); else last = v; };
    ino.oninput = () => { clearTimeout(it); it = setTimeout(put, 900); };
    ino.onblur = () => { if (it) { clearTimeout(it); put(); } };
  }
  const ar = $('#area'); if (ar) ar.oninput = () => { set('area_m2', ar.value === '' ? null : Math.max(0, Number(ar.value))); rate(); };
  const spb = $('#splitb'); if (spb) spb.onclick = async () => {
    if (!navigator.onLine) return toast('יצירת מבנים דורשת קליטה');
    if (spb.disabled || !(await confirmBox(`ליצור ${NAMES.length} מבנים?`, { body: NAMES.join(' · '), ok: 'יצירת המבנים' }))) return;
    spb.disabled = true; if (dirty) await save(false, true);
    await sb.rpc('rename_building', { b: b.id, n: NAMES[0] });   // 088 — בלעדיו המבנה הקיים נשאר בשמו
    for (const n of NAMES.slice(1)) { const { error } = await sb.rpc('add_building', { s: s.id, n, fl: form.floors ?? null }); if (error) { spb.disabled = false; return toast(errText(error, 'המבנים לא נוספו — נסו שוב')); } }
    location.hash = '#/site/' + slug;
  };
  TOGS.forEach(([k]) => $('#t_' + k).onchange = e => set(k, e.target.checked));
  const opsSet = () => { form.site_ops = { ...OPS }; dirty = true; auto(); ready(); };
  $$('[data-op]', el).forEach(c => c.onclick = () => { const k = c.dataset.op; OPS[k] = OPS[k] === c.dataset.v ? null : c.dataset.v;
    $$(`[data-op="${k}"]`, el).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === OPS[k]));
    if (k === 'air' && $('#airAuth')) $('#airAuth').hidden = OPS.air !== 'מוגבל';
    opsSet(); });
  if ($('#airAdd')) $('#airAdd').onclick = () => { const i = $('#airOther'), v = i.value.trim().replace(/\s+/g, ' ');
    if (!v || OPS.air_auth.includes(v)) return; OPS.air_auth.push(v); i.value = '';
    const c = document.createElement('button'); c.type = 'button'; c.className = 'chip'; c.dataset.v = v; c.textContent = v; c.setAttribute('aria-pressed', 'true');
    c.onclick = () => { const a = OPS.air_auth, j = a.indexOf(v); j < 0 ? a.push(v) : a.splice(j, 1); c.setAttribute('aria-pressed', j < 0); opsSet(); };
    $('#airAuth .chips').append(c); opsSet(); };
  $$('[data-opm]', el).forEach(c => c.onclick = () => { const a = OPS[c.dataset.opm], v = c.dataset.v, i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1);
    c.setAttribute('aria-pressed', i < 0); if (c.dataset.opm === 'hazards') $('#obstBox').hidden = !a.length && !(form.obstacles_text || '').trim(); opsSet(); });
  // הקלטה קולית להערות (כשהדפדפן תומך) — מדברים, הטקסט נכנס לשדה
  const addMic = t => { if (editable) MIC.addMic(t); };
  ['notes', 'highlights', 'obstacles_text'].forEach(k => addMic($('#' + k)));
  // ---------- אפשרויות הצעה: "+ עוד אפשרות" משכפל את החלוקה לפי חזית; כל אפשרות נפתחת בלחיצה ----------
  function optA() { const e = $('#optA .odays'); if (e) e.textContent = fmtD(Number(form.days_expected) || 0); }
  // החזיתות של ההצעה הבסיסית, באותם מפתחות (k) כמו הבסיס (ADR 0007): כל חזית של הבסיס — גם עם 0 ימים — ואחריהן רק כיוונים שאין להם חזית בבסיס.
  // כך אפשרות ב׳ שהלקוח מאשר מתחברת לאותן תמונות ולאותה תכנית (לא "צפון" במקום מזהה התמונה)
  function baseFacs() {
    const on = [...FD.values()].filter(x => x.d > 0 || x.dir || LOADED.has(x.k)).map(x => ({ k: x.k, t: titleOf(x.k), dir: dirOfKey(x.k), d: Number(x.d) || 0 }));
    if (imgs.length) return [...FAC.map(f => ({ k: f.id, t: f.title, dir: f.dir, d: fget(f.id) })), ...on.filter(x => !FAC.some(f => f.id === x.k))];
    const dirs = new Set([...FD.values()].map(x => dirOfKey(x.k)).filter(Boolean)), has = new Set(on.map(x => x.dir));
    const rest = (dirs.size ? FACES.filter(f => dirs.has(f)) : on.length ? [] : FACES).filter(f => !has.has(f)).map(f => ({ k: f, t: 'חזית ' + f, dir: f, d: 0 }));
    return [...on, ...rest];
  }
  const vfmt = d => d ? fmtD(d) : '—';
  const vdays = v => v.facade_days.reduce((t, x) => t + (Number(x.d) || 0), 0);
  const flab = x => /מצילום/.test(x.t || '') && x.dir ? 'חזית ' + x.dir : x.t || (x.dir ? 'חזית ' + x.dir : 'חזית');
  const openV = new Set();
  function drawOpts() {
    const box = $('#opts'); if (!box) return;
    const live = V.filter(v => !v.archived);
    const aRow = `<span class="otag">${optLabel(0)}</span><span class="grow oname">${esc(form.base_name || '')}</span><b class="odays">${fmtD(Number(form.days_expected) || 0)}</b>`;
    box.innerHTML = (!live.length ? '' : BASEN ? `<details class="fold opt" id="optA" ${openV.has('a') ? 'open' : ''}><summary>${aRow}</summary><input type="text" class="oin" maxlength="60" value="${esc(form.base_name || '')}" placeholder="שם, למשל: מזרח · רק זכוכיות" aria-label="שם האפשרות"></details>`
      : `<div class="lrow optrow" id="optA">${aRow}</div>`)
      + live.map((v, i) => `<details class="fold opt" data-vid="${esc(v.id)}" ${openV.has(v.id) ? 'open' : ''}><summary><span class="otag">${optLabel(i + 1)}</span><span class="grow oname">${esc(v.name || '')}</span><b class="odays">${vfmt(vdays(v))}</b></summary>
        <input type="text" class="oin" maxlength="60" value="${esc(v.name || '')}" placeholder="שם, למשל: רק חזית מערב" aria-label="שם האפשרות">
        <div class="ofacs">${v.facade_days.map((x, j) => `<div class="ofrow"><span class="grow">${esc(flab(x))}</span><div class="ostep${x.d > 0 ? ' set' : ''}" data-j="${j}"><button type="button" data-d="-0.5" aria-label="פחות">−</button><b>${x.d > 0 ? fmtD(x.d) : 'לא כלול'}</b><button type="button" data-d="0.5" aria-label="יותר">+</button></div></div>`).join('')}</div>
        <textarea class="onotes" placeholder="הערות" aria-label="הערות">${esc(v.notes || '')}</textarea>
        ${editable ? `<div class="row-btns"><button type="button" class="btn ghost" data-act="dup">${icon('plus', 16)} שכפול</button><button type="button" class="btn ghost" data-act="rm">הסרה</button></div>` : ''}</details>`).join('')
      + (editable ? `<button type="button" class="btn ghost block addopt" id="addopt">${icon('plus', 18)} עוד אפשרות</button>` : '');
    const touch = () => { dirty = true; auto(); };
    const A = $('details#optA', box); if (A) { A.ontoggle = () => A.open ? openV.add('a') : openV.delete('a');
      const ai = $('.oin', A); ai.oninput = () => { form.base_name = ai.value.trim() || null; $('.oname', A).textContent = form.base_name || ''; touch(); }; }
    $$('details.opt[data-vid]', box).forEach(d => {
      const v = V.find(x => x.id === d.dataset.vid);
      d.ontoggle = () => d.open ? openV.add(v.id) : openV.delete(v.id);
      const nm = $('.oin', d); nm.oninput = () => { v.name = nm.value.trim(); $('.oname', d).textContent = v.name; touch(); };
      const nt = $('.onotes', d); nt.oninput = () => { v.notes = nt.value; touch(); }; addMic(nt);
      $$('.ostep', d).forEach(c => $$('button', c).forEach(btn => btn.onclick = () => {
        if (!editable) return; const x = v.facade_days[+c.dataset.j]; x.d = Math.max(0, (Number(x.d) || 0) + Number(btn.dataset.d));
        $('b', c).textContent = x.d > 0 ? fmtD(x.d) : 'לא כלול'; c.classList.toggle('set', x.d > 0); v.days = vdays(v); $('.odays', d).textContent = vfmt(v.days); touch();
      }));
      $$('[data-act]', d).forEach(btn => btn.onclick = async () => {
        if (btn.dataset.act === 'dup') { const c = { ...structuredClone(v), id: crypto.randomUUID() }; V.splice(V.indexOf(v) + 1, 0, c); openV.add(c.id); touch(); return drawOpts(); }
        if (!(await confirmBox(`להסיר את ${optLabel(live.indexOf(v) + 1)}${v.name ? ' · ' + v.name : ''}?`, { ok: 'הסרה' }))) return;
        v.archived = true; openV.delete(v.id); touch(); drawOpts();
      });
    });
    const add = $('#addopt', box); if (add) add.onclick = () => {
      const fd = baseFacs(), v = { id: crypto.randomUUID(), name: '', facade_days: fd, days: fd.reduce((t, x) => t + (Number(x.d) || 0), 0), notes: '', archived: false };
      V.push(v); openV.add(v.id); touch(); drawOpts();
      setTimeout(() => $(`details.opt[data-vid="${v.id}"] .oin`)?.focus(), 50);
    };
  }
  if (VARS) drawOpts();
  // TODO(ADR 0007 החלטה 5, שלב 2): כפתור מנהל "זו ההצעה שאושרה" — הופך אפשרות לבסיס לפני בניית התכנית.
  // לא טריוויאלי: אפשרויות ישנות נשמרו במפתחות כיוון ולא במזהי התמונות (צריך מיפוי לפי dir), והבסיס הקודם צריך להישמר כאפשרות בארכיון.

  // מה חסר כדי לסיים — פס התקדמות קטן בראש הטופס. לחיצה = קפיצה לשדה
  function ready() {
    const box = $('#ready'); if (!box) return;
    const it = [...(restricted(s) ? [] : [['ph', 'תמונות', NPH.site + NPH.facade + NPH.obstacle > 0, '#facs, #ph_site']]), ['d', 'ימים', Number(form.days_expected) > 0, '#days'],
      ['ops', 'שטח', !!(OPS.water && OPS.access), '#secops'], ['loc', 'מיקום', !!s.lat, '.stools']];
    const n = it.filter(x => x[2]).length;
    box.innerHTML = `<span class="rbar"><i style="width:${Math.round(n / it.length * 100)}%"></i></span>${it.map(([k, l, ok, sel]) => `<button type="button" class="rdot ${ok ? 'ok' : ''}" data-go="${sel}">${ok ? icon('check', 13) : ''}${l}</button>`).join('')}`;
    $$('[data-go]', box).forEach(x => x.onclick = () => document.querySelector(x.dataset.go)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  // תמונות: קיימות מהשרת + ממתינות בתור
  async function drawPhotos(kind) {
    const box = $('#ph_' + kind); if (!box) return;
    let rows = [];
    try { const { data } = await sb.from('photos').select('id,storage_path').eq('spec_id', spec.id).eq('kind', kind).order('created_at'); rows = data || []; } catch {}
    const urls = await thumbUrls('field', rows.map(r => r.storage_path));
    const pend = await pendingPhotos(m => m.spec_id === spec.id && m.kind === kind);
    NPH[kind] = rows.length + pend.length; ready();
    box.innerHTML = rows.map(r => `<div class="ph"><img src="${esc(urls[r.storage_path].t)}" alt="" data-full="${esc(urls[r.storage_path].f)}" data-z="${esc(urls[r.storage_path].f)}"></div>`).join('')
      + pend.map(p => `<div class="ph"><img src="${URL.createObjectURL(p.blob)}" alt=""><span class="q">ממתין</span></div>`).join('')
      + (shoot ? `<label class="addph">${icon('plus', 18)} תמונה<input type="file" accept="image/*" multiple data-k="${kind}"></label>` : '');
    $$('[data-z]', box).forEach(i => i.onclick = () => zoom(i.dataset.z, b.name));
    const inp = $('input[type=file]', box);
    if (inp) inp.onchange = async () => {
      const files = [...inp.files]; if (!files.length) return;
      toast(`שומר ${files.length} תמונות…`);
      for (const f of files) {
        try {
          const blob = await shrink(f), photoId = crypto.randomUUID();
          await enqueue({ kind: 'photo', blob, photoId, path: `${state.user.id}/spec/${spec.id}/${photoId}.jpg`,
            meta: { spec_id: spec.id, building_id: b.id, site_id: s.id, kind } });
        } catch { toast('תמונה אחת לא נשמרה. נסו תמונה אחרת'); }
      }
      if (spec.status === 'new') { form.status = 'draft'; await save(false, true); }
      drawPhotos(kind); geoSilent();
    };
  }
  import('../lib/leadphotos.js').then(m => m.photoStrip($('#blph', el), { site: s.id })).catch(() => {});   // 461: תמונות מהלקוח, בראש טופס האפיון
  drawPhotos('site'); drawPhotos('obstacle');

  async function save(done, quiet) {
    clearTimeout(tm); tm = null;
    const patch = {};
    ['days_expected', 'facades', 'facade_days', 'work_window', 'method', 'washed_last', 'density', 'material', 'obstacles', 'obstacles_text', 'docking', 'hydrants', 'power', 'secure_storage', 'notes', 'highlights', 'floors'].forEach(k => patch[k] = form[k] ?? null);
    // הבחירות החדשות קובעות את עמודות מאנדי הקיימות (הידרנטים / מקור חשמל / מכשולים)
    patch.site_ops = { ...OPS };
    patch.hydrants = OPS.water === 'הידרנט'; patch.power = OPS.power === 'שקע באתר';
    patch.obstacles = OPS.hazards.length > 0 || !!(form.obstacles_text || '').trim();
    ['obstacles', 'docking', 'hydrants', 'power', 'secure_storage'].forEach(k => patch[k] = !!patch[k]);
    if (VARS) patch.variants = V;
    if (BASEN) patch.base_name = form.base_name || null;   // כולל אפשרויות שהוסרו (archived) — לא נמחק כלום
    if ('area_m2' in spec) patch.area_m2 = form.area_m2 ?? null;   // העמודה מ-088; לפני כן לא נשלחת
    patch.status = done ? 'done' : (spec.status === 'done' ? 'done' : 'draft');
    patch.surveyor_id = spec.surveyor_id || state.user.id;
    await enqueue({ kind: 'update', table: 'specs', rowId: spec.id, patch });
    Object.assign(spec, patch); b.spec = spec; if (patch.floors != null) b.floors = patch.floors; await cache.set('site:' + slug, s);
    dirty = false; const [c2, t2] = statOf(spec); const p = $('#stp'); if (p) { p.className = 'pill ' + c2; p.textContent = t2; }
    if (!quiet) toast(navigator.onLine ? (done ? 'האפיון הושלם ונשמר' : 'נשמר') : 'נשמר בטלפון · יישלח כשתחזור קליטה');
  }
  if (editable) {
    $('#sv').onclick = () => save(false);
    $('#dn').onclick = async () => {
      if (!(Number(form.days_expected) > 0)) { toast('חסר: ימי עבודה צפויים (יותר מ-0)'); days.focus(); return; }
      if (form.method !== 'סנפלינג' && !OPS.air) { toast('חסר: מרחב אווירי. האם האתר באזור אסור לטיסה?', 2600, 'error'); $('#secops')?.scrollIntoView({ block: 'center' }); return; }
      if (OPS.air === 'מוגבל' && !OPS.air_auth.length) { toast('אזור מוגבל: לבחור לפחות גוף מפקח אחד', 2600, 'error'); $('#airAuth')?.scrollIntoView({ block: 'center' }); return; }
      const dn = $('#dn'); if (dn.disabled) return; dn.disabled = true;
      await geoSilent(6000);
      const miss = [!restricted(s) && !(NPH.site + NPH.facade + NPH.obstacle) && 'אין תמונות', !s.lat && 'אין מיקום'].filter(Boolean);
      if (miss.length && !(await confirmBox(miss.join(' · ') + ' — לסיים בכל זאת?', { ok: 'סיום האפיון' }))) { dn.disabled = false; return; }
      const at = Date.now(); await save(true, true); dn.disabled = false; doneSheet(at);
    };
  }
  // סיכום קצר אחרי סיום: ימים · חזיתות · מצב השליחה למאנדי
  function doneSheet(at) {
    const up = () => goUp(s.kind === 'lead' && s.buildings.length === 1 ? '#/specs' : '#/site/' + slug);
    const fac = (form.facade_days || []).filter(x => x.d > 0), dirs = [...new Set(fac.map(x => x.dir).filter(Boolean))];
    const pushed = !!s.spec_pushed_at && +new Date(s.spec_pushed_at) > at;
    const push = !navigator.onLine ? 'יישלח כשתחזור קליטה' : pushed ? mon('נשלח למאנדי', 'נשלח למשרד') : 'יישלח אוטומטית';
    // המבנה הבא שעוד לא הושלם — ממשיכים אליו בלחיצה, בלי לחזור לרשימה
    const nx = s.buildings.length > 1 ? [...s.buildings.slice(s.buildings.indexOf(b) + 1), ...s.buildings.slice(0, s.buildings.indexOf(b))].find(x => x.spec?.status !== 'done') : null;
    sheet(`<h3>האפיון הושלם</h3>
      <div class="kpis"><div class="kpi"><b>${nf(Number(form.days_expected))}</b><span>ימי עבודה</span></div>${fac.length ? `<div class="kpi"><b>${fac.length}</b><span>${dirs.length ? esc(dirs.join(' · ')) : 'חזיתות'}</span></div>` : ''}</div>
      <div class="list"><div class="lrow"><span class="mic ${pushed ? 'ok' : ''}">${icon('send', 19)}</span><span class="grow"><b>${push}</b></span></div>
        ${(p => p.length ? `<div class="lrow"><span class="mic">${icon('check', 19)}</span><span class="grow"><b>להכנה בתכנית</b><small>${esc(p.join(' · '))}</small></span></div>` : '')([OPS.water === 'מכלית' && 'מכלית מים', OPS.power === 'גנרטור' && 'גנרטור', ...OPS.permits, ['נדרש תיאום', 'מוגבל'].includes(OPS.air) && 'מרחב אווירי'].filter(Boolean))}
        ${OPS.hazards.length ? `<div class="lrow"><span class="mic">${icon('alert', 19)}</span><span class="grow"><b>סיכונים</b><small>${esc(OPS.hazards.join(' · '))}</small></span></div>` : ''}</div>
      ${nx ? `<button class="btn primary block" id="dnnx">המשך ל${esc(nx.name)}</button>` : ''}
      <button class="btn ${nx ? 'ghost' : 'primary'} block" id="dnok">סגירה</button>`, (sh, close) => { $('#dnok', sh).onclick = () => { close(); up(); };
        const n2 = $('#dnnx', sh); if (n2) n2.onclick = () => { close(); location.hash = `#/b/${slug}/${nx.id}`; }; });
  }
  bindSiteTools(s);
  import('../lib/audit.js').then(m => m.signature($('#sig'), { building_id: b.id }, { surveyor: spec.surveyor_id }));
  $('#bk').onclick = async () => { if (dirty && editable) await save(false, true); goUp(s.kind === 'lead' && s.buildings.length === 1 ? '#/specs' : '#/site/' + slug); };
  addEventListener('hashchange', function h() { if (dirty && editable) save(false, true); removeEventListener('hashchange', h); }, { once: true });
}
