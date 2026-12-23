// תקלה אחת — אותו חלון מכל מקום (יום שטח, ציוד, יומן רחפן): מה דווח, תמונות, מי ומתי, ומשם ליום / לפרויקט / לכלי.
// מנהל: "טופל" עם מה נעשה (נכנס לתור — עובד גם בלי קליטה). חריג מבדיקה לפני עבודה שעוד לא הוחלט — חלון ההחלטה.
import { sb, state, isManager, can, enqueue, sheet, $, $$, esc, icon, toast, zoom, thumbUrls, dayLabel, isoDay, dm } from './core.js';

const KIND = { equipment: 'ציוד', site: 'אתר', safety: 'בטיחות', near_miss: 'כמעט תאונה', other: 'תקלה' };
const when = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'עכשיו'; };   // נוצרה עכשיו ועוד לא נשלחה — בלי "Invalid Date"
const first = n => (n || '').split(' ')[0];

// 23/12: סוג הציוד של תקלה, אותה חלוקה בפרויקט וב"תקלות פתוחות". שויכה לכלי = לפי הכלי. אחרת לפי מה שנכתב (תצוגה בלבד, לא נשמר)
export const CATS = ['בטיחות', 'רחפנים', 'סוללות ומטענים', 'מים ושטיפה', 'רכב ונגרר', 'ציוד אחר', 'אתר ולקוח', 'אחר'];
const EQ_CAT = { drone: 'רחפנים', pump: 'מים ושטיפה', filter: 'מים ושטיפה', heater: 'מים ושטיפה', vehicle: 'רכב ונגרר', trailer: 'רכב ונגרר' };
export function issCat(i, eq = null) {
  if (i.kind === 'safety' || i.kind === 'near_miss') return 'בטיחות';
  if (eq?.kind) return EQ_CAT[eq.kind] || 'ציוד אחר';
  if (i.kind === 'site') return 'אתר ולקוח';
  const t = String(i.body || '');
  if (i.kind !== 'equipment' && !i.equipment_id) return 'אחר';
  if (/^רחפן:/.test(t)) return 'רחפנים';
  if (/סולל|מטען|טעינ|מצבר|cell/i.test(t)) return 'סוללות ומטענים';
  if (/רחפן|hdop|gps|yaw|לידאר|אנטנה|פרופלור/i.test(t)) return 'רחפנים';
  if (/מים|צינור|משאב|פילטר|סינון|מיכל|מניפולט|דיזה|נחיר/.test(t)) return 'מים ושטיפה';
  if (/עגלה|נגרר|רכב/.test(t)) return 'רכב ונגרר';
  return 'ציוד אחר';
}
// לקבוצות לפי CATS, בלי קבוצות ריקות: [[שם, שורות], …]
export const byCat = (L, cat) => CATS.map(c => [c, L.filter(x => cat(x) === c)]).filter(g => g[1].length);
// 484: תקלה שהוחלט עליה: מה ומתי. תאריך שעבר = חוזרת לרשימה
export const planned = i => i.status === 'open' && !!i.plan_due && i.plan_due > isoDay();
export const planTxt = i => i.status === 'open' && i.plan_due ? `${i.plan === 'order' ? 'מחכה לחלק' : 'לתקן'} עד ${dm(i.plan_due)}` : '';
// 484: שני טפסי הדיווח (יום השטח והכללי): איזה כלי, ו"כבר טופל בשטח". בלי קליטה / הרשאה: אין בורר, מדווחים כמו קודם
export const EQ_FIELDS = `<label class="field" id="ieqw" hidden>איזה כלי?<select id="ieq"><option value="">לא יודע / אחר</option></select></label>
    <label class="tog"><span>כבר טופל בשטח</span><span class="sw"><input type="checkbox" id="idn"><i></i></span></label>`;
export async function eqPick(s, on, drone = null) {
  const w = $('#ieqw', s), sel = $('#ieq', s); if (!w) return; if (!on) { w.hidden = true; return; }
  if (!sel.dataset.ok) { sel.dataset.ok = '1'; const { data } = await sb.from('equipment').select('id,name').order('name').then(r => r, () => ({}));
    sel.insertAdjacentHTML('beforeend', (data || []).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')); }
  if (drone && !sel.value) sel.value = drone; w.hidden = sel.options.length < 2 || !on; }
export const fixedPatch = () => ({ status: 'closed', resolution: 'טופל בשטח', closed_by: state.user.id, closed_at: new Date().toISOString() });   // תיעוד, לא משימה
const inDays = n => isoDay(new Date(Date.now() + n * 864e5));
// i: שורת תקלה (או מזהה). here: 'day:<id>' / 'eq:<id>' — לא מקשרים למסך שכבר נמצאים בו. after: אחרי סגירה / החלטה
export async function openIssue(i, { here = '', after } = {}) {
  if (typeof i === 'string') { const { data } = await sb.from('issues').select('*').eq('id', i).maybeSingle(); if (!data) return toast('התקלה לא נמצאה'); i = data; }
  const M = isManager();
  if (M && i.prestart && !i.decision && i.status !== 'closed') {   // הצוות באתר ומחכה — ההחלטה היא הפעולה
    const P = await import('../modules/prestart.js');
    return P.decideSheet(i, { after: r => P.afterDecide(r, after) });
  }
  const doneBy = i.fixed_by || i.closed_by, doneAt = i.fixed_at || i.closed_at, nm = u => u ? sb.from('profiles').select('full_name').eq('id', u).maybeSingle().then(r => r.data?.full_name || '', () => '') : '';
  const [who, by, wd, eq] = await Promise.all([
    nm(i.opened_by), nm(doneBy),
    i.work_day_id ? sb.from('work_days').select('id,day,projects(name)').eq('id', i.work_day_id).maybeSingle().then(r => r.data, () => null) : null,
    i.equipment_id ? sb.from('equipment').select('id,name,kind').eq('id', i.equipment_id).maybeSingle().then(r => r.data, () => null) : null,
  ]);
  const open = i.status === 'open' || i.status === 'deferred', mineFixed = i.status === 'fixed' && i.opened_by === state.user.id;
  const PILL = { open: ['פתוחה', i.severity === 'critical' || i.grounds ? 'bad' : 'warn'], deferred: ['עם מגבלה', 'warn'], fixed: ['טופלה · ממתינה למדווח', 'ok'], closed: ['טופלה', 'ok'] }[i.status] || ['טופלה', 'ok'];
  const canDefer = open && i.status === 'open' && i.equipment_id && !i.prestart && navigator.onLine;
  const canPlan = open && M && i.status === 'open' && navigator.onLine;
  const links = [
    wd && here !== 'day:' + wd.id && `<a class="lrow" href="#/day/${wd.id}" data-close><span class="mic">${icon('calendar', 18)}</span><span class="grow"><b>יום שטח · ${esc(dayLabel(wd.day))}</b>${wd.projects?.name ? `<small>${esc(wd.projects.name)}</small>` : ''}</span><span class="chev">${icon('chev', 16)}</span></a>`,
    i.project_id && M && here !== 'proj:' + i.project_id && `<a class="lrow" href="#/p/${i.project_id}/i" data-close><span class="mic">${icon('folder', 18)}</span><span class="grow"><b>בפרויקט</b><small>כל התקלות הפתוחות</small></span><span class="chev">${icon('chev', 16)}</span></a>`,
    eq && can('equipment') && here !== 'eq:' + eq.id && `<a class="lrow" href="#/equipment/${eq.id}" data-close><span class="mic">${icon('drone', 18)}</span><span class="grow"><b>${esc(eq.name)}</b></span><span class="chev">${icon('chev', 16)}</span></a>`,
  ].filter(Boolean);
  sheet(`<div class="stack tight"><div class="row"><h3 class="sh grow">${esc(String(i.body || KIND[i.kind] || 'תקלה'))}</h3><span class="pill ${PILL[1]}">${PILL[0]}</span></div>
      <small class="muted">${esc([issCat(i, eq), i.severity === 'critical' ? 'קריטית' : ''].filter(Boolean).join(' · '))}</small></div>
    <div class="is-hist"><div><small>דווחה</small><b>${esc(who || 'לא ידוע מי')}</b><bdi dir="ltr" class="num">${esc(when(i.created_at))}</bdi></div>${!open && (by || doneAt) ? `<div><small>טופלה</small><b>${esc(by || 'לא ידוע מי')}</b>${doneAt ? `<bdi dir="ltr" class="num">${esc(when(doneAt))}</bdi>` : ''}</div>` : ''}</div>
    <div class="photos" id="isph" hidden></div>
    ${i.limit_text ? `<div class="note"><b>מגבלה:</b> ${esc(i.limit_text)}</div>` : ''}
    ${!open && (i.resolution || i.decision) ? `<div class="note"><b>טיפול:</b> ${esc(i.resolution || (i.decision === 'cleared' ? 'כשיר לעבוד' : ''))}</div>` : ''}
    ${planTxt(i) ? `<div class="note"><b>${esc(planTxt(i))}</b>${i.plan_note ? ' · ' + esc(i.plan_note) : ''}</div>` : ''}
    ${links.length ? `<div class="list">${links.join('')}</div>` : ''}
    ${canPlan && i.kind === 'equipment' && !i.equipment_id ? `<label class="field">על איזה כלי?<select id="iseq"><option value="">לא שויך לכלי</option></select></label>` : ''}
    ${open && M ? `<label class="field">איך טופל · או המגבלה<textarea id="isr" rows="2" placeholder="לא חובה לטופל · חובה למגבלה"></textarea></label><div class="row-btns">${canDefer ? '<button class="btn ghost" id="isdf">נדחה עם מגבלה</button>' : '<button class="btn ghost" data-close>סגירה</button>'}<button class="btn primary" id="isok">טופל</button></div>${canPlan ? `<div class="is-plan"><b class="sh">עוד לא טופל? מתי יטופל</b><div class="chips" id="ispl"><button type="button" class="chip" data-n="3">תוך 3 ימים</button><button type="button" class="chip" data-n="7">תוך שבוע</button><button type="button" class="chip" data-n="30">תוך חודש</button><button type="button" class="chip" id="isdt">תאריך</button></div><input type="date" id="isdd" min="${isoDay()}" max="${inDays(180)}" hidden aria-label="לתקן עד"><div class="row-btns"><button type="button" class="btn ghost" id="isna">לא רלוונטי</button>${can('purchase') ? `<button type="button" class="btn ghost" id="isor">${icon('cart', 18)} להזמין חלק</button>` : ''}</div></div>` : ''}`
      : mineFixed ? `<div class="row-btns"><button class="btn ghost" data-close>סגירה</button><button class="btn primary" id="iscf">מאשר שטופל</button></div>`
      : `<button class="btn ghost block" data-close>סגירה</button>`}`, async (s, close) => {
    // "מאשר" מהמדווח (db/341): טופלה → נסגרה. בתור, עובד גם בלי קליטה
    const cf = $('#iscf', s); if (cf) cf.onclick = async () => { if (cf.disabled) return; cf.disabled = true;
      await enqueue({ kind: 'rpc', fn: 'issue_confirm', args: { p_issue: i.id }, qk: 'issue_confirm:' + i.id }); i.status = 'closed'; close(); toast('תודה · התקלה נסגרה', 1800, 'success'); after?.(i); };
    // נדחה עם מגבלה (מנהל, db/341): תקלה "לא כשיר" = הכלי חוזר לשירות עם המגבלה, בשם
    const df = $('#isdf', s); if (df) df.onclick = async () => { const n = $('#isr', s).value.trim(); if (n.length < 2) { toast('מה המגבלה?', 2000); return $('#isr', s).focus(); }
      if (df.disabled) return; df.disabled = true;
      const { data, error } = await sb.rpc('issue_defer', { p_issue: i.id, p_limit: n });
      if (error) { df.disabled = false; return toast(error.message || 'לא נשמר', 4000); }
      i.status = 'deferred'; i.limit_text = n; close(); toast(data?.released ? 'נדחה · הכלי חזר לשירות עם המגבלה' : 'נדחה עם מגבלה', 2400, 'success'); after?.(i); };
    // 484: החלטה בלי לסגור. התקלה יורדת מהרשימה וחוזרת לבד בתאריך
    const plan = async (what, due, note = null) => { const { error } = await sb.rpc('issue_plan', { p_issue: i.id, p_plan: what, p_due: due, p_note: note });
      if (error) { toast(error.message || 'לא נשמר', 3500, 'error'); return false; } Object.assign(i, { plan: what, plan_due: due, plan_note: note || i.plan_note }); return true; };
    const fixBy = async due => { if (!due) return; if (await plan('fix', due, $('#isr', s)?.value.trim() || null)) { close(); toast(`לתקן עד ${dm(due)} · תחזור אליך בתאריך`, 2400, 'success'); after?.(i); } };
    $$('#ispl [data-n]', s).forEach(b => b.onclick = () => fixBy(inDays(+b.dataset.n)));
    const dt = $('#isdt', s), dd = $('#isdd', s); if (dt) { dt.onclick = () => { dd.hidden = false; dd.focus(); try { dd.showPicker(); } catch { /* */ } }; dd.onchange = () => fixBy(dd.value); }
    const na = $('#isna', s); if (na) na.onclick = () => { const t = $('#isr', s); t.value = 'לא רלוונטי' + (t.value.trim() ? ': ' + t.value.trim() : ''); $('#isok', s).click(); };
    const or = $('#isor', s); if (or) or.onclick = async () => { const M2 = await import('../modules/purchase.js'); close();
      M2.newRequest(null, [], { issue: i, sent: async () => { if (await plan('order', inDays(14))) toast('הבקשה נשלחה · התקלה תחזור כשהחלק יתקבל', 2800, 'success'); after?.(i); } }); };
    const es = $('#iseq', s); if (es) { const { data: E } = await sb.from('equipment').select('id,name').order('name').then(r => r, () => ({}));
      if (es.isConnected) { es.insertAdjacentHTML('beforeend', (E || []).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join(''));
        es.onchange = async () => { if (!es.value) return; const { data, error } = await sb.from('issues').update({ equipment_id: es.value }).eq('id', i.id).select('id'); if (error || !data?.length) return toast('לא שויך', 2400, 'error'); i.equipment_id = es.value; toast('שויך לכלי', 1400, 'success'); }; } }
    const ok = $('#isok', s);
    if (ok) ok.onclick = async () => { if (ok.disabled) return; ok.disabled = true;
      const patch = { status: 'closed', resolution: $('#isr', s).value.trim() || 'טופל', closed_by: state.user.id, closed_at: new Date().toISOString() };
      Object.assign(i, patch); await enqueue({ kind: 'update', table: 'issues', rowId: i.id, patch });
      // תקלת ציוד של מישהו אחר: השרת הופך ל"טופלה" עד "מאשר" מהמדווח (db/341)
      const theirs = i.equipment_id && !i.prestart && i.opened_by && i.opened_by !== state.user.id; if (theirs) i.status = 'fixed';
      close(); toast(theirs ? 'סומן טופל · המדווח מאשר' : 'התקלה נסגרה', 1800, 'success'); after?.(i); };
    // תמונות התקלה (אם צולמו) — נטענות אחרי שהחלון כבר פתוח
    const { data: ph } = await sb.from('photos').select('storage_path').eq('issue_id', i.id).limit(8).then(r => r, () => ({ data: [] }));
    if (!(ph || []).length) return;
    const u = await thumbUrls('field', ph.map(p => p.storage_path)).catch(() => ({})), box = $('#isph', s);
    if (!box?.isConnected) return;
    box.innerHTML = ph.filter(p => u[p.storage_path]).map(p => `<button type="button" class="ph" data-z="${esc(u[p.storage_path].f)}"><img src="${esc(u[p.storage_path].t)}" alt="" loading="lazy"></button>`).join('');
    box.hidden = !box.children.length;
    box.querySelectorAll('[data-z]').forEach(z => z.onclick = () => zoom(z.dataset.z, ''));
  });
}
