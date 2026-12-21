// 407 (v191, אביחי 13/12/2026): "כל המידע" בכרטיס הליד ובתיק הלקוח — הצעות מורנינג + אפליקציה, אפיונים (גם של לידים קודמים באותו אתר),
// פרויקטים, לידים קודמים (כולל הפסד וסיבה) וקבצים. איש המכירות לא מקשר כלום: השרת מתאים (mq_info_apply), כאן רק מציגים.
// הצעה בינונית: "נראה שזו הצעה של הליד הזה" · מאשר / לא (mq_info_decide; שותף או אחראי הליד). v191: נציג מאשר רק מסמך של לקוח הליד (m.can), "לא" תמיד.
// הרשאות וכסף בשרת (lead_info / client_info): נציג — רק הלידים שלו, סכום וקישור למסמך רק בליד שהוא אחראי עליו. קבצים: opp_files דרך ה-RLS הקיים.
// מודול נפרד, חיבור של שורה אחת בכרטיס הליד (sales.js) ובתיק הלקוח (clients.js).
// v191 (אביחי 14/12): אפיון מלא לקריאה בלבד לאיש המכירות (spec_view): חזיתות, חומר, מכשולים, גישה, מים / חשמל, ימים, הערות, תכניות ותמונות.
// עריכה (specs.js) רק עם מודול specs. הערות פנימיות (spec_private) לא כאן.
import { sb, $$, esc, icon, toast, sheet, dm, haptic, can, isRep, signedUrls, zoom } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const nis = v => v == null || v === '' ? '' : `<bdi dir="ltr">₪${Math.round(Number(v)).toLocaleString('he-IL')}</bdi>`;
const QST = { draft: 'טיוטה', sent: 'נשלחה', waiting: 'ממתינה', approved: 'אושרה', rejected: 'נדחתה', cancelled: 'מבוטלת', open: 'פתוחה', closed: 'סגורה' };
const QTONE = { approved: 'ok', rejected: 'bad', cancelled: '', closed: '', open: 'warn', sent: 'warn', waiting: 'warn' };
const SPEC = { done: ['הושלם', 'ok'], draft: ['טיוטה', 'warn'], new: ['טרם אופיין', ''] };
const STG = { new: 'ליד חדש', contact: 'בירור', survey_wait: 'סיור', spec_done: 'אפיון ✓', sub_quote: 'קבלן משנה', pilot_wait: 'פיילוט', pilot_ok: 'פיילוט מאושר',
  pilot_done: 'פיילוט בוצע', quote_sent: 'הצעה נשלחה', discuss: 'מו"מ', won: 'זכייה', handed: 'בתפעול', hold: 'בהמתנה', lost: 'הפסד' };
const STONE = { won: 'ok', handed: 'ok', lost: 'bad', hold: 'warn' };
const SHOW = 3;   // שורות גלויות בכל רשימה; השאר ב"עוד"
const pill = (t, k = '') => t ? `<span class="pill ${k}">${esc(t)}</span>` : '';
const yr = d => d ? `${dm(d)}${String(d).slice(0, 4) !== String(new Date().getFullYear()) ? '.' + String(d).slice(2, 4) : ''}` : '';
const base = f => String(f.name || '').replace(/\.[a-z0-9]{2,5}$/i, '');

// שורה: כפתור רק כשיש לאן להגיע (תוכן אמיתי); אחרת שורת מידע בלי לחיצה
const row = (inner, act, url) => url ? `<a class="sx-ln sx-lnb li-r" href="${esc(url)}" target="_blank" rel="noopener">${inner}<span class="chev">${icon('chev', 16)}</span></a>`
  : act ? `<button type="button" class="sx-ln sx-lnb li-r" ${act}>${inner}<span class="chev">${icon('chev', 16)}</span></button>` : `<div class="sx-ln li-r">${inner}</div>`;
const list = (k, title, rows) => !rows.length ? '' : `<div class="li-sec" data-sec="${k}"><h5 class="li-h">${esc(title)} <span class="fmeta">${rows.length}</span></h5>
  ${rows.slice(0, SHOW).join('')}${rows.length > SHOW ? `<div class="li-more" hidden>${rows.slice(SHOW).join('')}</div><button type="button" class="chip sm li-mb" data-more>עוד ${rows.length - SHOW}</button>` : ''}</div>`;

function quoteRow(q, ctx) {
  const st = QST[q.st] || q.st || '', other = q.opp && !q.self ? q.opp_title : '';
  const head = `${q.no ? 'הצעה ' + esc(q.no) : 'הצעה באפליקציה'}${q.amt != null ? ' · ' + nis(q.amt) : ''}`;
  const sub = [yr(q.date), q.src === 'morning' ? 'מורנינג' : 'אפליקציה', other, !q.opp && ctx === 'lead' ? 'של הלקוח' : '', q.desc].filter(Boolean).map(esc).join(' · ');
  const url = /^https:\/\//i.test(q.url || '') ? q.url : '';   // רק https (סקירת אבטחה): קישור אמיתי ל-PDF במורנינג
  const act = q.opp && !q.self ? `data-href="#/opp/${esc(q.opp)}"` : '';
  return row(`<span class="grow"><b>${head}</b><small>${sub}</small></span>${pill(st, QTONE[q.st])}`, act, url);
}
function surveyRow(s, i) {
  const [t, k] = SPEC[s.st] || [s.st, ''];
  const sub = [s.b_name && s.site && s.b_name !== s.site ? s.site : '', yr(s.at), s.by].filter(Boolean).map(esc).join(' · ');
  // עם מודול specs: מסך האפיון לעריכה (#/b/<slug>/<מבנה>). כל השאר: האפיון המלא לקריאה בלבד (spec_view)
  const act = can('specs') && s.b && s.slug ? `data-href="#/b/${esc(s.slug)}/${esc(s.b)}"` : `data-sv="${i}"`;
  return row(`<span class="grow"><b>${esc(s.b_name || s.site || 'מבנה')}</b><small>${sub}</small></span>${pill(t, k)}`, act);
}
function projRow(p) {
  const done = /^(הסתיים|שולם)/.test(p.phase || '');
  const sub = [p.site && p.site !== p.name ? p.site : '', p.from ? yr(p.from) + (p.to && p.to !== p.from ? '–' + yr(p.to) : '') : '', p.days ? `${p.days} ימי שטח` : ''].filter(Boolean).map(esc).join(' · ');
  const act = isRep() ? (p.client ? `data-href="#/client/${esc(p.client)}/jobs"` : '') : `data-href="#/p/${esc(p.id)}"`;
  return row(`<span class="grow"><b>${esc(p.name)}</b><small>${sub}</small></span>${pill(done ? 'הסתיים' : p.phase || '', done ? 'ok' : '')}`, act);
}
function leadRow(l) {
  const sub = [yr(l.at), l.site && l.site !== l.title ? l.site : '', l.owner, l.lost].filter(Boolean).map(esc).join(' · ');
  return row(`<span class="grow"><b>${esc(l.title)}</b><small>${sub}</small></span>${pill(STG[l.stage] || l.stage, STONE[l.stage])}`, `data-href="#/opp/${esc(l.id)}"`);
}
function surveySheet(s) {
  const [t, k] = SPEC[s.st] || [s.st, ''];
  const kv = (l, v) => v != null && v !== '' ? `<div class="lrow kv"><span class="grow"><small>${esc(l)}</small><b>${esc(String(v))}</b></span></div>` : '';
  sheet(`<h3>${esc(s.b_name || s.site || 'אפיון')}</h3><div class="row-btns">${pill(t, k)}${s.at ? `<span class="muted small">${esc(dm(s.at))}</span>` : ''}</div>
    <div class="list">${kv('אתר', s.site)}${kv('סוקר', s.by)}${kv('שירות', s.service)}${kv('שיטה', s.method)}${kv('קומות', s.floors)}${kv('שטח חזיתות (מ״ר)', s.area)}
      ${kv('חזיתות', s.facades)}${kv('ימי עבודה צפויים', s.days)}${kv('עיקרים', s.hl)}${kv('הערות', s.notes)}</div>
    <div class="row-btns"><button class="btn ghost" type="button" data-close>סגירה</button></div>`);
}

// אפיון מלא לקריאה בלבד. שרת בלי spec_view / שגיאה: הסיכום מ-lead_info (surveySheet) כמו קודם
const yn = v => v === true ? 'יש' : v === false ? 'אין' : '';
export const openSurvey = s => surveyFull(s);   // ציר הזמן (lib/timeline.js)
async function surveyFull(s) {
  if (!s?.spec) return surveySheet(s);
  const { data: v, error } = await sb.rpc('spec_view', { p_spec: s.spec });
  if (error || !v) { if (error && !/does not exist|schema cache/.test(`${error.code} ${error.message}`)) toast(errText(error, 'האפיון לא נטען'), 2400, 'error'); return surveySheet(s); }
  const [t, k] = SPEC[v.st] || [v.st, ''];
  const kv = (l, x) => x != null && x !== '' ? `<div class="lrow kv"><span class="grow"><small>${esc(l)}</small><b>${esc(String(x))}</b></span></div>` : '';
  const fd = (Array.isArray(v.facade_days) ? v.facade_days : []).filter(x => x && (x.t || x.k));
  const fac = fd.length ? fd.map(x => `${x.t || x.k}${x.d ? ` (${x.d} ימים)` : ''}${x.n ? `: ${x.n}` : ''}`).join(' · ') : (v.facades || []).join(' · ');
  const P = v.plans || [], H = v.photos || [];
  const [pu, hu] = await Promise.all([P.length ? signedUrls('plans', P.map(x => x.path)) : {}, H.length ? signedUrls('field', H.map(x => x.path)) : {}]);
  const gal = (L, U, cap) => L.filter(x => U[x.path]).map((x, i) => `<button type="button" class="ph" data-z="${esc(U[x.path])}" data-t="${esc(cap(x) || '')}"><img loading="lazy" src="${esc(U[x.path])}" alt="${esc(cap(x) || '')}"></button>`).join('');
  const plans = gal(P, pu, x => [x.title, x.dims].filter(Boolean).join(' · ')), photos = gal(H, hu, x => x.cap || x.facade || '');
  sheet(`<h3>${esc(v.b_name || v.site || 'אפיון')}</h3>
    <div class="row-btns">${pill(t, k)}${v.at ? `<span class="muted small">${esc(dm(v.at))}</span>` : ''}<span class="muted small">לקריאה בלבד</span></div>
    <div class="list">${kv('אתר', [v.site, v.address].filter(Boolean).join(' · '))}${kv('סוקר', v.by)}${kv('שירות', v.service)}${kv('שיטה', v.method)}
      ${kv('קומות', v.floors)}${kv('שטח חזיתות (מ״ר)', v.area)}${kv('ימי עבודה צפויים', v.days)}${kv('חזיתות', fac)}
      ${kv('חומר החזית', v.material)}${kv('נשטף לאחרונה', v.washed_last)}${kv('לכלוך וצפיפות', v.density)}${kv('שעות עבודה באתר', v.work_window)}
      ${kv('מכשולים', [yn(v.obstacles), v.obstacles_text].filter(Boolean).join(' · '))}${kv('גישה', v.access)}
      ${kv('ברז מים', yn(v.hydrants))}${kv('חשמל', yn(v.power))}${kv('אזורי עגינה', yn(v.docking))}${kv('אחסון ציוד מאובטח', yn(v.secure_storage))}
      ${kv('עיקרים', v.hl)}${kv('הערות', v.notes)}${v.outside ? kv('מחוץ לאפליקציה', v.outside_note || 'כן') : ''}</div>
    ${plans ? `<h5 class="li-h">תכניות</h5><div class="photos li-ph">${plans}</div>` : ''}${photos ? `<h5 class="li-h">תמונות <span class="fmeta">${H.length}</span></h5><div class="photos li-ph">${photos}</div>` : ''}
    <div class="row-btns">${v.edit && v.slug && v.b ? `<button class="btn ghost" type="button" data-edit>לעריכה</button>` : ''}<button class="btn ghost" type="button" data-close>סגירה</button></div>`, (sh, close) => {
    sh.addEventListener('click', ev => {
      const z = ev.target.closest('[data-z]'); if (z) { zoom(z.dataset.z, z.dataset.t); return; }
      if (ev.target.closest('[data-edit]')) { close?.(); location.hash = `#/b/${encodeURIComponent(v.slug)}/${v.b}`; }
    });
  });
}

async function files(box, ids) {
  if (!box || !ids?.length) return;
  const { data, error } = await sb.from('opp_files').select('id,opp_id,kind,name,ext,storage_path,at').in('opp_id', ids.slice(0, 200)).eq('hidden', false).order('at', { ascending: false }).limit(40);
  if (!box.isConnected || error || !data?.length) return;
  const K = { quote: 'הצעה', spec: 'אפיון' };
  const rows = data.map(f => row(`${icon('file', 18)}<span class="grow"><b>${esc(base(f))}</b><small>${esc([K[f.kind], (f.ext || '').toUpperCase(), yr(String(f.at).slice(0, 10))].filter(Boolean).join(' · '))}</small></span>`, `data-f="${esc(f.id)}"`));
  box.innerHTML = list('files', 'קבצים מלידים קודמים', rows);
  box.onclick = async ev => { const b = ev.target.closest('[data-f]'); if (!b) return;
    const f = data.find(x => x.id === b.dataset.f); if (!f?.storage_path) return toast('הקובץ עוד לא עלה');
    const w = window.open('', '_blank'); const u = (await signedUrls('sales', [f.storage_path], 300))[f.storage_path];
    if (u && w) w.location = u; else { w?.close(); toast('הקובץ לא נפתח'); } };
}

function render(box, D, ctx, id, reload) {
  // בכרטיס הליד: ההצעות של הליד עצמו כבר ב"הצעות מחיר" — כאן רק מה שעוד לא שם
  const Q = (D.quotes || []).filter(q => !(ctx === 'lead' && q.in_card)), S = D.surveys || [], P = D.projects || [], L = D.leads || [], G = D.sug || [];
  const n = Q.length + S.length + P.length + L.length;
  const sug = G.length ? `<div class="sx-blk li-sug"><h5>נראה שזו הצעה של הליד הזה</h5>${G.map((m, i) => `<div class="sx-ln" data-doc="${esc(m.doc)}"><span class="grow"><b>הצעה ${esc(m.no)}${m.amt != null ? ' · ' + nis(m.amt) : ''}</b>
      <small>${esc([yr(m.date), m.client, m.why].filter(Boolean).join(' · '))}</small></span>${D.decide ? `${m.can !== false ? `<button type="button" class="chip sm${i === 0 ? ' primary' : ''}" data-ok="1">מאשר</button>` : '<small class="muted">שותף מאשר</small>'}<button type="button" class="chip sm" data-ok="0">לא</button>` : ''}</div>`).join('')}</div>` : '';
  if (!n && !G.length && !(D.lead_ids || []).length) { box.innerHTML = ''; return; }
  const meta = [Q.length && `${Q.length} הצעות`, S.length && `${S.length} אפיונים`, P.length && `${P.length} פרויקטים`, L.length && `${L.length} לידים`].filter(Boolean).join(' · ');
  box.innerHTML = `${sug}<details class="fold sx-z li-all"><summary><span class="sh">כל המידע</span><span class="fmeta">${esc(meta)}</span></summary>
    ${list('quotes', 'הצעות', Q.map(q => quoteRow(q, ctx)))}${ctx === 'lead' && D.decide && Q.some(q => q.self && q.doc) ? '<button type="button" class="chip sm nh-b" data-nh>הצעה לא של הליד הזה?</button>' : ''}${list('surveys', 'אפיונים', S.map(surveyRow))}${list('projects', ctx === 'lead' ? 'פרויקטים באתר ובלקוח' : 'פרויקטים', P.map(projRow))}
    ${list('leads', ctx === 'lead' ? 'לידים קודמים' : 'לידים', L.map(leadRow))}<div class="li-files"></div></details>`;
  files(box.querySelector('.li-files'), D.lead_ids);
  box.onclick = async ev => {
    const m = ev.target.closest('[data-more]'); if (m) { m.previousElementSibling.hidden = false; m.remove(); return; }
    if (ev.target.closest('[data-nh]')) { const m2 = await import('../lib/quotefix.js'); m2.notHere(id, Q.filter(q => q.self && q.doc).map(q => ({ doc: q.doc, t: ['הצעה ' + (q.no || ''), q.amt != null ? '₪' + Math.round(Number(q.amt)).toLocaleString('he-IL') : '', yr(q.date)].filter(Boolean).join(' · ') })), reload); return; }   // 474
    const h = ev.target.closest('[data-href]'); if (h) { location.hash = h.dataset.href; return; }
    const sv = ev.target.closest('[data-sv]'); if (sv) { surveyFull(S[+sv.dataset.sv]); return; }
    const ok = ev.target.closest('[data-ok]'); if (!ok) return;
    if (!navigator.onLine) return toast('אישור דורש קליטה', 2400, 'error');
    const w = ok.closest('[data-doc]'); $$('button', w).forEach(b => { b.disabled = true; });
    const yes = ok.dataset.ok === '1';
    const { error } = await sb.rpc('mq_info_decide', { p_doc: w.dataset.doc, p_opp: id, p_ok: yes });
    if (error) { $$('button', w).forEach(b => { b.disabled = false; }); return toast(errText(error, 'לא נשמר'), 2600, 'error'); }
    haptic?.(); toast(yes ? 'שויך לליד' : 'הוסר מההצעות', 1800, 'success'); reload();
  };
}

async function load(box, rpc, args, ctx, id) {
  if (!box) return;
  const { data, error } = await sb.rpc(rpc, args);
  if (!box.isConnected) return;
  // לפני 407 בשרת / אין הרשאה (תפעול): לא מציגים כלום. שגיאה אחרת: שורה עם "לנסות שוב"
  if (error) { if (/does not exist|schema cache|42501|אין גישה/.test(`${error.code} ${error.message}`)) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="sx-blk"><div class="sx-ln muted small"><span class="grow">כל המידע לא נטען</span><button type="button" class="chip sm" data-retry>לנסות שוב</button></div></div>`;
    box.querySelector('[data-retry]').onclick = () => load(box, rpc, args, ctx, id); return; }
  render(box, data || {}, ctx, id, () => load(box, rpc, args, ctx, id));
}

export const leadInfo = (box, oppId) => load(box, 'lead_info', { p_opp: oppId }, 'lead', oppId);
export const clientInfo = (box, clientId) => load(box, 'client_info', { p_client: clientId }, 'client', null);
