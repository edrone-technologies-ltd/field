// לוח שיבוץ שבועי (מנהלים): מי עובד איפה בכל יום. התנגשויות (שני פרויקטים באותו יום) והיעדרויות מסומנות. הקשה על תא ריק = שיבוץ.
import { sb, isManager, sheet, icon, $, $$, esc, toast, confirmBox, HE_D1, isoDay, dm, replaceHash, leadMark, isOpenProject, heAnd } from '../lib/core.js';
import { pplBtn } from '../lib/people.js';
import { errText } from '../lib/audit.js';
import { rpcWarn } from '../lib/movewarn.js';
import { availability, okDouble } from '../lib/avail.js';
import { nightTag, wxKey } from '../lib/night.js';
import { dtTag } from '../lib/daytype.js';

const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
const sunday = s => addDays(s, -new Date(s + 'T12:00:00').getDay());
const ABS = { vacation: 'חופשה', sick: 'מחלה', reserve: 'מילואים', unpaid: 'חופש', other: 'היעדרות' };
const noCome = (w, u) => (w.work_day_crew || []).find(c => c.user_id === u && c.cant_come_at);
const openAdmin = (id, after) => import('./dayadmin.js').then(m => m.openDayAdmin(id, after));
// יום בתוך הלו״ז של הפרויקט: בפעימות (db/127) — רק בתוך פעימה; אחרת הטווח
// סיורי אפיון (db/157): נשלפים מהאתרים (sites.visit_date), לא מ-work_days — לכן לא נספרים כיום שטח, לא בעומס, לא בהתנגשויות ולא ב"לשבץ".
// לפני מיגרציה 157 (אין שעה/משובץ) — רק התאריך
const SV_SEL = 'id,slug,name,visit_date,buildings(specs(status))';
const specVisits = (from, to) => { const q = sel => sb.from('sites').select(sel).eq('is_active', true).is('merged_into', null).gte('visit_date', from).lte('visit_date', to);
  return q(SV_SEL + ',visit_time,visit_by,visit_with').then(r => r.error ? q(SV_SEL + ',visit_time,visit_by') : r).then(r => r.error ? q(SV_SEL) : r).then(r => r.data || [], () => []); };   // 165 → 157 → לפני
const svDone = v => (v.buildings || []).length > 0 && v.buildings.every(b => [].concat(b.specs || []).some(x => x.status === 'done'));
const inPulse = (x, d) => Array.isArray(x.pulses) && x.pulses.length > 1 ? x.pulses.some(([f, t]) => f <= d && d <= t) : !!x.planned_from && x.planned_from <= d && (x.planned_to || x.planned_from) >= d;

// מהדורה 7 (rc187): לוח שבועיים ומגש (board.js) במקום הלוח השבועי והקוסם. הישנים מוסתרים, לא נמחקו:
// app_settings.dispatch.legacy_board=true מחזיר אותם (בלי פריסה). נזכר במכשיר כדי שהמסך ייפתח מיד.
let LEGACY = null;
export async function legacyBoard() {
  if (LEGACY != null) return LEGACY;
  let v = null; try { v = localStorage.getItem('board:legacy'); } catch { /* */ }
  const fetchIt = sb.from('app_settings').select('value').eq('key', 'dispatch').maybeSingle()
    .then(({ data }) => { LEGACY = data?.value?.legacy_board === true; try { localStorage.setItem('board:legacy', LEGACY ? '1' : '0'); } catch { /* */ } return LEGACY; }, () => LEGACY ?? false);
  if (v != null) { LEGACY = v === '1'; return LEGACY; }
  return fetchIt;
}

export async function renderDispatch(el, start, o = {}) {
  if (!isManager()) { el.innerHTML = '<div class="empty-line">למנהלים בלבד</div>'; return; }
  const legacy = await legacyBoard(); RB = !legacy;
  if (start === 'm' || start === 'y') return rangeView(el, start, location.hash.split('/')[3] || '', o);   // #/dispatch/m/2026-11 · #/dispatch/y/2026
  if (!legacy) {
    const [, , d0, wid] = location.hash.split('/');   // קישור עמוק מהתראה: #/dispatch/<day>/<work_day> → ניהול היום
    if (/^[0-9a-f-]{36}$/.test(wid || '')) { replaceHash('#/dispatch/' + (d0 || ''), false); setTimeout(() => openAdmin(wid, () => dispatchEvent(new HashChangeEvent('hashchange'))), 60); }
    return (await import('./board.js')).renderBoard(el, /^\d{4}-\d\d-\d\d$/.test(start || '') ? start : null, o, { rangeBar, bindRange, specVisits, openAdmin });
  }
  start = sunday(start || isoDay());
  const days = [0, 1, 2, 3, 4, 5].map(i => addDays(start, i)), end = days.at(-1), nowWk = start <= isoDay() && isoDay() <= addDays(start, 6), anchor = nowWk ? isoDay() : start;
  el.innerHTML = `<header class="phead">${o.title ? '' : `<a class="back" href="#/schedule" aria-label="חזרה">${icon('back', 20)}</a>`}<h1 class="grow">${o.title || 'לוח שיבוץ'}</h1><a class="btn primary sm wzbtn" href="#/wizard/${start}">${icon('star', 16)} הקוסם</a></header>
    ${rangeBar('w', nowWk)}
    <div class="monthbar"><button id="wp" aria-label="שבוע קודם">${icon('back', 18)}</button><b>${dm(start)} – ${dm(end)}</b><button id="wn" aria-label="שבוע הבא">${icon('chev', 18)}</button></div>
    <div id="db"><div class="skel tall"></div></div>`;
  bindRange(el, 'w', anchor);
  $('#wp').onclick = () => replaceHash('#/dispatch/' + addDays(start, -7));
  $('#wn').onclick = () => replaceHash('#/dispatch/' + addDays(start, 7));
  const [{ data: people }, { data: wds }, { data: abs }, { data: projects }, { data: drones }, SV, { data: gates }] = await Promise.all([
    sb.from('profiles').select('id,full_name,role,is_pilot').eq('is_active', true).order('full_name'),
    sb.from('work_days').select('id,day,status,night,day_type,site_arrival,site_end,project_id,crew_lead_id,drone_id,report_time,gust_max,weather_alerted,projects(name,site_id),work_day_crew(user_id,confirmed_at,cant_come_at,cant_come_reason)').gte('day', start).lte('day', end).neq('status', 'cancelled'),
    sb.from('absences').select('user_id,kind,date_from,date_to,status').neq('status', 'rejected').lte('date_from', end).gte('date_to', start),
    sb.from('projects').select('id,name,status_label,monday_group,closed_summary,planned_from,planned_to,pulses,site_id').or('monday_group.is.null,monday_group.neq.group_mm5052gw').order('name').then(r => ({ ...r, data: (r.data || []).filter(isOpenProject) })),
    sb.from('equipment').select('id,name,health').eq('kind', 'drone'),
    specVisits(start, end),
    sb.rpc('day_gates', { p_from: start, p_to: end }).then(r => r, () => ({ data: [] })),   // שער הכשירות האחד (db/340): חסום ולמה, לכל יום עם רחפן
  ]);
  const GT = new Map((gates || []).map(g => [g.work_day_id, g]));
  const svOn = d => SV.filter(v => v.visit_date === d).sort((a, b) => (a.visit_time || '99') < (b.visit_time || '99') ? -1 : 1);
  // כל המאפיינים (db/165), בשם פרטי: "טל ואוריאל"
  const svWho = v => heAnd((v.visit_with?.length ? v.visit_with : v.visit_by ? [v.visit_by] : []).map(u => ((people || []).find(p => p.id === u)?.full_name || '').split(' ')[0]).filter(Boolean));
  const svShort = v => (v.name || '').split(/\s[—–-]\s/)[0].trim();
  const svChip = v => `<a class="dchip spec ${svDone(v) ? 'done' : ''}" href="#/site/${esc(v.slug)}" title="סיור אפיון · ${esc([v.name, svWho(v)].filter(Boolean).join(' · '))}">${icon('clipboard', 12)}${esc([v.visit_time ? String(v.visit_time).slice(0, 5) : '', svShort(v).slice(0, 14), svWho(v)].filter(Boolean).join(' · '))}</a>`;
  const svRow = () => SV.length ? `<tr class="svrow"><th class="who">סיורי אפיון</th>${days.map(d => `<td class="${d === isoDay() ? 'today' : ''}">${svOn(d).map(svChip).join('')}</td>`).join('')}</tr>` : '';
  // "לשבץ" — פעם אחת לכל פרויקט, בראש המסך (לא כרטיס בכל יום): ימי עבודה בטווח מהיום והלאה שמחוץ לימים שכבר משובצים.
  // חור בין ימים משובצים = החלטה (יום שבוטל), לא "חסר". עמודות הימים מציגות רק ימי שטח אמיתיים
  const t0 = isoDay(), wk = d => new Date(d + 'T12:00').getDay() < 5;
  const cand = (projects || []).filter(x => days.some(d => d >= t0 && wk(d) && inPulse(x, d)));
  const { data: cdays } = cand.length ? await sb.from('work_days').select('project_id,day').in('project_id', cand.map(x => x.id)).neq('status', 'cancelled') : { data: [] };   // כל סוגי הימים (גם טסטים/תיאום) = ביצוע
  const needP = cand.map(x => {
    const ds = (cdays || []).filter(w => w.project_id === x.id).map(w => w.day).sort(), lo = ds[0], hi = ds.at(-1), miss = [];
    for (let d = x.planned_from >= t0 ? x.planned_from : t0; d <= (x.planned_to || x.planned_from); d = addDays(d, 1)) if (wk(d) && inPulse(x, d) && (!lo || d < lo || d > hi)) miss.push(d);
    return { x, d: miss[0], n: miss.length };
  }).filter(n => n.n).sort((a, b) => a.d < b.d ? -1 : 1);
  // סיכום השבוע בשורה אחת (מידע — כל אחד מהפריטים נמצא בלוח שמתחת)
  const live = (wds || []).filter(w => w.status !== 'cancelled'), ppl = new Set(live.flatMap(w => [w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)]).filter(Boolean));
  const unc = live.filter(w => w.status === 'planned' && w.day >= t0).reduce((n, w) => n + (w.work_day_crew || []).filter(c => c.user_id !== w.crew_lead_id && !c.confirmed_at && !c.cant_come_at).length, 0);
  const sumLine = () => live.length ? `<div class="dsum"><b>${live.length}</b> ימי שטח · <b>${ppl.size}</b> אנשים${needP.length ? ` · <b>${needP.length}</b> לשבץ` : ''}${unc ? ` · <b>${unc}</b> לא אישרו הגעה` : ''}</div>` : '';
  const needStrip = () => sumLine() + (needP.length ? `<div class="dneed">${needP.map(n => `<button type="button" class="dline need" data-sch="${n.x.id}" data-d="${n.d}"><span class="grow"><b>${esc(n.x.name)}</b><small>${dm(n.x.planned_from)}${n.x.planned_to && n.x.planned_to !== n.x.planned_from ? '–' + dm(n.x.planned_to) : ''} · ${n.n === 1 ? 'יום אחד חסר' : n.n + ' ימים חסרים'}</small></span><span class="pill warn">לשבץ</span></button>`).join('')}</div>` : '');
  const bindNeed = () => $$('[data-sch]', el).forEach(b => b.onclick = () => { location.hash = `#/p/${b.dataset.sch}/sch/${b.dataset.d}`; });
  const onWeek = p => (wds || []).some(w => w.crew_lead_id === p.id || (w.work_day_crew || []).some(c => c.user_id === p.id));
  // מי שעובד השבוע — למעלה; אחריו מטיסים פנויים; אחריו השאר (לשיבוץ בלחיצה על תא ריק)
  const staff = (people || []).filter(p => ['crew', 'crew_lead', 'ops_manager'].includes(p.role) || onWeek(p))
    .sort((a, b) => (onWeek(b) - onWeek(a)) || ((b.is_pilot === true) - (a.is_pilot === true)));
  const cell = (p, d) => {
    const mine = (wds || []).filter(w => w.day === d && (w.crew_lead_id === p.id || (w.work_day_crew || []).some(c => c.user_id === p.id)));
    const a = (abs || []).find(x => x.user_id === p.id && x.date_from <= d && x.date_to >= d);
    const conflict = mine.length > 1 || (mine.length && a);
    return `<td class="${conflict ? 'conf' : ''} ${d === isoDay() ? 'today' : ''}" data-u="${p.id}" data-d="${d}">${a ? `<span class="dchip abs ${a.status === 'pending' ? 'pend' : ''}">${ABS[a.kind]}${a.status === 'pending' ? '?' : ''}</span>` : ''}
      ${mine.map(w => { const no = w.status === 'planned' && noCome(w, p.id);
        return `<span class="dchip ${w.status === 'done' ? 'done' : ''} ${w.weather_alerted ? 'wx' : ''} ${no ? 'no' : ''}" data-w="${w.id}" ${w.status === 'planned' ? `draggable="true" data-drag="${w.id}|${p.id}|${d}"` : ''} ${no ? 'data-da="1"' : ''} title="${esc(w.projects?.name || '')}${no ? ' · לא יכול להגיע' + (no.cant_come_reason ? ': ' + esc(no.cant_come_reason) : '') : ''}">${no ? 'לא יגיע · ' : ''}${esc((w.projects?.name || '').split(/[—–-]/)[0].trim().slice(0, 14))}${w.crew_lead_id === p.id ? leadMark() : ''}${dtTag(w)}${nightTag(w)}</span>`; }).join('')}</td>`;
  };
  // רענון אחרי שיבוץ: מריצים מחדש את המסך הנוכחי (לו״ז או לוח שיבוץ) — מוגדר לפני המסלול הצר, שגם הוא משתמש בו
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));
  function dnd(sel, target, drop) {
    $$('[data-drag]', el).forEach(c => { c.ondragstart = e => { e.stopPropagation(); e.dataTransfer.setData('text/plain', c.dataset.drag); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); };
      c.ondragend = () => { el.classList.remove('dragging'); $$('.dropok', el).forEach(x => x.classList.remove('dropok')); }; });
    $$(sel, el).forEach(td => { td.ondragover = e => { e.preventDefault(); td.classList.add('dropok'); }; td.ondragleave = () => td.classList.remove('dropok');
      td.ondrop = e => { e.preventDefault(); td.classList.remove('dropok'); const src = e.dataTransfer.getData('text/plain'); if (src) drop(src, target(td)); }; });
  }
  // קישור עמוק מהתראה (לא יוכל להגיע / תחזית): #/dispatch/<day>/<work_day> → ניהול היום נפתח ישר
  const [, , d0, wid] = location.hash.split('/');
  if (/^[0-9a-f-]{36}$/.test(wid || '')) { replaceHash('#/dispatch/' + (d0 || ''), false); setTimeout(() => openAdmin(wid, reload), 60); }
  if (innerWidth < 700) return dayList();
  // פרויקטים שמתוכננים במאנדי השבוע ואין להם יום שטח — לחיצה = גיליון השיבוץ של הפרויקט מהיום הראשון שחסר
  // מחשב: שתי תצוגות — לפי אנשים (מי איפה) או לפי פרויקטים (מה קורה בכל אתר). הבחירה נזכרת
  let view = 'people'; try { view = localStorage.getItem('dispatch:view') || 'people'; } catch { /* */ }
  const viewTabs = `<div class="tabs dview">${[['people', 'לפי אנשים'], ['proj', 'לפי פרויקטים']].map(([k, l]) => `<button type="button" data-view="${k}" aria-selected="${view === k}">${l}</button>`).join('')}</div>`;
  const bindView = () => $$('[data-view]', el).forEach(b => b.onclick = () => { try { localStorage.setItem('dispatch:view', b.dataset.view); } catch { /* */ } reload(); });
  if (view === 'proj') return projView();
  const conflicts = staff.flatMap(p => days.filter(d => (wds || []).filter(w => w.day === d && (w.crew_lead_id === p.id || (w.work_day_crew || []).some(c => c.user_id === p.id))).length > 1).map(d => `${p.full_name.split(' ')[0]} ב-${dm(d)}`));
  $('#db').innerHTML = `${viewTabs}${needStrip()}${conflicts.length ? `<button class="arow bad card-like" type="button" id="dconf"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>התנגשות שיבוץ</b><small>${esc(conflicts.join(' · '))}</small></span><span class="chev">${icon('chev', 18)}</span></button>` : ''}
    <div class="dwrap"><table class="dgrid"><thead><tr><th></th>${days.map(d => `<th class="${d === isoDay() ? 'today' : ''}" data-fday="${d}">${HE_D1[new Date(d + 'T12:00').getDay()]}<small>${dm(d)}</small></th>`).join('')}</tr></thead>
      <tbody>${svRow()}${staff.map(p => `<tr><th class="who">${esc(p.full_name.split(' ')[0])}${p.is_pilot ? ' <small>מטיס</small>' : ''}</th>${days.map(d => cell(p, d)).join('')}</tr>`).join('')}</tbody></table></div>`;
  bindView(); focusMark(el);
  { const c = $('td.conf', el), wr = $('.dwrap', el); if (c && wr) wr.scrollLeft += c.getBoundingClientRect().left - wr.getBoundingClientRect().left - wr.clientWidth / 2 + c.clientWidth / 2; }   // התנגשות: רק גלילה אופקית בתוך הלוח, בלי לקפוץ בדף
  const dc = $('#dconf', el); if (dc) dc.onclick = () => $('td.conf', el)?.scrollIntoView({ inline: 'center', block: 'center', behavior: 'smooth' });
  bindNeed();
  $$('.dchip[data-w]', el).forEach(c => c.onclick = e => { e.stopPropagation(); if (c.dataset.da) openAdmin(c.dataset.w, reload); else location.hash = '#/day/' + c.dataset.w; });
  // גרירה (מחשב): שבב ליום אחר באותה שורה = הזזת יום השטח · לאדם אחר באותו יום = החלפה (מי שנגרר עליו נכנס במקומו)
  dnd('td[data-u]', td => ({ u: td.dataset.u, d: td.dataset.d }), async (src, t) => {
    const [w, u, d] = src.split('|'), NM = x => (people || []).find(p => p.id === x)?.full_name.split(' ')[0] || '';
    if (t.d === d && t.u === u) return;
    if (t.d !== d && t.u !== u) return toast('גוררים ליום אחר באותה שורה, או לאדם אחר באותו יום');
    if (t.d === d) { const { error } = await sb.rpc('swap_crew', { w, out_u: u, in_u: t.u }); if (error) return toast(errText(error, 'ההחלפה לא נשמרה'), 5000); toast(`${NM(t.u)} במקום ${NM(u)} · שניהם קיבלו עדכון`, 2200, 'success'); return reload(); }
    if (new Date(t.d + 'T12:00').getDay() === 6) return toast('לא עובדים בשבת');
    const { error, cancelled } = await rpcWarn('move_day', { w, d: t.d }); if (cancelled) return; if (error) return toast(errText(error, 'היום לא הועבר'), 5000); toast(`הועבר ל-${HE_D1[new Date(t.d + 'T12:00').getDay()]} ${dm(t.d)} · הצוות קיבל עדכון`, 2200, 'success'); reload(); import('../lib/daytell.js').then(m => m.tellClient((wds || []).find(x => x.id === w)?.project_id, reload)).catch(() => {});
  });
  $$('td[data-u]', el).forEach(td => td.onclick = () => {
    const p = staff.find(x => x.id === td.dataset.u), d = td.dataset.d, mine = (wds || []).filter(w => w.day === d && (w.crew_lead_id === p.id || (w.work_day_crew || []).some(c => c.user_id === p.id)));
    sheet(`<h3>${esc(p.full_name)} · ${HE_D1[new Date(d + 'T12:00').getDay()]} ${dm(d)}</h3>
      ${mine.length ? `<div class="list">${mine.map(w => `<div class="lrow"><a class="grow" href="#/day/${w.id}" data-close><b>${esc(w.projects?.name || '')}</b><small>יום השטח</small></a><button class="chip" data-rm="${w.id}">הסרה מהיום</button></div>`).join('')}</div>` : ''}
      <label class="field">שיבוץ לפרויקט<select id="ap"><option value="">בחירת פרויקט…</option>${(projects || []).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
      <div class="row-btns"><button class="btn ghost" data-close>סגירה</button><button class="btn primary" id="ago">שיבוץ</button></div>`, (s, close) => {
      const go = $('#ago', s);
      go.onclick = async () => { const pid = $('#ap', s).value; if (!pid) return toast('בחרו פרויקט'); if (go.disabled) return; go.disabled = true;
        const { error } = await sb.rpc('assign_day', { p: pid, d, u: p.id }); if (error) { go.disabled = false; return toast(errText(error, 'השיבוץ לא נשמר — נסו שוב'), 5000); } close(); toast('שובץ — העובד קיבל הודעה'); reload(); };
      $$('[data-rm]', s).forEach(b => b.onclick = async () => { if (!(await confirmBox(`להסיר את ${p.full_name.split(' ')[0]} מהיום?`, { ok: 'הסרה', danger: true }))) return;
        const { error } = await sb.rpc('unassign_day', { w: b.dataset.rm, u: p.id }); if (error) return toast(errText(error, 'ההסרה לא נשמרה — נסו שוב')); toast('הוסר מהיום'); reload(); });
    });
  });

  // לפי פרויקטים: שורה לכל פרויקט שיש לו השבוע יום שטח. תא = יום השטח (שעה, צוות, רחפן, תחזית, מי לא יגיע). מה שחסר שיבוץ — בפס "לשבץ" למעלה
  function projView() {
    const NM = new Map((people || []).map(p => [p.id, p.full_name.split(' ')[0]])), DR = new Map((drones || []).map(x => [x.id, x]));
    const P = new Map((projects || []).map(x => [x.id, x]));
    const ids = [...new Set((wds || []).map(w => w.project_id))];
    const first = pid => (wds || []).filter(w => w.project_id === pid).map(w => w.day).sort()[0] || P.get(pid)?.planned_from || '9';
    const rows = ids.map(pid => ({ pid, x: P.get(pid) || { id: pid, name: (wds || []).find(w => w.project_id === pid)?.projects?.name || '' }, site: P.get(pid)?.site_id || (wds || []).find(w => w.project_id === pid)?.projects?.site_id })).sort((a, b) => first(a.pid) < first(b.pid) ? -1 : 1);
    const cellP = (r, d) => {
      const ws = (wds || []).filter(w => w.project_id === r.pid && w.day === d);
      if (!ws.length) return `<td class="dpempty ${d === isoDay() ? 'today' : ''}" data-pd="${r.pid}|${d}"></td>`;
      return `<td class="${d === isoDay() ? 'today' : ''}" data-pd="${r.pid}|${d}">${ws.map(w => { const crew = [...new Set([w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)].filter(Boolean))];
        const nc = w.status === 'planned' ? crew.filter(u => noCome(w, u)) : [], un = w.status === 'planned' ? (w.work_day_crew || []).filter(c => c.user_id !== w.crew_lead_id && !c.confirmed_at && !c.cant_come_at).length : 0, dr = DR.get(w.drone_id);
        return `<button type="button" class="dpday ${w.status === 'done' ? 'done' : w.status !== 'planned' ? 'live' : ''} ${nc.length ? 'no' : ''}" data-pw="${w.id}" data-st="${w.status}" ${w.status === 'planned' ? `draggable="true" data-drag="${w.id}|${r.pid}|${d}"` : ''}>
          <span class="row tight"><b class="grow">${w.report_time ? w.report_time.slice(0, 5) : w.status === 'done' ? 'בוצע' : '—'}${dtTag(w)}${nightTag(w)}</b>${r.site && w.status === 'planned' ? `<span data-wx="${r.site}|${wxKey(w)}"></span>` : ''}</span>
          <small>${crew.map(u => (noCome(w, u) ? `<s>${esc(NM.get(u) || '')}</s>` : esc(NM.get(u) || '')) + (u === w.crew_lead_id ? leadMark() : '')).join(' · ') || 'בלי צוות'}</small>
          ${dr ? `<small class="${GT.get(w.id)?.blocked ? 'bad' : ''}">${esc(dr.name)}${GT.get(w.id)?.blocked ? ' · ' + esc(GT.get(w.id).why || 'לא כשיר') : ''}</small>` : w.status === 'planned' ? '<small class="bad">בלי רחפן</small>' : ''}
          ${nc.length ? `<span class="pill bad">${nc.length > 1 ? nc.length + ' לא יגיעו' : 'לא יגיע'}</span>` : un ? `<span class="pill warn">${un} לא אישרו</span>` : ''}</button>`; }).join('')}</td>`;
    };
    const svCellP = d => `<td class="${d === isoDay() ? 'today' : ''}">${svOn(d).map(v => `<a class="dpday spec ${svDone(v) ? 'done' : ''}" href="#/site/${esc(v.slug)}"><b>${icon('clipboard', 13)}${esc(v.visit_time ? String(v.visit_time).slice(0, 5) : 'אפיון')}</b><small>${esc(svShort(v))}</small>${svWho(v) ? `<small>${esc(svWho(v))}</small>` : ''}</a>`).join('')}</td>`;
    $('#db').innerHTML = `${viewTabs}${needStrip()}${rows.length || SV.length ? `<div class="dwrap"><table class="dgrid dpgrid"><thead><tr><th></th>${days.map(d => `<th class="${d === isoDay() ? 'today' : ''}" data-fday="${d}">${HE_D1[new Date(d + 'T12:00').getDay()]}<small>${dm(d)}</small></th>`).join('')}</tr></thead>
      <tbody>${SV.length ? `<tr class="svrow"><th class="who">סיורי אפיון</th>${days.map(svCellP).join('')}</tr>` : ''}${rows.map(r => `<tr><th class="who"><a href="#/p/${r.pid}">${esc(r.x.name)}</a></th>${days.map(d => cellP(r, d)).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="empty-line">אין עבודות השבוע</div>'}`;
    bindView(); bindNeed(); focusMark(el);
    // גרירה ליום אחר באותה שורה (אותו פרויקט) = הזזת יום השטח
    dnd('td[data-pd]', td => { const [pid, d] = td.dataset.pd.split('|'); return { pid, d }; }, async (src, t) => {
      const [w, pid, d] = src.split('|'); if (t.d === d) return; if (t.pid !== pid) return toast('גוררים ליום אחר באותה שורה');
      if (new Date(t.d + 'T12:00').getDay() === 6) return toast('לא עובדים בשבת');
      const { error, cancelled } = await rpcWarn('move_day', { w, d: t.d }); if (cancelled) return; if (error) return toast(errText(error, 'היום לא הועבר'), 5000); toast(`הועבר ל-${HE_D1[new Date(t.d + 'T12:00').getDay()]} ${dm(t.d)} · הצוות קיבל עדכון`, 2200, 'success'); reload(); import('../lib/daytell.js').then(m => m.tellClient((wds || []).find(x => x.id === w)?.project_id, reload)).catch(() => {});
    });
    $$('[data-pw]', el).forEach(b => b.onclick = () => b.dataset.st === 'planned' ? openAdmin(b.dataset.pw, reload) : (location.hash = '#/day/' + b.dataset.pw));
    import('../lib/wx.js').then(m => m.fillWx($('#db'))).catch(() => {});
  }

  function dayList() {
    const NM = new Map((people || []).map(p => [p.id, p.full_name.split(' ')[0]]));
    const box = $('#db');
    box.innerHTML = needStrip() + days.map(d => {
      const dow = new Date(d + 'T12:00').getDay(), wd = (wds || []).filter(w => w.day === d);
      const ab = (abs || []).filter(a => a.date_from <= d && a.date_to >= d);
      const busy = new Map(); wd.forEach(w => new Set([w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)].filter(Boolean)).forEach(u => busy.set(u, (busy.get(u) || 0) + 1)));   // ראש צוות שגם בצוות = פעם אחת
      const sv = svOn(d), free = !wd.length && !ab.length && !sv.length;
      return `<section data-fday="${d}" class="dday ${d === isoDay() ? 'today' : ''} ${free ? 'free' : ''}"><div class="ddh"><b>${HE_D1[dow]} ${dm(d)}</b>${d === isoDay() ? '<span class="pill lime">היום</span>' : ''}${free ? '<span class="muted">פנוי</span>' : ''}<span class="grow"></span>${dow < 6 ? `<button class="hbtn" type="button" data-add="${d}" aria-label="שיבוץ">${icon('plus', 18)}</button>` : ''}</div>
        ${wd.map(w => { const crew = [...new Set([w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)].filter(Boolean))];
          const nc = w.status === 'planned' ? crew.filter(u => noCome(w, u)) : [], tag = nc.length ? 'button' : 'a';
          return `<${tag} class="dline ${w.status === 'done' ? 'done' : ''}" ${nc.length ? `type="button" data-da="${w.id}"` : `href="#/day/${w.id}"`}><span class="grow"><b>${esc(w.projects?.name || '')}${dtTag(w)}${nightTag(w)}</b><small>${crew.map(u => (noCome(w, u) ? `<s>${esc(NM.get(u) || '')}</s>` : esc(NM.get(u) || '')) + (u === w.crew_lead_id ? leadMark() : '') + ((busy.get(u) || 0) > 1 ? `<span class="dwarn" title="משובץ פעמיים" aria-label="משובץ פעמיים">${icon('alert', 14)}</span>` : '')).join(' · ') || 'בלי צוות'}${w.weather_alerted ? ' · רוח חריגה' : ''}</small></span>${nc.length ? `<span class="pill bad">${nc.length > 1 ? nc.length + ' לא יגיעו' : 'לא יגיע'}</span>` : w.status === 'done' ? '<span class="pill ok">בוצע</span>' : w.projects?.site_id ? `<span data-wx="${w.projects.site_id}|${d}"></span>` : ''}${pplBtn(w.project_id, w.projects?.name)}</${tag}>`; }).join('')}
        ${sv.map(v => `<a class="dline spec ${svDone(v) ? 'done' : ''}" href="#/site/${esc(v.slug)}"><span class="svic">${icon('clipboard', 16)}</span><span class="grow"><b>${esc(v.name)}<span class="svtag">אפיון</span></b>${v.visit_time || v.visit_by ? `<small>${esc([v.visit_time ? String(v.visit_time).slice(0, 5) : '', svWho(v)].filter(Boolean).join(' · '))}</small>` : ''}</span>${svDone(v) ? '<span class="pill ok">בוצע</span>' : ''}</a>`).join('')}
        ${ab.map(a => `<a class="dline abs" href="#/attendance/${a.user_id}/${a.date_from.slice(0, 7)}"><span class="grow"><small>${esc(NM.get(a.user_id) || '')}: ${ABS[a.kind]}${a.status === 'pending' ? ' (ממתין לאישור)' : ''}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}
</section>`;
    }).join('');
    focusMark(el); import('../lib/wx.js').then(m => m.fillWx(box)).catch(() => {});
    $$('.ddh', box).forEach(h => { const b = $('[data-add]', h); if (b) h.onclick = e => { if (!e.target.closest('[data-add]')) b.click(); }; });
    $$('[data-add]', box).forEach(b => b.onclick = () => assign(b.dataset.add));
    bindNeed();   // כל הטווח בגיליון אחד (ראש צוות, רחפן, תחזית) — לא יום-יום
    $$('[data-da]', box).forEach(b => b.onclick = () => openAdmin(b.dataset.da, reload));
    function assign(d, pre = '') {
      sheet(`<h3>שיבוץ · ${HE_D1[new Date(d + 'T12:00').getDay()]} ${dm(d)}</h3>
        <label class="field">פרויקט<select id="ap"><option value="">בחירת פרויקט…</option>${(projects || []).map(x => `<option value="${x.id}" ${x.id === pre ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <div class="field">מי<div class="chips">${staff.map(p => `<button type="button" class="chip" data-p="${p.id}" aria-pressed="false"><span>${esc(p.full_name.split(' ')[0])}</span><small class="why"></small></button>`).join('')}</div></div>
        <div class="row-btns"><button class="btn ghost" data-close>סגירה</button><button class="btn primary" id="ago">שיבוץ</button></div>`, (s2, close) => {
        $$('[data-p]', s2).forEach(c => c.onclick = () => c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true'));
        let AV = null;
        availability(d, d).then(av => { AV = av; $$('[data-p]', s2).forEach(c => { const why = av.person(c.dataset.p), wn = av.warn(c.dataset.p); if (why) { c.disabled = true; c.setAttribute('aria-pressed', 'false'); } $('.why', c).textContent = why || wn; c.classList.toggle('cwarn', !why && !!wn); }); }).catch(() => {});
        const go = $('#ago', s2);
        go.onclick = async () => {
          const pid = $('#ap', s2).value, us = $$('[data-p][aria-pressed="true"]', s2).map(c => c.dataset.p);
          if (!pid || !us.length) return toast('בחרו פרויקט ואנשים');
          if (go.disabled) return;
          const same = u => (wds || []).some(w => w.day === d && w.project_id === pid && (w.crew_lead_id === u || (w.work_day_crew || []).some(c => c.user_id === u)));
          if (AV && !await okDouble(us.map(u => [staff.find(p => p.id === u)?.full_name.split(' ')[0] || '', same(u) ? '' : AV.busy(u)]))) return;
          go.disabled = true; let n = 0;
          for (const u of us) { const { error } = await sb.rpc('assign_day', { p: pid, d, u }); if (error) { toast(errText(error, 'השיבוץ לא נשמר — נסו שוב'), 5000); if (n) { close(); reload(); } else go.disabled = false; return; } n++; }
          close(); toast(n > 1 ? `שובצו ${n} — קיבלו הודעה` : 'שובץ — העובד קיבל הודעה'); reload();
        };
      });
    }
  }
}

// ---------- טווח: שבוע (הלוח הקיים) · חודש · שנה (בקשה 033f8d3d) ----------
// שאילתה אחת לכל טווח (בדפים של 1000, מגבלת השרת), לא שאילתה לכל יום. אותם מקורות כמו בשבוע: ימי שטח שלא בוטלו + סיורי אפיון
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const mono = x => `<bdi dir="ltr" class="num">${x}</bdi>`;
const lastOfMonth = ym => isoDay(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0, 12));
const allRows = async q => { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await q().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if ((data || []).length < 1000) return out; } };
const wdRange = (from, to, sel) => allRows(() => sb.from('work_days').select(sel).gte('day', from).lte('day', to).neq('status', 'cancelled').order('day').order('id'));
const shortName = n => (n || '').split(/\s[—–-]\s/)[0].trim();
// יום שנלחץ בחודש: מסומן בשבוע שנפתח (בטלפון גם גלילה אליו). פעם אחת — ניווט אחר לא מסמן
let focusDay = '', RB = false;   // RB: הלוח החדש פעיל
function focusMark(el) {
  const d = focusDay; focusDay = ''; if (!d) return;
  $$(`[data-fday="${d}"]`, el).forEach(x => x.classList.add('dfocus'));
  const s = $(`section[data-fday="${d}"]`, el); if (s) requestAnimationFrame(() => s.scrollIntoView({ block: 'center' }));
}

// מתג שבוע/חודש/שנה + "היום" (מוסתר בתקופה של היום — visibility, בלי קפיצה)
function rangeBar(mode, isNow) {
  return `<div class="drange"><div class="tabs" role="tablist">${[['w', RB ? 'שבועיים' : 'שבוע'], ['m', 'חודש'], ['y', 'שנה']].map(([k, l]) => `<button type="button" role="tab" data-rg="${k}" aria-selected="${mode === k}">${l}</button>`).join('')}</div>
    <button type="button" class="btn ghost sm" data-rg="now"${isNow ? ' style="visibility:hidden" tabindex="-1" aria-hidden="true"' : ''}>היום</button></div>`;
}
function bindRange(el, mode, anchor) {
  const to = { w: d => '#/dispatch/' + d, m: d => '#/dispatch/m/' + d.slice(0, 7), y: d => '#/dispatch/y/' + d.slice(0, 4) };
  $$('[data-rg]', el).forEach(b => b.onclick = () => { const k = b.dataset.rg; if (k !== mode) replaceHash(k === 'now' ? to[mode](isoDay()) : to[k](anchor)); });
}

async function rangeView(el, mode, arg, o) {
  const t = isoDay();
  if (mode === 'm' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(arg)) arg = t.slice(0, 7);
  if (mode === 'y' && !/^\d{4}$/.test(arg)) arg = t.slice(0, 4);
  const isNow = arg === (mode === 'm' ? t.slice(0, 7) : t.slice(0, 4)), anchor = isNow ? t : mode === 'm' ? arg + '-01' : arg + '-01-01';
  const shift = n => mode === 'y' ? String(+arg + n) : isoDay(new Date(+arg.slice(0, 4), +arg.slice(5, 7) - 1 + n, 1, 12)).slice(0, 7);
  const unit = mode === 'm' ? 'חודש' : 'שנה', label = mode === 'm' ? `${MONTHS[+arg.slice(5, 7) - 1]} ${mono(arg.slice(0, 4))}` : mono(arg);
  el.innerHTML = `<header class="phead">${o.title ? '' : `<a class="back" href="#/schedule" aria-label="חזרה">${icon('back', 20)}</a>`}<h1 class="grow">${o.title || 'לוח שיבוץ'}</h1>${RB ? '' : `<a class="btn primary sm wzbtn" href="#/wizard/${sunday(anchor)}">${icon('star', 16)} הקוסם</a>`}</header>
    ${rangeBar(mode, isNow)}
    <div class="monthbar"><button id="rp" aria-label="${unit} קודם">${icon('back', 18)}</button><b>${label}</b><button id="rn" aria-label="${unit} הבא">${icon('chev', 18)}</button></div>
    <div id="db"><div class="skel tall"></div></div>`;
  bindRange(el, mode, anchor);
  $('#rp').onclick = () => replaceHash(`#/dispatch/${mode}/${shift(-1)}`);
  $('#rn').onclick = () => replaceHash(`#/dispatch/${mode}/${shift(1)}`);
  return mode === 'm' ? monthGrid(arg) : yearGrid(arg);
}

// חודש: לוח א׳–ש׳. בכל יום: פרויקט (שם קצר + כמה אנשים) וסיור אפיון. לחיצה על יום = השבוע שלו (העמקה: חץ החזרה מחזיר לחודש)
async function monthGrid(ym) {
  const t = isoDay(), first = ym + '-01', last = lastOfMonth(ym), g0 = sunday(first), g1 = addDays(sunday(last), 6);
  const [wds, SV] = await Promise.all([wdRange(g0, g1, 'id,day,status,project_id,crew_lead_id,projects(name),work_day_crew(user_id)'), specVisits(g0, g1)]);
  const box = $('#db'); if (!box) return;
  const by = new Map();
  wds.forEach(w => { const m = by.get(w.day) || new Map(), p = m.get(w.project_id) || { name: shortName(w.projects?.name), st: new Set(), crew: new Set() };
    p.st.add(w.status); [w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)].filter(Boolean).forEach(u => p.crew.add(u)); m.set(w.project_id, p); by.set(w.day, m); });
  const inM = d => d >= first && d <= last, mw = wds.filter(w => inM(w.day)), msv = SV.filter(v => inM(v.visit_date));
  const sum = mw.length || msv.length ? `<div class="dsum"><b>${mw.length}</b> ימי שטח · <b>${new Set(mw.map(w => w.project_id)).size}</b> פרויקטים${msv.length ? ` · <b>${msv.length}</b> סיורי אפיון` : ''}</div>` : '';
  const cells = []; for (let d = g0; d <= g1; d = addDays(d, 1)) cells.push(d);
  const MAX = 3, cell = d => {
    const ps = [...(by.get(d) || new Map()).values()], sv = SV.filter(v => v.visit_date === d), n = ps.length + sv.length, dow = new Date(d + 'T12:00').getDay();
    const chips = [...ps.map(p => { const st = p.st.size === 1 && p.st.has('done') ? 'done' : [...p.st].some(s => s !== 'planned' && s !== 'done') ? 'live' : '';
      return `<span class="mchip ${st}"><span class="mnm">${esc(p.name)}</span>${p.crew.size ? `<span class="mcr">${mono(p.crew.size)}</span>` : ''}</span>`; }),
      ...sv.map(v => `<span class="mchip spec"><span class="mnm">${esc(shortName(v.name))}</span></span>`)];
    return `<button type="button" class="mcell${inM(d) ? '' : ' out'}${d === t ? ' today' : ''}${dow === 6 ? ' sat' : ''}" data-go="${d}" aria-label="${HE_D1[dow]} ${dm(d)}${n ? ` · ${n} ${n === 1 ? 'פריט' : 'פריטים'}` : ''}">
      <span class="mdn">${mono(+d.slice(8, 10))}</span>${chips.slice(0, n > MAX ? MAX - 1 : MAX).join('')}${n > MAX ? `<span class="mmore">${mono('+' + (n - MAX + 1))}</span>` : ''}</button>`;
  };
  box.innerHTML = `${sum}<div class="mcal" role="grid"><div class="mhead">${HE_D1.map((x, i) => `<span${i === 6 ? ' class="sat"' : ''}>${x}</span>`).join('')}</div><div class="mbody">${cells.map(cell).join('')}</div></div>`;
  $$('[data-go]', box).forEach(b => b.onclick = () => { focusDay = b.dataset.go; try { sessionStorage.setItem('board:focus', b.dataset.go); } catch { /* */ } location.hash = '#/dispatch/' + b.dataset.go; });
}

// שנה: 12 חודשים. מספר גדול = ימי שטח, מתחת פרויקטים וסיורי אפיון, עוצמת הצבע לפי העומס. לחיצה = החודש
async function yearGrid(y) {
  const t = isoDay(), [wds, SV] = await Promise.all([wdRange(y + '-01-01', y + '-12-31', 'id,day,project_id'), specVisits(y + '-01-01', y + '-12-31')]);
  const box = $('#db'); if (!box) return;
  const M = MONTHS.map((n, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`, ws = wds.filter(w => w.day.startsWith(k));
    return { k, n, days: ws.length, proj: new Set(ws.map(w => w.project_id)).size, sv: SV.filter(v => (v.visit_date || '').startsWith(k)).length }; });
  const max = Math.max(1, ...M.map(m => m.days));
  const sum = wds.length || SV.length ? `<div class="dsum"><b>${wds.length}</b> ימי שטח · <b>${new Set(wds.map(w => w.project_id)).size}</b> פרויקטים${SV.length ? ` · <b>${SV.length}</b> סיורי אפיון` : ''}</div>` : '';
  box.innerHTML = `${sum}<div class="ygrid">${M.map(m => `<button type="button" class="ycell${m.k === t.slice(0, 7) ? ' now' : ''}${m.days ? '' : ' zero'}" data-ym="${m.k}" style="--h:${Math.round(m.days / max * 100)}%">
      <span class="ymn">${m.n}</span><b>${m.days ? mono(m.days) : '—'}</b><small>${m.days ? `${m.days === 1 ? 'יום שטח' : 'ימי שטח'} · ${mono(m.proj)} ${m.proj === 1 ? 'פרויקט' : 'פרויקטים'}${m.sv ? ' · ' : ''}` : ''}${m.sv ? `${mono(m.sv)} אפיון` : ''}</small></button>`).join('')}</div>`;
  $$('[data-ym]', box).forEach(b => b.onclick = () => { location.hash = '#/dispatch/m/' + b.dataset.ym; });
}
