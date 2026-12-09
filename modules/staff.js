// פורטל עובדים (מנהלים): רשימת הצוות ← כרטיס עובד עם פרטים, שכר (מנהלי מערכת), שעות החודש ומסמכים/תלושים.
import { sb, state, isManager, seesMoney, sheet, icon, $, $$, esc, toast, initials, ROLE_HE, dm, replaceHash } from '../lib/core.js';
import { computeMonth, hhmm, ymd, DEFAULTS } from '../lib/labor.js';
import { estimatePay, PAY_TYPES } from '../lib/pay.js';
import { errText } from '../lib/audit.js';

const isAdmin = () => state.profile.role === 'admin';
const nis = x => '₪' + Math.round(x || 0).toLocaleString('he-IL');
const thisMonth = () => ymd(new Date()).slice(0, 7);
async function monthData(userIds, month) {
  const [y, m] = month.split('-').map(Number);
  const from = new Date(y, m - 2, 1).toISOString(), to = new Date(y, m, 1).toISOString();
  const [{ data: shifts }, { data: st }] = await Promise.all([
    sb.from('shifts').select('*').in('user_id', userIds).gte('start_at', from).lt('start_at', to).order('start_at'),
    sb.from('app_settings').select('value').eq('key', 'attendance').maybeSingle(),
  ]);
  const S = { ...DEFAULTS, ...(st?.value || {}) };
  // משמרת פתוחה נספרת עד עכשיו — "עד עכשיו" אמיתי
  const now = new Date().toISOString(), live = (shifts || []).map(x => x.end_at ? x : { ...x, end_at: now });
  return Object.fromEntries(userIds.map(u => [u, computeMonth(live.filter(s => s.user_id === u), month, S)]).concat([['__open', (shifts || []).filter(s => s.status === 'open')]]));
}
// שכר מצטבר עד היום (הנהלה בלבד): משכורת חודשית — לפי חלק החודש שעבר
function payToDate(T, rate) {
  const E = estimatePay(T, rate); if (!E) return null;
  if (E.type !== 'hourly') { const d = new Date(), frac = d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); E.total -= E.base * (1 - frac); }
  return E.total;
}

// ---------- רשימת עובדים ----------
export async function renderStaff(el) {
  if (!isManager()) { el.innerHTML = '<div class="empty-line">למנהלים בלבד</div>'; return; }
  el.innerHTML = `<header class="phead"><a class="back" href="#/menu" aria-label="חזרה">${icon('back', 20)}</a><h1 class="grow">עובדים</h1><a class="hbtn" href="#/compliance" aria-label="תוקף ותעודות">${icon('shield', 20)}</a>${seesMoney() ? `<button class="hbtn" id="bulk" aria-label="תלושים לחודש">${icon('plus', 20)}</button>` : ''}</header><div id="sl" class="stack lg"><div class="skel"></div></div>`;
  const [{ data: people }, { data: prof }, { data: rates }, { data: docs }] = await Promise.all([
    (q => isAdmin() ? q : q.neq('role', 'admin'))(sb.from('profiles').select('id,full_name,role,phone,is_active').order('full_name')),   // תפעול לא מנהל את ההנהלה
    sb.from('employee_profile').select('user_id,job_title,employment_type'),
    seesMoney() ? sb.from('employee_rates').select('*') : Promise.resolve({ data: [] }),   // שכר = שותפים (234)
    sb.from('employee_docs').select('user_id,title,expires_on').not('expires_on', 'is', null),
  ]);
  const active = (people || []).filter(p => p.is_active);
  const M = await monthData(active.map(p => p.id), thisMonth());
  const open = new Set((M.__open || []).map(s => s.user_id));
  const soon = (docs || []).filter(d => (new Date(d.expires_on) - new Date()) / 864e5 <= 45);
  const PAY = Object.fromEntries(seesMoney() ? active.map(p => [p.id, payToDate(M[p.id].totals, (rates || []).find(x => x.user_id === p.id))]) : []);
  const payTot = Object.values(PAY).reduce((t, v) => t + (v || 0), 0), hrsTot = active.reduce((t, p) => t + (M[p.id]?.totals.net || 0), 0);
  $('#sl').innerHTML = `<div class="kpis">${seesMoney() ? `<a class="kpi" href="#/attendance"><b>${nis(payTot)}</b><span>שכר עד היום</span></a>` : ''}<a class="kpi" href="#/attendance"><b>${hhmm(hrsTot)}</b><span>שעות החודש</span></a><div class="kpi"><b>${open.size}</b><span>במשמרת עכשיו</span></div></div>
    ${soon.length ? `<div class="alist">${soon.map(d => `<a class="arow warn" href="#/staff/${d.user_id}/docs"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>${esc(active.find(p => p.id === d.user_id)?.full_name || '')} · ${esc(d.title)}</b><small>בתוקף עד ${new Date(d.expires_on).toLocaleDateString('he-IL')}</small></span><span class="chev">${icon('chev', 18)}</span></a>`).join('')}</div>` : ''}
    <div class="list">${active.map(p => { const pr = (prof || []).find(x => x.user_id === p.id), R = M[p.id], r = (rates || []).find(x => x.user_id === p.id);
      return `<a class="lrow" href="#/staff/${p.id}"><span class="avatar sm">${esc(initials(p.full_name))}</span><span class="grow"><b>${esc(p.full_name)}${open.has(p.id) ? ' <span class="cl-dot inline"></span>' : ''}</b>
        <small>${esc(pr?.job_title || ROLE_HE[p.role] || '')}${pr?.employment_type && pr.employment_type !== 'עובד' ? ' · ' + esc(pr.employment_type) : ''}${R?.totals.net ? ` · ${hhmm(R.totals.net)} שעות החודש` : ''}</small></span>
        ${PAY[p.id] ? `<span class="pill" title="${esc(PAY_TYPES[r?.pay_type] || '')}">${nis(PAY[p.id])}</span>` : r ? `<span class="pill">${PAY_TYPES[r.pay_type] || ''}</span>` : ''}<span class="chev">${icon('chev', 18)}</span></a>`; }).join('')}</div>`;
  import('./onboarding.js').then(m => active.forEach(async p => { const it = await m.status(p.id).catch(() => []); const d = it.filter(x => x.done).length;   // במקביל, לא אחד-אחד
    const row = $(`#sl a[href="#/staff/${p.id}"] .chev`); if (row && it.length && d < it.length) row.insertAdjacentHTML('beforebegin', `<span class="pill">קליטה ${d}/${it.length}</span>`); }));
  const b = $('#bulk'); if (b) b.onclick = async () => (await import('./files.js')).bulkUpload(active, () => renderStaff(el));
}

// ---------- כרטיס עובד ----------
export async function renderEmployee(el, userId, tab = 'info') {
  if (!isManager()) { el.innerHTML = '<div class="empty-line">למנהלים בלבד</div>'; return; }
  const { data: p } = await sb.rpc('profiles_full', { ids: [userId] }).single();
  const TABS = [['info', 'פרטים'], ...(seesMoney() ? [['pay', 'שכר']] : []), ['hours', 'שעות'], ['docs', 'מסמכים'], ['onb', 'קליטה']];
  el.innerHTML = `<header class="phead"><a class="back" href="#/staff" aria-label="חזרה">${icon('back', 20)}</a><span class="avatar">${esc(initials(p?.full_name))}</span><div class="grow"><b class="ttl">${esc(p?.full_name || '')}</b><small class="muted">${esc(ROLE_HE[p?.role] || '')}${p?.phone ? ' · ' + esc(p.phone) : ''}</small></div>${p?.phone ? `<a class="btn ghost sm" href="tel:${esc(p.phone)}">חיוג</a>` : ''}</header>
    <div class="tabs" id="et">${TABS.map(([k, t]) => `<button data-t="${k}" aria-selected="${k === tab}">${t}</button>`).join('')}</div><div id="eb" class="stack lg"></div>`;
  $$('#et button').forEach(b => b.onclick = () => { replaceHash(`#/staff/${userId}/${b.dataset.t}`, false); $$('#et button').forEach(x => x.setAttribute('aria-selected', x === b)); show(b.dataset.t); });
  const box = $('#eb');
  const show = async t => {
    box.innerHTML = '<div class="skel"></div>';
    if (t === 'docs') return (await import('./files.js')).employeeDocs(box, userId);
    if (t === 'onb') return (await import('./onboarding.js')).onboardingTab(box, userId);
    if (t === 'pay' && seesMoney()) return payTab(box, p);
    if (t === 'hours') return hoursTab(box, p);
    return infoTab(box, p);
  };
  show(TABS.some(x => x[0] === tab) ? tab : 'info');
}

async function infoTab(box, p) {
  const [{ data: e }, { data: bans }] = await Promise.all([sb.from('employee_profile').select('*').eq('user_id', p.id).maybeSingle(),
    sb.from('site_bans').select('reason,sites(name)').eq('user_id', p.id).then(r => r, () => ({ data: [] }))]);   // לא לשבץ באתר (db/122) — נקבע מדף הפרויקט
  const F = [['job_title', 'תפקיד בחברה'], ['division', 'חטיבה'], ['employment_type', 'סוג התקשרות'], ['start_date', 'תחילת עבודה', 'date'], ['id_number', 'תעודת זהות'], ['birth_date', 'תאריך לידה', 'date'], ['address', 'כתובת'], ['emergency_contact', 'איש קשר לחירום'], ['notes', 'הערות', 'long']];
  const v = (k, type) => e?.[k] ? (type === 'date' ? new Date(e[k]).toLocaleDateString('he-IL') : esc(e[k])) : '<span class="muted">—</span>';
  // שדות חובה לתיק שלם — מה שחסר מסומן, ולחיצה על שורה פותחת עריכה ישר בשדה
  const NEED = ['job_title', 'start_date', 'id_number', 'emergency_contact'], miss = NEED.filter(k => !e?.[k]).concat(p.phone ? [] : ['__phone']);
  box.innerHTML = `${miss.length ? `<button class="arow warn card-like" type="button" data-go="${miss[0]}"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>חסרים ${miss.length} פרטים</b><small>${miss.map(k => k === '__phone' ? 'טלפון' : F.find(f => f[0] === k)[1]).join(' · ')}</small></span><span class="chev">${icon('chev', 18)}</span></button>` : ''}
    <div class="menu">${F.filter(([k]) => e?.[k] || NEED.includes(k)).map(([k, l, t]) => `<button type="button" class="lrow kv ${NEED.includes(k) && !e?.[k] ? 'missing' : ''}" data-go="${k}"><span class="grow"><small>${l}</small><b>${v(k, t)}</b></span></button>`).join('')}
      ${(bans || []).map(b => `<div class="lrow kv"><span class="mic bad-ic">${icon('x', 19)}</span><span class="grow"><small>לא לשבץ ב${esc(b.sites?.name || 'אתר')}</small><b>${esc(b.reason)}</b></span></div>`).join('')}
      ${p.is_pilot ? `<div class="lrow kv"><span class="grow"><small>רישיון מטיס</small><b>${esc(p.pilot_license_no || '')}${p.pilot_license_expiry ? ' · עד ' + new Date(p.pilot_license_expiry).toLocaleDateString('he-IL') : ''}</b></span></div>` : ''}
      <div class="lrow kv"><span class="grow"><small>הרשאה באפליקציה</small><b>${esc(ROLE_HE[p.role] || '')}${p.is_active ? '' : ' · מושבת'}</b></span>${isAdmin() ? '<a class="chip" href="#/admin">שינוי</a>' : ''}</div></div>
    <button class="btn ghost block" id="edit">עריכת פרטים</button>`;
  const IM = { id_number: 'numeric', emergency_contact: 'text' };
  const open = focus => sheet(`<h3>עריכת פרטים · ${esc(p.full_name)}</h3>
    ${isAdmin() ? `<label class="field">טלפון<input type="tel" inputmode="tel" data-p="phone" value="${esc(p.phone || '')}"></label>` : ''}
    ${F.map(([k, l, t]) => `<label class="field">${l}${t === 'long' ? `<textarea data-f="${k}" rows="2">${esc(e?.[k] || '')}</textarea>` : `<input type="${t === 'date' ? 'date' : 'text'}" ${IM[k] ? `inputmode="${IM[k]}"` : ''} data-f="${k}" value="${esc(e?.[k] || '')}"${k === 'emergency_contact' ? ' placeholder="שם וטלפון"' : ''}>`}</label>`).join('')}
    ${isAdmin() ? `<label class="tog"><span>מטיס</span><span class="sw"><input type="checkbox" id="ipl" ${p.is_pilot ? 'checked' : ''}><i></i></span></label>
      <div class="row" id="plr" ${p.is_pilot ? '' : 'hidden'}><label class="field grow">מס׳ רישיון<input data-p="pilot_license_no" value="${esc(p.pilot_license_no || '')}"></label><label class="field grow">בתוקף עד<input type="date" data-p="pilot_license_expiry" value="${p.pilot_license_expiry || ''}"></label></div>` : ''}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="sv">שמירת הפרטים</button></div>`, (s, close) => {
    const f = focus === '__phone' ? $('[data-p="phone"]', s) : $(`[data-f="${focus}"]`, s); if (f) setTimeout(() => { f.focus(); f.scrollIntoView?.({ block: 'center' }); }, 120);
    const ip = $('#ipl', s); if (ip) ip.onchange = () => { $('#plr', s).hidden = !ip.checked; };
    $('#sv', s).onclick = async () => {
      const sv = $('#sv', s); if (sv.disabled) return; sv.disabled = true;
      const row = { user_id: p.id, updated_at: new Date().toISOString() }; $$('[data-f]', s).forEach(i => row[i.dataset.f] = i.value.trim() || null);
      const { error } = await sb.from('employee_profile').upsert(row); if (error) { sv.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); }
      if (isAdmin()) { const pp = { is_pilot: !!ip?.checked }; $$('[data-p]', s).forEach(i => pp[i.dataset.p] = i.value.trim() || null);
        const { error: e2 } = await sb.from('profiles').update(pp).eq('id', p.id); if (e2) { sv.disabled = false; return toast(errText(e2, 'לא נשמר — נסו שוב')); } Object.assign(p, pp); }
      close(); toast('נשמר'); infoTab(box, p);
    };
  });
  $('#edit', box).onclick = () => open(null);
  $$('[data-go]', box).forEach(b => b.onclick = () => open(b.dataset.go));
}

async function payTab(box, p) {
  const { data: r } = await sb.from('employee_rates').select('*').eq('user_id', p.id).maybeSingle();
  const month = thisMonth(), M = await monthData([p.id], month), T = M[p.id].totals;
  const P = { pay_type: 'hourly', ...(r || {}) };
  const draw = () => {
    const est = estimatePay(T, P);
    box.innerHTML = `<div class="sec"><b>סוג העסקה</b><div class="chips">${Object.entries(PAY_TYPES).map(([k, t]) => `<button class="chip" data-pt="${k}" aria-pressed="${P.pay_type === k}">${t}</button>`).join('')}</div>
        ${P.pay_type === 'hourly' ? `<label class="field">שכר לשעה (₪)<input type="number" step="0.5" id="ph" value="${P.hourly_rate ?? ''}"></label>`
          : `<label class="field">משכורת חודשית ברוטו (₪)<input type="number" id="pm" value="${P.monthly_salary ?? ''}"></label>`}
        ${P.pay_type === 'global' ? `<div class="row"><label class="field grow">רכיב גלובלי (₪ לחודש)<input type="number" id="pg" value="${P.global_ot_amount ?? ''}"></label><label class="field grow">שעות נוספות מכוסות<input type="number" id="pgh" value="${P.global_ot_hours ?? ''}"></label></div>` : ''}
        <label class="field">החזר נסיעות ליום (₪, לא חובה)<input type="number" step="0.1" id="pt" value="${P.travel_per_day ?? ''}"></label>
        <label class="field">הערות שכר<input type="text" id="pn" value="${esc(P.pay_notes || '')}" placeholder="למשל: תוספת ותק, הסכם אישי"></label>
        <button class="btn primary block" id="psv">שמירת תנאי שכר</button></div>
      <section><h3 class="sh">הערכה לחודש הנוכחי</h3>
        <div class="kpis"><div class="kpi"><b>${hhmm(T.net)}</b><span>שעות</span></div><div class="kpi"><b>${hhmm(T.ot125 + T.ot150)}</b><span>נוספות</span></div><div class="kpi"><b>${est ? nis(est.total) : '—'}</b><span>הערכת ברוטו</span></div></div>
        ${est ? `<div class="menu">${[['בסיס', nis(est.base)], [est.type === 'global' ? 'גלובלי / נוספות' : 'שעות נוספות ושבת', nis(est.ot)], ...(est.travel ? [['נסיעות', nis(est.travel)]] : [])].map(([k, v]) => `<div class="lrow kv"><span class="grow"><small>${k}</small><b>${v}</b></span></div>`).join('')}</div>` : '<div class="empty-line">אין תנאי שכר</div>'}
        ${(est?.notes || []).map(n => `<div class="arow warn card-like"><span class="aic">${icon('alert', 18)}</span><span class="grow"><small class="fl">${esc(n)}</small></span></div>`).join('')}</section>`;
    $$('[data-pt]', box).forEach(b => b.onclick = () => { collect(); P.pay_type = b.dataset.pt; draw(); });
    $('#psv', box).onclick = async () => { const ps = $('#psv', box); if (ps.disabled) return; ps.disabled = true; collect();
      const row = { user_id: p.id, pay_type: P.pay_type, hourly_rate: P.pay_type === 'hourly' ? num(P.hourly_rate) : null, monthly_salary: P.pay_type !== 'hourly' ? num(P.monthly_salary) : null,
        global_ot_amount: P.pay_type === 'global' ? num(P.global_ot_amount) : null, global_ot_hours: P.pay_type === 'global' ? num(P.global_ot_hours) : null, travel_per_day: num(P.travel_per_day), pay_notes: P.pay_notes || null, updated_at: new Date().toISOString() };
      const { error } = await sb.from('employee_rates').upsert(row); if (error) { ps.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); } toast('תנאי השכר נשמרו'); draw(); };
  };
  const num = x => x === '' || x == null ? null : Number(x);
  const collect = () => { const g = id => $('#' + id, box)?.value; if (g('ph') != null) P.hourly_rate = g('ph'); if (g('pm') != null) P.monthly_salary = g('pm'); if (g('pg') != null) P.global_ot_amount = g('pg'); if (g('pgh') != null) P.global_ot_hours = g('pgh'); P.travel_per_day = g('pt'); P.pay_notes = g('pn'); };
  draw();
}

async function hoursTab(box, p) {
  const month = thisMonth(), M = await monthData([p.id], month), R = M[p.id], T = R.totals;
  const [{ data: reqs }, { data: abs }] = await Promise.all([
    sb.from('shift_requests').select('id').eq('user_id', p.id).eq('status', 'pending'),
    sb.from('absences').select('kind,date_from,date_to,status').eq('user_id', p.id).gte('date_to', month + '-01'),
  ]);
  box.innerHTML = `<div class="kpis"><div class="kpi"><b>${T.days}</b><span>ימי עבודה החודש</span></div><div class="kpi"><b>${hhmm(T.net)}</b><span>שעות</span></div><div class="kpi"><b>${hhmm(T.ot125 + T.ot150)}</b><span>נוספות</span></div></div>
    ${(reqs || []).length ? `<a class="arow warn card-like" href="#/attendance/${p.id}"><span class="aic">${icon('clock', 18)}</span><span class="grow"><b>${reqs.length} בקשות תיקון ממתינות</b></span><span class="chev">${icon('chev', 18)}</span></a>` : ''}
    ${R.flags.length ? `<div class="small muted">${R.flags.length} הערות החודש</div>` : ''}
    ${(abs || []).length ? `<div class="menu">${abs.map(a => `<div class="lrow kv"><span class="grow"><small>${a.status === 'approved' ? 'אושר' : a.status === 'pending' ? 'ממתין' : 'נדחה'}</small><b>${({ vacation: 'חופשה', sick: 'מחלה', reserve: 'מילואים', unpaid: 'חופש ללא תשלום', other: 'אחר' })[a.kind]} · ${dm(a.date_from)}${a.date_to !== a.date_from ? '–' + dm(a.date_to) : ''}</b></span></div>`).join('')}</div>` : ''}
    <a class="btn ghost block" href="#/attendance/${p.id}">דוח השעות המלא</a>`;
}
