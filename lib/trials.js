// rc184 + 442: פיילוטים (db/280–282, 442–443). אביחי 16/12: "פיילוט זה הדגמה" — ישות אחת, והיא פרויקט בתפעול.
//   בליד: שורת מצב לקריאה (נציג: בקשה עם נימוק → אישור אביחי; שותף פותח ישירות). בפרויקט: תפעול מנהל וסוגר עם מסקנות (pilot_close), שחוזרות למכירות.
//   פיילוט בתחילת עבודה = סימון על הפרויקט + שער אחרי הקטע הראשון (בימים, לא במ"ר): אושר / קופל בלי עלות + סיבה. טל סוגר את הפרויקט.
// השרת אוכף הכל (RLS + RPC). כאן רק תצוגה וגיליונות. ליים אחד במסך: הכרטיסים כאן בלי ליים (הכפתור הראשי נשאר של המסך), אדום רק לניסיון שבאיחור.
import { sb, isPartner, $, $$, esc, icon, toast, sheet, dm, isoDay } from './core.js';
import { errText } from './audit.js';
import { liveList } from './lists.js';

export const KIND = { demo: 'פיילוט', pilot_standalone: 'פיילוט',   // 442: הדגמה = פיילוט
  pilot_start: 'פיילוט בתחילת עבודה', pilot_legacy: 'פיילוט', work: 'עבודה' };
const STATE = { proposed: 'ממתין לאישור', approved: 'בביצוע', done: 'בוצע, ממתין למסקנות', concluded: 'הסתיים', decided: 'הוחלט', declined: 'לא אושר' };
const RES = { converted: 'הומר', not_converted: 'לא הומר', postponed: 'נדחה' };
const WHY = liveList('trial_result');   // 410: נערך ב-#/lists
const FOLD = liveList('gate_fold');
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

// ---------- הכרטיס בליד (442: פיילוט = פרויקט בתפעול) ----------
// איש המכירות רואה שורת מצב אחת לקריאה בלבד ("פיילוט · ממתין לאישור / בביצוע / בוצע, ממתין למסקנות / הסתיים: …"). לחיצה = המסקנות לקריאה.
// בקשה: נציג עם נימוק קצר (מחכה לאישור אביחי). שותף פותח ישירות. האישור / אי-האישור: אביחי בלבד (השרת אוכף, can_approve רק מסמן).
// ro: נציג שאינו האחראי (קריאה בלבד). opp: השורה מ-opportunities (stage, id, owner_id)
const PRES = { success: 'הצליח', partial: 'חלקית', failed: 'לא הצליח' };
export async function trialCard(box, { opp, ro = false, onChange = () => {}, add = true }) {   // add=false: בלי כפתור בקשה כשאין פיילוט (כרטיס פשוט: דרך ⋯)
  if (!box) return;
  const { data: S, error } = await sb.rpc('pilot_status', { p_opp: opp.id });
  if (error || !S || !box.isConnected) { box.innerHTML = ''; return; }
  const x = S.trial, canReq = !ro && S.can_request;
  const reqBtn = canReq ? `<button type="button" class="addrow sx-add" id="trnew">${icon('plus', 18)} ${S.mode === 'open' ? 'פיילוט' : 'בקשת פיילוט'}</button>` : '';
  if (!x) { box.innerHTML = add ? reqBtn : ''; $('#trnew', box) && ($('#trnew', box).onclick = () => requestSheet(opp, S.mode, onChange)); return; }
  const tone = x.state === 'concluded' ? (x.result === 'failed' ? 'bad' : x.result === 'partial' ? 'warn' : 'ok') : x.state === 'proposed' ? 'warn' : '';
  box.innerHTML = `<section class="sx-blk"><button type="button" class="sx-ln sx-plt" id="trview"><i class="sx-dot ${tone}"></i><span class="grow"><b>פיילוט · ${esc(x.label || '')}</b>${x.reason && x.state === 'proposed' ? `<small>${esc(x.reason)}</small>` : ''}</span><span class="chev">${icon('chev', 16)}</span></button>
    ${x.can_approve ? '<div class="row-btns sx-btns"><button type="button" class="btn primary sm" id="trok">לאשר · נפתח פרויקט</button><button type="button" class="chip sm" id="trno">לא מאשר</button></div>' : ''}
    ${['concluded', 'declined', 'decided'].includes(x.state) && canReq ? `<div class="row-btns sx-btns"><button type="button" class="chip sm" id="trnew">${S.mode === 'open' ? 'פיילוט נוסף' : 'בקשת פיילוט נוספת'}</button></div>` : ''}</section>`;
  $('#trview', box).onclick = () => viewSheet(x);
  $('#trnew', box) && ($('#trnew', box).onclick = () => requestSheet(opp, S.mode, onChange));
  $('#trok', box) && ($('#trok', box).onclick = e => approveNow(e.currentTarget, x.id, onChange));   // הכפתור נלכד לפני ה-await (דיווח 09/12: currentTarget = null אחרי await)
  $('#trno', box) && ($('#trno', box).onclick = () => declineSheet(x, onChange));
}

// אישור של אביחי: RPC אחד. הצליח = הסטטוס משתנה ונפתח פרויקט; נכשל = הודעה ברורה (דיווחים 09/12, 16/12: "לוחץ ולא קורה כלום")
async function approveNow(b, trialId, after) {
  if (b) b.disabled = true;
  const { data, error } = await sb.rpc('trial_approve', { p_trial: trialId });
  if (!okOrMiss(data, error, 'לא אושר')) { if (b?.isConnected) b.disabled = false; return false; }
  toast('אושר · נפתח פרויקט פיילוט בתפעול', 2600, 'success'); after(); return true;
}

// בקשת פיילוט (נציג: נימוק חובה) / פתיחה ישירה (שותף). מינימום שדות: נימוק, ולשותף גם "בתשלום". מדדים רשות.
// כרטיס פשוט: "פיילוט" מתוך ⋯ (אין כפתור בכרטיס כשאין פיילוט). השרת קובע אם מותר ובאיזה מצב (בקשה / פתיחה ישירה)
export async function requestFromMenu(opp, after = () => {}) {
  const { data: S, error } = await sb.rpc('pilot_status', { p_opp: opp.id });
  if (error) { toast(errText(error, 'לא נטען'), 3000, 'error'); return; }
  if (!S?.can_request) { toast(S?.trial ? 'כבר יש פיילוט פתוח בליד הזה' : 'אין הרשאה לבקש פיילוט בליד הזה', 3000, 'error'); return; }
  requestSheet(opp, S.mode, after);
}
export function requestSheet(opp, mode, after) {
  const open = mode === 'open'; let paid = false;
  sheet(`<h3>${open ? 'פתיחת פיילוט' : 'בקשת פיילוט'}</h3><div class="sx-subh">${open ? 'נפתח פרויקט פיילוט בתפעול' : 'הבקשה עוברת לאישור אביחי. אחרי האישור נפתח פרויקט בתפעול'}</div>
    ${q(open ? 'למה פיילוט (רשות)' : 'למה פיילוט')}${inp('trw', 'למשל: הלקוח רוצה לראות תוצאה על חזית אחת לפני הזמנה', '', 'text', 'maxlength="300"')}
    ${q('איך נדע שהצליח (רשות)')}${inp('trc', 'למשל: אין כתמים בחלונות קומה 3')}
    ${open ? `${q('בתשלום?')}${pick('trp', [['0', 'ללא עלות'], ['1', 'בתשלום · חשבונית כמו פרויקט']], '0')}` : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="trsend">${open ? 'פתיחה' : 'שליחה לאישור'}</button></div>`, (sh, close) => {
    pickBind(sh, 'trp', v => { paid = v === '1'; });
    $('#trsend', sh).onclick = async () => {
      const why = $('#trw', sh).value.trim(), cr = $('#trc', sh).value.trim();
      if (!open && why.length < 3) return toast('לכתוב נימוק קצר');
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const b = $('#trsend', sh); b.disabled = true;
      const { data, error } = await sb.rpc('pilot_request', { p_opp: opp.id, p: { reason: why, criteria: cr ? [cr] : [], ...(open ? { paid } : {}) } });
      if (b.isConnected) b.disabled = false; if (!okOrMiss(data, error, open ? 'הפיילוט לא נפתח' : 'הבקשה לא נשלחה')) return;
      close(); toast(open ? 'נפתח פרויקט פיילוט בתפעול' : 'נשלח · ממתין לאישור אביחי', 2400, 'success'); after();
    };
  });
}

// לקריאה בלבד: הנימוק, המדדים, ומה תפעול סיכם
export function viewSheet(x) {
  const ln = (k, v) => v ? `<div class="sx-ln"><span class="grow">${k}</span><b>${v}</b></div>` : '';
  const crit = (x.criteria || []).filter(Boolean);
  sheet(`<h3>פיילוט · ${esc(x.label || '')}</h3>
    ${x.reason ? `<div class="sx-ln"><span class="grow"><small>למה פיילוט</small>${esc(x.reason)}</span></div>` : ''}
    ${crit.length ? `<div class="sx-ln"><span class="grow"><small>מדדי הצלחה</small>${crit.map(c => `<div>• ${esc(c)}</div>`).join('')}</span></div>` : ''}
    ${ln('מי מחליט אצל הלקוח', esc(x.decision_maker || ''))}${ln('בוצע', dd(x.executed_on))}${x.paid ? ln('בתשלום', 'כן') : ''}
    ${x.cost != null ? ln('עלות', nis(x.cost)) : ''}${x.conversion_price != null ? ln('מחיר המרה', nis(x.conversion_price)) : ''}
    ${x.state === 'declined' && x.declined_reason ? ln('לא אושר', esc(x.declined_reason)) : ''}
    ${x.result ? `<h3 class="sh">מסקנות</h3>${ln('תוצאה', esc(PRES[x.result] || ''))}
      <div class="sx-ln"><span class="grow"><small>מה נמדד</small>${esc(x.measured || '')}</span></div>
      <div class="sx-ln"><span class="grow"><small>המלצה</small>${esc(x.recommendation || '')}</span></div>
      ${x.link && /^https?:\/\//i.test(x.link) ? `<a class="sx-ln" href="${esc(x.link)}" target="_blank" rel="noopener"><span class="grow">דוח / תמונות</span><span class="chev">${icon('chev', 16)}</span></a>` : ''}` : ''}
    ${x.project_id ? `<a class="sx-ln" href="#/p/${esc(x.project_id)}" data-close><span class="grow">${esc(x.project_name || 'הפרויקט')}</span><span class="chev">${icon('chev', 16)}</span></a>` : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>סגירה</button></div>`, () => {});
}

// מהתור / מסך הניהול ("לאישור הפיילוט"): אביחי — גיליון החלטה; אחר — לכרטיס הליד (שם שורת המצב)
export async function pilotDecide(oppId, after = () => {}) {
  const { data: S, error } = await sb.rpc('pilot_status', { p_opp: oppId });
  if (error) { toast(errText(error, 'לא נטען'), 3000, 'error'); return; }
  const x = S?.trial;
  if (!x?.can_approve) {
    toast(x?.state === 'proposed' ? 'ממתין לאישור אביחי' : 'פיילוט · ' + (x?.label || 'אין בקשה'), 2400);
    if (!location.hash.startsWith('#/opp/' + oppId)) location.hash = '#/opp/' + oppId;
    return;
  }
  sheet(`<h3>בקשת פיילוט</h3>${x.reason ? `<div class="sx-ln"><span class="grow"><small>למה</small>${esc(x.reason)}</span></div>` : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" id="pdno">לא מאשר</button><button class="btn primary" id="pdok">לאשר · נפתח פרויקט</button></div>`, (sh, close) => {
    $('#pdok', sh).onclick = async e => { if (await approveNow(e.currentTarget, x.id, after)) close(); };
    $('#pdno', sh).onclick = () => { close(); declineSheet(x, after); };
  });
}

function declineSheet(x, after) {
  sheet(`<h3>לא מאשרים את הפיילוט</h3>${q('למה (רשות)')}${inp('tdr', 'למשל: יקר מדי, לא מוכיח כלום')}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="tdok">לא מאשר</button></div>`, (sh, close) => {
    $('#tdok', sh).onclick = async () => { const { data, error } = await sb.rpc('trial_decline', { p_trial: x.id, p_reason: $('#tdr', sh).value.trim() || null });
      if (!okOrMiss(data, error, 'לא נשמר')) return; close(); toast('לא אושר · הליד חוזר לשלב הקודם', 2400); after(); };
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
  const sub = r => [KIND[r.kind], r.state === 'proposed' ? 'ממתין לאישור אביחי' : '',
    r.state === 'done' && r.executed_on ? `בוצע לפני ${Math.max(0, -daysTo(r.executed_on))} ימים` : r.state === 'approved' ? 'בביצוע' : r.state === 'done' ? 'ממתין למסקנות' : '',
    r.decision_date ? 'החלטה ' + dm(String(r.decision_date)) : ''].filter(Boolean).join(' · ');
  let head = '';
  if (isPartner()) {
    const yr = plusD(-365), dec = L.filter(r => r.state === 'decided' && String(r.decided_at || '') >= yr);
    const conv = dec.filter(r => r.result === 'converted').length, wait = open.filter(r => r.executed_on && -daysTo(r.executed_on) > 21).length;
    const cost = L.filter(r => String(r.approved_at || '') >= yr).reduce((s, r) => s + Number(r.cost || 0), 0), won = L.reduce((s, r) => s + Number(r.won_amount || 0), 0);
    head = `<div class="sx-ln small"><span class="grow">${[`${open.length} פיילוטים`, wait ? `${wait} ממתינים מעל 21 יום` : '',
      dec.length ? `המרה ${Math.round(conv * 100 / dec.length)}% (${conv}/${dec.length})` : '', cost ? 'עלות ' + Math.round(cost).toLocaleString('he-IL') + ' ₪' : '', won ? 'הכנסה מהמרות ' + Math.round(won).toLocaleString('he-IL') + ' ₪' : ''].filter(Boolean).map(esc).join(' · ')}</span></div>`;
  }
  box.innerHTML = `<section class="sx-sec"><div class="sx-sh"><h3>${isPartner() ? 'פיילוטים' : 'הפיילוטים שלי'}</h3><span class="sx-c">${open.length}</span></div>${head}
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
  const C = t?.concl;
  const tBody = t ? [
    t.reason ? `<div class="sx-ln"><span class="grow"><small>למה פיילוט</small>${esc(t.reason)}</span></div>` : '',
    crit.length ? `<div class="sx-ln"><span class="grow"><small>מדדי הצלחה</small>${crit.map(c => `<div>• ${esc(c)}</div>`).join('')}</span></div>` : '',   // 442: מדדים רשות, בלי "חסר"
    t.paid ? '<div class="sx-ln"><span class="grow">בתשלום · חשבונית כמו פרויקט</span></div>' : '',
    C ? `<div class="sx-ln"><i class="sx-dot ${C.result === 'failed' ? 'bad' : C.result === 'partial' ? 'warn' : 'ok'}"></i><span class="grow"><b>מסקנות: ${esc(C.label || '')}</b><small>נמדד: ${esc(C.measured || '')}</small><small>המלצה: ${esc([C.next, C.recommendation].filter(Boolean).join(' · '))}</small></span>${C.link && /^https?:\/\//i.test(C.link) ? `<a class="chip sm" href="${esc(C.link)}" target="_blank" rel="noopener">דוח</a>` : ''}</div>` : '',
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
  if (t?.can_close) gActs = '<button type="button" class="btn ghost sm" id="tcls">סיכום פיילוט</button>' + gActs;
  box.innerHTML = `<section class="card stack tight"><div class="sh-row"><h3 class="sh">${esc(E.label)}</h3>${t ? tag(t.state_label || STATE[t.state] || '', t.state === 'done' ? 'warn' : '') : g && !g.outcome ? tag('ממתין לאישור הקטע', 'warn') : ''}</div>
    ${tBody}${gBody}${gActs ? `<div class="row-btns">${gActs}</div>` : ''}</section>`;
  $('#tcls', box) && ($('#tcls', box).onclick = () => concludeSheet(pid, onChange));
  $('#gdec', box) && ($('#gdec', box).onclick = () => gateDecideSheet(pid, g, onChange));
  $('#gedit', box) && ($('#gedit', box).onclick = () => gateSheet(pid, g, onChange));
  $('#gleft', box) && ($('#gleft', box).onclick = async e => { const b = e.currentTarget; b.disabled = true;
    const { data, error: er } = await sb.rpc('gate_cancel_left', { p_project: pid });
    if (!okOrMiss(data, er, 'לא בוטל')) { b.disabled = false; return; }
    toast(`${data.cancelled} ימים בוטלו`, 2200, 'success'); onChange(); });
}

// 442: סגירת פרויקט פיילוט = מסקנות (חובה): הצליח / חלקית / לא הצליח, מה נמדד, המלצה, קישור לדוח / תמונות (רשות).
// בשמירה: הפרויקט נסגר, המסקנות עוברות לליד (ציר + צעד הבא לבעל הליד "פיילוט הסתיים: לקבוע פגישת החלטה")
export function concludeSheet(pid, after) {
  let res = '', nx = '';
  sheet(`<h3>סיכום פיילוט</h3><div class="sx-subh">הסיכום וההמלצה עוברים לליד</div>
    ${q('איך הלך')}${pick('pcr', [['success', 'הצליח'], ['partial', 'חלקית'], ['failed', 'לא הצליח']], '')}
    ${q('מה נמדד')}<textarea id="pcm" class="sx-date" rows="2" maxlength="600" placeholder="למשל: 2 חזיתות, 4 שעות, אין כתמים בקומה 3"></textarea>
    ${q('המלצת המשך')}${pick('pcn', [['quote', 'להתקדם להצעת מחיר'], ['execute', 'להתקדם לביצוע'], ['drop', 'לוותר על הפרויקט']], '')}
    ${q('למה, ומה חשוב לדעת')}<textarea id="pcrec" class="sx-date" rows="2" maxlength="600" placeholder="למשל: להציע חוזה שנתי, 4 שטיפות"></textarea>
    ${q('סיכום פיילוט (חובה)')}<div id="pcsum" class="stack tight"><div class="skel"></div></div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pcok">סגירת הפיילוט</button></div>`, (sh, close) => {
    pickBind(sh, 'pcr', v => { res = v; }); pickBind(sh, 'pcn', v => { nx = v; });
    // 499: פיילוט לא נסגר בלי סיכום. דוח שנשלח או קובץ בתיק = מסומן לבד
    let has = false; const sum = $('#pcsum', sh), paint = () => { sum.innerHTML = has ? `<div class="sx-ln"><i class="sx-dot ok"></i><span class="grow">יש סיכום בתיק הפרויקט</span></div>`
      : `<div class="row-btns"><a class="btn ghost" href="#/client-report/${esc(pid)}" data-go>לבנות דוח ללקוח</a><label class="btn ghost">${icon('file', 18)} לצרף קובץ<input type="file" id="pcf" accept="application/pdf,.pdf,.doc,.docx,.ppt,.pptx" hidden></label></div>${inp('pcl', 'או קישור לדוח https://…', '', 'url')}`;
      const g = $('[data-go]', sum); if (g) g.onclick = () => close();
      const f = $('#pcf', sum); if (f) f.onchange = async () => { const x = f.files[0]; if (!x) return; toast('מעלה…', 1500);
        try { await (await import('../modules/pfiles.js')).saveToProject(pid, x, 'סיכום פיילוט', 'report'); has = true; paint(); toast('הסיכום צורף', 1600, 'success'); } catch { toast('הקובץ לא עלה, לנסות שוב', 3000, 'error'); } }; };
    sb.rpc('pilot_summary_state', { p_project: pid }).then(({ data }) => { has = data === true; paint(); }, paint);
    $('#pcok', sh).onclick = async () => {
      const p = { result: res, measured: $('#pcm', sh).value.trim(), recommendation: $('#pcrec', sh).value.trim(), next: nx, link: $('#pcl', sh)?.value.trim() || '' };
      if (!p.result) return toast('לבחור: הצליח / חלקית / לא הצליח');
      if (!p.measured) return toast('למלא מה נמדד');
      if (!p.next) return toast('לבחור המלצת המשך');
      if (!p.recommendation) return toast('לכתוב למה זו ההמלצה');
      if (!has && !p.link) return toast('חסר סיכום פיילוט: דוח, קובץ או קישור', 2800);
      if (p.link && !/^https?:\/\//i.test(p.link)) return toast('קישור שמתחיל ב-https://');
      const b = $('#pcok', sh); b.disabled = true;
      const { data, error } = await sb.rpc('pilot_close', { p_project: pid, p });
      if (b.isConnected) b.disabled = false; if (!okOrMiss(data, error, 'הפיילוט לא נסגר')) return;
      close(); toast('הפיילוט סוכם · ההמלצה עברה לליד', 2800, 'success'); after();
    };
  });
}
// כפתור "סגירה" בפרויקט פיילוט: פיילוט מקושר (442) → מסקנות. פיילוט ישן בלי רשומת פיילוט → הסגירה הקודמת (close_pilot)
export async function closePilot(pid, after) {
  const { data: E } = await sb.rpc('project_engagement', { p_project: pid });
  if (E?.trial?.can_close) { concludeSheet(pid, after); return true; }
  if (E?.trial?.state === 'concluded') { toast('הפיילוט כבר נסגר עם מסקנות', 2200); return true; }
  return false;   // אין פיילוט פתוח: המתקשר ממשיך במסלול הישן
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
