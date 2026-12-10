// rc184: הדגמות ופיילוטים (db/280–282). שלושה סוגים (אביחי 09/12):
//   הדגמה (לפני הצעה) ופיילוט עצמאי = "ניסיון" אחד בעסקה: מדדים, מי מחליט, תאריך החלטה, עלות (שותפים / הנציג של העסקה), תוצאה.
//   פיילוט בתחילת עבודה = סימון על הפרויקט + שער אחרי הקטע הראשון (בימים, לא במ"ר): אושר / קופל בלי עלות + סיבה. טל סוגר את הפרויקט.
// השרת אוכף הכל (RLS + RPC). כאן רק תצוגה וגיליונות. ליים אחד במסך: הכרטיסים כאן בלי ליים (הכפתור הראשי נשאר של המסך), אדום רק לניסיון שבאיחור.
import { sb, isPartner, isRep, $, $$, esc, icon, toast, sheet, dm, isoDay } from './core.js';
import { errText } from './audit.js';

export const KIND = { demo: 'הדגמה', pilot_standalone: 'פיילוט עצמאי', pilot_start: 'פיילוט בתחילת עבודה', pilot_legacy: 'פיילוט', work: 'עבודה' };
const STATE = { proposed: 'ממתין לאישור', approved: 'אושר', done: 'בוצע', decided: 'הוחלט', declined: 'לא אושר' };
const RES = { converted: 'הומר', not_converted: 'לא הומר', postponed: 'נדחה' };
const WHY = [['criteria', 'לא עמד במדדים'], ['surface', 'מצב המשטח'], ['no_buyer', 'אין מי שקונה'], ['no_budget', 'אין תקציב'], ['went_tender', 'הלך למכרז'], ['other', 'אחר']];
const FOLD = [['quality', 'איכות'], ['surface', 'מצב המשטח'], ['access', 'גישה'], ['client_withdrew', 'הלקוח חזר בו'], ['other', 'אחר']];
const TRIG = [['order', 'הזמנה'], ['framework', 'מסגרת'], ['tender', 'מכרז']];
const today = () => isoDay();
const plusD = n => isoDay(new Date(Date.now() + n * 864e5));
const daysTo = d => Math.round((new Date(String(d).slice(0, 10) + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const nis = v => v == null || v === '' ? '' : `<bdi dir="ltr">₪${Math.round(Number(v)).toLocaleString('he-IL')}</bdi>`;
const dd = d => d ? `<bdi dir="ltr">${dm(String(d).slice(0, 10))}</bdi>` : '';
const tag = (t, cls = '') => `<span class="sx-tag ${cls}">${esc(t)}</span>`;
const pick = (name, opts, sel) => `<div class="sx-pick" data-pk="${name}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${v === sel}">${esc(l)}</button>`).join('')}</div>`;
const pickBind = (sh, name, on) => $$(`[data-pk="${name}"] [data-v]`, sh).forEach(b => b.onclick = () => {
  $$(`[data-pk="${name}"] [data-v]`, sh).forEach(x => x.setAttribute('aria-pressed', String(x === b))); on(b.dataset.v); });
const q = t => `<div class="sx-q">${t}</div>`;
const inp = (id, ph, v = '', type = 'text', extra = '') => `<input type="${type}" id="${id}" class="sx-date" placeholder="${esc(ph)}" value="${esc(v ?? '')}" ${extra}>`;
const miss = j => (Array.isArray(j) ? j : []).map(x => x.label || x.code).join(' · ');
const okOrMiss = (data, error, fb) => { if (error) { toast(errText(error, fb), 3000, 'error'); return false; }
  if (data && data.ok === false) { toast('חסר: ' + miss(data.missing), 3200, 'error'); return false; } return true; };

// ---------- הכרטיס בעסקה ----------
// ro: נציג שאינו האחראי (קריאה בלבד). opp: השורה מ-opportunities (stage, id, owner_id)
const TRIAL_COLS = 'id,opp_id,kind,criteria,decision_maker,decision_date,triggers,status,approved_by,approved_at,declined_reason,project_id,result,result_code,result_note,recontact_at,decided_by,decided_at,legacy,created_by,created_at,updated_at';
export async function trialCard(box, { opp, ro = false, onChange = () => {} }) {
  if (!box) return;
  // 393: cost / conversion_price לא מהטבלה (select לפי עמודה) — מ-trials_list, שמחזיר אותם רק לשותף או לאחראי הליד
  let { data: T, error } = await sb.from('trials').select(TRIAL_COLS).eq('opp_id', opp.id).order('created_at', { ascending: false });
  if (!error && (T || []).length) { const { data: M } = await sb.rpc('trials_list'); const by = new Map((M || []).map(r => [r.id, r]));
    T.forEach(t => { const m = by.get(t.id); t.cost = m?.cost ?? null; t.conversion_price = m?.conversion_price ?? null; }); }
  if (error || !box.isConnected) { box.innerHTML = ''; return; }
  const open = (T || []).find(t => !t.result && t.status !== 'declined'), last = open || (T || [])[0];
  const closed = ['won', 'handed', 'lost'].includes(opp.stage);
  if (!last) {
    box.innerHTML = ro || closed ? '' : `<button type="button" class="addrow sx-add" id="trnew">${icon('plus', 18)} הדגמה או פיילוט</button>`;
    $('#trnew', box) && ($('#trnew', box).onclick = () => trialSheet(opp, null, onChange));
    return;
  }
  const { data: L } = await sb.rpc('trials_list'); if (!box.isConnected) return;
  const x = (L || []).find(r => r.id === last.id) || { ...last, state: last.status, missing: [] };
  const crit = (x.criteria || []).filter(Boolean);
  const late = x.late, st = x.state;
  const head = `${esc(KIND[x.kind] || 'ניסיון')} · ${esc(st === 'decided' ? RES[x.result] || '' : STATE[st] || '')}`;
  const lines = [
    // v183 (דיווח 09/12): מדדים, מי מחליט ותאריך = רשות. בלי "חסר" צועק; לכל היותר שורה שקטה
    crit.length ? `<div class="sx-ln"><span class="grow"><small>מדדי הצלחה</small>${crit.map(c => `<div>• ${esc(c)}</div>`).join('')}</span></div>`
      : !ro && st === 'proposed' ? '<div class="sx-ln muted small"><span class="grow">אפשר להוסיף מדדי הצלחה אחר כך, ב"עריכה"</span></div>' : '',
    x.decision_maker ? `<div class="sx-ln"><span class="grow">מי מחליט</span><b>${esc(x.decision_maker)}</b></div>` : '',
    x.decision_date ? `<div class="sx-ln"><span class="grow">תאריך החלטה</span><b>${dd(x.decision_date)}</b></div>` : '',
    x.executed_on ? `<div class="sx-ln"><span class="grow">בוצע</span><b>${dd(x.executed_on)}</b></div>` : '',
    x.cost != null ? `<div class="sx-ln"><span class="grow">עלות${isRep() ? '' : ' · שותפים'}</span><b>${nis(x.cost)}</b></div>` : '',
    x.conversion_price != null ? `<div class="sx-ln"><span class="grow">מחיר המרה</span><b>${nis(x.conversion_price)}</b></div>` : '',
    x.project_id ? `<a class="sx-ln" href="#/p/${x.project_id}"><span class="grow">${esc(x.project_name || 'הפרויקט')}</span><span class="chev">${icon('chev', 16)}</span></a>` : '',
    x.result ? `<div class="sx-ln"><span class="grow">${esc(RES[x.result])}${x.result_code ? ' · ' + esc((WHY.find(w => w[0] === x.result_code) || [])[1] || '') : ''}${x.result_note ? ' · ' + esc(x.result_note) : ''}</span>${x.recontact_at ? `<b>חוזרים ${dd(x.recontact_at)}</b>` : ''}</div>` : '',
    late ? `<div class="sx-ln"><i class="sx-dot bad"></i><b class="grow">${x.decision_date && daysTo(x.decision_date) < 0 ? 'עבר תאריך ההחלטה' : 'בוצע לפני שבוע ואין תוצאה'}</b></div>` : '',
  ].filter(Boolean).join('');
  const can = !ro;
  const acts = [
    can && ['proposed', 'approved', 'done'].includes(st) ? '<button type="button" class="chip sm" id="tred">עריכה</button>' : '',
    isPartner() && st === 'proposed' ? '<button type="button" class="btn ghost sm" id="trok">לאשר</button><button type="button" class="chip sm" id="trno">לא מאשר</button>' : '',
    can && ['approved', 'done'].includes(st) ? '<button type="button" class="btn ghost sm" id="trres">תוצאה</button>' : '',
    can && !open && !closed ? '<button type="button" class="chip sm" id="trnew">ניסיון המשך</button>' : '',
  ].join('');
  box.innerHTML = `<section class="sx-blk"><h5 class="sx-h5r"><span class="grow">${head}</span></h5>${lines}
    ${acts ? `<div class="row-btns sx-btns">${acts}</div>` : ''}</section>`;
  $('#tred', box) && ($('#tred', box).onclick = () => trialSheet(opp, x, onChange));
  $('#trnew', box) && ($('#trnew', box).onclick = () => trialSheet(opp, null, onChange));
  $('#trres', box) && ($('#trres', box).onclick = () => decideSheet(x, onChange));
  $('#trok', box) && ($('#trok', box).onclick = async e => { const b = e.currentTarget; b.disabled = true;   // אחרי await ה-currentTarget כבר null (דיווח 09/12)
    const { data, error: er } = await sb.rpc('trial_approve', { p_trial: x.id });
    if (!okOrMiss(data, er, 'לא אושר')) { b.disabled = false; return; }
    toast(data.project_id ? 'אושר · נפתח פרויקט לתפעול' : 'אושר · הפרויקט לא נפתח (חסר לקוח משלם)', 2600, 'success'); onChange(); });
  $('#trno', box) && ($('#trno', box).onclick = () => declineSheet(x, onChange));
}

// פתיחה / עריכה. שדות השער: סוג, 2–3 מדדים, מי מחליט, תאריך החלטה. עלות ומחיר המרה רשות (לכל מקרה לגופו)
export function trialSheet(opp, t, after) {
  let kind = t?.kind || '', trig = t?.triggers || '';
  const C = [...(t?.criteria || []), '', '', ''].slice(0, 3);
  const isNew = !t, lock = !!t && ['approved', 'done'].includes(t.state) && !isPartner();   // 280: אחרי אישור — סוג ועלות לשותף בלבד
  sheet(`<h3>${isNew ? 'הדגמה או פיילוט' : 'עריכת ' + esc(KIND[t.kind] || 'ניסיון')}</h3>
    ${lock ? '' : q('מה זה')}${lock ? '' : pick('tk', [['demo', 'הדגמה · לפני הצעה'], ['pilot_standalone', 'פיילוט עצמאי · הלקוח עוד לא התחייב']], kind)}
    ${q('איך נדע שהצליח (רשות)')}${C.map((c, i) => inp('tc' + i, ['למשל: אין כתמים בחלונות קומה 3', 'למשל: סיום תוך 4 שעות', 'עוד מדד (רשות)'][i], c)).join('')}
    ${q('מי מחליט אצל הלקוח (רשות)')}${inp('tdm', 'שם ותפקיד', t?.decision_maker || '')}
    ${q('תאריך החלטה (רשות)')}${inp('tdd', '', t?.decision_date || plusD(14), 'date')}
    <div id="tstrig"${kind === 'pilot_standalone' ? '' : ' hidden'}>${q('הצלחה מפעילה (רשות)')}${pick('ttr', TRIG, trig)}</div>
    <details class="fold"><summary><span class="sh">${lock ? 'מחיר המרה (רשות)' : 'עלות ומחיר המרה (רשות)'}</span></summary>
      ${lock ? '' : inp('tco', 'עלות משוערת ₪', t?.cost ?? '', 'text', 'inputmode="decimal"')}${inp('tcp', 'מחיר המרה ₪ (רשות)', t?.conversion_price ?? '', 'text', 'inputmode="decimal"')}</details>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="tsok">${isNew ? 'פתיחה' : 'שמירה'}</button></div>`, (sh, close) => {
    pickBind(sh, 'tk', v => { kind = v; $('#tstrig', sh).hidden = v !== 'pilot_standalone'; });
    pickBind(sh, 'ttr', v => { trig = v; });
    $('#tsok', sh).onclick = async () => {
      if (!kind) return toast('לבחור: הדגמה או פיילוט עצמאי');
      const num = id => { const v = $('#' + id, sh).value.replace(/[^\d.]/g, ''); return v; };
      const p = { kind: lock ? undefined : kind, criteria: [0, 1, 2].map(i => $('#tc' + i, sh).value.trim()).filter(Boolean), decision_maker: $('#tdm', sh).value.trim(),
        decision_date: $('#tdd', sh).value || '', ...(lock ? {} : { cost: num('tco') }), conversion_price: num('tcp'), triggers: kind === 'pilot_standalone' ? trig : '' };
      const b = $('#tsok', sh); b.disabled = true;
      const { data, error } = await sb.rpc('trial_save', { p_opp: opp.id, p });
      b.disabled = false; if (!okOrMiss(data, error, 'לא נשמר')) return;
      close(); toast(isNew ? 'נפתח · ממתין לאישור שותף' : 'נשמר', 2000, 'success'); after();
    };
  });
}

function declineSheet(x, after) {
  sheet(`<h3>לא מאשרים את ה${esc(KIND[x.kind] || 'ניסיון')}</h3>${q('למה (רשות)')}${inp('tdr', 'למשל: יקר מדי, לא מוכיח כלום')}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="tdok">לא מאשר</button></div>`, (sh, close) => {
    $('#tdok', sh).onclick = async () => { const { data, error } = await sb.rpc('trial_decline', { p_trial: x.id, p_reason: $('#tdr', sh).value.trim() || null });
      if (!okOrMiss(data, error, 'לא נשמר')) return; close(); toast('לא אושר · העסקה חוזרת להכנת הצעה', 2400); after(); };
  });
}

// תוצאה: הומר / לא הומר + סיבה / נדחה + תאריך חזרה
export function decideSheet(x, after) {
  let res = '', code = '', back = '';
  sheet(`<h3>מה הוחלט אחרי ה${esc(KIND[x.kind] || 'ניסיון')}?</h3>
    ${pick('rr', [['converted', 'הומר · מכינים הצעה'], ['not_converted', 'לא הומר'], ['postponed', 'נדחה לתאריך']], '')}
    <div id="rwhy" hidden>${q('למה')}${pick('rw', WHY, '')}</div>
    <div id="rback" hidden>${q('מתי חוזרים')}${pick('rb', [[plusD(30), 'בעוד חודש'], [plusD(90), 'בעוד 3 חודשים'], [`${new Date().getFullYear() + 1}-01-04`, 'ינואר']], '')}${inp('rbd', '', '', 'date')}</div>
    ${q('הערה (רשות)')}${inp('rn', 'במילים של הלקוח')}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="rok">שמירה</button></div>`, (sh, close) => {
    pickBind(sh, 'rr', v => { res = v; $('#rwhy', sh).hidden = v !== 'not_converted'; $('#rback', sh).hidden = v !== 'postponed'; });
    pickBind(sh, 'rw', v => { code = v; });
    pickBind(sh, 'rb', v => { back = v; $('#rbd', sh).value = v; });
    $('#rok', sh).onclick = async () => {
      if (!res) return toast('לבחור תוצאה');
      const p = { code, note: $('#rn', sh).value.trim(), recontact_at: $('#rbd', sh).value || back };
      const { data, error } = await sb.rpc('trial_decide', { p_trial: x.id, p_result: res, p });
      if (!okOrMiss(data, error, 'לא נשמר')) return;
      close(); toast(res === 'converted' ? 'הומר · העסקה עוברת להכנת הצעה' : res === 'postponed' ? 'נדחה · יחזור לתור בתאריך' : 'נרשם · העסקה נסגרה', 2600, 'success'); after();
    };
  });
}

// ---------- "ההדגמות והפיילוטים שלי" (בתוך "היום" של המכירות) ----------
// שורה: סוג · מה חסר / תאריך החלטה / ימים מהביצוע. באיחור (עבר תאריך ההחלטה, או שבוע מהביצוע בלי תוצאה) = למעלה ובאדום.
// שותף: גם שורת סיכום (פתוחים לפי סוג, ממתינים מעל 21 יום, המרה ב-12 חודשים, עלות מול הכנסה). בלי ליים.
export async function trialsList(box) {
  if (!box) return;
  const { data, error } = await sb.rpc('trials_list');
  if (error || !box.isConnected) { box.innerHTML = ''; return; }
  const L = data || [], open = L.filter(r => ['proposed', 'approved', 'done'].includes(r.state));
  if (!open.length && !isPartner()) { box.innerHTML = ''; return; }
  const rank = r => r.late ? 0 : r.state === 'proposed' ? 1 : 2;
  open.sort((a, b) => rank(a) - rank(b) || String(a.decision_date || '9999').localeCompare(String(b.decision_date || '9999')));
  const sub = r => [KIND[r.kind], r.state === 'proposed' ? 'ממתין לאישור שותף' : '',
    r.state === 'done' && r.executed_on ? `בוצע לפני ${Math.max(0, -daysTo(r.executed_on))} ימים` : r.state === 'approved' ? 'אושר · לביצוע' : '',
    r.decision_date ? 'החלטה ' + dm(String(r.decision_date)) : ''].filter(Boolean).join(' · ');
  let head = '';
  if (isPartner()) {
    const yr = plusD(-365), dec = L.filter(r => r.state === 'decided' && String(r.decided_at || '') >= yr);
    const conv = dec.filter(r => r.result === 'converted').length, wait = open.filter(r => r.executed_on && -daysTo(r.executed_on) > 21).length;
    const cost = L.filter(r => String(r.approved_at || '') >= yr).reduce((s, r) => s + Number(r.cost || 0), 0), won = L.reduce((s, r) => s + Number(r.won_amount || 0), 0);
    const by = k => open.filter(r => r.kind === k).length;
    head = `<div class="sx-ln small"><span class="grow">${[`${by('demo')} הדגמות`, `${by('pilot_standalone')} פיילוטים`, wait ? `${wait} ממתינים מעל 21 יום` : '',
      dec.length ? `המרה ${Math.round(conv * 100 / dec.length)}% (${conv}/${dec.length})` : '', cost ? 'עלות ' + Math.round(cost).toLocaleString('he-IL') + ' ₪' : '', won ? 'הכנסה מהמרות ' + Math.round(won).toLocaleString('he-IL') + ' ₪' : ''].filter(Boolean).map(esc).join(' · ')}</span></div>`;
  }
  box.innerHTML = `<section class="sx-sec"><div class="sx-sh"><h3>${isPartner() ? 'הדגמות ופיילוטים' : 'ההדגמות והפיילוטים שלי'}</h3><span class="sx-c">${open.length}</span></div>${head}
    <div class="sx-rows">${open.slice(0, 12).map(r => `<a class="sx-w sx-r" href="#/opp/${r.opp_id}"><i class="sx-dot ${r.late ? 'bad' : ''}"></i><span class="sx-name">${esc(r.title)}</span><small class="sx-rt">${esc(sub(r))}${r.late ? ' · באיחור' : ''}</small></a>`).join('')}</div></section>`;
}

// ---------- בפרויקט: סוג + ניסיון + שער הקטע הראשון ----------
export async function engagementCard(box, pid, { onChange = () => {} } = {}) {
  if (!box) return;
  const { data: E, error } = await sb.rpc('project_engagement', { p_project: pid });
  if (error || !E || !box.isConnected) { box.innerHTML = ''; return; }
  const t = E.trial, g = E.gate;
  if (!t && !g) {   // פרויקט עבודה רגיל: רק קישור שקט למנהל
    box.innerHTML = E.can_mark ? `<button type="button" class="chip sm" id="gmark">פיילוט בתחילת עבודה?</button>` : '';
    $('#gmark', box) && ($('#gmark', box).onclick = () => gateSheet(pid, null, onChange));
    return;
  }
  const crit = (t?.criteria || []).filter(Boolean);
  const tBody = t ? [
    crit.length ? `<div class="sx-ln"><span class="grow"><small>מדדי הצלחה</small>${crit.map(c => `<div>• ${esc(c)}</div>`).join('')}</span></div>`
      : '<div class="sx-ln"><i class="sx-dot warn"></i><span class="grow">חסרים מדדים · אצל איש המכירות</span></div>',
    t.decision_maker ? `<div class="sx-ln"><span class="grow">מי מחליט אצל הלקוח</span><b>${esc(t.decision_maker)}</b></div>` : '',
    t.decision_date ? `<div class="sx-ln"><span class="grow">תאריך החלטה</span><b>${dd(t.decision_date)}</b></div>` : '',
    t.cost != null ? `<div class="sx-ln"><span class="grow">עלות · שותפים</span><b>${nis(t.cost)}</b></div>` : '',
    t.result_label ? `<div class="sx-ln"><span class="grow">${esc(t.result_label)}</span></div>` : ''].join('') : '';
  let gBody = '', gActs = '';
  if (g) {
    const sec = [g.section_days ? `${g.section_days} ${Number(g.section_days) === 1 ? 'יום' : 'ימי'} ביצוע` : '', g.section_note].filter(Boolean).map(esc).join(' · ');
    gBody = [`<div class="sx-ln"><span class="grow">הקטע הראשון</span><b>${sec || '—'}</b></div>`,
      g.gate_day ? `<div class="sx-ln"><span class="grow">הלקוח מאשר אחרי</span><b>${dd(g.gate_day)}</b></div>` : '',
      g.approver_name ? `<div class="sx-ln"><span class="grow">מי מאשר אצל הלקוח</span><b>${esc([g.approver_name, g.approver_role].filter(Boolean).join(', '))}</b></div>` : '',
      !g.outcome && g.days_after_pending ? `<div class="sx-ln"><i class="sx-dot warn"></i><span class="grow">${g.days_after_pending === 1 ? 'יום אחד משובץ' : g.days_after_pending + ' ימים משובצים'} לפני אישור הלקוח</span></div>` : '',
      g.outcome === 'approved' ? `<div class="sx-ln"><i class="sx-dot ok"></i><span class="grow">אושר · ${esc([g.signer_name, g.signer_role].filter(Boolean).join(', '))} · ממשיכים</span></div>` : '',
      g.outcome === 'folded' ? `<div class="sx-ln"><span class="grow">קופל בלי עלות · ${esc(g.reason || '')}${g.reason_note ? ' · ' + esc(g.reason_note) : ''}${g.folded_days ? ` · ${g.folded_days} ימים בוטלו` : ''}</span></div>` : '',
      // it-security Y1: ראש צוות קיפל — ימים שעדיין משובצים אחרי הקיפול (המנהל מבטל בלחיצה)
      g.outcome === 'folded' && g.left_days ? `<div class="sx-ln"><i class="sx-dot bad"></i><b class="grow">${g.left_days === 1 ? 'יום אחד עדיין משובץ' : g.left_days + ' ימים עדיין משובצים'} אחרי הקיפול</b>${g.can_cancel_left ? '<button type="button" class="btn ghost sm" id="gleft">לבטל</button>' : ''}</div>` : '',
      g.outcome === 'folded' ? '<div class="sx-ln small muted"><span class="grow">סגירת הפרויקט אצל טל</span></div>' : ''].join('');
    gActs = [!g.outcome && g.can_decide ? '<button type="button" class="btn ghost sm" id="gdec">החלטה על הקטע</button>' : '',
      !g.outcome && g.can_set ? '<button type="button" class="chip sm" id="gedit">עריכה</button>' : ''].join('');
  }
  box.innerHTML = `<section class="card stack tight"><div class="sh-row"><h3 class="sh">${esc(E.label)}</h3>${t ? tag(STATE[t.state] || '', '') : g && !g.outcome ? tag('ממתין לאישור הקטע', 'warn') : ''}</div>
    ${tBody}${gBody}${gActs ? `<div class="row-btns">${gActs}</div>` : ''}</section>`;
  $('#gdec', box) && ($('#gdec', box).onclick = () => gateDecideSheet(pid, g, onChange));
  $('#gedit', box) && ($('#gedit', box).onclick = () => gateSheet(pid, g, onChange));
  $('#gleft', box) && ($('#gleft', box).onclick = async e => { const b = e.currentTarget; b.disabled = true;
    const { data, error: er } = await sb.rpc('gate_cancel_left', { p_project: pid });
    if (!okOrMiss(data, er, 'לא בוטל')) { b.disabled = false; return; }
    toast(`${data.cancelled} ימים בוטלו`, 2200, 'success'); onChange(); });
}

// סימון / עריכה של הקטע הראשון: כמה ימי ביצוע, מה נכלל, מי מאשר אצל הלקוח
export function gateSheet(pid, g, after) {
  let days = g?.section_days ? String(Number(g.section_days)) : '1';
  sheet(`<h3>פיילוט בתחילת עבודה</h3><div class="sx-subh">הלקוח רואה את הקטע הראשון ומאשר לפני שממשיכים</div>
    ${gateFields(g, days)}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="gok">שמירה</button></div>`, (sh, close) => {
    pickBind(sh, 'gd', v => { days = v; });
    $('#gok', sh).onclick = async () => { const p = gateVals(sh, days);
      const { data, error } = await sb.rpc('gate_set', { p_project: pid, p });
      if (!okOrMiss(data, error, 'לא נשמר')) return; close(); toast('נשמר', 1800, 'success'); after(); };
  });
}
const gateFields = (g, days) => `${q('הקטע הראשון: כמה ימי ביצוע')}${pick('gd', [['0.5', 'חצי יום'], ['1', 'יום'], ['2', 'יומיים'], ['3', '3 ימים']], days)}
    ${inp('gn', 'מה נכלל (למשל: חזית צפונית)', g?.section_note || '')}
    ${q('מי מאשר אצל הלקוח')}${inp('gan', 'שם', g?.approver_name || '')}${inp('gar', 'תפקיד', g?.approver_role || '')}
    ${q('מתי מגיע לראות (רשות)')}${inp('gv', '', g?.visit_at || '', 'date')}`;
const gateVals = (sh, days) => ({ section_days: days, section_note: $('#gn', sh).value.trim(), approver_name: $('#gan', sh).value.trim(),
  approver_role: $('#gar', sh).value.trim(), visit_at: $('#gv', sh).value || '' });

// ההחלטה אחרי הקטע: אושר (שם ותפקיד, כמו חתימת לקוח) / קופל בלי עלות (סיבה מרשימה)
export function gateDecideSheet(pid, g, after) {
  let out = '', code = '';
  sheet(`<h3>הלקוח ראה את הקטע הראשון</h3>
    ${pick('go', [['approved', 'אישר · ממשיכים'], ['folded', 'לא מרוצה · מקפלים בלי עלות']], '')}
    <div id="gok1" hidden>${q('מי אישר')}${inp('gsn', 'שם', g?.approver_name || '')}${inp('gsr', 'תפקיד', g?.approver_role || '')}</div>
    <div id="gfo" hidden>${q('למה')}${pick('gw', FOLD, '')}${inp('gfn', 'מה קרה (חובה ב"אחר")')}<div class="small muted">הימים המתוכננים שאחרי הקטע יבוטלו. את הפרויקט סוגר טל.</div></div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="gdok">שמירה</button></div>`, (sh, close) => {
    pickBind(sh, 'go', v => { out = v; $('#gok1', sh).hidden = v !== 'approved'; $('#gfo', sh).hidden = v !== 'folded'; });
    pickBind(sh, 'gw', v => { code = v; });
    $('#gdok', sh).onclick = async () => {
      if (!out) return toast('לבחור: אישר או מקפלים');
      const p = out === 'approved' ? { signer_name: $('#gsn', sh).value.trim(), signer_role: $('#gsr', sh).value.trim() } : { code, note: $('#gfn', sh).value.trim() };
      const { data, error } = await sb.rpc('gate_decide', { p_project: pid, p_outcome: out, p });
      if (!okOrMiss(data, error, 'לא נשמר')) return;
      close(); toast(out === 'approved' ? 'אושר · ממשיכים בפרויקט' : `קופל${data.cancelled ? ` · ${data.cancelled} ימים בוטלו` : ''}${data.left ? ` · ${data.left} ימים לביטול אצל מנהל התפעול` : ''}`, 2800, 'success'); after();
    };
  });
}

// פתיחת פרויקט מעסקה שאושרה: עבודה, או פיילוט בתחילת עבודה (עם הקטע). מחזיר null בביטול, { pilot:false } או { pilot:true, gate }
export function handoffAsk() {
  return new Promise(res => {
    let kind = 'work', days = '1', done = false;
    const close = sheet(`<h3>לפתוח פרויקט בתפעול?</h3><div class="sx-subh">הפרויקט נכנס לשיבוץ</div>
      ${pick('hk', [['work', 'עבודה'], ['pilot_start', 'פיילוט בתחילת עבודה']], kind)}
      <div id="hkg" hidden>${gateFields(null, days)}</div>
      <div class="row-btns sx-btns"><button class="btn ghost" id="hkc">ביטול</button><button class="btn primary" id="hko">פתח פרויקט</button></div>`, sh => {
      pickBind(sh, 'hk', v => { kind = v; $('#hkg', sh).hidden = v !== 'pilot_start'; });
      pickBind(sh, 'gd', v => { days = v; });
      $('#hkc', sh).onclick = () => { done = true; close(); res(null); };
      $('#hko', sh).onclick = () => { done = true; const gate = kind === 'pilot_start' ? gateVals(sh, days) : null; close(); res({ pilot: !!gate, gate }); };
    });
    void done;
  });
}
export async function gateSave(pid, gate) {
  const { data, error } = await sb.rpc('gate_set', { p_project: pid, p: gate });
  return okOrMiss(data, error, 'סימון הפיילוט לא נשמר');
}
