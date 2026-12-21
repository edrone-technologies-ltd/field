// 393: בקשת סיור אפיון מהנציג + האפיונים של הליד (אביחי 10/12/2026).
// הנציג: בכרטיס הליד — "אפיונים" (אתר, מבנים, מידות, תמונות, הערות, סיכום) + "בקשת סיור" (תאריך, שעה, הערה) + מצב הבקשה.
//   ליד שמוקצה לו: גם הצעות המחיר (מחיר בלבד; בלי עלות / מרווח — לא קיימים בהצעה ולא נשלפים).
// המאשר (טל או שותף): #/sreq — תור "בקשות אפיון", לכל בקשה מה כבר קבוע באותו יום, ושלושה כפתורים: לאשר / מועד אחר / לא לאשר.
// כל ההרשאות בשרת (survey_req_*, rep_lead_surveys). כאן רק מציגים.
import { sb, $, $$, esc, icon, toast, sheet, dm, backBtn, haptic, thumbUrls, isRep, isPartner, hideMoneyText } from '../lib/core.js';   // הערות אפיון: בלי משפטי כסף גם בצד הלקוח (השרת כבר מפריד להערות פנימיות, 393)
import { errText } from '../lib/audit.js';

const ST = { requested: ['ממתין לאישור', 'warn'], counter: ['הוצע מועד אחר', 'warn'], approved: ['נקבע', 'ok'], rejected: ['לא אושר', 'bad'], cancelled: ['הוחלף', ''] };
// 435: בקשה שנסגרה כי האפיון כבר בוצע (survey_auto_apply: cancelled + reason) — לא "הוחלף"
const AUTO_R = ['אפיון זוהה אוטומטית', 'האפיון הושלם'];
const stOf = r => r.status === 'requested' && !r.req_date ? ['בתפעול', 'warn'] : r.status === 'cancelled' && AUTO_R.includes(r.reason) ? ['אפיון בוצע', 'ok'] : ST[r.status] || [r.status, ''];
const SPEC = { done: ['אפיון הושלם', 'ok'], draft: ['בטיוטה', 'warn'], new: ['טרם אופיין', ''] };
const DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const pill = ([t, k]) => `<span class="pill ${k}">${esc(t)}</span>`;
const dow = d => d ? 'יום ' + DOW[new Date(d + 'T12:00').getDay()] : '';
const slot = (d, t) => d ? `${dow(d)} ${dm(d)}${t ? ' · ' + t : ''}` : '';
const isoTZ = (add = 0) => { const x = new Date(Date.now() + add * 864e5); return x.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' }); };
const nextWork = () => { for (let i = 1; i < 8; i++) { const d = isoTZ(i); if (new Date(d + 'T12:00').getDay() !== 6) return d; } return isoTZ(1); };
const first = s => String(s || '').trim().split(/\s+/)[0];
const PH = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z';
const MISS = { stage: 'אפשר לבקש סיור מליד חדש, בבירור או כשהוא כבר בשלב סיור', not_assigned: 'ליד שעוד לא הוקצה', owner_only: 'רק אחראי הליד', lead_only: 'רק לליד' };

// ---------- הנציג: הבלוק בכרטיס הליד ----------
export async function surveyBlock(box, o, { canReq = false, onChange = null } = {}) {
  if (!box) return;
  const { data: D, error } = await sb.rpc('rep_lead_surveys', { p_opp: o.id });
  if (!box.isConnected) return;
  if (error) { box.innerHTML = /does not exist|schema cache/.test(error.message || '') ? '' : `<section class="sx-blk"><h5>אפיונים</h5><div class="sx-ln muted small">${esc(errText(error, 'לא נטען'))}</div></section>`; return; }
  const R = D.requests || [], open = R.find(r => ['requested', 'counter'].includes(r.status)), last = open || R[0];
  const s = D.site, B = s?.buildings || [];
  // הצעות: רק בליד שמוקצה לנציג (השרת מחזיר 0 שורות אחרת — לא מציגים כותרת ריקה)
  let Q = [];
  if (D.assigned && isRep()) { const { data } = await sb.from('opp_quotes').select('id,amount_net,doc_no,sent_at,valid_until,status').eq('opp_id', o.id).order('created_at', { ascending: false }); Q = data || []; }
  if (!box.isConnected) return;

  const reqLn = r => {
    if (!r) return '';
    const base = `<div class="sx-ln sv-req"><span class="grow"><b>${esc(r.status === 'counter' ? 'הוצע: ' + slot(r.counter_date, r.counter_time) : r.status === 'approved' ? slot(r.booked_date, r.booked_time) : r.req_date ? slot(r.req_date, r.req_time) : 'קביעת סיור אפיון')}</b>
      <small>${esc([r.status === 'counter' ? 'ביקשת ' + slot(r.req_date, r.req_time) : '', r.status === 'approved' && r.surveyor ? 'סוקר: ' + r.surveyor : '', r.reason, r.decided_by && r.status !== 'requested' ? first(r.decided_by) : ''].filter(Boolean).join(' · '))}</small></span>${pill(stOf(r))}</div>`;
    const acts = r.status === 'counter' && r.mine && canReq
      ? `<div class="row-btns sv-acts"><button class="btn sm" type="button" data-sv="accept" data-id="${esc(r.id)}">${icon('check', 16)} מתאים לי</button><button class="btn ghost sm" type="button" data-sv="req">מועד אחר</button></div>` : '';
    return base + acts;
  };
  const spec = b => { const x = b.spec; if (!x) return '<div class="sx-ln muted small">אין אפיון</div>';
    const kv = [['שירות', x.service_type], ['שיטה', x.method], ['קומות', x.floors ?? b.floors], ['שטח', (x.area_m2 ?? b.facade_area_m2) ? `${Math.round(x.area_m2 ?? b.facade_area_m2).toLocaleString('he-IL')} מ״ר` : ''],
      ['ימי עבודה', x.days_expected], ['חומר', x.material], ['צפיפות', x.density], ['נשטף לאחרונה', x.washed_last], ['חלון עבודה', x.work_window],
      ['מכשולים', x.obstacles ? x.obstacles_text || 'יש' : ''], ['סוקר', x.surveyor]].filter(([, v]) => v !== null && v !== undefined && v !== '');
    const ops = x.site_ops && typeof x.site_ops === 'object' ? Object.entries(x.site_ops).map(([k, v]) => [{ water: 'מים', power: 'חשמל', access: 'גישה', launch: 'המראה', permits: 'תיאומים', hazards: 'סיכונים', air: 'מרחב אווירי' }[k] || k, typeof v === 'object' ? Object.values(v || {}).filter(z => typeof z === 'string' && z).join(' · ') : String(v ?? '')]).filter(([, v]) => v) : [];
    const fd = Array.isArray(x.facade_days) ? x.facade_days : [];
    return `<div class="sv-kv">${kv.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(String(v))}</b></div>`).join('')}</div>
      ${(t => t ? `<div class="small pre sv-note">${esc(t)}</div>` : '')(D?.redacted ? x.notes : hideMoneyText(x.notes))}${(t => t ? `<div class="small pre sv-note">${esc(t)}</div>` : '')(D?.redacted ? x.highlights : hideMoneyText(x.highlights))}
      ${fd.length ? `<details class="sx-tlm"><summary>${fd.length} חזיתות</summary>${fd.map(f => `<div class="sx-ln"><span class="grow"><b>${esc(f.dir || f.t || 'חזית')}</b><small>${esc(f.n || '')}</small></span><span class="sx-dv">${esc(String(f.d ?? ''))}</span></div>`).join('')}</details>` : ''}
      ${ops.length ? `<details class="sx-tlm"><summary>לוגיסטיקה באתר</summary>${ops.map(([k, v]) => `<div class="sx-ln"><span class="grow">${esc(k)}</span><span class="small">${esc(v)}</span></div>`).join('')}</details>` : ''}
      ${(x.photos || []).length ? `<div class="sv-ph" data-ph="${esc(x.id)}">${x.photos.slice(0, 12).map(p => `<button type="button" class="sv-th" data-p="${esc(p.path)}" aria-label="תמונה"></button>`).join('')}${x.photos.length > 12 ? `<span class="sv-more">+${x.photos.length - 12}</span>` : ''}</div>` : ''}`; };

  const visit = s?.visit_date ? `<div class="sx-ln"><span class="mic">${icon('calendar', 18)}</span><span class="grow"><b>סיור ${esc(slot(s.visit_date, s.visit_time))}</b><small>${esc((s.surveyors || []).join(', '))}</small></span></div>` : '';
  const head = `<h5 class="sx-h5r"><span class="grow">אפיונים</span>${canReq && !open ? `<button class="chip sm" type="button" data-sv="req">${icon('plus', 14)} סיור אפיון</button>` : ''}</h5>`;
  box.innerHTML = `<section class="sx-blk sv" aria-label="אפיונים">${head}${reqLn(last)}${visit}
    ${s ? `<div class="sx-ln"><span class="grow"><b>${esc(s.name || '')}</b><small>${esc([s.address, s.scope].filter(Boolean).join(' · '))}</small></span></div>` : !R.length ? '<div class="sx-ln muted small">עוד אין אתר לאפיון</div>' : ''}
    ${B.map((b, i) => `<details class="fold sx-z sv-b"${i === B.findIndex(z => z.spec?.status === 'done') || B.length === 1 ? ' open' : ''}><summary><span class="sh">${esc(b.name || 'מבנה')}</span>${pill(SPEC[b.spec?.status] || [b.spec?.status || 'אין אפיון', ''])}</summary>${spec(b)}</details>`).join('')}
    ${(s?.briefs || []).length ? `<details class="sx-tlm"><summary>הערות לאפיון (${s.briefs.length})</summary>${s.briefs.map(x => `<div class="small pre sv-note"><b>${esc(first(x.by))} · ${esc(dm(String(x.at).slice(0, 10)))}</b> ${esc(x.body)}</div>`).join('')}</details>` : ''}
    ${R.length > 1 ? `<details class="sx-tlm"><summary>בקשות קודמות</summary>${R.filter(r => r !== last).map(r => `<div class="sx-ln"><span class="grow small">${esc(slot(r.req_date, r.req_time) || 'לתיאום')}${r.reason ? ' · ' + esc(r.reason) : ''}</span>${pill(stOf(r))}</div>`).join('')}</details>` : ''}
    ${Q.length ? `<h5 class="sv-qh">הצעות מחיר</h5>${Q.map(q => `<div class="sx-ln"><span class="grow"><b class="num">${q.amount_net != null ? '₪' + Math.round(q.amount_net).toLocaleString('he-IL') : 'בלי סכום'}</b><small>${esc([q.doc_no ? 'הצעה ' + q.doc_no : '', q.sent_at ? 'נשלחה ' + dm(String(q.sent_at).slice(0, 10)) : '', q.valid_until ? 'בתוקף עד ' + dm(q.valid_until) : ''].filter(Boolean).join(' · '))}</small></span></div>`).join('')}` : ''}
  </section>`;

  // תמונות: קישור חתום לפי ה-RLS (photos_rep_read); לחיצה = מלאה
  $$('.sv-ph', box).forEach(async g => { const P = $$('[data-p]', g).map(x => x.dataset.p); const U = await thumbUrls('field', P).catch(() => ({}));
    $$('[data-p]', g).forEach(x => { const u = U[x.dataset.p]; if (u?.t) x.style.backgroundImage = `url("${u.t}")`; x.onclick = () => u?.f && import('../lib/viewer.js').then(m => m.openViewer(u.f, s?.name || '', P.map(p => U[p]?.f).filter(Boolean))).catch(() => window.open(u.f, '_blank', 'noopener')); }); });
  const again = () => { surveyBlock(box, o, { canReq, onChange }); onChange?.(); };
  $$('[data-sv="req"]', box).forEach(b => b.onclick = () => requestSheet(o, again, open?.status === 'counter' ? open : null));
  $$('[data-sv="accept"]', box).forEach(b => b.onclick = async () => { b.disabled = true;
    const { data: r, error: e } = await sb.rpc('survey_req_accept', { p_id: b.dataset.id });
    b.disabled = false;
    if (e || r?.ok === false) return toast(e ? errText(e, 'לא נקבע') : r.msg || 'לא נקבע', 3000, 'error');
    haptic('success'); toast(`נקבע סיור ${slot(r.date, r.time)}`, 2600, 'success'); again(); });
}

// ---------- הנציג: גיליון הבקשה ----------
export function requestSheet(o, after, prev = null) {
  if (!navigator.onLine) return toast('בקשת סיור דורשת קליטה', 2400, 'error');
  const d0 = prev?.counter_date || nextWork(), t0 = prev?.counter_time || '10:00', fixed0 = !!prev;
  sheet(`<h3>סיור אפיון</h3><div class="muted small">${esc(String(o.title || '').split(':')[0])}</div>
    <div class="sv-coord" id="svco"${fixed0 ? ' hidden' : ''}><span class="mic">${icon(PH, 18)}</span><span class="grow"><b>קביעת סיור אפיון עוברת לתפעול</b><small>יצירת קשר עם הלקוח, תיאום וביצוע</small></span></div>
    <button type="button" class="chip" id="svfix" aria-expanded="${fixed0}">${fixed0 ? 'בלי מועד: התפעול יתאם' : 'כבר סוכם מועד עם הלקוח'}</button>
    <div id="svwhen"${fixed0 ? '' : ' hidden'}><div class="sv-when"><label class="field">תאריך<input type="date" id="svd" min="${isoTZ(0)}" max="${isoTZ(120)}" value="${esc(d0)}" required></label>
    <label class="field">שעה<input type="time" id="svt" step="900" min="06:00" max="20:00" value="${esc(t0)}" required></label></div>
    <small class="muted" id="svdw">${esc(dow(d0))}</small></div>
    <label class="field">הערה לסוקר (רשות)<textarea id="svn" rows="3" maxlength="500" placeholder="חניה, אישור כניסה, גג, מפתח"></textarea></label>
    <div id="svph"></div>
    <div class="row-btns"><button class="btn ghost" type="button" data-close>ביטול</button><button class="btn primary" type="button" id="svok">${fixed0 ? 'שליחה עם המועד' : 'להעביר לתפעול'}</button></div>`, (sh, close) => {
    const D = $('#svd', sh), W = $('#svdw', sh); let fixed = fixed0;
    $('#svfix', sh).onclick = e => { fixed = !fixed; $('#svwhen', sh).hidden = !fixed; $('#svco', sh).hidden = fixed; e.currentTarget.setAttribute('aria-expanded', fixed);
      e.currentTarget.textContent = fixed ? 'בלי מועד: התפעול יתאם' : 'כבר סוכם מועד עם הלקוח'; $('#svok', sh).textContent = fixed ? 'שליחה עם המועד' : 'להעביר לתפעול'; };
    import('../lib/leadphotos.js').then(m => m.photoStrip($('#svph', sh), { opp: o.id, add: true, title: 'תמונות לסוקר' })).catch(() => {});   // 461
    D.oninput = () => { W.textContent = D.value && new Date(D.value + 'T12:00').getDay() === 6 ? 'שבת: לא עובדים' : dow(D.value); };
    $('#svok', sh).onclick = async () => {
      const b = $('#svok', sh), d = fixed ? D.value : null, t = fixed ? $('#svt', sh).value : null;
      if (fixed && (!d || !t)) return toast('חסר תאריך או שעה', 2200, 'error');
      b.disabled = true;
      const { data: r, error } = await sb.rpc('survey_req_create', { p_opp: o.id, p_date: d, p_time: t, p_note: $('#svn', sh).value.trim() || null });
      b.disabled = false;
      if (error) return toast(errText(error, 'לא נשלח'), 3000, 'error');
      if (r?.ok === false) return toast(r.msg || (r.missing || []).map(x => MISS[x?.code] || x?.label || x?.code).join(' · ') || 'לא נשלח', 3200, 'error');
      close(); haptic('success'); toast(d ? `נשלח · ${slot(d, t)}` : 'עבר לתפעול', 2200, 'success'); after?.();
    };
  });
}

// ---------- המאשר: תור "בקשות אפיון" ----------
export async function renderSurveyQueue(el) {
  el.innerHTML = `<header class="phead">${backBtn(isPartner() ? '#/' : '#/ops')}<h1>בקשות סיור</h1><span class="count" id="svcnt"></span></header><div id="svq" class="stack"><div class="skel tall"></div></div>`;
  const box = $('#svq', el);
  const { data: L, error } = await sb.rpc('survey_req_queue');
  if (!el.isConnected) return;
  // 402 (בדק בית Y11): מי שאינו מאשר (שותף / נמען ops_survey_notify, היום טל) — הסבר וקישור, לא "אין הרשאה" מבוי סתום
  if (error && (error.code === '42501' || /הרשאה/.test(error.message || ''))) {
    box.innerHTML = `<div class="empty-card card center"><span class="mic">${icon('calendar', 22)}</span><b>בקשות הסיור מאושרות אצל טל</b>
      <small class="muted">הבקשות מהנציגים מגיעות לטל ולשותפים. סיורים שנקבעו מופיעים בלו״ז</small><a class="btn ghost sm" href="#/schedule">ללו״ז</a></div>`; return; }
  if (error) { box.innerHTML = `<div class="empty-line">${esc(errText(error, 'לא נטען'))}</div>`; return; }
  const R = (L || []).filter(r => r.status === 'requested'), C = (L || []).filter(r => r.status === 'counter');
  $("#svcnt", el).innerHTML = R.length ? `<span class="pill warn">${R.length}</span>` : '';
  if (!R.length && !C.length) { box.innerHTML = `<div class="empty-card card center"><span class="mic">${icon('check', 22)}</span><b>אין בקשות פתוחות</b></div>`; return; }
  const card = r => `<article class="card sv-card" data-id="${esc(r.id)}">
      <div class="sv-top"><span class="grow"><b>${esc(String(r.title || '').split(':')[0])}</b><small>${esc([r.client, r.address || r.site, r.service].filter(Boolean).join(' · '))}</small></span></div>
      ${r.req_date ? `<div class="sv-slot"><span class="mic">${icon('calendar', 18)}</span><span class="grow"><b>${esc(slot(r.req_date, r.req_time))}</b><small>${esc(first(r.rep))} ביקש</small></span></div>`
        : `<div class="sv-slot coord"><span class="mic">${icon(PH, 18)}</span><span class="grow"><b>קביעת סיור אפיון</b><small>${r.at ? 'מ-' + esc(dm(String(r.at).slice(0, 10))) : ''}</small></span></div>
        ${r.phone ? `<div class="sv-call"><span class="grow"><b>${esc(r.contact || 'איש קשר')}</b><small class="num" dir="ltr">${esc(r.phone)}</small></span><a class="btn ghost sm" href="tel:${esc(String(r.phone).replace(/[^\d+]/g, ''))}">${icon(PH, 16)} חיוג</a><a class="btn ghost sm" href="https://wa.me/${esc(String(r.phone).replace(/\D/g, '').replace(/^0/, '972'))}" target="_blank" rel="noopener">וואטסאפ</a></div>` : `<a class="small" href="#/opp/${esc(r.opp_id)}">אין טלפון בליד · לכרטיס</a>`}`}
      ${r.note ? `<div class="small pre sv-note">${esc(r.note)}</div>` : ''}<div data-lp="${esc(r.opp_id)}"></div>
      ${r.req_date ? '' : '<!--'}<div class="sv-day" data-day="${esc(r.req_date)}">${r.n_days || r.n_visits ? `<small class="muted">טוען את היום…</small>` : `<small class="sv-free">${icon('check', 14)} היום פנוי בלו״ז</small>`}</div>${r.req_date ? '' : '-->'}
      ${r.req_date ? '' : `<div class="sv-3 two"><button type="button" class="btn sm sv-ok" data-a="book">${icon('calendar', 16)} קבעתי מועד</button><button type="button" class="btn ghost sm sv-no" data-a="no">לא רלוונטי</button></div>`}
      <div class="sv-3"${r.req_date ? '' : ' hidden'}><button type="button" class="btn sm sv-ok" data-a="ok">${icon('check', 16)} לאשר</button><button type="button" class="btn ghost sm" data-a="counter">מועד אחר</button><button type="button" class="btn ghost sm sv-no" data-a="no">לא לאשר</button></div>
    </article>`;
  box.innerHTML = `${R.map(card).join('')}
    ${C.length ? `<h3 class="sh">ממתין לתשובת הנציג</h3><div class="list">${C.map(r => `<a class="lrow" href="#/opp/${esc(r.opp_id)}"><span class="grow"><b>${esc(String(r.title || '').split(':')[0])}</b><small>${esc(`הוצע ${slot(r.counter_date, r.counter_time)} · ${first(r.rep)} ביקש ${slot(r.req_date, r.req_time)}`)}</small></span>${pill(ST.counter)}</a>`).join('')}</div>` : ''}`;
  // מה כבר קבוע באותו יום: ימי שטח, סיורים, חופשות
  const me = (await sb.auth.getUser().catch(() => ({ data: {} }))).data?.user?.id || null;
  $$('.sv-day', box).forEach(async x => { if (!x.querySelector('small.muted')) return;
    const { data: d } = await sb.rpc('survey_req_day', { p_day: x.dataset.day, p_surveyor: me }).then(r => r, () => ({ data: null }));
    if (!d || !x.isConnected) return;
    const L2 = [...(d.work_days || []).map(w => ({ t: w.time, b: w.project, s: (w.crew || []).map(first).join(', '), me: w.has_surveyor, k: 'יום שטח' })),
      ...(d.visits || []).map(v => ({ t: v.time, b: v.site, s: (v.surveyors || []).map(first).join(', '), me: v.has_surveyor, k: 'סיור' }))].sort((a, b) => (a.t || '99') < (b.t || '99') ? -1 : 1);
    const mine = L2.some(z => z.me);
    x.innerHTML = `<div class="sv-conf${mine ? ' hit' : ''}"><small><b>${mine ? 'ביום הזה כבר יש לך שיבוץ' : `באותו יום: ${L2.length}`}</b></small>
      ${L2.map(z => `<div class="sv-cl${z.me ? ' me' : ''}"><span class="num">${esc(z.t || '--:--')}</span><span class="grow">${esc(z.k)} · ${esc(z.b || '')}</span><small>${esc(z.s)}</small></div>`).join('')}
      ${(d.away || []).length ? `<div class="sv-cl"><span class="grow small muted">בחופש: ${esc(d.away.map(first).join(', '))}</span></div>` : ''}</div>`; });
  $$('[data-lp]', box).forEach(x => import('../lib/leadphotos.js').then(m => m.photoStrip(x, { opp: x.dataset.lp })).catch(() => {}));
  const reload = () => renderSurveyQueue(el);
  $$('.sv-card', box).forEach(c => {
    const r = R.find(z => z.id === c.dataset.id);
    $$('[data-a]', c).forEach(b => b.onclick = () => ({ ok: () => approveSheet(r, reload), book: () => bookSheet(r, reload), counter: () => counterSheet(r, reload), no: () => rejectSheet(r, reload) })[b.dataset.a]());
  });
}

async function surveyors() {
  const { data } = await sb.rpc('spec_surveyors').then(r => r, () => ({ data: [] }));
  const me = (await sb.auth.getUser().catch(() => ({ data: {} }))).data?.user?.id;
  return { L: data || [], me };
}
const survSel = ({ L, me }, cur = null) => `<label class="field">סוקר<select id="svs">${L.map(p => `<option value="${esc(p.id)}"${(cur || me) === p.id ? ' selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></label>`;

async function approveSheet(r, after) {
  const S = await surveyors();
  sheet(`<h3>לאשר סיור</h3><div class="muted small">${esc(String(r.title || '').split(':')[0])}</div>
    <div class="sx-ln sv-slot"><span class="mic">${icon('calendar', 18)}</span><span class="grow"><b>${esc(slot(r.req_date, r.req_time))}</b></span></div>
    ${survSel(S)}
    <div class="row-btns"><button class="btn ghost" type="button" data-close>ביטול</button><button class="btn primary" type="button" id="svok">לאשר</button></div>`, (sh, close) => {
    $('#svok', sh).onclick = async () => { const b = $('#svok', sh); b.disabled = true;
      const { data: x, error } = await sb.rpc('survey_req_approve', { p_id: r.id, p_surveyor: $('#svs', sh)?.value || null });
      b.disabled = false;
      if (error || x?.ok === false) return toast(error ? errText(error, 'לא אושר') : x.msg || 'לא אושר', 3000, 'error');
      close(); haptic('success'); toast(`נקבע סיור ${slot(x.date, x.time)} · ${first(r.rep)} יקבל הודעה`, 2800, 'success'); after?.(); };
  });
}

async function counterSheet(r, after) {
  const S = await surveyors();
  sheet(`<h3>מועד אחר</h3><div class="muted small">${esc(String(r.title || '').split(':')[0])} · ביקש ${esc(slot(r.req_date, r.req_time))}</div>
    <div class="sv-when"><label class="field">תאריך<input type="date" id="svd" min="${isoTZ(0)}" max="${isoTZ(120)}" value="${esc(r.req_date)}"></label>
    <label class="field">שעה<input type="time" id="svt" step="900" min="06:00" max="20:00" value="${esc(r.req_time)}"></label></div>
    <div class="sv-day" id="svcd"></div>
    ${survSel(S)}
    <label class="field">למה (רשות)<input id="svr" maxlength="300" placeholder="הסוקר תפוס בבוקר"></label>
    <div class="row-btns"><button class="btn ghost" type="button" data-close>ביטול</button><button class="btn primary" type="button" id="svok">שליחה ל${esc(first(r.rep))}</button></div>`, (sh, close) => {
    const D = $('#svd', sh), box = $('#svcd', sh);
    const day = async () => { const { data: d } = await sb.rpc('survey_req_day', { p_day: D.value, p_surveyor: $('#svs', sh)?.value || null }).then(x => x, () => ({ data: null }));
      if (!d || !box.isConnected) return; const n = (d.work_days || []).length + (d.visits || []).length, hit = [...(d.work_days || []), ...(d.visits || [])].some(z => z.has_surveyor);
      box.innerHTML = `<small class="${hit ? 'sv-hit' : n ? 'muted' : 'sv-free'}">${hit ? 'הסוקר כבר משובץ ביום הזה' : n ? `באותו יום: ${n}` : 'היום פנוי בלו״ז'}</small>`; };
    D.onchange = day; $('#svs', sh) && ($('#svs', sh).onchange = day); day();
    $('#svok', sh).onclick = async () => { const b = $('#svok', sh); b.disabled = true;
      const { data: x, error } = await sb.rpc('survey_req_counter', { p_id: r.id, p_date: D.value, p_time: $('#svt', sh).value, p_reason: $('#svr', sh).value.trim() || null, p_surveyor: $('#svs', sh)?.value || null });
      b.disabled = false;
      if (error || x?.ok === false) return toast(error ? errText(error, 'לא נשלח') : x.msg || 'לא נשלח', 3000, 'error');
      close(); toast(`נשלח ל${first(r.rep)}: ${slot(D.value, $('#svt', sh)?.value)}`, 2600, 'success'); after?.(); };
  });
}

// 463: אחרי השיחה עם הלקוח: מועד + סוקר, ונקבע. מה שכבר קבוע באותו יום מוצג מתחת
async function bookSheet(r, after) {
  const S = await surveyors();
  sheet(`<h3>קבעתי מועד</h3><div class="muted small">${esc(String(r.title || '').split(':')[0])}</div>
    <div class="sv-when"><label class="field">תאריך<input type="date" id="svd" min="${isoTZ(0)}" max="${isoTZ(120)}" value="${esc(nextWork())}"></label>
    <label class="field">שעה<input type="time" id="svt" step="900" min="06:00" max="20:00" value="10:00"></label></div>
    <div class="sv-day" id="svcd"></div>
    ${survSel(S)}
    <div class="row-btns"><button class="btn ghost" type="button" data-close>ביטול</button><button class="btn primary" type="button" id="svok">לקבוע</button></div>`, (sh, close) => {
    const D = $('#svd', sh), box = $('#svcd', sh);
    const day = async () => { const { data: d } = await sb.rpc('survey_req_day', { p_day: D.value, p_surveyor: $('#svs', sh)?.value || null }).then(x => x, () => ({ data: null }));
      if (!d || !box.isConnected) return; const n = (d.work_days || []).length + (d.visits || []).length, hit = [...(d.work_days || []), ...(d.visits || [])].some(z => z.has_surveyor);
      box.innerHTML = `<small class="${hit ? 'sv-hit' : n ? 'muted' : 'sv-free'}">${hit ? 'הסוקר כבר משובץ ביום הזה' : n ? `באותו יום: ${n}` : 'היום פנוי בלו״ז'}</small>`; };
    D.onchange = day; $('#svs', sh) && ($('#svs', sh).onchange = day); day();
    $('#svok', sh).onclick = async () => { const b = $('#svok', sh), t = $('#svt', sh).value; if (!D.value || !t) return toast('חסר תאריך או שעה', 2200, 'error'); b.disabled = true;
      const { data: x, error } = await sb.rpc('survey_req_approve', { p_id: r.id, p_surveyor: $('#svs', sh)?.value || null, p_date: D.value, p_time: t });
      b.disabled = false;
      if (error || x?.ok === false) return toast(error ? errText(error, 'לא נקבע') : x.msg || 'לא נקבע', 3000, 'error');
      close(); haptic('success'); toast(`נקבע סיור ${slot(x.date, x.time)}`, 2400, 'success'); after?.(); };
  });
}

function rejectSheet(r, after) {
  sheet(`<h3>לא לאשר</h3><div class="muted small">${esc(String(r.title || '').split(':')[0])}${r.req_date ? ' · ' + esc(slot(r.req_date, r.req_time)) : ''}</div>
    <label class="field">סיבה<input id="svr" maxlength="300" required placeholder="למשל: צריך קודם תכניות מהלקוח"></label>
    <div class="row-btns"><button class="btn ghost" type="button" data-close>ביטול</button><button class="btn danger" type="button" id="svok">לא לאשר</button></div>`, (sh, close) => {
    $('#svok', sh).onclick = async () => { const rs = $('#svr', sh).value.trim(); if (!rs) return toast('חובה סיבה', 2000, 'error');
      const b = $('#svok', sh); b.disabled = true;
      const { data: x, error } = await sb.rpc('survey_req_reject', { p_id: r.id, p_reason: rs });
      b.disabled = false;
      if (error || x?.ok === false) return toast(error ? errText(error, 'לא נשמר') : x.msg || 'לא נשמר', 3000, 'error');
      close(); toast(`${first(r.rep)} יקבל הודעה`, 2200); after?.(); };
  });
}

// תג קטן למסכי הבית / המכירות: כמה בקשות ממתינות (0 = לא מציגים)
export async function queueRow(box) {
  if (!box) return 0;
  const { data: n } = await sb.rpc('survey_req_count').then(r => r, () => ({ data: 0 }));
  if (!n || !box.isConnected) return 0;
  box.innerHTML = `<a class="lrow mg-d sv-qrow" href="#/sreq"><span class="grow"><b>${n === 1 ? 'בקשת סיור אחת' : `${n} בקשות סיור`}</b><small>קביעת סיור אפיון</small></span><span class="chev">${icon('chev', 16)}</span></a>`;
  box.hidden = false; return n;
}
