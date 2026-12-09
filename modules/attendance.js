// נוכחות: כניסה/יציאה בלחיצה (מיקום רק ברגע ההחתמה), השעות שלי, ונוכחות צוות למנהלים (תיקון עם יומן, אישור ונעילה, ייצוא לחשבת השכר).
import { sb, state, isManager, can, cache, enqueue, sheet, uid, icon, $, $$, esc, toast, confirmBox, ask, HE_DOW, HE_D1, dm, replaceHash, haptic } from '../lib/core.js';
import { act } from '../lib/track.js';
import { reasonSheet, REJECT } from '../lib/reasons.js';
import { computeMonth, inShabbat, CATS, hhmm, ymd, DEFAULTS } from '../lib/labor.js';
import { estimatePay, PAY_TYPES } from '../lib/pay.js';
import { errText } from '../lib/audit.js';
const nis = v => '₪' + Math.round(v || 0).toLocaleString('he-IL');
// שכר מצטבר "עד עכשיו": משמרת פתוחה נספרת עד הרגע, ומשכורת חודשית בחודש הנוכחי — לפי חלק החודש שעבר
function livePay(shifts, month, S, rate) {
  if (!rate) return null;
  const now = new Date().toISOString(), R = computeMonth((shifts || []).map(x => x.end_at ? x : { ...x, end_at: now }), month, S);
  const E = estimatePay(R.totals, rate); if (!E) return null;
  const today = ymd(new Date());
  if (E.type !== 'hourly' && today.startsWith(month)) {
    const [y, m] = month.split('-').map(Number), frac = +today.slice(8) / new Date(y, m, 0).getDate(), cut = E.base * (1 - frac);
    E.base -= cut; E.total -= cut; E.partial = true;
  }
  return E;
}
// כפתור ששולח לשרת: נועל עד שמסתיים (בלי לחיצה כפולה), משחרר בשגיאה
const lock = (b, on) => { if (b) b.disabled = on; };

let SETTINGS = null;
async function settings() {
  if (SETTINGS) return SETTINGS;
  try { const { data } = await sb.from('app_settings').select('value').eq('key', 'attendance').maybeSingle(); SETTINGS = { ...DEFAULTS, ...(data?.value || {}) }; await cache.set('att-settings', SETTINGS); }
  catch { SETTINGS = (await cache.get('att-settings')) || DEFAULTS; }
  return SETTINGS;
}
const monthStart = m => m + '-01';
const nextMonth = m => { const [y, mm] = m.split('-').map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; };
const prevMonth = m => { const [y, mm] = m.split('-').map(Number); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; };
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const monthName = m => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const tm = iso => iso ? new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '—';

// ---------- מיקום פעם אחת (בלי מעקב). אם אין — מחתימים בלי ומסמנים ----------
function locateOnce() {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(p => res({ lat: Math.round(p.coords.latitude * 1e4) / 1e4, lng: Math.round(p.coords.longitude * 1e4) / 1e4, acc: Math.round(p.coords.accuracy) }),
      () => res(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });
}

// ---------- משמרת פתוחה שלי (מהשרת, ובלי קליטה מהטלפון) ----------
export async function myOpenShift() {
  // פעולות שעוד בתור (בלי קליטה / באמצע שליחה) גוברות על מה שבשרת
  const { outbox } = await import('../lib/store.js');
  const q = (await outbox.all()).filter(x => x.table === 'shifts');
  const pendingIn = q.filter(x => x.kind === 'insert').map(x => x.row).pop();
  const closed = new Set(q.filter(x => x.kind === 'update' && x.patch?.status === 'closed').map(x => x.rowId));
  let s = null;
  try {
    const { data } = await sb.from('shifts').select('*').eq('user_id', state.user.id).eq('status', 'open').order('start_at', { ascending: false }).limit(1);
    s = data?.[0] || null;
  } catch { s = await cache.get('open-shift'); }
  if (pendingIn && !closed.has(pendingIn.id)) s = pendingIn;
  if (s && closed.has(s.id)) s = null;
  // ראש הצוות לחץ "סיום יום" בטלפון הזה והבקשה עוד בתור (db/270): המשמרת שנפתחה לפני הלחיצה נסגרת בשרת — לא מציגים "יציאה"
  const ends = (await outbox.all()).filter(x => x.kind === 'rpc' && x.fn === 'day_end_shifts' && x.args?.t);
  if (s && ends.some(x => { const g = Date.parse(x.args.t) - Date.parse(s.start_at); return g >= 0 && g < 864e5; })) s = null;
  await cache.set('open-shift', s); return s;
}
const km = m => m >= 1000 ? (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' ק״מ' : Math.round(m) + ' מ׳';
async function consent() {
  if (state.profile.attendance_consent_at) return true;
  return new Promise(res => sheet(`<h3>רישום שעות ומיקום</h3>
    <div class="small consent">
      <p>החוק מחייב רישום של שעות העבודה בפועל. העבודה שלנו באתרים בכל הארץ, ולכן האפליקציה רושמת את המיקום <b>רק ברגע שאתה לוחץ כניסה או יציאה</b>, כדי לאמת שההחתמה נעשתה באתר.</p>
      <p><b>אין מעקב רציף</b>, ואין איסוף מיקום מחוץ לשעות העבודה, בערב, בלינה או בסוף השבוע.</p>
      <p>את המיקום רואים רק המנהלים. לחשבת השכר עובר סיכום שעות בלי מיקום. המיקום נמחק אחרי 90 יום. שעות העבודה נשמרות 7 שנים כנדרש בחוק.</p>
      <p>אין קליטה או GPS? אפשר להחתים בלי מיקום. אפשר לעיין ברישום ולבקש תיקון בכל זמן.</p></div>
    <div class="row-btns"><button class="btn ghost" id="cn">לא עכשיו</button><button class="btn primary" id="cy">קראתי ואישרתי</button></div>`, (s, close) => {
    $('#cn', s).onclick = () => { close(); res(false); };
    $('#cy', s).onclick = async () => { if ($('#cy', s).disabled) return; $('#cy', s).disabled = true; const t = new Date().toISOString(); state.profile.attendance_consent_at = t; await enqueue({ kind: 'update', table: 'profiles', rowId: state.user.id, patch: { attendance_consent_at: t } }); close(); res(true); };
  }));
}
// opts.project_id: הפרויקט ידוע מראש (יציאה לאתר מיום השטח)
export async function clockIn(after, { project_id: pid0 = null } = {}) {
  if (!(await consent())) return;
  const S = await settings(); const sh = inShabbat(new Date(), S);
  if (sh) return toast(`שבת — לא עובדים. אפשר להחתים מ-${tm(sh.end.toISOString())}`, 4000);
  toast('מאתר מיקום…', 9000);
  const loc = await locateOnce();
  // גידור: הכניסה הצפויה = במשרד (תוצרת הארץ 3, ב"ש — app_settings.dispatch.office). ישר לאתר של היום — גם תקין.
  // רחוק גם מהמשרד וגם מכל אתר שלי היום → העובד רואה, יכול לכתוב למה, והמנהל רואה סימון (המרחק נשמר בשרת, nearest_work_place)
  let note = null;
  if (loc && navigator.onLine) try {
    const { data } = await sb.rpc('my_nearest_place', { la: loc.lat, ln: loc.lng }); const n = data?.[0];
    if (n && n.dist > n.radius) {
      note = await ask('לא במשרד ולא באתר שלך היום', { hint: `${km(n.dist)} מ${n.place} · הכניסה תסומן למנהל`, placeholder: 'למשל: יצאתי מהבית ישר לאתר', ok: 'כניסה למשמרת', optional: true });
      if (note == null) return toast('הכניסה בוטלה');
      note = note.trim() || null;
    }
  } catch { /* בלי קליטה — ממשיכים */ }
  let project_id = pid0;
  if (!project_id) try { const { data, error } = await sb.from('work_days').select('project_id,work_day_crew!inner(user_id)').eq('day', ymd(new Date())).eq('work_day_crew.user_id', state.user.id).limit(1); if (error) throw error; project_id = data?.[0]?.project_id || null; }
  catch { project_id = await cachedDayProject(); }   // בלי קליטה: מהימים השמורים בטלפון
  const row = { id: uid(), user_id: state.user.id, start_at: new Date().toISOString(), start_lat: loc?.lat ?? null, start_lng: loc?.lng ?? null, start_acc: loc?.acc ?? null, project_id, source: 'app', status: 'open', note };
  await enqueue({ kind: 'insert', table: 'shifts', row }); await cache.set('open-shift', row);
  toast(loc ? 'נכנסת למשמרת' : 'נכנסת למשמרת (בלי מיקום)'); after && after();
}
async function cachedDayProject() {
  try { const t = ymd(new Date()), h = await cache.get('home2');
    const w = (h?.wdays || []).find(w => w.day === t && (w.crew_lead_id === state.user.id || (w.work_day_crew || []).some(c => c.user_id === state.user.id)));
    return w?.project_id || null; } catch { return null; }
}
// יציאה בלחיצה אחת (בלי חלון) — מסך סיום היום
export async function clockOutNow(open, note = null, after) {
  const loc = await locateOnce();
  const patch = { end_at: new Date().toISOString(), end_lat: loc?.lat ?? null, end_lng: loc?.lng ?? null, end_acc: loc?.acc ?? null, status: 'closed', note: note || open.note || null };
  await enqueue({ kind: 'update', table: 'shifts', rowId: open.id, patch }); await cache.set('open-shift', null);
  toast('יצאת מהמשמרת'); after && after();
}
export async function clockOut(open, after) {
  const mins = Math.round((Date.now() - new Date(open.start_at)) / 6e4);
  sheet(`<h3>יציאה מהמשמרת</h3><div class="kpis"><div class="kpi"><b>${tm(open.start_at)}</b><span>כניסה</span></div><div class="kpi"><b>${tm(new Date().toISOString())}</b><span>יציאה</span></div><div class="kpi"><b>${hhmm(mins / 60)}</b><span>משך</span></div></div>
    <input type="text" id="bn" placeholder="הערה (לא חובה)">
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="bo">יציאה מהמשמרת</button></div>`, (s, close) => {
    $('#bo', s).onclick = async () => {
      $('#bo', s).disabled = true; $('#bo', s).textContent = 'מאתר מיקום…';
      const note = $('#bn', s).value.trim() || null;
      await clockOutNow({ ...open, note: null }, note); close(); after && after();
    };
  });
}

// ---------- כרטיס שעון בבית ----------
let tick;
// hint = {label, project_id}: הצוות כבר יצא לדרך ואני עוד לא במשמרת → הכרטיס שואל "להיכנס למשמרת?" ונכנס בלחיצה אחת לפרויקט של היום
// quiet (ui172): במסך שכבר יש בו פעולה ראשית (בית המנהל) "כניסה" משני, חוץ מכשהצוות כבר יצא (hint)
export async function clockCard(box, onChange, hint = null, { quiet = false } = {}) {
  if (!box) return;
  const draw0 = async () => {
    const open = await myOpenShift();
    if (!box.isConnected) return;   // המסך הוחלף בזמן הבדיקה
    clearInterval(tick);
    const el = document.createElement('div'); el.className = 'clock' + (open ? ' on' : ''); el.id = 'clockcard';
    // כניסה עם שעה עתידית (שעון הטלפון / בקשה מאושרת): "עוד לא התחילה", לא שעות שליליות
    const early = () => open && Date.now() < new Date(open.start_at);
    const elapsed = () => early() ? 'עוד לא התחילה' : hhmm((Date.now() - new Date(open.start_at)) / 36e5) + ' שעות';
    el.innerHTML = open
      ? `<span class="cl-dot"></span><span class="grow"><b>במשמרת מ-${tm(open.start_at)}</b><small id="cl-t">${elapsed()}</small></span><button class="btn sm ghost" id="cl-out">יציאה</button>`
      : `<span class="mic">${icon('clock', 20)}</span><span class="grow"><b>לא במשמרת</b>${location.hash.startsWith('#/hours') ? '' : '<small><a href="#/hours">השעות שלי</a></small>'}</span><button class="btn sm${quiet && !hint ? '' : ' primary'}" id="cl-in">כניסה</button>`;
    $('#clockcard')?.remove(); box.prepend(el);
    if (open && (Date.now() - new Date(open.start_at)) / 36e5 > 11) {
      el.insertAdjacentHTML('beforeend', `<div class="cl-warn">משמרת פתוחה ${elapsed()} — שכחת להחתים יציאה? <button class="linkbtn" id="cl-fix">יצאתי בשעה אחרת</button></div>`);
      $('#cl-fix', el).onclick = () => requestSheet(open, ymd(new Date(open.start_at)).slice(0, 7), draw);
    }
    if (!open && hint) { el.classList.add('hint', 'go'); el.querySelector('.grow').innerHTML = `<b>להיכנס למשמרת?</b><small>${esc(hint.label || 'הצוות יצא לדרך')}</small>`; const ci = $('#cl-in', el); if (ci) ci.textContent = 'כניסה ✓'; haptic('warn'); }
    else if (!open) suggestIn(el);
    if (open) { tick = setInterval(() => { const t = $('#cl-t'); if (t) t.textContent = elapsed(); else clearInterval(tick); }, 30000); $('#cl-out', el).onclick = () => clockOut(open, draw); }
    else { const ci = $('#cl-in', el); if (ci) ci.onclick = async () => { if (ci.disabled) return; ci.disabled = true; try { await clockIn(draw, { project_id: hint?.project_id || null }); } finally { if (ci.isConnected) ci.disabled = false; } }; }
  };
  // אחרי כניסה/יציאה/בקשה: המסך שמכיל את הכרטיס מתעדכן (למשל השעות שלי), אחרת רק הכרטיס
  const draw = () => onChange ? onChange() : draw0();
  draw0();
}


// הצעת כניסה: רק אם כבר יש הרשאת מיקום (לא מקפיצים בקשה), ורק כשהעובד באמת במשרד או באתר של היום
async function suggestIn(el) {
  try {
    if (!navigator.geolocation || !navigator.permissions) return;
    if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return;
    const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { maximumAge: 300000, timeout: 8000 }));
    const { data } = await sb.rpc('my_nearest_place', { la: pos.coords.latitude, ln: pos.coords.longitude }); const n = data?.[0];
    if (!n || n.dist > n.radius || !el.isConnected) return;
    el.classList.add('hint'); const b = el.querySelector('.grow b'); if (b) b.textContent = `${n.place === 'המשרד' ? 'במשרד' : 'נמצאים ב' + n.place} — להיכנס למשמרת?`;
  } catch { /* */ }
}

// ---------- בקשת עריכה של עובד (נכנסת לשעות רק אחרי אישור מנהל) ----------
const REASONS = ['שכחתי להחתים יציאה', 'שכחתי להחתים כניסה', 'לא הייתה קליטה', 'הטלפון כבה'];
function requestSheet(sh, month, done) {
  const d0 = sh ? new Date(sh.start_at) : null, day = sh ? ymd(d0) : (ymd(new Date()).slice(0, 7) === month ? ymd(new Date()) : `${month}-01`);
  const defReason = !sh ? 'שכחתי להחתים' : !sh.end_at ? REASONS[0] : '';
  sheet(`<h3>${sh ? 'עריכת משמרת' : 'הוספת משמרת ששכחתי להחתים'}</h3>
    <label class="field">תאריך<input type="date" id="rd" value="${day}" ${sh ? 'disabled' : ''}></label>
    <div class="row"><label class="field grow">כניסה<input type="time" id="rs" value="${sh ? tm(sh.start_at) : '07:00'}"></label><label class="field grow">יציאה<input type="time" id="re" value="${sh?.end_at ? tm(sh.end_at) : sh ? '' : '16:00'}"></label></div>
    <div class="chips" id="rq">${REASONS.map(r => `<button type="button" class="chip" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <label class="field">סיבה<textarea id="rr" rows="2" placeholder="למשל: שכחתי להחתים יציאה, יצאתי ב-16:30">${esc(defReason)}</textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="ro">שליחה לאישור</button></div>`, (s, close) => {
    $$('[data-r]', s).forEach(c => c.onclick = () => { $('#rr', s).value = c.dataset.r; $$('[data-r]', s).forEach(x => x.setAttribute('aria-pressed', x === c)); });
    if (sh && !sh.end_at) setTimeout(() => $('#re', s)?.focus(), 80);
    $('#ro', s).onclick = async () => {
      const d = $('#rd', s).value, reason = $('#rr', s).value.trim(), st = $('#rs', s).value, en = $('#re', s).value;
      if (!st || !en) return toast('חסרה שעת כניסה או יציאה');
      if (!reason) return toast('חובה לכתוב סיבה');
      const a = new Date(`${d}T${st}:00`); let b = new Date(`${d}T${en}:00`); if (b <= a) b = new Date(+b + 864e5);
      if (b > new Date(Date.now() + 5 * 6e4)) return toast('אי אפשר לדווח שעה עתידית');
      const ro = $('#ro', s); if (ro.disabled) return; lock(ro, true);
      const { error } = await sb.from('shift_requests').insert({ user_id: state.user.id, shift_id: sh?.id || null, req_start: a.toISOString(), req_end: b.toISOString(), req_break: 0, reason });
      if (error) { lock(ro, false); return toast(errText(error, 'הבקשה לא נשלחה — נסו שוב'), 4000); }
      close(); toast('נשלח לאישור המנהל'); done && done();
    };
  });
}
// אותה הערה בכמה ימים = שורה אחת עם רשימת התאריכים
function flagGroups(flags) {
  const m = new Map();
  for (const f of flags) { const x = /^(\d+\.\d+): (.*)$/.exec(f), k = x ? x[2] : f; if (!m.has(k)) m.set(k, []); if (x) m.get(k).push(x[1]); }
  return [...m];
}
const REQ_ST = { pending: ['ממתין לאישור', 'warn'], approved: ['אושר', 'ok'], rejected: ['נדחה', 'bad'] };
function reqLine(r, sh) {
  const [t, c] = REQ_ST[r.status];
  return `<div class="req ${c}"><div class="row"><span class="pill ${c}">${t}</span><small class="grow">${r.shift_id ? 'עריכה' : 'משמרת שלא הוחתמה'}: <bdi dir="ltr">${tm(r.req_start)}–${tm(r.req_end)}</bdi>${sh ? ` (במקום <bdi dir="ltr">${tm(sh.start_at)}–${sh.end_at ? tm(sh.end_at) : '…'}</bdi>)` : ''}</small></div>
    <div class="small">סיבה: ${esc(r.reason)}</div>${r.manager_reply ? `<div class="small mreply">תגובת המנהל: ${esc(r.manager_reply)}</div>` : ''}</div>`;
}
function bindDecide(root, reload) {
  $$('[data-dec]', root).forEach(b => b.onclick = async () => {
    const ok = b.dataset.ok === '1';
    const reply = ok ? '' : await reasonSheet('דחיית הבקשה', REJECT.shift);   // אישור = לחיצה אחת
    if (reply == null || b.disabled) return; const btns = [...b.parentElement.querySelectorAll('button')]; btns.forEach(x => lock(x, true));
    const { error } = await sb.rpc('decide_shift_request', { rid: b.dataset.dec, ok, reply: reply.trim() });
    if (error) { btns.forEach(x => lock(x, false)); return toast(errText(error), 4000); } act(ok ? 'appr:hours-ok' : 'appr:hours-no'); toast(ok ? 'אושר — השעות עודכנו' : 'נדחה — העובד קיבל הודעה'); reload();
  });
}
const decideBtns = r => `<div class="row-btns"><button class="btn ghost sm" data-dec="${r.id}" data-ok="0">דחייה</button><button class="btn primary sm" data-dec="${r.id}" data-ok="1">אישור</button></div>`;


// ---------- היעדרויות ----------
export const ABS = { vacation: 'חופשה', sick: 'מחלה', reserve: 'מילואים', unpaid: 'חופש ללא תשלום', other: 'אחר' };
function absenceSheet(month, done) {
  let kind = 'vacation';
  const d = ymd(new Date()).slice(0, 7) === month ? ymd(new Date()) : `${month}-01`;
  sheet(`<h3>דיווח היעדרות</h3>
    <div class="chips">${Object.entries(ABS).map(([k, t]) => `<button class="chip" data-k="${k}" aria-pressed="${k === kind}">${t}</button>`).join('')}</div>
    <div class="row"><label class="field grow">מתאריך<input type="date" id="af" value="${d}"></label><label class="field grow">עד תאריך<input type="date" id="at" value="${d}"></label></div>
    <label class="field">הערה<input type="text" id="an" placeholder="למשל: אישור מחלה יישלח מחר"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="ao">שליחה לאישור</button></div>`, (s, close) => {
    $$('[data-k]', s).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('[data-k]', s).forEach(x => x.setAttribute('aria-pressed', x === b)); });
    $('#ao', s).onclick = async () => {
      const f = $('#af', s).value, t = $('#at', s).value; if (!f || !t || t < f) return toast('בדקו את התאריכים');
      const ao = $('#ao', s); if (ao.disabled) return; lock(ao, true);
      const { error } = await sb.from('absences').insert({ user_id: state.user.id, kind, date_from: f, date_to: t, note: $('#an', s).value.trim() || null });
      if (error) { lock(ao, false); return toast(errText(error, 'הדיווח לא נשלח — נסו שוב'), 4000); } close(); toast('נשלח לאישור המנהל'); done && done();
    };
  });
}
function absLine(a) {
  const [t, c] = REQ_ST[a.status];
  return `<div class="req ${c}"><div class="row"><span class="pill ${c}">${t}</span><small class="grow"><b>${ABS[a.kind]}</b> · ${dm(a.date_from)}${a.date_to !== a.date_from ? '–' + dm(a.date_to) : ''}</small></div>${a.note ? `<div class="small">${esc(a.note)}</div>` : ''}${a.manager_reply ? `<div class="small mreply">תגובת המנהל: ${esc(a.manager_reply)}</div>` : ''}</div>`;
}
const absBtns = a => `<div class="row-btns"><button class="btn ghost sm" data-adec="${a.id}" data-ok="0">דחייה</button><button class="btn primary sm" data-adec="${a.id}" data-ok="1">אישור</button></div>`;
function bindAbsDecide(root, reload) {
  $$('[data-adec]', root).forEach(b => b.onclick = async () => {
    const ok = b.dataset.ok === '1';
    const reply = ok ? '' : await reasonSheet('דחיית ההיעדרות', REJECT.absence);
    if (reply == null || b.disabled) return; const btns = [...b.parentElement.querySelectorAll('button')]; btns.forEach(x => lock(x, true));
    const { error } = await sb.from('absences').update({ status: ok ? 'approved' : 'rejected', manager_id: state.user.id, manager_reply: reply || null, decided_at: new Date().toISOString() }).eq('id', b.dataset.adec);
    if (error) { btns.forEach(x => lock(x, false)); return toast(errText(error)); } act(ok ? 'appr:absence-ok' : 'appr:absence-no'); toast(ok ? 'אושר' : 'נדחה — העובד קיבל הודעה'); reload();
  });
}

// ---------- השעות שלי / של עובד ----------
export async function renderHours(el, userId, month) {
  const me = !userId || userId === state.user.id; userId ||= state.user.id;
  month ||= ymd(new Date()).slice(0, 7);
  el.innerHTML = `<header class="phead"><a class="back" href="${me ? '#/menu' : '#/attendance'}" aria-label="חזרה">${icon('back', 20)}</a><h1 class="grow" id="ht">${me ? 'השעות שלי' : ''}</h1></header>
    <div class="monthbar"><button id="mp" aria-label="חודש קודם">${icon('back', 18)}</button><b>${monthName(month)}</b><button id="mn" aria-label="חודש הבא">${icon('chev', 18)}</button></div>
    <div id="hb" class="stack lg"><div class="skel"></div></div>`;
  const base = me ? '#/hours' : `#/attendance/${userId}`;
  const isNow = month === ymd(new Date()).slice(0, 7);
  $('#mp').onclick = () => replaceHash(`${base}/${prevMonth(month)}`);
  $('#mn').onclick = () => replaceHash(`${base}/${nextMonth(month)}`);
  const Sp = settings();
  const from = new Date(monthStart(prevMonth(month)) + 'T00:00:00+03:00').toISOString(), to = new Date(monthStart(nextMonth(month)) + 'T00:00:00+02:00').toISOString(); // +02 = חצות חורף; בקיץ שעה עודפת שמסוננת לפי יום מקומי
  const [S, { data: shifts }, { data: am }, { data: who }, { data: edits }, { data: reqs }, { data: abs }, { data: rate }] = await Promise.all([Sp,
    sb.from('shifts').select('*').eq('user_id', userId).gte('start_at', from).lt('start_at', to).order('start_at'),
    sb.from('attendance_months').select('*').eq('user_id', userId).eq('month', monthStart(month)).maybeSingle(),
    sb.from('profiles').select('full_name').eq('id', userId).single(),
    sb.from('shift_edits').select('*').eq('user_id', userId).order('at', { ascending: false }).limit(30),
    sb.from('shift_requests').select('*').eq('user_id', userId).gte('req_start', from).lt('req_start', to).order('created_at', { ascending: false }),
    sb.from('absences').select('*').eq('user_id', userId).lt('date_from', monthStart(nextMonth(month))).gte('date_to', `${month}-01`).order('date_from'),
    can('finance') ? sb.from('employee_rates').select('*').eq('user_id', userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);   // הכל במקביל — סבב אחד לשרת
  if (!el.isConnected) return;   // עברו למסך אחר בזמן הטעינה (למשל 'השעות שלי' אחרי עובד אחר) — לא כותבים עליו
  const R0 = reqs || [], pendingNew = R0.filter(r => !r.shift_id), byShift = id => R0.filter(r => r.shift_id === id);
  if (!me) $('#ht').textContent = who?.full_name || '';
  const nowIso = new Date().toISOString(), R = computeMonth((shifts || []).map(x => x.end_at ? x : { ...x, end_at: nowIso, _open: true }), month, S);   // משמרת פתוחה נספרת עד עכשיו
  await geoFlags(R); if (!el.isConnected) return;
  const T = R.totals, M = isManager() && !me || (isManager() && me);
  const E = livePay(shifts, month, S, rate);
  const locked = am?.locked;
  const box = $('#hb'); if (!box) return;
  const any = R.days.length > 0;
  box.innerHTML = `${me && isNow ? '<div id="hclock"></div>' : ''}
    ${any ? `<div class="kpis"><div class="kpi"><b>${T.days}</b><span>ימי עבודה</span></div><div class="kpi"><b>${hhmm(T.net)}</b><span>סה״כ שעות</span></div><div class="kpi"><b>${hhmm(T.ot125 + T.ot150)}</b><span>שעות נוספות</span></div></div>
    ${T.net ? `<details class="fold"${me ? '' : ' open'}><summary><span class="sh">פירוט לפי תעריף</span></summary><div class="menu">${CATS.filter(([k]) => T[k] > 0 || ['reg', 'ot125', 'ot150'].includes(k)).map(([k, l]) => `<div class="lrow kv"><span class="grow"><small>${l}</small><b>${hhmm(T[k])} שעות</b></span></div>`).join('')}
      ${T.nights ? `<div class="lrow kv"><span class="grow"><small>משמרות לילה</small><b>${T.nights}</b></span></div>` : ''}</div></details>` : ''}` : ''}
    ${E ? `<section><h3 class="sh">שכר מצטבר</h3><div class="menu"><div class="lrow kv"><span class="grow"><small>${E.type === 'hourly' ? 'רגיל' : E.partial ? 'משכורת · עד היום' : 'משכורת'}</small><b>${nis(E.base)}</b></span></div>${E.ot ? `<div class="lrow kv"><span class="grow"><small>${E.type === 'global' ? 'גלובלי / נוספות' : 'נוספות ושבת/חג'}</small><b>${nis(E.ot)}</b></span></div>` : ''}${E.travel ? `<div class="lrow kv"><span class="grow"><small>נסיעות</small><b>${nis(E.travel)}</b></span></div>` : ''}<div class="lrow kv"><span class="grow"><small>סה״כ עד עכשיו · לפני ניכויים</small><b>${nis(E.total)}</b></span></div>${E.notes.map(n => `<div class="lrow kv"><span class="grow"><small class="fl">${esc(n)}</small></span></div>`).join('')}</div></section>` : ''}
    ${R.flags.length && !me ? `<section><h3 class="sh">לתשומת לב</h3><div class="alist">${flagGroups(R.flags).map(([f, ds]) => `<div class="arow warn"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b class="fl">${esc(f)}</b>${ds.length ? `<small>${esc(ds.join(' · '))}</small>` : ''}</span></div>`).join('')}</div></section>` : ''}
    ${any || pendingNew.length || !me ? `<section><h3 class="sh">לפי ימים</h3><div class="list">${R.days.map(d => `<div class="lrow dayline"><span class="datebox"><b>${+d.date.slice(8)}</b><small>יום ${HE_D1[new Date(d.date + 'T12:00').getDay()]}</small></span>
      <span class="grow"><b>${d.shifts.map(s => `${tm(s.start_at)}–${s._open ? 'עכשיו' : tm(s.end_at)}${s.start_lat == null && s.source === 'app' ? `<span class="muted nogeo" title="בלי מיקום" aria-label="בלי מיקום">${icon('pin', 14)}</span>` : ''}`).join(' · ')}</b>
      <small>${hhmm(d.netH)} שעות${d.ot125 + d.ot150 ? ` · נוספות ${hhmm(d.ot125 + d.ot150)}` : ''}${d.isNight ? ' · לילה' : ''}${d.holiday ? ' · ' + d.holiday : ''}${!me && d.shifts.some(x => x.late_sync_min) ? ` · <span class="pill warn">כניסה נשלחה באיחור ${Math.max(...d.shifts.map(x => x.late_sync_min || 0))} דק׳</span>` : ''}${!me ? d.shifts.filter(x => x.start_dist_m > (S.geofence_m || 500) || x.end_dist_m > (S.geofence_m || 500)).map(x => ` · <span class="pill warn" title="${esc(x.note || '')}">${x.start_dist_m > (S.geofence_m || 500) ? 'כניסה' : 'יציאה'} ${km(x.start_dist_m > (S.geofence_m || 500) ? x.start_dist_m : x.end_dist_m)} מ${esc(x.start_dist_m > (S.geofence_m || 500) ? x.start_place : x.end_place)}</span>${x.note ? ` <small>"${esc(x.note)}"</small>` : ''}`).join('') : ''}</small></span>
      ${me && !locked && !d.shifts.some(x => byShift(x.id).some(r => r.status === 'pending')) ? `<button class="chip" data-req="${d.shifts[0].id}">עריכה</button>` : !me && isManager() && !locked ? `<button class="chip" data-edit="${d.shifts[0].id}">תיקון</button>` : ''}</div>
      ${d.shifts.flatMap(x => byShift(x.id).filter(r => r.status === 'pending' || Date.now() - new Date(r.decided_at) < 30 * 864e5).map(r => reqLine(r, x) + (!me && isManager() && r.status === 'pending' ? decideBtns(r) : ''))).join('')}`).join('') || '<div class="empty-line">אין משמרות בחודש הזה</div>'}
      ${pendingNew.map(r => reqLine(r) + (!me && isManager() && r.status === 'pending' ? decideBtns(r) : '')).join('')}</div></section>` : '<section>'}
      ${me && !locked ? `<button class="btn ghost block" id="reqadd">${icon('plus', 18)} הוספת משמרת ששכחתי להחתים</button>` : ''}
      ${!me && isManager() && !locked ? `<button class="btn ghost block" id="addsh">${icon('plus', 18)} הוספת משמרת (מנהל)</button>` : ''}</section>
    ${(abs || []).length ? `<section><div class="sh-row"><h3 class="sh">היעדרויות</h3>${me && !locked ? `<button class="more" type="button" id="absadd">${icon('plus', 16)} דיווח היעדרות</button>` : ''}</div>
      ${abs.map(a => absLine(a) + (!me && isManager() && a.status === 'pending' ? absBtns(a) : '')).join('')}</section>` : me && !locked ? `<button class="btn ghost block" id="absadd">${icon('calendar', 18)} חופשה, מחלה או מילואים</button>` : ''}
    ${any || am ? `<section><h3 class="sh">אישור החודש</h3><div class="menu">
      <div class="lrow kv"><span class="grow"><small>העובד</small><b>${am?.worker_ok_at ? 'אישר ' + new Date(am.worker_ok_at).toLocaleDateString('he-IL') : 'עוד לא אישר'}</b></span>${me && !am?.worker_ok_at && !locked ? `<button class="btn primary sm" id="wok"${any ? '' : ' disabled'}>אישור השעות</button>` : ''}</div>
      <div class="lrow kv"><span class="grow"><small>המנהל</small><b>${locked ? 'אושר ונעל ' + new Date(am.manager_ok_at).toLocaleDateString('he-IL') : 'עוד לא אושר'}</b></span>${isManager() && !me && !locked ? '<button class="btn primary sm" id="mok">אישור ונעילה</button>' : ''}</div></div>
</section>` : ''}
    ${isManager() && (edits || []).length ? `<details class="fold"><summary><span class="sh">יומן תיקונים</span><span class="count">${edits.length}</span></summary><div class="list">${edits.map(e => `<div class="lrow kv"><span class="grow"><small>${new Date(e.at).toLocaleString('he-IL')}</small><b>${esc(e.reason || '')}</b></span></div>`).join('')}</div></details>` : ''}`;
  const reload = () => renderHours(el, me ? null : userId, month);
  if (me && isNow) clockCard($('#hclock'), reload);
  $('#wok')?.addEventListener('click', async e => { const w = e.currentTarget; if (w.disabled) return; lock(w, true); const { error } = await sb.rpc('worker_approve_month', { m: monthStart(month) }); if (error) { lock(w, false); return toast(errText(error)); } toast('אישרת את השעות'); reload(); });
  $('#mok')?.addEventListener('click', async e => {
    const mk = e.currentTarget; if (mk.disabled) return;
    const open = R.days.some(d => d.shifts.some(s => s._open)), pend = R0.some(r => r.status === 'pending');
    if (!(await confirmBox(`לאשר ולנעול את ${monthName(month)}?`, { body: [open && 'יש משמרת פתוחה.', pend && 'יש בקשה שלא טופלה.', 'אחרי הנעילה אי אפשר לשנות שעות בחודש הזה.'].filter(Boolean).join(' '), ok: 'אישור ונעילה' }))) return;
    lock(mk, true); const { error } = await sb.from('attendance_months').upsert({ user_id: userId, month: monthStart(month), manager_ok_at: new Date().toISOString(), manager_id: state.user.id, locked: true }); if (error) { lock(mk, false); return toast(errText(error)); } toast('החודש אושר ונעל'); reload();
  });
  $$('[data-req]').forEach(b => b.onclick = () => requestSheet((shifts || []).find(x => x.id === b.dataset.req), month, reload));
  $('#reqadd')?.addEventListener('click', () => requestSheet(null, month, reload));
  bindDecide(box, reload); bindAbsDecide(box, reload);
  $('#absadd')?.addEventListener('click', () => absenceSheet(month, reload));
  const edit = (sh) => {
    const d0 = sh ? new Date(sh.start_at) : new Date(), day = sh ? ymd(d0) : `${month}-01`;
    sheet(`<h3>${sh ? 'תיקון משמרת' : 'הוספת משמרת'}</h3>
      <label class="field">תאריך<input type="date" id="ed" value="${day}"></label>
      <div class="row"><label class="field grow">כניסה<input type="time" id="es" value="${sh ? tm(sh.start_at) : '07:00'}"></label><label class="field grow">יציאה<input type="time" id="ee" value="${sh?.end_at ? tm(sh.end_at) : '16:00'}"></label></div>
      <label class="field">סיבה (חובה — נשמר ביומן)<input type="text" id="er" placeholder="למשל: שכח להחתים יציאה, אושר מול ראש הצוות"></label>
      <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="eo">שמירת המשמרת</button></div>`, (s, close) => {
      $('#eo', s).onclick = async () => {
        if (!$('#er', s).value.trim()) return toast('חובה לכתוב סיבה');
        const eo = $('#eo', s); if (eo.disabled) return; lock(eo, true);
        const d = $('#ed', s).value, st = new Date(`${d}T${$('#es', s).value}:00`), en0 = new Date(`${d}T${$('#ee', s).value}:00`);
        const en = en0 <= st ? new Date(+en0 + 864e5) : en0;   // יציאה אחרי חצות = למחרת
        const { error } = await sb.rpc('manager_set_shift', { sid: sh?.id || null, uid: userId, s: st.toISOString(), e: en.toISOString(), brk: 0, reason: $('#er', s).value });
        if (error) { lock(eo, false); return toast(errText(error, 'לא נשמר — נסו שוב'), 4000); } close(); toast('נשמר'); reload();
      };
    });
  };
  $$('[data-edit]').forEach(b => b.onclick = () => edit((shifts || []).find(x => x.id === b.dataset.edit)));
  $('#addsh')?.addEventListener('click', () => edit(null));
}

// ---------- נוכחות צוות (מנהלים) ----------
export async function renderAttendance(el, month) {
  if (!isManager()) { el.innerHTML = '<div class="empty-line">למנהלים בלבד</div>'; return; }
  month ||= ymd(new Date()).slice(0, 7);
  el.innerHTML = `<header class="phead"><a class="back" href="#/menu" aria-label="חזרה">${icon('back', 20)}</a><h1 class="grow">נוכחות צוות</h1></header>
    <div class="monthbar"><button id="mp" aria-label="חודש קודם">${icon('back', 18)}</button><b>${monthName(month)}</b><button id="mn" aria-label="חודש הבא">${icon('chev', 18)}</button></div>
    <div id="ab" class="stack lg"><div class="skel"></div></div>`;
  $('#mp').onclick = () => replaceHash(`#/attendance/m/${prevMonth(month)}`);
  $('#mn').onclick = () => replaceHash(`#/attendance/m/${nextMonth(month)}`);
  const S = await settings();
  const from = new Date(monthStart(prevMonth(month)) + 'T00:00:00+03:00').toISOString(), to = new Date(monthStart(nextMonth(month)) + 'T00:00:00+02:00').toISOString(); // +02 = חצות חורף; בקיץ שעה עודפת שמסוננת לפי יום מקומי
  const [{ data: people }, { data: shifts }, { data: ams }, { data: pend }] = await Promise.all([
    (q => state.profile.role === 'admin' ? q : q.neq('role', 'admin'))(sb.from('profiles').select('id,full_name,role').eq('is_active', true).order('full_name')),
    sb.from('shifts').select('*').gte('start_at', from).lt('start_at', to).order('start_at'),
    sb.from('attendance_months').select('*').eq('month', monthStart(month)),
    sb.from('shift_requests').select('*').eq('status', 'pending').order('created_at'),
  ]);
  const [{ data: pabs }, { data: mabs }, { data: rates }] = await Promise.all([
    sb.from('absences').select('*').eq('status', 'pending').order('date_from'),
    sb.from('absences').select('*').eq('status', 'approved').lt('date_from', monthStart(nextMonth(month))).gte('date_to', `${month}-01`),
    sb.from('employee_rates').select('*'),
  ]);
  const nowIso = new Date().toISOString(), live = x => x.end_at ? x : { ...x, end_at: nowIso };   // משמרת פתוחה נספרת עד עכשיו — כמו במסך העובד
  const rows = (people || []).map(p => ({ p, R: computeMonth((shifts || []).filter(s => s.user_id === p.id).map(live), month, S), am: (ams || []).find(a => a.user_id === p.id) }))
    .sort((a, b) => b.R.totals.net - a.R.totals.net || a.p.full_name.localeCompare(b.p.full_name, 'he'));
  const fin = can('finance') && (rates || []).length, payOf = id => (rates || []).find(r => r.user_id === id) || null;
  rows.forEach(r => { r.E = fin ? livePay((shifts || []).filter(x => x.user_id === r.p.id), month, S, payOf(r.p.id)) : null; });
  const payTotal = rows.reduce((a, r) => a + (r.E?.total || 0), 0);
  const nowOn = (shifts || []).filter(s => s.status === 'open' && (people || []).some(p => p.id === s.user_id));
  const idle = rows.filter(r => !(r.R.totals.days || r.am || r.E?.total));
  const toLock = rows.filter(r => r.R.totals.days && !r.am?.locked && (state.profile?.role === 'admin' || r.p.id !== state.user.id));   // את החודש של מנהל התפעול נועלת ההנהלה
  const pendAll = (pend || []).length + (pabs || []).length;
  const box = $('#ab'); if (!box) return;
  const { data: pShifts } = (pend || []).some(r => r.shift_id) ? await sb.from('shifts').select('*').in('id', pend.filter(r => r.shift_id).map(r => r.shift_id)) : { data: [] };
  box.innerHTML = `
    ${pendAll ? `<section><div class="sh-row"><h3 class="sh">בקשות לאישור</h3>${pendAll > 1 ? `<button class="more" type="button" id="okall">${icon('check', 16)} אישור הכל (${pendAll})</button>` : `<span class="count">1</span>`}</div>
      <div class="list" id="reqs">${(pabs || []).map(a => `<div class="card stack reqcard" data-bk="a:${a.id}"><b>${esc(people.find(x => x.id === a.user_id)?.full_name || '')}</b>${absLine(a)}${absBtns(a)}</div>`).join('')}${(pend || []).map(r => `<div class="card stack reqcard" data-bk="r:${r.id}"><b>${esc(people.find(x => x.id === r.user_id)?.full_name || '')} · ${new Date(r.req_start).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</b>${reqLine(r, (pShifts || []).find(x => x.id === r.shift_id))}${decideBtns(r)}</div>`).join('')}</div></section>` : ''}
    ${month !== ymd(new Date()).slice(0, 7) ? '' : `<section><div class="sh-row"><h3 class="sh">במשמרת עכשיו</h3><span class="count">${nowOn.length}</span></div>
      ${nowOn.length ? `<div class="list">${nowOn.map(s => { const p = people.find(x => x.id === s.user_id); return `<a class="lrow" href="#/attendance/${s.user_id}"><span class="cl-dot"></span><span class="grow"><b>${esc(p?.full_name || '')}</b><small>מ-${tm(s.start_at)} · ${Date.now() < new Date(s.start_at) ? 'עוד לא התחילה' : hhmm((Date.now() - new Date(s.start_at)) / 36e5) + ' שעות'}${s.start_lat != null ? ` · <span class="maplink" data-ll="${s.start_lat},${s.start_lng}">מיקום כניסה</span>` : ' · בלי מיקום'}</small></span></a>`; }).join('')}</div>` : '<div class="empty-line">אף אחד לא במשמרת כרגע</div>'}</section>`}
    ${fin ? `<div class="kpis"><div class="kpi"><b>${nis(payTotal)}</b><span>${month === ymd(new Date()).slice(0, 7) ? 'שכר עד עכשיו' : 'שכר החודש'}</span></div><div class="kpi"><b>${hhmm(rows.reduce((a, r) => a + r.R.totals.net, 0))}</b><span>שעות</span></div><div class="kpi"><b>${hhmm(rows.reduce((a, r) => a + r.R.totals.ot125 + r.R.totals.ot150, 0))}</b><span>נוספות</span></div></div>` : ''}
    <section><div class="sh-row"><h3 class="sh">סיכום חודשי</h3>${can('finance') ? '<button class="more" type="button" id="exp">ייצוא לחשבת השכר</button>' : ''}</div>
      ${toLock.length && (month < ymd(new Date()).slice(0, 7) || (month === ymd(new Date()).slice(0, 7) && +ymd(new Date()).slice(8) >= 28)) ? `<button class="btn primary block" id="lockall">${icon('check', 18)} אישור ונעילה · ${toLock.length} עובדים</button>` : ''}
      <div class="list">${rows.filter(r => r.R.totals.days || r.am || r.E?.total).map(rowHtml).join('') || '<div class="empty-line">עוד אין שעות בחודש הזה</div>'}</div>
      ${idle.length ? `<details class="fold"><summary><span class="sh">בלי שעות החודש</span><span class="count">${idle.length}</span></summary><div class="list">${idle.map(rowHtml).join('')}</div></details>` : ''}</section>`;
  function rowHtml({ p, R, am, E }) { return `<a class="lrow" href="#/attendance/${p.id}/${month}"><span class="avatar sm">${esc(p.full_name.split(' ').map(w => w[0]).slice(0, 2).join(''))}</span><span class="grow"><b>${esc(p.full_name)}</b>
        <small>${R.totals.days} ימים · ${hhmm(R.totals.net)} שעות${R.totals.ot125 + R.totals.ot150 ? ` · נוספות ${hhmm(R.totals.ot125 + R.totals.ot150)}` : ''}${R.flags.length ? ` · ${R.flags.length} הערות` : ''}</small></span>
        ${E ? `<b class="amt">${nis(E.total)}</b>` : ''}${am?.locked ? '<span class="pill ok">נעול</span>' : am?.worker_ok_at ? '<span class="pill lime">העובד אישר</span>' : R.totals.days ? '<span class="pill">פתוח</span>' : ''}</a>`; }
  bindDecide(box, () => renderAttendance(el, month)); bindAbsDecide(box, () => renderAttendance(el, month));
  $$('.maplink', box).forEach(m => m.onclick = e => { e.preventDefault(); e.stopPropagation(); window.open(`https://www.google.com/maps?q=${m.dataset.ll}`, '_blank'); });
  const xb = $('#exp'); if (xb) xb.onclick = () => exportXlsx(month, rows, mabs || [], rates || [], S);
  const again = () => renderAttendance(el, month);
  // מסך רחב: בחירה מרובה של תיקוני שעות והיעדרויות ו"אישור N" — אותן פעולות כמו אישור בודד, ברצף
  if (pendAll > 1 && matchMedia('(min-width:1100px)').matches) import('../lib/bulk.js').then(B => {
    const r = B.bulk($('#reqs', box), { label: n => `אישור ${n}`, run: (ids, prog) => B.seq(ids, prog, k => { const [t, id] = k.split(':');
      return t === 'r' ? sb.rpc('decide_shift_request', { rid: id, ok: true, reply: '' }) : sb.from('absences').update({ status: 'approved', manager_id: state.user.id, decided_at: new Date().toISOString() }).eq('id', id); }), after: again });
    if (r) $('#okall')?.setAttribute('hidden', '');
  }).catch(() => {});
  $('#okall')?.addEventListener('click', async e => {
    const b = e.currentTarget; if (b.disabled) return;
    if (!(await confirmBox(`לאשר ${pendAll} בקשות?`, { ok: 'אישור הכל' }))) return; lock(b, true);
    const errs = [];
    for (const r of pend || []) { const { error } = await sb.rpc('decide_shift_request', { rid: r.id, ok: true, reply: '' }); if (error) errs.push(error); }
    for (const a of pabs || []) { const { error } = await sb.from('absences').update({ status: 'approved', manager_id: state.user.id, decided_at: new Date().toISOString() }).eq('id', a.id); if (error) errs.push(error); }
    toast(errs.length ? errText(errs[0]) : 'הכל אושר', errs.length ? 4000 : 2200); again();
  });
  $('#lockall')?.addEventListener('click', async e => {
    const b = e.currentTarget; if (b.disabled) return;
    const notOk = toLock.filter(r => !r.am?.worker_ok_at).length, openN = toLock.filter(r => nowOn.some(s => s.user_id === r.p.id)).length;
    if (!(await confirmBox(`לנעול את ${monthName(month)} ל-${toLock.length} עובדים?`, { body: [notOk && `${notOk} עוד לא אישרו בעצמם.`, openN && `${openN} במשמרת פתוחה.`, pendAll && 'יש בקשות שלא טופלו.'].filter(Boolean).join(' '), ok: 'אישור ונעילה' }))) return;
    lock(b, true); const t = new Date().toISOString();
    const { error } = await sb.from('attendance_months').upsert(toLock.map(r => ({ user_id: r.p.id, month: monthStart(month), manager_ok_at: t, manager_id: state.user.id, locked: true })));
    if (error) { lock(b, false); return toast(errText(error)); } toast('החודש נעול'); again();
  });
}

// ---------- ייצוא לשכר (Excel, במבנה של קונקטים + פירוק לפי החוק) ----------
async function loadXLSX() {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
  return window.XLSX;
}
async function exportXlsx(month, rows, abs, rates, S) {
  toast('מכין קובץ…');
  let X; try { X = await loadXLSX(); } catch { return toast('אין קליטה — נסו שוב כשיש חיבור'); }
  const payOf = id => rates.find(r => r.user_id === id) || null;
  const rateOf = id => { const r = payOf(id); return r?.pay_type === 'hourly' || (!r?.pay_type && r?.hourly_rate) ? Number(r.hourly_rate) : null; };
  const [y, m] = month.split('-').map(Number), nDays = new Date(y, m, 0).getDate();
  const H = v => v ? hhmm(v) : '';
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  const summary = [['שם העובד', 'סוג העסקה', 'ימי עבודה', 'סה״כ שעות עבודה', 'רגיל (100%)', 'נוספות 125%', 'נוספות 150%', 'שבת/חג', 'ימי חופשה', 'ימי מחלה', 'מילואים', 'חופש ללא תשלום', 'שכר שעתי', 'הערכת שכר (לפני ניכויים)', 'אישור עובד', 'אישור מנהל', 'הערות']];
  for (const { p, R, am } of rows) {
    const myAbs = abs.filter(a => a.user_id === p.id);
    if (!R.totals.days && !myAbs.length) continue;
    const rate = rateOf(p.id), byDate = Object.fromEntries(R.days.map(d => [d.date, d]));
    const sheetRows = [['סוג', 'תאריך', 'יום', 'כניסה', 'יציאה', 'הערות עובד', 'הערות מנהל', 'סה״כ שעות', '100%', '125%', '150%', 'שבת/חג', 'שכר שעתי', 'שכר יומי (הערכה)', 'הערות מערכת']];
    const absCount = { vacation: 0, sick: 0, reserve: 0, unpaid: 0, other: 0 };
    for (let i = nDays; i >= 1; i--) {
      const ds = `${month}-${String(i).padStart(2, '0')}`, dow = HE_DOW[new Date(ds + 'T12:00').getDay()], d = byDate[ds];
      const a = myAbs.find(x => x.date_from <= ds && x.date_to >= ds);
      if (d && d.netH) {
        const special = (d.rest150 || 0) + (d.rest175 || 0) + (d.rest200 || 0) + (d.hol150 || 0) + (d.hol175 || 0) + (d.hol200 || 0);
        const pay = rate ? (d.reg + d.ot125 * 1.25 + d.ot150 * 1.5 + (d.rest150 + d.hol150) * 1.5 + (d.rest175 + d.hol175) * 1.75 + (d.rest200 + d.hol200) * 2) * rate : '';
        sheetRows.push(['עבודה רגילה', ds, dow, d.shifts.map(s => tm(s.start_at)).join(' / '), d.shifts.map(s => tm(s.end_at)).join(' / '),
          d.shifts.map(s => s.source === 'app' ? s.note : '').filter(Boolean).join('; '), d.shifts.map(s => s.source === 'manager' ? s.note : '').filter(Boolean).join('; '),
          H(d.netH), H(d.reg), H(d.ot125), H(d.ot150), H(special), rate || '', pay ? Math.round(pay * 100) / 100 : '', d.flags.join('; ')]);
      } else if (a) {
        absCount[a.kind]++; sheetRows.push([ABS[a.kind], ds, dow, '', '', a.note || '', a.manager_reply || '', '', '', '', '', '', rate || '', '', '']);
      } else sheetRows.push(['אין רישומים עבור יום זה', ds, dow, '', '', '', '', '', '', '', '', '', '', '', '']);
    }
    const T = R.totals, special = T.rest150 + T.rest175 + T.rest200 + T.hol150 + T.hol175 + T.hol200;
    const E = estimatePay(T, payOf(p.id)), est = E ? Math.round(E.total * 100) / 100 : '';
    sheetRows.push([], ['סיכום החודש'], ['סה״כ שעות עבודה', H(T.net)], ['רגיל (100%)', H(T.reg)], ['שעות נוספות 125%', H(T.ot125)], ['שעות נוספות 150%', H(T.ot150)], ['שבת/חג', H(special)],
      ['ימי חופשה', absCount.vacation || ''], ['ימי מחלה', absCount.sick || ''], ['מילואים', absCount.reserve || ''], ['חופש ללא תשלום', absCount.unpaid || ''],
      ['סוג העסקה', PAY_TYPES[payOf(p.id)?.pay_type] || ''], ['שכר שעתי', rate || (E ? Math.round(E.hourly * 100) / 100 + ' (משכורת/182)' : '')], ...(E?.type !== 'hourly' && E ? [['משכורת בסיס', E.base], ['גלובלי / נוספות', Math.round(E.ot)]] : []), ['הערכת שכר (לפני ניכויים)', est], ...(E?.notes || []).map(n => ['שים לב', n]), [], ['החישוב: שעות נוספות יומיות ואז שבועיות (42), 2 ראשונות 125%, משם 150%. תקן יומי ' + S.day_norm + ' שעות, לילה ' + S.night_norm + '.']);
    const ws = X.utils.aoa_to_sheet(sheetRows); ws['!cols'] = [18, 11, 8, 10, 10, 24, 24, 10, 9, 9, 9, 9, 9, 13, 40].map(w => ({ wch: w })); ws['!views'] = [{ RTL: true }];
    X.utils.book_append_sheet(wb, ws, p.full_name.slice(0, 30));
    summary.push([p.full_name, PAY_TYPES[payOf(p.id)?.pay_type] || '', T.days, H(T.net), H(T.reg), H(T.ot125), H(T.ot150), H(special), absCount.vacation || '', absCount.sick || '', absCount.reserve || '', absCount.unpaid || '', rate || '', est,
      am?.worker_ok_at ? 'אישר' : 'לא אישר', am?.locked ? 'אושר ונעול' : 'לא אושר', [R.flags.length ? `${R.flags.length} הערות` : '', ...(E?.notes || [])].filter(Boolean).join(' · ')]);
  }
  const ws0 = X.utils.aoa_to_sheet(summary); ws0['!cols'] = [20, 10, 9, 13, 11, 11, 11, 9, 9, 9, 9, 12, 9, 18, 10, 12, 12].map(w => ({ wch: w })); ws0['!views'] = [{ RTL: true }];
  X.utils.book_append_sheet(wb, ws0, 'כלל העובדים'); wb.SheetNames.unshift(wb.SheetNames.pop());
  X.writeFile(wb, `דוח-שעות-${month}.xlsx`);
}

// כניסה רחוקה מהאתר (מעל 1 ק״מ מהמיקום הידוע של הפרויקט/האתר) — דגל למנהל, לא חסימה
async function geoFlags(R) {
  const ids = [...new Set(R.days.flatMap(d => d.shifts.map(s => s.project_id)).filter(Boolean))]; if (!ids.length) return;
  const { data } = await sb.from('projects').select('id,lat,lng,sites(lat,lng)').in('id', ids);
  const at = Object.fromEntries((data || []).map(p => [p.id, p.sites?.lat ? p.sites : p.lat ? p : null]));
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  for (const d of R.days) for (const s of d.shifts) {
    const t = at[s.project_id]; if (!t || s.start_lat == null) continue;
    const dist = km(s.start_lat, s.start_lng, t.lat, t.lng);
    if (dist > 1) { const f = `כניסה במרחק ${dist < 10 ? dist.toFixed(1) : Math.round(dist)} ק״מ מהאתר`; d.flags.push(f); R.flags.push(`${+d.date.slice(8)}.${+d.date.slice(5, 7)}: ${f}`); }
  }
}
