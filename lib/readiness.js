// כשירות ליום שטח (db/233). החלטת אביחי 09/12: לא חוסמים. אזהרה + "מאשר בכל זאת" עם שם, שנרשם ביומן.
// השרת מחליט מי מאשר (מנהל / שותף: can_override). צוות רואה את האזהרה בלבד. בלי קליטה / שגיאה = לא מציגים כלום (לא תוקעים את המסך).
// אדום רק לממצא אמיתי שלא אושר. אחרי אישור: כתום, עם מי ומתי. בלי כפתור ראשי (הכפתור הראשי של המסך נשאר אחד).
import { sb, esc, icon, toast, sheet, ask, $, $$, dayLabel, isoDay } from './core.js';
import { errText } from './audit.js';
import { liveList, isPersonal } from './lists.js';
import { rpcWarn } from './movewarn.js';

export async function dayReadiness(id) {
  if (!id || !navigator.onLine) return null;
  const { data, error } = await sb.rpc('work_day_readiness', { p_work_day: id });
  return error ? null : data;
}
// יש מה להראות שעוד לא אושר
// הסמכה / תעודת גובה לא נספרת (החלטת אביחי 09/12, כמו is_cert_issue ב-db/290)
const CERT_RE = /: חסרה הסמכה בתוקף|גובה.*פגה ב-/;
export const needsLook = r => !!r?.issues?.some(i => !CERT_RE.test(i.t || '')) && !r.override?.covers;

const when = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

export function readinessHtml(r) {
  if (!r?.issues?.length) return '';
  const ok = r.override?.covers, bad = !ok && r.bad > 0, n = r.issues.length;
  return `<div class="rdy ${bad ? 'bad' : 'warn'}" role="status">
    <div class="arow ${bad ? 'bad' : 'warn'}"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>${ok ? 'אושר בכל זאת' : n === 1 ? 'בעיית כשירות ליום הזה' : `${n} בעיות כשירות ליום הזה`}</b>
      <small>${ok ? esc(`${r.override.by || 'מנהל'} · ${when(r.override.at)}${r.override.note ? ' · ' + r.override.note : ''}`) : 'השמירה לא נחסמה'}</small></span></div>
    <ul class="rdy-l">${r.issues.map(i => `<li class="${i.lvl === 'bad' && !ok ? 'bad' : 'warn'}">${esc(i.t)}</li>`).join('')}</ul>
    ${r.can_override && !ok ? `<div class="rdy-o"><input class="grow" maxlength="300" placeholder="למה בכל זאת · הצוות רואה, בלי פרטים אישיים" aria-label="סיבה" autocomplete="off"><button type="button" class="btn ghost sm">מאשר בכל זאת</button></div>` : ''}
  </div>`;
}

// ממלא את host. r מוכן מראש (אם כבר נטען) או נטען כאן. מחזיר את מה שהשרת החזיר
export async function readinessBox(host, id, r) {
  if (!host) return null;
  r = r === undefined ? await dayReadiness(id).catch(() => null) : r;
  if (!host.isConnected) return r;
  host.innerHTML = readinessHtml(r);
  const b = host.querySelector('.rdy-o button');
  if (b) b.onclick = async () => { if (b.disabled) return; b.disabled = true;
    const { error } = await sb.rpc('work_day_readiness_override', { p_work_day: id, p_note: host.querySelector('.rdy-o input')?.value.trim() || null });
    if (error) { b.disabled = false; return toast(errText(error, 'האישור לא נשמר — נסו שוב'), 4000); }
    toast('נרשם: מאשר בכל זאת', 1800, 'success'); readinessBox(host, id); };
  return r;
}

// ===================== rc186 · מוכן למחר + "לא בוצע" (db/290) =====================
// מנוע אחד בשרת (day_ready): צי / צוות (233) + שיבוץ + אישורי הגעה + גישה / מים / מרחב אווירי + רוח ב-D-1. לכל פריט בעלים ו"עד מתי".
// חוסם קשיח (מקורקע / ביטוח / רישיון / אין מטיס) = אדום, מתקנים ולא מאשרים. רוח מעל הסף = אדום עד go / no-go. השאר = צהוב.
// אדום רק לבעיה אמיתית. אין כפתור ליים כאן: הכפתור הראשי של המסך נשאר אחד. הודעה ללקוח = טיוטה להעתקה, לא נשלחת מכאן.

export const ND_R = liveList('day_cancel');   // 410: נערך ב-#/lists
export async function dayReady(id) {
  if (!id || !navigator.onLine) return null;
  const { data, error } = await sb.rpc('day_ready', { p_work_day: id });
  return error ? null : data;
}
// כל הימים בטווח (עד 14) בקריאה אחת. הלוח (rc187) משתמש בזה כדי שהצבעים יהיו אותם צבעים של "מוכן למחר". מנהל / שותף בלבד (השרת מחזיר [] לאחרים)
export async function dayReadyList(from, to) {
  if (!navigator.onLine) return [];
  const { data, error } = await sb.rpc('day_ready_list', { p_from: from, p_to: to });
  return error ? [] : (data || []);
}
const hm = t => new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
const dueTxt = t => { if (!t) return ''; const d = isoDay(new Date(t)); return `עד ${hm(t)}${d === isoDay() ? '' : ' ' + dayLabel(d)}`; };
const late = t => t && Date.now() > new Date(t).getTime();
const firstName = n => (n || '').split(' ')[0];
// מה נכנס ל"דורש אותי" של המנהל: פריט פתוח שהגיע זמנו (אתר מ-12:00, אישורי הגעה מ-20:00), רוח מעל הסף מיד
export const readyNeeds = r => (r?.items || []).filter(i => i.st === 'open' && (i.lvl === 'risk' || (['site', 'conf', 'wind'].includes(i.g) || i.k === 'drone:none') && late(i.due)));
export const readyHead = r => !r ? '' : r.nd ? `לא בוצע · ${r.nd.label}` : r.color === 'green' ? 'מוכן' : r.red ? (r.items.some(i => i.st === 'open' && i.lvl === 'block') ? 'חוסם · מתקנים לפני היציאה' : 'רוח מעל הסף · ממתין להחלטה') : r.open === 1 ? 'פריט אחד פתוח' : `${r.open} פריטים פתוחים`;
const tone = r => r?.nd ? 'warn' : r?.color === 'red' ? 'bad' : r?.color === 'yellow' ? 'warn' : 'ok';

function itemRow(i, r) {
  const who = i.own === 'crew' ? 'הצוות' : firstName(i.own_name) || 'מנהל התפעול';
  const state = i.st === 'approved' ? `אושר בשם · ${esc(firstName(i.by) || '')}${i.note ? ' · ' + esc(i.note) : ''}` : i.st === 'done' ? (i.auto ? esc(i.s || '') : `סומן${i.by ? ' · ' + esc(firstName(i.by)) : ''}`) : '';
  const sub = i.st === 'open' ? [esc(i.s || ''), `אצל ${esc(who)}${i.due ? ' · ' + dueTxt(i.due) : ''}`].filter(Boolean).join(' · ') : state;
  const cls = i.st !== 'open' ? 'ok' : i.lvl === 'block' || i.lvl === 'risk' ? 'bad' : 'warn';
  const btn = i.st !== 'open' || !r.can_mark ? (i.st !== 'open' && r.can_mark && ['access', 'water', 'airspace'].includes(i.k) && !i.auto ? `<button type="button" class="chip" data-rk="${esc(i.k)}" data-ra="reopen">פתיחה</button>` : '')
    : i.can === 'clear' ? `<button type="button" class="chip" data-rk="${esc(i.k)}" data-ra="clear">סומן</button>`
    : i.can === 'approve' ? `<button type="button" class="chip" data-rk="${esc(i.k)}" data-ra="approve">אישור בשם</button>`
    : i.can === 'wind' ? `<button type="button" class="chip" data-rw="1">יוצאים</button><button type="button" class="chip" data-rw="0">לא יוצאים</button>` : '';
  return `<div class="dri ${cls}"><i class="dot ${cls}" aria-hidden="true"></i><span class="grow"><b>${esc(i.t)}${i.mine ? ' · האישור שלך' : ''}</b>${sub ? `<small>${sub}</small>` : ''}</span>${btn ? `<span class="dri-b">${btn}</span>` : ''}</div>`;
}
export function readyHtml(r, { title = true } = {}) {
  if (!r) return '';
  if (r.nd) {
    const to = r.nd.replaced_day ? `הועבר ל${dayLabel(r.nd.replaced_day)}` : r.nd.skip ? 'בלי יום חלופי' + (r.nd.skip_note ? ' · ' + esc(r.nd.skip_note) : '') : 'ממתין ליום חלופי';
    return `<div class="drb warn" role="status"><div class="dri warn"><i class="dot warn" aria-hidden="true"></i><span class="grow"><b>לא בוצע · ${esc(r.nd.label)}</b><small>${to}${r.nd.note ? ' · ' + esc(r.nd.note) : ''}</small></span>
      ${r.can_mark && r.nd.waiting ? '<span class="dri-b"><button type="button" class="chip" data-rrep="1">יום חלופי</button></span>' : ''}</div></div>`;
  }
  if (!r.items?.length) return '';
  const open = r.items.filter(i => i.st === 'open'), rest = r.items.filter(i => i.st !== 'open');
  const order = { block: 0, risk: 1, warn: 2, ok: 3 };
  open.sort((a, b) => order[a.lvl] - order[b.lvl]);
  return `<div class="drb ${tone(r)}" role="status">
    ${title ? `<div class="drh"><i class="dot ${tone(r)}" aria-hidden="true"></i><b>${esc(readyHead(r))}</b>${r.color === 'green' ? '' : `<small class="muted">${r.can_mark ? 'השמירה לא נחסמה' : 'המשרד מטפל'}</small>`}</div>` : ''}
    ${open.map(i => itemRow(i, r)).join('')}
    ${rest.length ? `<details class="dr-ok"><summary class="muted">${rest.length === 1 ? 'פריט אחד סגור' : rest.length + ' סגורים'}</summary>${rest.map(i => itemRow(i, r)).join('')}</details>` : ''}
  </div>`;
}
// ממלא את host ומחבר את הפעולות (מנהל / שותף). אחרי כל פעולה: מצייר מחדש + onChange
export async function readyBox(host, id, r, { onChange, project, title = true } = {}) {
  if (!host) return null;
  r = r === undefined ? await dayReady(id).catch(() => null) : r;
  if (!host.isConnected) return r;
  host.innerHTML = readyHtml(r, { title });
  const redo = async x => { await readyBox(host, id, x === undefined ? undefined : x, { onChange, project, title }); onChange?.(); };
  $$('[data-rk]', host).forEach(b => b.onclick = async () => {
    if (b.disabled) return; const k = b.dataset.rk, a = b.dataset.ra;
    let note = null;
    if (a === 'approve') { note = await ask('אישור בשם · מי ולמה', { placeholder: 'למשל: אישר בטלפון / הלקוח אישר כניסה', ok: 'אישור' }); if (note == null) return; }
    b.disabled = true;
    const { data, error } = await sb.rpc('day_ready_mark', { p_work_day: id, p_k: k, p_act: a, p_note: note });
    if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר · נסו שוב'), 4000); }
    toast(a === 'reopen' ? 'נפתח מחדש' : a === 'clear' ? 'סומן' : 'נרשם: אישור בשם', 1600, 'success'); redo(data);
  });
  $$('[data-rw]', host).forEach(b => b.onclick = async () => {
    if (b.disabled) return;
    if (b.dataset.rw === '1') {
      const note = await ask('יוצאים למרות התחזית?', { placeholder: 'למה · הצוות רואה', ok: 'יוצאים', optional: true }); if (note == null) return;
      b.disabled = true;
      const { data, error } = await sb.rpc('day_wind_decide', { p_work_day: id, p_go: true, p_note: note || null });
      if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר · נסו שוב'), 4000); }
      toast('נרשם: יוצאים', 1600, 'success'); return redo(data);
    }
    notDoneSheet({ id, day: r?.day, project: project || r?.project }, () => redo(), 'wind');
  });
  const rep = $('[data-rrep]', host); if (rep) rep.onclick = () => replaceSheet({ id, day: r?.day, project: project || r?.project, reason: r?.nd?.reason, label: r?.nd?.label }, () => redo());
  return r;
}

// "לא בוצע": סיבה מרשימה סגורה (בלי "אחר"), ואז יום חלופי: תאריך / למגש / "לא צריך" עם סיבה. מנהל תפעול ומעלה
// v181: יום חלופי עם אזהרת זמינות. rebook_day (db/300) מזהיר EDW01 ("להעביר בכל זאת?" → force). day_not_done / day_not_done_replace קוראות לו בלי force,
// לכן קודם מעבירים כאן עם rpcWarn, ואז day_not_done_replace רק רושם את הקשר (rebooked_to כבר קיים). ביטול בשאלה = { cancelled: true }, היום נשאר במגש
async function replaceWarn(wid, d) {
  const r = await rpcWarn('rebook_day', { w: wid, d });
  if (r.cancelled || r.error) return r;
  return sb.rpc('day_not_done_replace', { p_work_day: wid, p_date: d });
}
export function notDoneSheet(w, after, pre = '') {
  const tmr = isoDay(new Date(Date.now() + 864e5));
  sheet(`<div class="stack tight"><h3 class="sh">לא בוצע</h3><small class="muted">${esc(w.project || '')}${w.day ? ' · ' + dayLabel(w.day) : ''}</small></div>
    <div class="chips" id="nd-r" role="radiogroup" aria-label="סיבה">${ND_R.map(([k, l]) => `<button type="button" class="chip" style="min-height:44px" role="radio" data-r="${esc(k)}" aria-pressed="${k === pre}" aria-checked="${k === pre}">${esc(l)}</button>`).join('')}</div>
    <label class="field" id="nd-nl">הערה · הצוות רואה<input id="nd-n" maxlength="300" placeholder="לא חובה · בלי פרטים אישיים" autocomplete="off"></label>
    <label class="field">יום חלופי<input type="date" id="nd-d" min="${tmr}"></label>
    <small class="muted">בלי תאריך: היום נכנס למגש "מחכים לשיבוץ"</small>
    <div class="row-btns"><button class="btn ghost" data-close>חזרה</button><button class="btn danger" id="nd-ok" ${pre ? '' : 'disabled'}>לא בוצע</button></div>`, (s, close) => {
    let r = pre; const ok = $('#nd-ok', s), noNote = () => { const p = isPersonal('day_cancel', r); $('#nd-nl', s).hidden = p; if (p) $('#nd-n', s).value = ''; };   // סיבה שנוגעת לאדם: בלי הערה (עלול להיות רפואי)
    noNote();
    $$('[data-r]', s).forEach(b => b.onclick = () => { r = b.dataset.r; ok.disabled = false;
      $$('[data-r]', s).forEach(x => { const on = x === b; x.setAttribute('aria-pressed', on); x.setAttribute('aria-checked', on); });
      noNote(); });
    ok.onclick = async () => { if (!r || ok.disabled) return; ok.disabled = true;
      const note = isPersonal('day_cancel', r) ? null : $('#nd-n', s).value.trim() || null, d = $('#nd-d', s).value || null;
      const { data: d0, error } = r === 'wind' && pre === 'wind'
        ? await sb.rpc('day_wind_decide', { p_work_day: w.id, p_go: false, p_note: note, p_replace: null })
        : await sb.rpc('day_not_done', { p_work_day: w.id, p_reason: r, p_note: note, p_replace: null });
      let data = d0;
      if (!error && d) {   // יום חלופי: דרך האזהרה, אחרי שהיום סומן "לא בוצע"
        const rp = await replaceWarn(w.id, d);
        if (rp.error) { close(); after?.(); toast(errText(rp.error, 'לא בוצע נשמר · היום החלופי לא הועבר'), 6000); return replaceSheet({ ...w, reason: r, label: d0?.label, suggest: d0?.suggest }, after); }
        if (!rp.cancelled) data = { ...d0, replaced_day: rp.data?.replaced_day || d };
      }
      if (error) { ok.disabled = false; return toast(errText(error, 'לא נשמר · נסו שוב'), 5000); }
      close(); after?.();
      if (data?.replaced_day) { toast(`לא בוצע · הועבר ל${dayLabel(data.replaced_day)} · הצוות קיבל עדכון`, 2600, 'success'); clientDraft(w, data.replaced_day); }
      else replaceSheet({ ...w, reason: r, label: data?.label, suggest: data?.suggest }, after);
    };
  });
}
// יום חלופי ליום שלא בוצע (מהמגש או מיד אחרי הסימון): ההצעה של השרת (אותו צוות פנוי), יום אחר, או "לא צריך" עם סיבה
export function replaceSheet(w, after) {
  const tmr = isoDay(new Date(Date.now() + 864e5)), sug = w.suggest;
  sheet(`<div class="stack tight"><h3 class="sh">יום חלופי</h3><small class="muted">${esc(w.project || '')}${w.day ? ' · ' + dayLabel(w.day) : ''}${w.label ? ' · ' + esc(w.label) : ''}</small></div>
    ${sug ? `<button class="btn ghost block" id="rp-s">${dayLabel(sug)} · אותו צוות פנוי</button>` : ''}
    <div class="row"><label class="field grow">${sug ? 'יום אחר' : 'תאריך'}<input type="date" id="rp-d" min="${tmr}"></label><button type="button" class="btn ghost" id="rp-go">העברה</button></div>
    <div class="row-btns"><button class="btn ghost" data-close>במגש בינתיים</button><button type="button" class="btn ghost" id="rp-skip">לא צריך יום חלופי</button></div>`, (s, close) => {
    const go = async (d, b) => { if (!d || b.disabled) return; b.disabled = true;
      const { data, error, cancelled } = await replaceWarn(w.id, d);
      if (cancelled) { b.disabled = false; return; }
      if (error) { b.disabled = false; return toast(errText(error, 'היום לא הועבר · נסו שוב'), 6000); }
      close(); toast(`הועבר ל${dayLabel(data?.replaced_day || d)} · הצוות קיבל עדכון`, 2600, 'success'); after?.(); clientDraft(w, data?.replaced_day || d); };
    const sb1 = $('#rp-s', s); if (sb1) sb1.onclick = () => go(sug, sb1);
    $('#rp-go', s).onclick = e => go($('#rp-d', s).value, e.target);
    $('#rp-skip', s).onclick = async () => { close();
      const why = isPersonal('day_cancel', w.reason) ? '' : await ask('לא צריך יום חלופי · למה?', { placeholder: 'למשל: הלקוח ויתר על היום', ok: 'שמירה' }); if (why == null) return;
      const { error } = await sb.rpc('day_not_done_skip', { p_work_day: w.id, p_note: why || null });
      if (error) return toast(errText(error, 'לא נשמר · נסו שוב'), 4000);
      toast('נרשם: בלי יום חלופי', 1800, 'success'); after?.(); };
  });
}
// טיוטה ללקוח: נבנית כאן, מועתקת ביד. האפליקציה לא שולחת ללקוח (החלטת אביחי)
export function clientDraft(w, d) {
  const dd = x => x.split('-').reverse().slice(0, 2).join('.');   // it-security 09/12: בלי הסיבה הפנימית בטיוטה ללקוח
  const txt = `שלום, נאלצנו לתאם מחדש את יום העבודה${w.project ? ' ב' + w.project : ''}${w.day ? ' שתוכנן ל-' + dd(w.day) : ''}. המועד החדש: ${dd(d)}. נשמח לאישור. תודה, E-Drone`;
  sheet(`<h3 class="sh">להכין הודעה ללקוח?</h3><small class="muted">טיוטה בלבד · לא נשלחת מהאפליקציה</small>
    <textarea id="cd-t" rows="4">${esc(txt)}</textarea>
    <div class="row-btns"><button class="btn ghost" data-close>לא צריך</button><button class="btn ghost" id="cd-c">העתקה</button></div>`, (s, close) => {
    $('#cd-c', s).onclick = async () => { try { await navigator.clipboard.writeText($('#cd-t', s).value); toast('הועתק', 1400, 'success'); close(); } catch { $('#cd-t', s).select(); } };
  });
}
// גיליון "מוכן" ליום אחד (מהבית של המנהל / מ"דורש אותי")
export function readySheet(id, after) {
  sheet(`<div id="rs-b"><div class="skel"></div></div><div class="row-btns"><a class="btn ghost" href="#/day/${id}" data-close>יום השטח</a><button class="btn ghost" id="rs-nd">לא בוצע</button><button class="btn ghost" data-close>סגירה</button></div>`, async (s, close) => {
    const r = await readyBox($('#rs-b', s), id, undefined, { onChange: after });
    const nb = $('#rs-nd', s);
    if (!r?.can_mark || r?.nd || !r) nb.remove(); else nb.onclick = () => { close(); notDoneSheet({ id, day: r.day, project: r.project }, after); };
    if (r) $('#rs-b', s).insertAdjacentHTML('afterbegin', `<div class="stack tight"><h3 class="sh">${esc(r.project || '')}</h3><small class="muted">${dayLabel(r.day)}${r.report_time ? ' · יציאה ' + r.report_time.slice(0, 5) : ''}</small></div>`);
  });
}
