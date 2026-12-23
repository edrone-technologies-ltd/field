// משימות אישיות (מעקב): מנהל פותח לעובד משימה — לרוב מקושרת לליד/אתר — והעובד רואה אותה בראש מסך הבית,
// עם חיוג / וואטסאפ / מייל לאיש הקשר וסימון "בוצע". כל פעולה נחתמת ביומן הפעולות.
import { notFoundErr } from '../lib/core.js';
import { sb, state, isManager, isPartner, sheet, icon, $, $$, esc, toast, isoDay, dm, initials, ask, confirmBox, signedUrls, zoom, addFieldPhoto, enqueue, flush, cache, haptic, skeleton, backBtn, goBack, replaceHash } from '../lib/core.js';
import { ilToday, ilDay, ilAt, nextWeek, addDays, dueLabel } from '../lib/quick.js';
import { hideMoneyText as noMoney$ } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const SEL = 'id,auto_key,title,instructions,due,status,review,review_note,assignee_id,created_by,site_id,project_id,done_at,photos,snooze_until,sites(name,slug,contact_name,contact_phone),projects(name)';
const emailIn = t => (String(t || '').match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0];
const tel = p => String(p || '').replace(/\D/g, '').replace(/^972/, '0');
const wa = p => 'https://wa.me/972' + tel(p).replace(/^0/, '');
const dueTxt = d => { if (!d) return ''; const t = isoDay(); return d < t ? `<span class="err">באיחור · ${dm(d)}</span>` : d === t ? '<b>היום</b>' : 'עד ' + dm(d); };

export async function myTasks(box) {
  if (!box) return;
  const me = state.user.id;
  let mine = [], others = [], names = new Map();
  // מה שסימנתי "בוצע" ועוד בתור (בלי קליטה / באמצע שליחה) — לא חוזר כפתוח, גם כשהשרת עוד לא קיבל
  let doneQ = new Set(); try { const { outbox } = await import('../lib/store.js'); doneQ = new Set((await outbox.all()).filter(x => x.kind === 'update' && x.table === 'tasks' && ['done', 'dropped'].includes(x.patch?.status)).map(x => x.rowId)); } catch { /* */ }
  try {
    const [{ data: a }, { data: b }, { data: p }] = await Promise.all([
      sb.from('tasks').select(SEL).eq('assignee_id', me).eq('phase', 'מעקב').not('status', 'in', '(done,dropped)').order('due', { nullsFirst: false }),
      isManager() ? sb.from('tasks').select(SEL).eq('created_by', me).eq('phase', 'מעקב').neq('assignee_id', me).not('status', 'in', '(done,dropped)').order('due', { nullsFirst: false }) : Promise.resolve({ data: [] }),
      sb.from('profiles').select('id,full_name'),
    ]);
    if (!a) throw new Error('offline');
    mine = a || []; others = b || []; (p || []).forEach(x => names.set(x.id, x.full_name));
    await cache.set('my-tasks', { mine, others, names: [...names] }).catch(() => {});
    mine = mine.filter(t => !doneQ.has(t.id)); others = others.filter(t => !doneQ.has(t.id));
    const now = new Date().toISOString(); mine = mine.filter(t => !(t.snooze_until > now));   // נדחתה: חוזרת במועד
  } catch {   // בלי קליטה: המשימות מהפעם האחרונה (פחות מה שכבר סומן בתור)
    const c = await cache.get('my-tasks').catch(() => null); if (!c) return;
    mine = c.mine.filter(t => !doneQ.has(t.id) && !(t.snooze_until > new Date().toISOString())); others = c.others.filter(t => !doneQ.has(t.id)); names = new Map(c.names);
  }
  if (!mine.length && !others.length) {   // במסך המשימות המלא — סיום עם "הכל טופל" (בבית — פשוט נעלם)
    box.innerHTML = box.id === 'tk' ? `<div class="empty-card ok"><span class="ei">${icon('check', 26)}</span><span><b>אין משימות פתוחות</b><small>הכל טופל</small></span></div>` : ''; return; }
  const urls = await signedUrls('field', mine.flatMap(t => t.photos?.before || [])).catch(() => ({}));
  const row = (t, mineRow) => {
    const s = t.sites, ph = s?.contact_phone, em = emailIn(t.instructions);
    return `<div class="card stack" data-id="${t.id}">
      <div class="row"><span class="grow"><b>${esc(t.title)}</b><small>${[s?.name && !t.project_id ? esc(s.name) : '', dueTxt(t.due), !mineRow ? 'אצל ' + esc((names.get(t.assignee_id) || '').split(' ')[0]) : ''].filter(Boolean).join(' · ')}</small></span>
        ${t.review === 'pending' ? '<span class="pill warn">ממתין לאישור</span>' : mineRow ? `<button class="btn primary sm" data-done="${t.id}">${t.project_id && t.photos?.before?.length ? `${icon('photo', 16)} טיפלתי` : 'בוצע'}</button>` : ''}</div>
      ${t.review === 'returned' && t.review_note && t.status !== 'done' ? `<div class="small err">${icon('alert', 14)} הוחזר: ${esc(t.review_note)}</div>` : ''}
      ${t.instructions ? `<div class="small">${esc(noMoney$(t.instructions)).replace(/\n/g, '<br>')}</div>` : ''}
      ${mineRow && t.photos?.before?.length ? `<div class="fphs sm">${t.photos.before.map(ph => urls[ph] ? `<img class="fph" src="${esc(urls[ph])}" alt="">` : '').join('')}</div>` : ''}
      ${mineRow && (ph || em || s) ? `<div class="chips tacts">${s?.contact_name ? `<span class="small muted grow">${esc(s.contact_name)}</span>` : '<span class="grow"></span>'}
        ${ph ? `<a class="chip" href="tel:${tel(ph)}">חיוג</a><a class="chip" href="${wa(ph)}" target="_blank" rel="noopener">וואטסאפ</a>` : ''}
        ${em ? `<a class="chip" href="mailto:${esc(em)}">מייל</a>` : ''}${s ? `<a class="chip" href="#/site/${esc(s.slug)}">לליד</a>` : ''}</div>` : ''}
    </div>`;
  };
  // מקובץ לפי פרויקט: צ׳קליסט אחד לכל פרויקט, עם מעבר לצ׳קליסט המלא
  const groups = new Map(); mine.forEach(t => { const k = t.project_id || t.site_id || '-'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const head = t => t.project_id ? `<div class="row"><b class="grow">${esc(t.projects?.name || 'פרויקט')}</b><a class="more" href="#/p/${t.project_id}/t">לצ׳קליסט</a></div>` : t.sites ? `<div class="row"><b>${esc(t.sites.name)}</b></div>` : groups.size > 1 ? '<div class="row"><b>כללי</b></div>' : '';
  box.innerHTML = `${mine.length ? `<section><div class="sh-row"><h3 class="sh">המשימות שלי</h3><span class="count">${mine.length}</span>${box.id !== 'tk' ? '<a class="more" href="#/tasks">לכל המשימות</a>' : ''}</div><div class="stack">${[...groups.values()].map(g => `<div class="stack">${head(g[0])}${g.map(t => row(t, true)).join('')}</div>`).join('')}</div></section>` : ''}
    ${others.length ? `<details class="fold"><summary><span class="sh">משימות שפתחתי לצוות</span><span class="count">${others.length}</span></summary><div class="stack">${others.map(t => row(t, false)).join('')}</div></details>` : ''}`;
  $$('.fph', box).forEach(i => i.onclick = () => zoom(i.src, ''));
  $$('[data-done]', box).forEach(b => b.onclick = async () => {
    const t = mine.find(x => x.id === b.dataset.done);
    if (t?.project_id) return completeTask(t, () => myTasks(box), { need: !t.auto_key });   // משימת שטח: סימון עם תיעוד
    const note = await ask('מה סוכם?', { multiline: true, placeholder: 'למשל: נקבעה פגישה ל-12.10 בשעה 10:00 (לא חובה)', ok: 'סימון בוצע', optional: true });
    if (note == null || b.disabled) return;
    b.disabled = true;
    await enqueue({ kind: 'update', table: 'tasks', rowId: b.dataset.done, patch: { status: 'done', done_by: me, done_at: new Date().toISOString(), done_note: note.trim() || null } });   // דרך התור — עובד גם בלי קליטה
    b.closest('.card')?.classList.add('leaving'); haptic('success'); toast(navigator.onLine ? 'סומן כבוצע' : 'סומן — יישלח כשתהיה קליטה'); setTimeout(() => myTasks(box), 350);
  });
}

// פתיחת משימה לעובד (מנהלים). site = ליד/אתר לקישור (לא חובה)
const QUICK = ['לחזור על אזור', 'לדבר עם הלקוח', 'לתאם כניסה', 'להביא ציוד', 'לצלם'];   // 23/12: משימות מקצועיות בפרויקט. לחיצה ממלאת, וממשיכים לכתוב
export async function newTask({ site, title = '', notes = '', project = null, pname = '', onDone = null } = {}) {
  if (!isManager()) return;
  const { data: team } = await sb.from('profiles').select('id,full_name,role').eq('is_active', true).neq('role', 'partner').order('full_name');
  const tomorrow = (() => { const d = new Date(Date.now() + 864e5); return isoDay(d); })();
  let who = null; const noPush = sb.rpc('push_missing').then(r => new Set(r.data || []), () => new Set());   // 497: מי שאין לו התראות
  sheet(`<h3>משימה לצוות</h3>${pname ? `<div class="small muted">${esc(pname)}</div><div class="chips" id="ntq">${QUICK.map(q => `<button type="button" class="chip sm" data-q="${q}">${q}</button>`).join('')}</div>` : ''}${site ? `<div class="small muted">מקושרת ל: <b>${esc(site.name)}</b>${site.contact_name ? ' · ' + esc(site.contact_name) : ''}</div>` : ''}
    <label class="field">מה לעשות<input id="ntt" value="${esc(title)}" placeholder="${project ? 'למשל: לחזור על חזית דרומית, קומות 3 עד 5' : 'למשל: ליצור קשר ולתאם פגישת אפיון'}"></label>
    <div class="field">למי<div class="chips">${(team || []).map(u => `<button type="button" class="chip" data-u="${u.id}" aria-pressed="false"><span class="avatar xs">${esc(initials(u.full_name))}</span> ${esc(u.full_name)}</button>`).join('')}</div></div>
    <label class="field">עד מתי<input type="date" id="ntd" value="${tomorrow}"></label>
    <label class="field">פרטים<textarea id="ntn">${esc(notes)}</textarea></label>
    ${project ? `<label class="btn ghost block">${icon('photo', 18)} <span id="ntpn">תמונה של המקום (רשות)</span><input type="file" accept="image/*" multiple id="ntp" hidden></label>` : ''}
    <label class="tog"><span>התראה לטלפון<small class="muted" id="ntpw" hidden></small></span><span class="sw"><input type="checkbox" id="ntal" checked><i></i></span></label>
    <div class="row"><button class="btn ghost grow" data-close>ביטול</button><button class="btn primary grow" id="nts">פתיחת משימה</button></div>`, (s, close) => {
    const warn = async () => { const w = $('#ntpw', s), miss = (await noPush).has(who); if (!w?.isConnected) return; w.hidden = !miss; w.textContent = miss ? ' · אין לו התראות בטלפון, צריך להגיד לו' : ''; };
    $$('[data-u]', s).forEach(c => c.onclick = () => { who = c.dataset.u; $$('[data-u]', s).forEach(x => x.setAttribute('aria-pressed', x === c)); warn(); });
    $$('[data-q]', s).forEach(c => c.onclick = () => { const i = $('#ntt', s); i.value = c.dataset.q + ' '; i.focus(); });
    let shots = []; const pf = $('#ntp', s); if (pf) pf.onchange = () => { shots = [...pf.files]; $('#ntpn', s).textContent = shots.length ? (shots.length === 1 ? 'תמונה אחת תצורף' : `${shots.length} תמונות יצורפו`) : 'תמונה של המקום (רשות)'; };
    $('#nts', s).onclick = async () => {
      const t = $('#ntt', s).value.trim(); if (!t) return toast('מה המשימה?'); if (!who) return toast('למי המשימה?');
      if ($('#nts', s).disabled) return; $('#nts', s).disabled = true;
      const before = []; for (const f of shots) { try { before.push((await addFieldPhoto(f, { kind: 'fix', project_id: project, caption: t })).path); } catch (er) { $('#nts', s).disabled = false; return toast(errText(er, 'התמונה לא נשמרה — נסו שוב')); } }
      const { data: ins, error } = await sb.from('tasks').insert({ ...($('#ntal', s).checked ? {} : { tags: ['בלי התראה'] }), ...(before.length ? { photos: { before, after: [] } } : {}), title: t, instructions: $('#ntn', s).value.trim() || null, due: $('#ntd', s).value || null, assignee_id: who,
        site_id: site?.id || null, project_id: project, phase: 'מעקב', status: 'todo', created_by: state.user.id, is_extra: true }).select('id').single();
      if (error) { $('#nts', s).disabled = false; return toast(errText(error, 'המשימה לא נפתחה — נסו שוב')); }
      const al = $('#ntal', s).checked, self = who === state.user.id, hr = +new Date().toLocaleString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit' }), miss = (await noPush).has(who);   // אומרים מה באמת קרה
      close(); toast(!al || self ? 'המשימה נפתחה' : miss ? 'המשימה נפתחה · אין לו התראות, צריך להגיד לו' : hr >= 22 || hr < 6 ? 'המשימה נפתחה · ההתראה תצא ב-06:00' : 'המשימה נפתחה · יצאה התראה', 2800, 'success'); const h = $('#mytasks'); if (h) myTasks(h); if (onDone) onDone(ins.id);
    };
  });
}

// סימון "טופל" עם תיעוד: תמונת "אחרי" (חובה כשיש תמונת "לפני" מהממצא) + מה נעשה. משמש בבית, בצ׳קליסט הפרויקט וביום השטח.
// הכל נכנס לתור ונשלח כשיש קליטה (גם באתר בלי קליטה). meta.work_day_id = יום השטח שבו טופל (לא חובה)
export function completeTask(t, onDone, meta = {}) {
  const before = t.photos?.before || [], after = [...(t.photos?.after || [])], urls = {};
  sheet(`<h3>${esc(t.title)}</h3>
    ${before.length ? `<div class="small muted">לפני</div><div class="fphs" id="cb"></div>` : ''}
    <div class="small muted">אחרי</div><div class="fphs" id="ca"></div>
    <label class="field">מה נעשה<textarea id="cn" rows="${meta.need ? 3 : 2}" placeholder="${meta.need ? 'מה בוצע ומה סוכם' : 'לא חובה'}"></textarea></label>
    <div class="row"><button class="btn ghost grow" data-close>ביטול</button><button class="btn primary grow" id="cok">סימון כטופל</button></div>`, async (s, close) => {
    const img = ph => urls[ph] ? `<img class="fph" src="${esc(urls[ph])}" alt="">` : '';
    const draw = () => {
      if ($('#cb', s)) $('#cb', s).innerHTML = before.map(img).join('');
      $('#ca', s).innerHTML = after.map(img).join('') + `<label class="fph add" aria-label="צילום אחרי">${icon('photo', 18)}<input type="file" accept="image/*" capture="environment" multiple id="cf" hidden></label>`;
      $$('img.fph', s).forEach(i => i.onclick = () => zoom(i.src, ''));
      const need = before.length && !after.length, ok = $('#cok', s); if (ok) ok.innerHTML = need ? `${icon('photo', 18)} צילום אחרי` : 'טופל ✓';
      $('#cf', s).onchange = async e => {
        const fl = [...e.target.files]; if (!fl.length) return;
        for (const file of fl) {
          try { const ph = await addFieldPhoto(file, { kind: 'fix', project_id: t.project_id, caption: t.title, ...(meta.work_day_id ? { work_day_id: meta.work_day_id } : {}) });
            after.push(ph.path); urls[ph.path] = ph.url;
          } catch (er) { toast(errText(er, 'התמונה לא נשמרה — נסו שוב')); }
        }
        draw();
      };
    };
    Object.assign(urls, await signedUrls('field', [...before, ...after]).catch(() => ({}))); draw();
    $('#cok', s).onclick = async () => {
      if (before.length && !after.length) return $('#cf', s)?.click();   // הכפתור הראשי פותח את המצלמה — אחרי התמונה הוא הופך ל"טופל"
      if (meta.need && $('#cn', s).value.trim().length < 2) { toast('מה נעשה? משפט אחד מספיק', 2200); return $('#cn', s).focus(); }   // 23/12: משימה בפרויקט נסגרת עם תיאור
      if ($('#cok', s).disabled) return; $('#cok', s).disabled = true;
      const patch = { status: 'done', done_by: state.user.id, done_at: new Date().toISOString(), done_note: $('#cn', s).value.trim() || null, photos: { before, after } };
      await enqueue({ kind: 'update', table: 'tasks', rowId: t.id, patch });   // אחרי התמונות בתור — נשלח לפי הסדר
      const rev = !isManager() && t.project_id && before.length;   // פריט תיקון: עובר לאישור ראש הצוות / מנהל התפעול (db/112)
      Object.assign(t, patch, rev ? { status: 'in_progress', review: 'pending' } : {}); close(); haptic('success'); toast(rev ? (navigator.onLine ? 'נשלח לאישור' : 'נשלח לאישור — יישלח כשתהיה קליטה') : navigator.onLine ? 'סומן כטופל' : 'סומן כטופל — יישלח כשתהיה קליטה'); await flush(); onDone && onDone();
    };
  });
}

// =====================================================================================================
// rc176 · מודול המשימות: #/tasks (היום / הבא / לשיוך / שלחתי) ו-#/task/<id> (כרטיס + שרשור). טבלה אחת: tasks, phase 'מעקב'.
// הנראות בשרת (task_scope_ok, db/231). כאן רק שאילתות. שינויים דרך התור (enqueue): עובד בלי קליטה, והמסך מציג את הממתין.
// "היום" = באיחור + להיום + נדחו עד היום + דחוף, ובנוסף שורות my_today() (ליד / חשבוניות / אישורים) — קישור למקור, לא משימה.
// =====================================================================================================
const OPEN = '(todo,in_progress,blocked)';
const SEL2 = 'id,title,instructions,due,status,priority,domain,source,source_url,snooze_until,assignee_id,created_by,site_id,project_id,opp_id,client_id,tags,opened_at,created_at,done_at,done_by,done_note,auto_key,review,photos,sites(name,slug),projects(name),opportunities!tasks_opp_id_fkey(title),clients!tasks_client_id_fkey(name)';
const SRC = { agent: 'סוכן', system: 'מערכת', monday: 'מוקד', meeting: 'פגישה', decision: 'החלטה' };   // לא "מאנדי" בממשק
const DAYSRC = { lead_step: 'ליד', invoices: 'חשבוניות', approvals: 'אישור' };
const DOMS = [['', 'הכל'], ['ops', 'תפעול'], ['sales', 'מכירות'], ['mgmt', 'הנהלה'], ['dev', 'פיתוח'], ['finance', 'כספים']];
const PRI = [[1, 'דחוף'], [2, 'רגיל'], [3, 'מתי שאפשר']];
const I_ARCH = 'M3 5h18v4H3z M5 9v11h14V9 M10 13h4';
const fn = n => String(n || '').split(/\s+/)[0];
// טלפון / שעה / מזהה בתוך טקסט עברי — מבודד LTR (אחרי esc, הקלט כבר בטוח)
const ltrNums = h => h.replace(/\+?\d[\d\-:./]*\d/g, m => `<bdi dir="ltr">${m}</bdi>`);
const FORM_GO = /^#\/form\/(new\/|.*\?d=1$)/;   // 470: אישור או מילוי: "בוצע" = לפתוח את הטופס
const safeUrl = u => /^#\/[\w\-/.?=&%]*$/.test(u || '') ? u : /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : null;
const isWsMode = () => document.body.classList.contains('ws');
const nowIso = () => new Date().toISOString();
const snoozed = t => !!t.snooze_until && t.snooze_until > nowIso();
const ctxOf = t => t.projects?.name ? [t.projects.name, `#/p/${t.project_id}`] : t.opportunities?.title ? [t.opportunities.title, `#/opp/${t.opp_id}`]
  : t.sites?.name ? [t.sites.name, `#/site/${encodeURIComponent(t.sites.slug || '')}`] : t.clients?.name ? [t.clients.name, `#/client/${t.client_id}`] : null;
const isToday = (t, td) => !snoozed(t) && ((t.due && t.due <= td) || (t.snooze_until && ilDay(t.snooze_until) <= td) || t.priority === 1);
const effDay = t => { const z = snoozed(t) ? ilDay(t.snooze_until) : null; return [t.due, z].filter(Boolean).sort().pop() || null; };
const byToday = td => (a, b) => ((b.due && b.due < td) - (a.due && a.due < td)) || String(a.due || '9').localeCompare(String(b.due || '9')) || (a.priority - b.priority) || String(a.created_at).localeCompare(String(b.created_at));
const byNext = (a, b) => String(effDay(a) || '9').localeCompare(String(effDay(b) || '9')) || (a.priority - b.priority) || String(a.created_at).localeCompare(String(b.created_at));

// השינויים שבתור (בלי קליטה / באמצע שליחה) על המשימות — המסך מציג אותם כאילו נשלחו
async function pendingTasks() {
  try { const { outbox } = await import('../lib/store.js'); const all = await outbox.all();
    return { ins: all.filter(x => x.kind === 'insert' && x.table === 'tasks').map(x => ({ ...x.row, created_at: new Date(x.at).toISOString(), _local: true })),
      upd: all.filter(x => x.kind === 'update' && x.table === 'tasks') };
  } catch { return { ins: [], upd: [] }; }
}
const applyPending = (rows, P) => { const m = new Map(rows.map(r => [r.id, r]));
  P.ins.forEach(r => { if (!m.has(r.id)) m.set(r.id, r); });
  P.upd.forEach(u => { const r = m.get(u.rowId); if (r) Object.assign(r, u.patch, { _local: true }); });
  return [...m.values()].filter(r => !['done', 'dropped'].includes(r.status)); };

const D = { tab: 'today' };   // מצב המסך (נשמר בין חזרות)
async function loadAll() {
  const me = state.user.id, P = isPartner(), wide = isWsMode() && (P || isManager());
  const q = sb.from('tasks').select(SEL2).eq('phase', 'מעקב').filter('status', 'in', OPEN);
  try {
    const [a, b, c, d, e] = await Promise.all([
      wide ? q.limit(800) : sb.from('tasks').select(SEL2).eq('phase', 'מעקב').filter('status', 'in', OPEN).eq('assignee_id', me).limit(400),
      sb.from('tasks').select(SEL2).eq('phase', 'מעקב').filter('status', 'in', OPEN).eq('created_by', me).neq('assignee_id', me).limit(300),
      P ? sb.from('tasks').select(SEL2).eq('phase', 'מעקב').filter('status', 'in', OPEN).is('assignee_id', null).order('created_at', { ascending: false }).limit(300) : { data: [] },
      sb.rpc('my_today').then(r => r, () => ({ data: [] })),
      sb.from('profiles').select('id,full_name,is_active'),
    ]);
    if (a.error || !a.data) throw a.error || new Error('offline');
    const out = { all: a.data, sent: b.data || [], unassigned: c.data || [], today: d.data || [], people: e.data || [], at: Date.now(), wide };
    cache.set('tasks2', out).catch(() => {});
    return out;
  } catch { const c = await cache.get('tasks2').catch(() => null); return c ? { ...c, stale: true } : null; }
}

export async function renderTasks(el, tab) {
  const me = state.user.id, P = isPartner(), ws = isWsMode();
  if (tab && ['today', 'next', 'pool', 'sent'].includes(tab)) D.tab = tab;
  if (D.tab === 'pool' && !P) D.tab = 'today';
  el.innerHTML = `<header class="phead">${backBtn('#/')}<h1 class="grow">משימות</h1></header>
    ${ws ? '<div class="tkfil" id="tkf"></div><div class="tkcols" id="tkb"></div>' : '<div class="tabs tktabs" id="tkt" role="tablist"></div><div id="tkb" class="stack">' + skeleton('list', 5) + '</div>'}`;
  let data = await loadAll();
  if (!el.isConnected || !$('#tkb')) return;
  if (!data) { $('#tkb').innerHTML = `<div class="empty-card"><span class="ei">${icon('sync', 26)}</span><span><b>${navigator.onLine ? 'המשימות לא נטענו' : 'אין קליטה'}</b></span></div>`; return; }
  const names = new Map((data.people || []).map(p => [p.id, p.full_name]));
  let pend = await pendingTasks();
  const build = () => {
    const td = ilToday(), all = applyPending(data.all.map(r => ({ ...r })), pend);
    const mine = all.filter(t => t.assignee_id === me);
    const sent = applyPending(data.sent.map(r => ({ ...r })), { ins: pend.ins.filter(r => r.assignee_id && r.assignee_id !== me), upd: pend.upd }).filter(t => t.assignee_id !== me);
    const pool = applyPending(data.unassigned.map(r => ({ ...r })), { ins: [], upd: pend.upd }).filter(t => !t.assignee_id);
    return { td, all, mine, sent, pool };
  };
  // ---------- שורה ----------
  const meta = (t, { who } = {}) => {
    const td = ilToday(), late = t.due && t.due < td && !snoozed(t), c = ctxOf(t);
    return [late ? `<span class="err">באיחור · <bdi class="tnum">${dm(t.due)}</bdi></span>` : '',
      snoozed(t) ? `${icon('clock', 13)} ${esc(dueLabel(ilDay(t.snooze_until), td))}` : t.due && !late ? esc(dueLabel(t.due, td)) : '',
      t.priority === 1 ? '<span class="tkp">דחוף</span>' : '',
      who === 'assignee' && t.assignee_id ? esc(fn(names.get(t.assignee_id))) : '',
      who === 'creator' ? esc(SRC[t.source] || fn(names.get(t.created_by)) || '') : '',
      c ? esc(c[0]) : '', who === 'assignee' && t.opened_at ? `<span class="tkseen">${icon('check', 12)} נפתחה</span>` : '',
      t._local ? `<span class="tkq" aria-label="ממתין לשליחה">${icon('clock', 12)}</span>` : ''].filter(Boolean).join(' · ');
  };
  const row = (t, o = {}) => `<div class="tksw" data-id="${esc(t.id)}"><div class="tkbg" aria-hidden="true"><span class="tkbg-d">${icon('check', 20)}</span><span class="tkbg-z">${icon('clock', 20)}</span></div>
    <div class="lrow tkrow ${t.priority === 1 ? 'p1' : ''}"><button class="tkchk" data-done="${esc(t.id)}" aria-label="בוצע: ${esc(t.title)}"></button>
      <a class="grow tkmain" href="#/task/${esc(t.id)}"><b>${esc(noMoney$(t.title))}</b>${(m => m ? `<small>${m}</small>` : '')(meta(t, o))}</a>
      ${ws ? `<button class="tkz" data-z="${esc(t.id)}" aria-label="דחייה">${icon('clock', 17)}</button>` : ''}</div></div>`;
  const dayRow = r => { const u = safeUrl(r.url), late = r.due && r.due < ilToday();
    return `<a class="lrow tkday" ${u ? `href="${esc(u)}"${u.startsWith('https') ? ' target="_blank" rel="noopener"' : ''}` : ''}><span class="tksrc">${esc(DAYSRC[r.kind] || '')}</span>
      <span class="grow"><b>${esc(r.title || '')}</b>${r.sub || r.due ? `<small>${[r.sub ? esc(r.sub) : '', r.due ? (late ? `<span class="err">באיחור · <bdi class="tnum">${dm(r.due)}</bdi></span>` : esc(dueLabel(r.due))) : ''].filter(Boolean).join(' · ')}</small>` : ''}</span>
      ${r.n > 1 ? `<span class="count tnum">${r.n}</span>` : ''}<span class="chev">${icon('chev', 18)}</span></a>`; };
  const empty = (txt, ok) => `<div class="empty-card ${ok ? 'ok' : ''}"><span class="ei">${icon(ok ? 'check' : 'inbox', 24)}</span><span><b>${txt}</b></span></div>`;
  const list = (rows, o) => rows.length ? `<div class="list tklist">${rows.map(t => row(t, o)).join('')}</div>` : '';
  // רשימת עבודה של סוכן = נפתחה אוטומטית, בלי אחראי ובלי תאריך. מוצגת לפי נושא, מקופלת. עם תאריך או דחוף = החלטה של אדם
  const isAgentNote = t => t.source === 'agent' && !t.due && t.priority !== 1;
  const AREA = { dev: 'פיתוח ואבטחה', finance: 'כספים', sales: 'מכירות', ops: 'תפעול', mgmt: 'כללי' };
  const areaOf = t => /^(כסף|תזרים|מורנינג)|חשבוני|מורנינג|תזרים/.test(t.title || '') ? 'finance' : /rc\d|policy|zz|RLS|סוויט|QA|אבטחה|API|פונקציית|Make|גיבוי/.test(t.title || '') ? 'dev' : t.domain || 'mgmt';
  const poolHtml = rows => {
    const S = (a, b) => a.priority - b.priority || String(b.created_at).localeCompare(String(a.created_at));
    const H = rows.filter(t => !isAgentNote(t)).sort(S), A = rows.filter(isAgentNote).sort(S), G = {};
    A.forEach(t => (G[areaOf(t)] ||= []).push(t));
    return (list(H, { who: 'creator' }) || empty('אין משימות שמחכות לאחראי', true))
      + (A.length ? `<h3 class="sh">רשימות עבודה של הסוכנים</h3>` + Object.keys(AREA).filter(k => G[k]).map(k => `<details class="hm-f tk-q"><summary>${AREA[k]}<span class="count tnum">${G[k].length}</span></summary>${list(G[k], {})}</details>`).join('') : '');
  };
  // ---------- ציור ----------
  const F = { who: me, dom: '' };
  const draw = () => {
    if (!$('#tkb')) return;
    const B = build(), td = B.td;
    if (!ws) {
      const T = B.mine.filter(t => isToday(t, td)).sort(byToday(td)), N = B.mine.filter(t => !isToday(t, td)).sort(byNext);
      const nT = T.length + data.today.length;
      const tabs = [['today', 'היום', nT], ['next', 'הבא', 0], P && ['pool', 'בלי אחראי', B.pool.filter(t => !isAgentNote(t)).length], ['sent', 'שלחתי', 0]].filter(Boolean);
      $('#tkt').innerHTML = tabs.map(([k, l, n]) => `<button role="tab" data-t="${k}" aria-selected="${D.tab === k}">${l}${n ? ` <span class="tkn tnum">${n}</span>` : ''}</button>`).join('');
      $$('#tkt [data-t]').forEach(b => b.onclick = () => { if (D.tab === b.dataset.t) return; D.tab = b.dataset.t; haptic('tap'); replaceHash('#/tasks/' + D.tab, false); draw(); });
      const body = D.tab === 'today' ? (data.today.length ? `<div class="list tklist">${data.today.map(dayRow).join('')}</div>` : '') + list(T) || empty('אין משימות להיום', true)
        : D.tab === 'next' ? list(N) || empty('אין משימות קדימה')
        : D.tab === 'pool' ? poolHtml(B.pool)
        : list(B.sent.sort(byNext), { who: 'assignee' }) || empty('לא שלחת משימות פתוחות');
      $('#tkb').innerHTML = body;
    } else {
      const people = [...new Set(B.all.map(t => t.assignee_id).filter(Boolean))].filter(id => id !== me).sort((a, b) => String(names.get(a) || '').localeCompare(String(names.get(b) || ''), 'he'));
      const wide = data.wide;
      $('#tkf').innerHTML = `${wide ? `<select id="tkwho" aria-label="אחראי"><option value="${esc(me)}">אני</option><option value="*">כולם</option>${people.map(id => `<option value="${esc(id)}">${esc(names.get(id) || '')}</option>`).join('')}</select>` : ''}
        <div class="chips tkdom">${DOMS.filter(([k]) => k !== 'finance' || P).map(([k, l]) => `<button class="chip" data-dom="${k}" aria-pressed="${F.dom === k}">${l}</button>`).join('')}</div>`;
      const w = $('#tkwho'); if (w) { w.value = F.who; w.onchange = () => { F.who = w.value; draw(); }; }
      $$('[data-dom]').forEach(b => b.onclick = () => { F.dom = b.dataset.dom; draw(); });
      const dom = t => !F.dom || t.domain === F.dom;
      const base = B.all.filter(t => (F.who === '*' ? !!t.assignee_id : t.assignee_id === F.who) && dom(t));
      const T = base.filter(t => isToday(t, td)).sort(byToday(td)), N = base.filter(t => !isToday(t, td)).sort(byNext);
      const who = F.who === me ? {} : { who: 'assignee' };
      const third = P ? ['בלי אחראי', B.pool.filter(dom), null, ''] : ['שלחתי', B.sent.filter(dom).sort(byNext), { who: 'assignee' }, 'לא שלחת משימות פתוחות'];
      const col = (h, n, inner) => `<section class="tkcol"><div class="sh-row"><h3 class="sh">${h}</h3>${n ? `<span class="count tnum">${n}</span>` : ''}</div>${inner}</section>`;
      $('#tkb').innerHTML = col('היום', T.length + (F.who === me ? data.today.length : 0), (F.who === me && data.today.length ? `<div class="list tklist">${data.today.map(dayRow).join('')}</div>` : '') + list(T, who) || empty('אין משימות להיום', true))
        + col('הבא', N.length, list(N, who) || empty('אין משימות קדימה'))
        + (third[2] ? col(third[0], third[1].length, list(third[1], third[2]) || empty(third[3], true)) : col(third[0], third[1].filter(t => !isAgentNote(t)).length, poolHtml(third[1])));
    }
    bindRows();
  };
  const find = id => { const B = build(); return [...B.all, ...B.sent, ...B.pool].find(t => t.id === id); };
  const refresh = async () => { pend = await pendingTasks(); draw(); };
  const bindRows = () => {
    $$('#tkb [data-done]').forEach(b => b.onclick = e => { e.preventDefault(); const t = find(b.dataset.done); if (t) markDone(t, b.closest('.tksw'), refresh); });
    $$('#tkb [data-z]').forEach(b => b.onclick = () => { const t = find(b.dataset.z); if (t) snoozeSheet(t, refresh); });
    if (!ws) $$('#tkb .tksw').forEach(w => swipe(w, () => { const t = find(w.dataset.id); if (t) markDone(t, w, refresh); }, () => { const t = find(w.dataset.id); if (t) snoozeSheet(t, refresh); }));
  };
  draw();
  // משימה שנזרקה / סומנה ממסך אחר בזמן שהמסך פתוח
  const onTask = () => { if (!$('#tkb')) return removeEventListener('edrone:task', onTask); refresh(); };
  addEventListener('edrone:task', onTask);
  addEventListener('hashchange', () => removeEventListener('edrone:task', onTask), { once: true });
  if (data.stale && navigator.onLine) loadAll().then(d => { if (d && !d.stale && $('#tkb')) { data = d; draw(); } });
}

// החלקה: ימינה = בוצע, שמאלה = דחייה (מגע בלבד; במחשב — כפתורים)
function swipe(w, right, left) {
  const r = w.querySelector('.tkrow'); let x0 = 0, y0 = 0, dx = 0, lock = null;
  r.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; lock = null; r.style.transition = 'none'; }, { passive: true });
  r.addEventListener('touchmove', e => {
    const x = e.touches[0].clientX, y = e.touches[0].clientY;
    if (lock === null && (Math.abs(x - x0) > 10 || Math.abs(y - y0) > 10)) lock = Math.abs(x - x0) > Math.abs(y - y0) * 1.3 ? 'x' : 'y';
    if (lock !== 'x') return;
    dx = x - x0; r.style.transform = `translate3d(${dx}px,0,0)`; w.dataset.dir = dx > 0 ? 'r' : 'l'; w.classList.toggle('arm', Math.abs(dx) > 90);
  }, { passive: true });
  r.addEventListener('touchend', () => {
    r.style.transition = ''; const go = lock === 'x' && Math.abs(dx) > 90, d = dx;
    if (lock === 'x') { w.dataset.sw = '1'; setTimeout(() => delete w.dataset.sw, 350); }
    if (go && d > 0) { r.style.transform = 'translate3d(110%,0,0)'; haptic('success'); right(); }
    else { r.style.transform = ''; w.classList.remove('arm'); if (go) { haptic('tap'); left(); } }
  }, { passive: true });
  w.addEventListener('click', e => { if (w.dataset.sw) { e.preventDefault(); e.stopPropagation(); } }, true);
}

async function markDone(t, node, after) {
  if (FORM_GO.test(t.source_url || '')) { location.hash = t.source_url; return; }
  // תיקון בשטח: עם תמונת אחרי. משימה שאדם פתח בפרויקט: עם "מה נעשה", מכל מסך (23/12)
  if (t.project_id && (!t.auto_key || (t.photos?.before?.length && !t.photos?.after?.length))) return completeTask(t, () => { dispatchEvent(new CustomEvent('edrone:task', { detail: { id: t.id } })); after?.(); }, { need: !t.auto_key });
  if (node) node.classList.add('leaving');
  try { await enqueue({ kind: 'update', table: 'tasks', rowId: t.id, patch: { status: 'done', done_by: state.user.id, done_at: nowIso() } }); }
  catch { node?.classList.remove('leaving'); return; }
  haptic('success'); toast(navigator.onLine ? 'בוצע' : 'בוצע — יישלח כשתהיה קליטה');
  dispatchEvent(new CustomEvent('edrone:task', { detail: { id: t.id } }));
  setTimeout(() => after && after(), 260);
}

export function snoozeSheet(t, after) {
  const td = ilToday(), tm = addDays(td, 1), wk = nextWeek(td);
  sheet(`<h3>דחייה</h3><div class="list tkzl">
      <button class="lrow" data-zd="${tm}"><b class="grow">מחר בבוקר</b><small class="tnum">${esc(dueLabel(tm, td))} · 08:00</small></button>
      <button class="lrow" data-zd="${wk}"><b class="grow">שבוע הבא</b><small class="tnum">${esc(dueLabel(wk, td))}</small></button>
      <label class="lrow tkzdate"><b class="grow">תאריך</b><input type="date" id="tkzd" min="${tm}" aria-label="תאריך"></label></div>
    <button class="btn ghost block" data-close>ביטול</button>`, (s, close) => {
    const go = async d => {
      if (!d) return; close();
      try { await enqueue({ kind: 'update', table: 'tasks', rowId: t.id, patch: { snooze_until: ilAt(d) } }); } catch { return; }
      haptic('tap'); toast('נדחה ל' + dueLabel(d, td).replace(/^יום /, 'יום ')); dispatchEvent(new CustomEvent('edrone:task', { detail: { id: t.id } })); after && after();
    };
    $$('[data-zd]', s).forEach(b => b.onclick = () => go(b.dataset.zd));
    $('#tkzd', s).onchange = e => go(e.target.value);
  });
}

// ---------- כרטיס משימה: #/task/<id> ----------
export async function renderTask(el, id) {
  const me = state.user.id;
  el.innerHTML = `<header class="phead sticky">${backBtn('#/tasks')}<b class="ttl grow">משימה</b></header><div id="tkc">${skeleton('list', 3)}</div><div id="tkth" class="tkth"></div>`;
  if (!/^[0-9a-f-]{36}$/.test(id || '')) { $('#tkc').innerHTML = `<div class="empty-card"><span class="ei">${icon('alert', 24)}</span><span><b>המשימה לא נמצאה</b></span></div>`; return; }
  let t = null, people = [], err = null;
  try {
    const [{ data, error }, { data: p }] = await Promise.all([sb.from('tasks').select(SEL2).eq('id', id).maybeSingle(), sb.from('profiles').select('id,full_name,is_active')]);
    if (error) throw error; t = data; people = p || [];
    if (t) cache.set('task:' + id, { t, people }).catch(() => {});
  } catch (e) { err = e; const c = await cache.get('task:' + id).catch(() => null); if (c) ({ t, people } = c); }
  const P = await pendingTasks();
  if (!t) t = P.ins.find(r => r.id === id) || null;
  if (t) P.upd.filter(u => u.rowId === id).forEach(u => Object.assign(t, u.patch));
  if (!$('#tkc')) return;
  if (!t) { $('#tkc').innerHTML = navigator.onLine && notFoundErr(err) ? `<div class="empty-card"><span class="ei">${icon('alert', 24)}</span><span><b>המשימה לא נמצאה</b></span></div>` : `<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${navigator.onLine ? 'המשימה לא נטענה' : 'אין קליטה כרגע'}</b><button class="btn primary" data-retry>${icon('sync', 18)} לנסות שוב</button></div>`; return; }
  const names = new Map(people.map(x => [x.id, x.full_name]));
  // האחראי פתח את הכרטיס — השולח רואה "נפתחה"
  if (t.assignee_id === me && !t.opened_at && !t._local) { t.opened_at = nowIso(); enqueue({ kind: 'update', table: 'tasks', rowId: id, patch: { opened_at: t.opened_at } }).catch(() => {}); }
  const save = async (patch, msg) => {
    Object.assign(t, patch); draw();
    try { await enqueue({ kind: 'update', table: 'tasks', rowId: id, patch }); } catch { return; }
    if (msg) toast(navigator.onLine ? msg : msg + ' — יישלח כשתהיה קליטה');
    dispatchEvent(new CustomEvent('edrone:task', { detail: { id } }));
  };
  const draw = () => {
    const td = ilToday(), closed = ['done', 'dropped'].includes(t.status), late = !closed && t.due && t.due < td, c = ctxOf(t), su = safeUrl(t.source_url);
    $('#tkc').innerHTML = `<div class="stack tkcard">
      <button class="tkt" id="tkt" type="button"><h2>${esc(noMoney$(t.title))}</h2></button>
      ${closed ? `<div class="row"><span class="pill ${t.status === 'done' ? 'ok' : ''}">${t.status === 'done' ? 'בוצעה' : 'בארכיון'}${t.done_at ? ` · <bdi class="tnum">${dm(ilDay(t.done_at))}</bdi>` : ''}${t.done_by && names.get(t.done_by) ? ' · ' + esc(fn(names.get(t.done_by))) : ''}</span></div>${t.done_note ? `<div class="note"><b>מה נעשה:</b> ${esc(noMoney$(t.done_note))}</div>` : ''}` : ''}
      <div class="photos" id="tkph" hidden></div>
      <div class="list tkmeta">
        <button class="lrow" id="tkwho" type="button"><span class="tkk">אחראי</span><b class="grow">${t.assignee_id ? esc(names.get(t.assignee_id) || '') : '<span class="muted">ללא</span>'}</b><span class="chev">${icon('chev', 16)}</span></button>
        <button class="lrow" id="tkdue" type="button"><span class="tkk">מועד</span><b class="grow">${t.due ? (late ? `<span class="err">באיחור · <bdi class="tnum">${dm(t.due)}</bdi></span>` : esc(dueLabel(t.due, td))) : '<span class="muted">ללא</span>'}${snoozed(t) ? ` <small class="muted">${icon('clock', 12)} ${esc(dueLabel(ilDay(t.snooze_until), td))}</small>` : ''}</b><span class="chev">${icon('chev', 16)}</span></button>
        <div class="lrow tkprow"><span class="tkk">עדיפות</span><div class="tabs tkpri grow" role="radiogroup" aria-label="עדיפות">${PRI.map(([v, l]) => `<button type="button" role="radio" data-pr="${v}" aria-checked="${t.priority === v}" aria-selected="${t.priority === v}">${l}</button>`).join('')}</div></div>
        ${c ? `<a class="lrow" href="${esc(c[1])}"><span class="tkk">קשור ל</span><b class="grow">${esc(c[0])}</b><span class="chev">${icon('chev', 16)}</span></a>` : ''}
        ${su?.startsWith('#/form/') ? `<a class="lrow" href="${esc(su)}"><span class="tkk">טופס</span><b class="grow">${su.includes('/new/') ? 'למילוי' : 'כל הפרטים ומה הלאה'}</b><span class="chev">${icon('chev', 16)}</span></a>` : su ? `<a class="lrow" href="${esc(su)}"${su.startsWith('https') ? ' target="_blank" rel="noopener"' : ''}><span class="tkk">מקור</span><b class="grow">${esc(SRC[t.source] || 'פתיחה')}</b><span class="chev">${icon('chev', 16)}</span></a>` : ''}
        ${(f => f ? `<div class="lrow"><span class="tkk">מאת</span><span class="grow">${esc(f)}</span></div>` : '')(t.created_by ? (t.created_by !== t.assignee_id ? names.get(t.created_by) : '') : SRC[t.source])}
        ${t.tags?.length ? `<div class="lrow"><span class="tkk">תגיות</span><span class="grow chips">${t.tags.map(x => `<span class="pill">${esc(x)}</span>`).join('')}</span></div>` : ''}
      </div>
      ${t.instructions ? `<div class="tkins">${ltrNums(esc(noMoney$(t.instructions))).replace(/\n/g, '<br>')}</div>` : ''}
      <div class="row tkact">${closed ? `<button class="btn ghost grow" id="tkre" type="button">להחזיר לפתוחות</button>`
        : FORM_GO.test(su || '') ? `<a class="btn primary grow" href="${esc(su)}">${su.includes('/new/') ? 'למילוי הטופס' : 'להחלטה'}</a><button class="btn ghost" id="tkz" type="button">${icon('clock', 18)} דחייה</button>`
        : `<button class="btn primary grow" id="tkdone" type="button">${icon('check', 18)} בוצע</button><button class="btn ghost" id="tkz" type="button">${icon('clock', 18)} דחייה</button>`}
        ${t.status !== 'dropped' ? `<button class="btn ghost tkarch" id="tkarch" type="button" aria-label="ארכוב">${icon(I_ARCH, 18)}</button>` : ''}</div>
    </div>`;
    $('#tkt').onclick = async () => { const v = await ask('המשימה', { value: t.title, ok: 'שמירה' }); if (v && v !== t.title) save({ title: v }); };
    $('#tkwho').onclick = () => pickPerson(people, t.assignee_id, isPartner(), v => v !== undefined && v !== t.assignee_id && save({ assignee_id: v }, v ? 'הועבר ל' + fn(names.get(v)) : 'הוחזר לשיוך'));
    $('#tkdue').onclick = () => pickDue(t.due, v => v !== undefined && v !== t.due && save({ due: v, snooze_until: null }));
    $$('[data-pr]').forEach(b => b.onclick = () => { const v = +b.dataset.pr; if (v !== t.priority) { haptic('tap'); save({ priority: v }); } });
    const dn = $('#tkdone'); if (dn) dn.onclick = () => markDone(t, null, () => goBack('#/tasks'));
    const zz = $('#tkz'); if (zz) zz.onclick = () => snoozeSheet(t, () => goBack('#/tasks'));
    const re = $('#tkre'); if (re) re.onclick = () => save({ status: 'todo', done_at: null, done_by: null }, 'הוחזרה');
    const ar = $('#tkarch'); if (ar) ar.onclick = async () => { if (await confirmBox('לארכב את המשימה?', { ok: 'ארכוב' })) { await save({ status: 'dropped' }, 'הועבר לארכיון'); goBack('#/tasks'); } };
  };
  const shots = async () => { const P2 = [...(t.photos?.before || []).map(x => [x, 'לפני']), ...(t.photos?.after || []).map(x => [x, 'אחרי'])]; if (!P2.length) return;
    const u = await signedUrls('field', P2.map(x => x[0])).catch(() => ({})), b = $('#tkph'); if (!b) return; b.innerHTML = P2.filter(x => u[x[0]]).map(([x, l]) => `<button type="button" class="ph" data-z="${esc(u[x])}" aria-label="${l}"><img src="${esc(u[x])}" alt="${l}" loading="lazy"></button>`).join(''); b.hidden = !b.children.length; $$('[data-z]', b).forEach(z => z.onclick = () => zoom(z.dataset.z, '')); };
  draw(); shots();
  // השרשור: שיחה מסוג task (db/231 task_thread). הודעות סוכן / מערכת = source 'system' עם author_label
  if (t._local) return;
  try {
    const { data: cid, error } = await sb.rpc('task_thread', { p_task: id }); if (error || !cid) throw error || new Error('no thread');
    if (!$('#tkth')) return;
    const members = [t.created_by, t.assignee_id].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).map(x => ({ id: x, name: names.get(x) || '' }));
    (await import('./chat.js')).renderChat($('#tkth'), { conversation: { id: cid, kind: 'task', title: t.title, members }, keepTop: true });
    document.querySelector('.composer')?.classList.add('tkcomp');   // שליחה ניטרלית: הליים במסך הזה הוא "בוצע"
  } catch { const b = $('#tkth'); if (b) b.innerHTML = `<div class="empty-line">${navigator.onLine ? 'השרשור לא נטען' : 'אין קליטה'}</div>`; }
}

function pickPerson(people, cur, allowNone, done) {
  const act = people.filter(p => p.is_active !== false && p.full_name).sort((a, b) => a.id === state.user.id ? -1 : b.id === state.user.id ? 1 : a.full_name.localeCompare(b.full_name, 'he'));
  sheet(`<h3>אחראי</h3>${act.length > 8 ? '<input type="search" id="pq" placeholder="חיפוש" aria-label="חיפוש">' : ''}
    <div class="list">${act.map(p => `<button class="lrow" data-p="${esc(p.id)}" data-n="${esc(p.full_name)}" aria-pressed="${p.id === cur}"><span class="avatar sm">${esc(initials(p.full_name))}</span><b class="grow">${esc(p.full_name)}${p.id === state.user.id ? ' <span class="muted">(אני)</span>' : ''}</b>${p.id === cur ? icon('check', 18) : ''}</button>`).join('')}
    ${allowNone ? `<button class="lrow" data-p=""><span class="avatar sm">${icon('inbox', 16)}</span><b class="grow">ללא אחראי</b></button>` : ''}</div>`, (s, close) => {
    $$('[data-p]', s).forEach(b => b.onclick = () => { close(); done(b.dataset.p || null); });
    const q = $('#pq', s); if (q) q.oninput = () => { const v = q.value.trim(); $$('[data-n]', s).forEach(b => b.hidden = !!v && !b.dataset.n.includes(v)); };
  });
}
function pickDue(cur, done) {
  const td = ilToday(), opts = [[td, 'היום'], [addDays(td, 1), 'מחר'], [nextWeek(td), 'שבוע הבא']];
  sheet(`<h3>מועד</h3><div class="chips big">${opts.map(([d, l]) => `<button class="chip" data-d="${d}" aria-pressed="${cur === d}">${l}</button>`).join('')}${cur ? '<button class="chip" data-d="">ללא</button>' : ''}</div>
    <input type="date" id="dd" value="${esc(cur || '')}" aria-label="תאריך"><button class="btn ghost block" data-close>ביטול</button>`, (s, close) => {
    $$('[data-d]', s).forEach(b => b.onclick = () => { close(); done(b.dataset.d || null); });
    $('#dd', s).onchange = e => { close(); done(e.target.value || null); };
  });
}
