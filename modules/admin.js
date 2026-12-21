// ניהול מערכת: צוות, תפקידים, ומי רואה איזה מודול. admin בלבד (נאכף גם בשרת).
import { sb, state, $, $$, esc, toast, ROLE_HE, FIELD_HE, initials, sheet, icon, leadMark, confirmBox, replaceHash, timeAgo } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const ROLES = ['admin', 'ops_manager', 'surveyor', 'crew_lead', 'crew', 'partner', 'sales'];
export async function renderAdmin(el) {
  el.innerHTML = `<header class="phead"><a class="back" href="#/menu" aria-label="חזרה">${icon('back', 20)}</a><h1 class="grow">הרשאות</h1></header><div id="ad"><div class="skel"></div></div>`;
  const [{ data: people }, { data: mods }, { data: rm }, { data: sites }, { data: sm }, { data: logs }] = await Promise.all([
    sb.rpc('profiles_full'),
    sb.from('modules').select('*').order('sort'),
    sb.from('role_modules').select('*'),
    sb.from('sites').select('id,name'),
    sb.from('site_members').select('*'),
    sb.from('sync_log').select('*').order('created_at', { ascending: false }).limit(20),
  ]);
  const has = (r, m) => rm.some(x => x.role === r && x.module === m);
  $('#ad').innerHTML = `
    <div class="stack">
    <div id="teams"></div>
    <div id="office"></div>
    <h3 class="sh">אנשים והרשאות</h3>
    ${people.length > 10 ? '<input type="search" id="aq" placeholder="חיפוש לפי שם או טלפון" aria-label="חיפוש">' : ''}
    <div class="list" id="apl">${[...people].sort((a, b) => (b.is_active ? 1 : 0) - (a.is_active ? 1 : 0)).map(personRow).join('')}</div>

    <h3 class="sh">מי רואה מה</h3>
    <div class="scroll-x card"><table class="t"><thead><tr><th>מודול</th>${ROLES.map(r => `<th>${ROLE_HE[r]}</th>`).join('')}</tr></thead><tbody>
      ${mods.map(m => `<tr><td><b>${esc(m.title)}</b>${m.is_live ? '' : ' <span class="pill">בבנייה</span>'}</td>${ROLES.map(r => `<td><input type="checkbox" data-rm="${r}|${m.key}" ${has(r, m.key) ? 'checked' : ''} ${r === 'admin' && m.key === 'admin' ? 'disabled' : ''} aria-label="${esc(ROLE_HE[r] + ' · ' + m.title)}"></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>

    <h3 class="sh">שיוך לאתרים</h3>
    <div class="scroll-x card"><table class="t"><thead><tr><th>עובד</th>${sites.map(s => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>
      ${people.filter(p => !['admin', 'ops_manager'].includes(p.role)).map(p => `<tr><td>${esc(p.full_name)}</td>${sites.map(s => `<td><input type="checkbox" data-sm="${s.id}|${p.id}" ${sm.some(x => x.site_id === s.id && x.user_id === p.id) ? 'checked' : ''}></td>`).join('')}</tr>`).join('') || `<tr><td colspan="9" class="muted">אין עובדים לשיוך</td></tr>`}
    </tbody></table></div>

    <h3 class="sh" id="sync">סנכרון מאנדי</h3>
    ${(() => { // מצב במבט אחד: משיכה אחרונה ממאנדי, דחיפה אחרונה, שגיאות. הטבלה המלאה — בקיפול
      const L = logs || [], last = d => L.find(l => l.direction === d && l.status === 'ok'), err = L.filter(l => l.status === 'error');
      const pull = last('from_monday') || L.find(l => l.direction !== 'to_monday' && l.status === 'ok'), push = last('to_monday');
      const stale = !pull || Date.now() - new Date(pull.created_at) > 30 * 6e4;
      return `<div class="arow ${err.length || stale ? 'bad' : 'ok'} card-like"><span class="aic">${icon(err.length || stale ? 'alert' : 'check', 18)}</span><span class="grow"><b>${err.length ? `${err.length} שגיאות סנכרון אחרונות` : stale ? 'המשיכה ממאנדי לא רצה מעל חצי שעה' : 'הסנכרון תקין'}</b>
        <small>${[pull ? 'ממאנדי ' + timeAgo(pull.created_at) : '', push ? 'למאנדי ' + timeAgo(push.created_at) : ''].filter(Boolean).join(' · ')}</small></span></div>
        ${err.length ? `<div class="list">${err.slice(0, 5).map(l => `<div class="lrow"><span class="grow"><b>${esc(l.entity)} · ${l.direction === 'to_monday' ? 'למאנדי' : 'ממאנדי'}</b><small class="muted">${esc(String(l.error || '').slice(0, 140))} · ${timeAgo(l.created_at)}</small></span></div>`).join('')}</div>` : ''}`; })()}
    ${logs.length ? `<details class="fold"><summary><span class="sh">יומן מלא</span><span class="count">${logs.length}</span></summary><div class="scroll-x card"><table class="t"><tr><th>מתי</th><th>כיוון</th><th>מה</th><th>מצב</th></tr>${logs.map(l => `<tr><td>${new Date(l.created_at).toLocaleString('he-IL')}</td><td>${l.direction === 'to_monday' ? 'למאנדי' : 'ממאנדי'}</td><td>${esc(l.entity)}${l.status === 'error' && l.error ? `<small class="muted">${esc(String(l.error).slice(0, 120))}</small>` : ''}</td><td><span class="pill ${l.status === 'ok' ? 'ok' : l.status === 'error' ? 'bad' : 'warn'}">${l.status}</span></td></tr>`).join('')}</table></div></details>` : `<div class="empty-line">אין פעולות סנכרון</div>`}
    </div>`;
  // שורת עובד: לחיצה פותחת עריכה (admin בלבד) — תפקיד, תפקיד בשטח ורישיון מטיס. המתג נשאר בשורה
  const apl = $('#apl');
  apl.onclick = e => { if (e.target.closest('.sw')) return; const r = e.target.closest('[data-ed]'); if (r) editPerson(people.find(p => p.id === r.dataset.ed)); };
  apl.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-ed]')) { e.preventDefault(); e.target.click(); } };
  apl.onchange = async e => { const c = e.target.closest('[data-act]'); if (!c) return;
    if (!c.checked && !(await confirmBox('לחסום את הגישה?', { body: 'העובד יתנתק מכל המכשירים ולא יוכל להיכנס או לשלוח נתונים. אפשר להחזיר בכל רגע.', ok: 'חסימה', danger: true }))) { c.checked = true; return; }
    // offboard_user: השבתה + חסימה ב-Auth + ביטול סשנים + שורה ביומן. reinstate_user: החזרה (db/169)
    c.disabled = true; const { data: r, error } = await sb.rpc(c.checked ? 'reinstate_user' : 'offboard_user', { p_user: c.dataset.act }); c.disabled = false;
    if (error) { c.checked = !c.checked; return toast(errText(error, 'לא נשמר — נסו שוב')); }
    const p = people.find(x => x.id === c.dataset.act); if (p) { p.is_active = c.checked; c.closest('.lrow').classList.toggle('off', !c.checked); }
    toast(c.checked ? 'הגישה הופעלה' : r?.future_days ? `הגישה נחסמה · משובץ ב-${r.future_days} ימי עבודה קדימה` : 'הגישה נחסמה', r?.future_days ? 4000 : 2200); };
  $$('[data-rm]').forEach(c => c.onchange = async () => {
    const [role, module] = c.dataset.rm.split('|');
    const q = c.checked ? sb.from('role_modules').insert({ role, module }) : sb.from('role_modules').delete().eq('role', role).eq('module', module);
    c.disabled = true; const { error } = await q; c.disabled = false; if (error) { c.checked = !c.checked; return toast(errText(error, 'לא נשמר — נסו שוב')); } toast('ההרשאה עודכנה');
  });
  $$('[data-sm]').forEach(c => c.onchange = async () => {
    const [site_id, user_id] = c.dataset.sm.split('|');
    const q = c.checked ? sb.from('site_members').insert({ site_id, user_id }) : sb.from('site_members').delete().eq('site_id', site_id).eq('user_id', user_id);
    c.disabled = true; const { error } = await q; c.disabled = false; if (error) { c.checked = !c.checked; return toast(errText(error, 'לא נשמר — נסו שוב')); } toast('השיוך עודכן');
  });
  const aq = $('#aq'); if (aq) aq.oninput = () => { const v = aq.value.trim(); $$('#apl [data-q]').forEach(r => r.hidden = !!v && !r.dataset.q.includes(v)); };
  usageCard(el); teamsCard(people); officeCard();
  // קישור עמוק ליומן הסנכרון (#/admin/sync) — מההתראה "הסנכרון נעצר" / "שליחה למאנדי נכשלה"
  if (location.hash.startsWith('#/admin/sync')) { replaceHash('#/admin', false); $('#sync')?.scrollIntoView({ block: 'start' }); }
}

const isAdmin = () => state.profile?.role === 'admin';
const dateHe = d => `<bdi dir="ltr" class="mono">${new Date(d).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}</bdi>`;
function personRow(p) {
  const ed = isAdmin(), me = p.id === state.user.id, left = p.is_pilot && p.pilot_license_expiry ? (new Date(p.pilot_license_expiry) - Date.now()) / 864e5 : null;
  const meta = [esc(ROLE_HE[p.role] || ''), p.field_role && FIELD_HE[p.field_role], p.is_pilot && !p.field_role && 'מטיס'].filter(Boolean).join(' · ');
  return `<div class="lrow${p.is_active ? '' : ' off'}" data-pid="${p.id}" data-q="${esc((p.full_name || '') + ' ' + (p.phone || ''))}"${ed ? ` data-ed="${p.id}" role="button" tabindex="0" aria-label="${esc('עריכת ' + (p.full_name || ''))}"` : ''}>
      <span class="avatar" aria-hidden="true">${esc(initials(p.full_name))}</span>
      <span class="grow"><b>${esc(p.full_name)}</b><small>${meta}</small>${left != null ? `<small class="${left < 0 ? 'bad' : left <= 45 ? 'warn' : ''}">רישיון ${left < 0 ? 'פג' : 'עד'} ${dateHe(p.pilot_license_expiry)}</small>` : ''}</span>
      <label class="sw" title="פעיל" aria-label="גישה לאפליקציה"><input type="checkbox" data-act="${p.id}" ${p.is_active ? 'checked' : ''} ${me || (p.role === 'admin' && p.is_active) ? 'disabled' : ''}><i></i></label>
      ${ed ? `<span class="chev" aria-hidden="true">${icon('chev', 18)}</span>` : ''}
    </div>`;
}

// עריכת עובד (admin בלבד; בשרת: profiles_admin + profile_self_lock). admin לא משנה לעצמו תפקיד
function editPerson(p) {
  if (!p || !isAdmin()) return;
  const me = p.id === state.user.id, f = { role: p.role, field_role: p.field_role || null, is_pilot: !!p.is_pilot };
  const chips = (k, opts) => opts.map(([v, t]) => `<button type="button" class="chip" data-${k}="${v}" aria-pressed="${(f[k === 'r' ? 'role' : 'field_role'] || '') === v}" ${k === 'r' && me ? 'disabled' : ''}>${t}</button>`).join('');
  sheet(`<h3>${esc(p.full_name)}</h3>${p.phone ? `<p class="small muted"><bdi dir="ltr" class="mono">${esc(p.phone)}</bdi></p>` : ''}
    <div class="field">תפקיד<div class="chips">${chips('r', ROLES.map(r => [r, ROLE_HE[r]]))}</div></div>
    <div class="field">בשטח<div class="chips">${chips('fr', [['', 'ללא'], ...Object.entries(FIELD_HE)])}</div></div>
    <label class="tog"><span>מטיס</span><span class="sw"><input type="checkbox" id="epl" ${f.is_pilot ? 'checked' : ''}><i></i></span></label>
    <div class="row" id="eplr" ${f.is_pilot ? '' : 'hidden'}><label class="field grow">מס׳ רישיון<input id="epn" dir="ltr" autocomplete="off" value="${esc(p.pilot_license_no || '')}"></label><label class="field grow">בתוקף עד<input type="date" id="epx" value="${p.pilot_license_expiry || ''}"></label></div>
    <p class="small err" id="eer" role="alert" hidden></p>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="esv">שמירה</button></div>`, (s, close) => {
    const ip = $('#epl', s), sync = () => { $('#eplr', s).hidden = !ip.checked; };
    $$('[data-r]', s).forEach(b => b.onclick = () => { f.role = b.dataset.r; $$('[data-r]', s).forEach(x => x.setAttribute('aria-pressed', x === b)); });
    $$('[data-fr]', s).forEach(b => b.onclick = () => { f.field_role = b.dataset.fr || null; $$('[data-fr]', s).forEach(x => x.setAttribute('aria-pressed', x === b));
      if (f.field_role === 'pilot' && !ip.checked) { ip.checked = true; sync(); } });
    ip.onchange = sync;
    $('#esv', s).onclick = async () => {
      const sv = $('#esv', s); if (sv.disabled) return;
      const want = { field_role: f.field_role, is_pilot: ip.checked, pilot_license_no: ip.checked ? $('#epn', s).value.trim() || null : p.pilot_license_no ?? null, pilot_license_expiry: ip.checked ? $('#epx', s).value || null : p.pilot_license_expiry ?? null };
      if (!me) want.role = f.role;
      const row = Object.fromEntries(Object.entries(want).filter(([k, v]) => (p[k] ?? null) !== v));
      if (!Object.keys(row).length) return close();
      sv.disabled = true; sv.textContent = 'שומר…'; $('#eer', s).hidden = true;
      // עמודות הרישיון לא נקראות ישירות מ-profiles (db/105) → עדכון בלי returning, ואז קריאה חוזרת דרך profiles_full.
      // אם RLS או הנעילה השאירו ערך ישן, זה לא "נשמר"
      let data = null, { error } = await sb.from('profiles').update(row).eq('id', p.id);
      if (!error) ({ data, error } = await sb.rpc('profiles_full', { ids: [p.id] }).maybeSingle());
      const bad = error || !data || Object.keys(row).some(k => (data[k] ?? null) !== row[k]);
      if (bad) { sv.disabled = false; sv.textContent = 'שמירה'; const m = errText(error, 'לא נשמר — נסו שוב'), er = $('#eer', s); er.textContent = m; er.hidden = false; return toast(m, 2600, 'error'); }
      Object.assign(p, data); close(); toast('נשמר', 2200, 'success');
      const old = $(`#apl [data-pid="${p.id}"]`); if (old) old.outerHTML = personRow(p);
    };
  });
}

// צוותי שטח: מטיס + מפעיל מערכות, ואחד מהם ראש צוות (מקבל אוטומטית הרשאת ראש צוות)
async function teamsCard(people) {
  const box = $('#teams'); if (!box) return;
  const { data: teams } = await sb.from('teams').select('*').eq('active', true).order('sort').order('name');
  const N = id => people.find(p => p.id === id)?.full_name || '—';
  const field = people.filter(p => p.is_active && ['crew', 'crew_lead', 'ops_manager', 'admin'].includes(p.role));
  box.innerHTML = `<div class="row"><h3 class="sh grow">צוותי שטח</h3><button class="chip" id="tnew">${icon('plus', 16)} צוות</button></div>
    <div class="list">${(teams || []).map(t => `<button class="item" data-t="${t.id}"><span class="t"><b>${esc(t.name)}</b>
      <small>מטיס: ${esc(N(t.pilot_id))}${t.lead_id === t.pilot_id ? leadMark() : ''} · מפעיל מערכות: ${esc(N(t.operator_id))}${t.lead_id === t.operator_id ? leadMark() : ''}</small></span></button>`).join('') || '<div class="empty-line">אין צוותים</div>'}</div>`;
  const edit = t => {
    const f = { name: t?.name || `צוות ${(teams || []).length + 1}`, pilot_id: t?.pilot_id || null, operator_id: t?.operator_id || null, lead_id: t?.lead_id || null };
    const pick = (k, title) => `<div class="field">${title}<div class="chips">${field.map(p => `<button type="button" class="chip" data-${k}="${p.id}" aria-pressed="${f[k + '_id'] === p.id}">${esc(p.full_name)}</button>`).join('')}</div></div>`;
    sheet(`<h3>${t ? 'עריכת צוות' : 'צוות חדש'}</h3>
      <label class="field">שם הצוות<input id="tn" value="${esc(f.name)}"></label>
      ${pick('pilot', 'מטיס')}${pick('operator', 'מפעיל מערכות')}
      <div class="field">ראש צוות<div class="chips" id="tl"></div></div>
      <div class="row">${t ? '<button class="btn ghost" id="tdel">פירוק צוות</button>' : ''}<button class="btn ghost grow" data-close>ביטול</button><button class="btn primary grow" id="tsv">שמירת הצוות</button></div>`, (s, close) => {
      const lead = () => { $('#tl', s).innerHTML = [f.pilot_id, f.operator_id].filter(Boolean).map(id => `<button type="button" class="chip" data-lead="${id}" aria-pressed="${f.lead_id === id}">${esc(N(id))}</button>`).join('') || '<span class="small muted">חסר מטיס ומפעיל מערכות</span>';
        $$('[data-lead]', s).forEach(b => b.onclick = () => { f.lead_id = b.dataset.lead; lead(); }); };
      ['pilot', 'operator'].forEach(k => $$(`[data-${k}]`, s).forEach(b => b.onclick = () => {
        f[k + '_id'] = b.dataset[k]; const other = k === 'pilot' ? 'operator' : 'pilot';
        if (f[other + '_id'] === f[k + '_id']) f[other + '_id'] = null;
        if (![f.pilot_id, f.operator_id].includes(f.lead_id)) f.lead_id = null;
        $$('[data-pilot],[data-operator]', s).forEach(x => x.setAttribute('aria-pressed', f[(x.dataset.pilot ? 'pilot' : 'operator') + '_id'] === (x.dataset.pilot || x.dataset.operator)));
        lead(); }));
      lead();
      const d = $('#tdel', s); if (d) d.onclick = async () => { if (!(await confirmBox(`לפרק את ${t.name}?`, { ok: 'פירוק', danger: true }))) return;
        const { error } = await sb.from('teams').update({ active: false }).eq('id', t.id); if (error) return toast(errText(error, 'לא נשמר — נסו שוב')); toast('הצוות פורק'); teamsCard(people); };
      $('#tsv', s).onclick = async () => {
        if (!f.pilot_id || !f.operator_id) return toast('חסר מטיס או מפעיל מערכות');
        if (!f.lead_id) return toast('מי ראש הצוות?');
        const sv = $('#tsv', s); if (sv.disabled) return; sv.disabled = true;
        const row = { name: $('#tn', s).value.trim() || f.name, pilot_id: f.pilot_id, operator_id: f.operator_id, lead_id: f.lead_id };
        const { error } = t ? await sb.from('teams').update(row).eq('id', t.id) : await sb.from('teams').insert(row);
        if (error) { sv.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); } close(); toast('נשמר'); renderAdmin(document.getElementById('app'));
      };
    });
  };
  $('#tnew', box).onclick = () => edit(null);
  $$('[data-t]', box).forEach(b => b.onclick = () => edit(teams.find(t => t.id === b.dataset.t)));
}

// מד שימוש בחבילה החינמית — אחסון ומסד נתונים. התראה אוטומטית ב-80% (שגרת בוקר)
async function usageCard(el) {
  const { data: u, error } = await sb.rpc('usage_stats'); if (error || !u) return;
  const mb = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + 'MB', pct = (a, b) => Math.min(100, Math.round(a / b * 100));
  const ps = pct(u.storage_bytes, u.storage_limit), pd = pct(u.db_bytes, u.db_limit);
  const months = u.last_30d > 0 ? Math.max(0, (u.storage_limit - u.storage_bytes) / u.last_30d) : null;
  const BK = { field: 'תמונות שטח ואפיון', plans: 'תכניות ומפות', media: 'תמונות דוחות', hr: 'תיקי עובדים', kb: 'מרכז ידע', sales: 'קבצי מכירות', 'lead-photos': 'תמונות לידים', 'dg-report-fix': 'סרטוני תיקון', 'dg-reports': 'דיווחי תקלות', 'drone-docs': 'מסמכי רחפנים', 'fin-bank': 'קבצי בנק', 'client-reports': 'דוחות ללקוח' };
  const c = document.createElement('div'); c.className = 'card stack usage';
  c.innerHTML = `<div class="row"><b class="grow">שימוש בחבילה (חינמית)</b><span class="pill ${Math.max(ps, pd) >= 80 ? 'bad' : Math.max(ps, pd) >= 60 ? 'warn' : 'ok'}">${Math.max(ps, pd)}%</span></div>
    <div><div class="row small"><span class="grow">אחסון קבצים</span><b>${mb(u.storage_bytes)} מתוך 1GB</b></div><div class="progress"><i style="width:${ps}%"></i></div></div>
    <div><div class="row small"><span class="grow">מסד נתונים</span><b>${mb(u.db_bytes)} מתוך 500MB</b></div><div class="progress"><i style="width:${pd}%"></i></div></div>
    <div class="small muted">${Object.entries(u.by_bucket || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${BK[k] || 'אחר'} ${mb(v)}`).join(' · ')}</div>
    ${months != null ? `<div class="small">30 יום: ${mb(u.last_30d)} · ${months > 24 ? 'מספיק ליותר משנתיים' : `מתמלא בעוד ${months < 1 ? 'פחות מחודש' : '~' + Math.round(months) + ' חודשים'}`}</div>` : ''}`;
  const h = el.querySelector('.phead'); if (h) h.after(c); else el.prepend(c);
}

// מיקום המשרד (app_settings.dispatch.office): נקודת הכניסה הצפויה בנוכחות, חישוב שעת יציאה, מגדל הפיקוח והקוסם. מיקום נוכחי או קואורדינטות
async function officeCard() {
  const box = $('#office'); if (!box) return;
  const { data } = await sb.from('app_settings').select('value').eq('key', 'dispatch').maybeSingle();
  const v = data?.value || {}, o = Array.isArray(v.office) ? v.office : null;
  box.innerHTML = `<h3 class="sh">המשרד</h3><div class="list"><div class="lrow"><span class="mic">${icon('pin', 18)}</span><span class="grow"><b>${esc(v.office_addr || v.office_name || 'המשרד')}</b><small><bdi dir="ltr">${o ? o.map(x => (+x).toFixed(4)).join(', ') : '—'}</bdi></small></span>${o ? `<a class="chip" href="https://www.google.com/maps?q=${o[0]},${o[1]}" target="_blank" rel="noopener">מפה</a>` : ''}</div>
    <div class="lrow"><span class="mic">${icon('pen', 18)}</span><div class="chips grow"><button class="chip" id="ofhere">אני במשרד עכשיו</button><button class="chip" id="ofset">הזנת קואורדינטות</button></div></div></div>`;
  const save = async (la, ln, b) => { b.disabled = true; const { error } = await sb.rpc('set_office', { la, ln }); b.disabled = false;
    if (error) return toast(errText(error, 'לא נשמר — נסו שוב')); toast('מיקום המשרד עודכן', 2200, 'success'); officeCard(); };
  $('#ofhere', box).onclick = e => { const b = e.currentTarget; if (!navigator.geolocation) return toast('אין מיקום בטלפון הזה'); b.disabled = true; toast('מאתר מיקום…', 9000);
    navigator.geolocation.getCurrentPosition(async p => { b.disabled = false; const ok = await confirmBox('לקבוע את המשרד כאן?', { body: `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)} · דיוק ${Math.round(p.coords.accuracy)} מ׳`, ok: 'קביעה' });
      if (ok) save(p.coords.latitude, p.coords.longitude, b); }, () => { b.disabled = false; toast('לא התקבל מיקום'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }); };
  $('#ofset', box).onclick = e => { const b = e.currentTarget; sheet(`<h3>מיקום המשרד</h3><input type="text" id="ofll" dir="ltr" inputmode="decimal" placeholder="31.2203, 34.8041" value="${o ? o.join(', ') : ''}">
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="ofok">שמירה</button></div>`, (s, close) => {
    $('#ofok', s).onclick = () => { const m = $('#ofll', s).value.match(/(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/); if (!m) return toast('קו רוחב, קו אורך — למשל 31.2203, 34.8041'); close(); save(+m[1], +m[2], b); };
  }); };
}
