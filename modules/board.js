// לוח שבועיים ומגש (מהדורת תפעול 7, rc187). מחליף את לוח השיבוץ השבועי והקוסם (מוסתרים, לא נמחקים: app_settings.dispatch.legacy_board=true מחזיר אותם).
// שורה לכל משאב מגביל: מטיס, כל רחפן, ו"בלי רחפן". עמודה לכל יום (א׳–ו׳) לשבועיים. משבצת = יום שטח בצבע הפרויקט + נקודת מוכנות:
//   בלי נקודה = הכל סגור · צהוב = פריט פתוח (לא אישר הגעה, ממצא כשירות רך) · אדום = רק רחפן / ביטוח / רישיון (החלטת אביחי 09/12) או רוח בסיכון.
// המוכנות מגיעה מהמנוע היחיד בשרת (day_ready, db/290 של rc186, אותו מנוע של "מוכן למחר") — לא מחושבת כאן.
// מגש "מחכים לשיבוץ": ימים שבוטלו ולא הועברו (בעדיפות), ימים שנשארו לפרויקט (צפי פחות מה שבוצע ומה שמשובץ), פרויקט פתוח בלי תאריך.
// הזזת יום → "להכין הודעה ללקוח?" — טיוטה בלבד. שום הודעה לא יוצאת בלי שהמנהל לוחץ שליחה בוואטסאפ שלו.
// שורה תחתונה: עמידה בתכנית ב-4 השבועות האחרונים (כולל ובלי מזג אוויר) וימים שאבדו לפי סיבה. בלי מ"ר ובלי כסף.
import { sb, $, $$, esc, icon, isoDay, dm, HE_D1, HE_DOW, toast, sheet, replaceHash, isOpenProject, leadMark, state } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { rpcWarn } from '../lib/movewarn.js';
import { dtTag, cancelWhy, CANCEL_R } from '../lib/daytype.js';
import { nightTag } from '../lib/night.js';
import { dayReadyList } from '../lib/readiness.js';

const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
const sunday = s => addDays(s, -new Date(s + 'T12:00:00').getDay());
const dow = d => new Date(d + 'T12:00').getDay();
const sd = d => `${HE_D1[dow(d)]} ${dm(d)}`;
const mono = x => `<bdi dir="ltr" class="num">${x}</bdi>`;
const first = n => String(n || '').split(' ')[0];
const pshort = n => String(n || '').split(/\s[—–·(]\s?/)[0].trim();
// בלי סוג ההיעדרות על המסך (מחלה = מידע רפואי): כל היעדרות = "לא זמין"
// צבע קבוע לכל פרויקט (פס בצד המשבצת בלבד, לא רקע מלא)
const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const inPulse = (x, d) => Array.isArray(x.pulses) && x.pulses.length > 1 ? x.pulses.some(([f, t]) => f <= d && d <= t) : !!x.planned_from && x.planned_from <= d && (x.planned_to || x.planned_from) >= d;
const ACTIVE = ['קביעת מועד', 'תואם - ממתין לביצוע', 'אושר מול לקוח', 'בביצוע'];
const RDY = new Map();   // day_ready לפי יום (נטען אחרי הציור, נשמר לציור הבא)
// v181: הצבעים הם הצבעים של rc186 (day_ready): אדום = color 'red' (חוסם קשיח או רוח מעל הסף, פתוחים), צהוב = יש פריט פתוח, בלי נקודה = הכל סגור / מאושר.
// הכל מהשרת, לא מחושב כאן. היעדרות: אחרי 300 אין "לא זמין" במוכנות (היא בבורר ובאזהרת ההעברה, לא כנקודה).
// תעודת גובה / הסמכות: בלי משקל (החלטת אביחי 09/12), לא נספרות.
const RED = i => i.st === 'open' && ['block', 'risk'].includes(i.lvl);

export async function renderBoard(el, start, o = {}, { rangeBar, bindRange, specVisits, openAdmin }) {
  const t0 = isoDay();
  start = sunday(start || t0);
  const W1 = [0, 1, 2, 3, 4, 5].map(i => addDays(start, i)), W2 = W1.map(d => addDays(d, 7)), days = [...W1, ...W2], end = days.at(-1);
  const isNow = start === sunday(t0);
  el.innerHTML = `<header class="phead">${o.title ? '' : `<a class="back" href="#/schedule" aria-label="חזרה">${icon('back', 20)}</a>`}<h1 class="grow">${o.title || 'לוח שיבוץ'}</h1></header>
    ${rangeBar('w', isNow)}
    <div class="monthbar"><button id="wp" aria-label="שבוע קודם">${icon('back', 18)}</button><b>${mono(dm(start))} – ${mono(dm(end))}</b><button id="wn" aria-label="שבוע הבא">${icon('chev', 18)}</button></div>
    <div id="db"><div class="skel tall"></div></div>`;
  bindRange(el, 'w', isNow ? t0 : start);
  $('#wp', el).onclick = () => replaceHash('#/dispatch/' + addDays(start, -7));
  $('#wn', el).onclick = () => replaceHash('#/dispatch/' + addDays(start, 7));

  const ok = r => { if (r.error) throw r.error; return r.data || []; };
  const P0 = sunday(t0), A0 = addDays(P0, -28), lo = start < t0 ? start : t0, hi = [end, addDays(t0, 20)].sort().at(-1);
  const [people, wds, abs, projects, drones, SV, past] = await Promise.all([
    sb.from('profiles').select('id,full_name,role,is_pilot').eq('is_active', true).order('full_name').then(ok),
    sb.from('work_days').select('id,day,status,night,day_type,report_time,site_arrival,site_end,project_id,crew_lead_id,drone_id,weather_alerted,projects(name,site_id),work_day_crew(user_id,confirmed_at,cant_come_at)').gte('day', lo).lte('day', hi).neq('status', 'cancelled').then(ok),
    sb.from('absences').select('user_id,kind,date_from,date_to,status').neq('status', 'rejected').lte('date_from', hi).gte('date_to', lo).then(ok),
    sb.from('projects').select('id,name,site_id,planned_from,planned_to,pulses,field_days_planned,status_label,monday_group,closed_summary,sites(name,buildings(specs(status,days_expected)))').or('monday_group.is.null,monday_group.neq.group_mm5052gw').order('name').then(r => ok(r).filter(isOpenProject)),
    sb.from('equipment').select('id,name,health,insurance_until,license_until').eq('kind', 'drone').order('name').then(ok),
    specVisits(start, end),
    sb.from('work_days').select('id,day,status,cancel_reason,day_type').gte('day', A0).lt('day', P0).then(ok),
  ]);
  const PJ = new Map(projects.map(p => [p.id, p]));
  const { data: pdays } = projects.length ? await sb.from('work_days').select('id,project_id,day,status,cancel_reason,cancel_note,rebooked_to,crew_lead_id,drone_id').in('project_id', projects.map(p => p.id)) : { data: [] };
  const box = $('#db', el); if (!box) return 'board';
  const NM = new Map(people.map(p => [p.id, first(p.full_name)])), DR = new Map(drones.map(x => [x.id, x]));
  const inWin = w => w.day >= start && w.day <= end;
  const crewOf = w => [...new Set([w.crew_lead_id, ...(w.work_day_crew || []).map(c => c.user_id)].filter(Boolean))];
  const pilots = people.filter(p => p.is_pilot);
  const PIL = new Set(pilots.map(p => p.id));
  const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));

  // ---------- המגש ----------
  const tray = [];
  const cut = addDays(t0, -30);
  (pdays || []).filter(w => w.status === 'cancelled' && !w.rebooked_to && w.day >= cut && w.cancel_reason !== 'client').forEach(w => {
    // יום שבוטל ולא הועבר, ואין לפרויקט יום עתידי שמחליף אותו
    const later = (pdays || []).some(x => x.project_id === w.project_id && x.status !== 'cancelled' && x.day > w.day);
    if (!later) tray.push({ kind: 'cx', id: w.id, pid: w.project_id, name: PJ.get(w.project_id)?.name, day: w.day, why: cancelWhy(w), sort: '0' + w.day });
  });
  projects.forEach(p => {
    if (tray.some(x => x.pid === p.id)) return;
    const ds = (pdays || []).filter(w => w.project_id === p.id && w.status !== 'cancelled');
    const done = ds.filter(w => w.status === 'done').length, fut = ds.filter(w => w.status !== 'done').length;
    const specD = (p.sites?.buildings || []).reduce((n, b) => { const s = [].concat(b.specs || [])[0]; return n + (s?.status === 'done' ? Number(s.days_expected || 0) : 0); }, 0);
    const exp = Number(p.field_days_planned) || specD || null;
    // ימים חסרים בטווח התאריכים (מהיום והלאה, א׳–ה׳), מחוץ לימים שכבר משובצים
    const dd = ds.map(w => w.day).sort(), a = dd[0], z = dd.at(-1), miss = [];
    if (p.planned_from) for (let d = p.planned_from >= t0 ? p.planned_from : t0; d <= (p.planned_to || p.planned_from); d = addDays(d, 1)) if (dow(d) < 5 && inPulse(p, d) && (!a || d < a || d > z)) miss.push(d);
    const n = exp != null ? Math.max(0, Math.ceil(exp - done - fut)) : miss.length;
    if (n > 0) tray.push({ kind: 'p', pid: p.id, name: p.name, n, from: p.planned_from, to: p.planned_to, d: miss[0] || null, sort: '1' + (miss[0] || p.planned_from || '9') });
    else if (!fut && !p.planned_from && ACTIVE.includes(p.status_label)) tray.push({ kind: 'p', pid: p.id, name: p.name, n: null, sort: '2' + p.name });
  });
  tray.sort((x, y) => x.sort < y.sort ? -1 : 1);

  // ---------- עמידה בתכנית: 4 שבועות שלמים ----------
  const weeks = [0, 1, 2, 3].map(i => addDays(A0, i * 7)).map(ws => {
    const ds = past.filter(w => w.day >= ws && w.day < addDays(ws, 7));
    const wx = ds.filter(w => w.status === 'cancelled' && w.cancel_reason === 'weather').length;
    return { ws, n: ds.length, ok: ds.filter(w => w.status === 'done').length, wx };
  });
  const N = weeks.reduce((s, w) => s + w.n, 0), OK = weeks.reduce((s, w) => s + w.ok, 0), WX = weeks.reduce((s, w) => s + w.wx, 0);
  const lost = CANCEL_R.map(([k, l]) => [l, past.filter(w => w.status === 'cancelled' && (w.cancel_reason || 'other') === k).length]).filter(x => x[1]);
  const notClosed = past.filter(w => !['done', 'cancelled'].includes(w.status)).length;
  if (notClosed) lost.push(['לא נסגר', notClosed]);
  const pct = (a, b) => b ? Math.round(a / b * 100) : null;
  const adh = () => N ? `<section class="badh" aria-label="עמידה בתכנית"><div class="badh-h"><b>עמידה בתכנית</b><small>4 שבועות</small></div>
    <div class="badh-row"><span class="badh-big">${mono(pct(OK, N) + '%')}</span><span class="badh-sub">${WX && N - WX ? `בלי מזג אוויר ${mono(pct(OK, N - WX) + '%')}` : ''}<small>${mono(OK)} מתוך ${mono(N)} ימים בוצעו</small></span>
      <span class="badh-wk">${weeks.map(w => `<span class="bw" title="${esc(`${dm(w.ws)}: ${w.ok} מתוך ${w.n}`)}"><span class="bwbar"><i style="block-size:${w.n ? Math.max(4, pct(w.ok, w.n)) : 0}%"></i></span><small>${mono(dm(w.ws))}</small></span>`).join('')}</span></div>
    ${lost.length ? `<div class="badh-lost"><small>ימים שאבדו</small>${lost.map(([l, n]) => `<span class="bl">${esc(l)} ${mono(n)}</span>`).join('')}</div>` : ''}</section>` : '';

  // ---------- משבצת ----------
  const winDays = wds.filter(inWin);
  const unconf = w => w.status === 'planned' && w.day >= t0 && (w.work_day_crew || []).some(c => c.user_id !== w.crew_lead_id && !c.confirmed_at);
  const cantCome = w => w.status === 'planned' && (w.work_day_crew || []).some(c => c.cant_come_at);
  const rdyOf = w => {
    if (w.status !== 'planned' || w.day < t0) return { lvl: '', why: [] };
    const r = RDY.get(w.id);
    if (!r) return { lvl: w.weather_alerted ? 'bad' : '', why: w.weather_alerted ? ['רוח בסיכון'] : [] };   // עד שהמנוע ענה
    const open = (r.items || []).filter(i => i.st === 'open'), why = [...open.filter(RED), ...open.filter(i => !RED(i))].map(i => i.t);
    return { lvl: r.color === 'red' ? 'bad' : r.color === 'yellow' ? 'warn' : '', why };
  };
  const whyTxt = w => { const { lvl, why } = rdyOf(w); return `<span data-why="${w.id}" class="${lvl}">${why.length ? ' · ' + esc(why[0]) + (why.length > 1 ? ` +${why.length - 1}` : '') : ''}</span>`; };
  const dot = w => {
    if (w.status !== 'planned' || w.day < t0) return '';
    const { lvl, why } = rdyOf(w);
    return `<span class="bdot ${lvl}" data-rdy="${w.id}" ${lvl ? `role="img" aria-label="${esc(why.join(' · '))}" title="${esc(why.join(' · '))}"` : 'aria-hidden="true"'}></span>`;
  };
  const chip = (w, row) => {
    const nm = pshort(w.projects?.name), st = w.status === 'done' ? 'done' : w.status !== 'planned' ? 'live' : '';
    const sub = row.k === 'drone' || row.k === 'none' ? crewOf(w).filter(u => PIL.has(u)).map(u => NM.get(u)).join(', ') : (DR.get(w.drone_id)?.name || '');
    return `<button type="button" class="bchip ${st}" style="--pc:${hue(w.project_id)}" data-w="${w.id}" data-st="${w.status}" ${w.status === 'planned' ? `draggable="true" data-drag="w|${w.id}|${row.id}|${w.day}"` : ''} title="${esc(w.projects?.name || '')}">
      <span class="bnm">${esc(nm)}${w.crew_lead_id === row.id ? leadMark() : ''}${dtTag(w)}${nightTag(w)}</span>${sub ? `<small>${esc(first(sub.split('(')[0]))}</small>` : ''}${dot(w)}</button>`;
  };
  const rows = [
    ...pilots.map(p => ({ k: 'pilot', id: p.id, label: first(p.full_name), sub: 'מטיס', has: w => crewOf(w).includes(p.id) })),
    ...drones.map(x => ({ k: 'drone', id: x.id, label: x.name.split('(')[0].trim(), sub: x.health === 'grounded' ? 'מקורקע' : 'רחפן', bad: x.health === 'grounded', has: w => w.drone_id === x.id })),
  ];
  if (winDays.some(w => !w.drone_id)) rows.push({ k: 'none', id: 'none', label: 'בלי רחפן', sub: '', has: w => !w.drone_id });
  const cellHtml = (row, d) => {
    const ws = winDays.filter(w => w.day === d && row.has(w)).sort((a, b) => (a.report_time || '') < (b.report_time || '') ? -1 : 1);
    const ab = row.k === 'pilot' ? abs.find(a => a.user_id === row.id && a.date_from <= d && a.date_to >= d) : null;
    const dbl = ws.filter(w => w.status !== 'done').length > 1;
    return `<td class="${d === t0 ? 'today' : ''}${d < t0 ? ' past' : ''}${dbl ? ' dbl' : ''}${dow(d) === 0 && d !== start ? ' wk2' : ''}" data-cell="${row.k}|${row.id}|${d}">${ab ? `<span class="babs">לא זמין${ab.status === 'pending' ? '?' : ''}</span>` : ''}${ws.map(w => chip(w, row)).join('')}</td>`;
  };
  const head = days.map(d => `<th class="${d === t0 ? 'today' : ''}${dow(d) === 0 && d !== start ? ' wk2' : ''}" data-fday="${d}">${HE_D1[dow(d)]}<small>${mono(dm(d))}</small></th>`).join('');
  const svOn = d => SV.filter(v => v.visit_date === d);
  const svRow = SV.length ? `<tr class="bsv"><th class="who">סיורי אפיון</th>${days.map(d => `<td class="${d === t0 ? 'today' : ''}${dow(d) === 0 && d !== start ? ' wk2' : ''}">${svOn(d).map(v => `<a class="bsvc" href="#/site/${esc(v.slug)}" title="${esc(v.name)}">${icon('clipboard', 12)}${esc(pshort(v.name).slice(0, 12))}</a>`).join('')}</td>`).join('')}</tr>` : '';
  const grid = () => `<div class="bwrap"><table class="bgrid"><thead><tr><th class="who"></th>${head}</tr></thead><tbody>${svRow}
    ${rows.map((r, i) => `<tr class="${r.k}${i && rows[i - 1].k !== r.k ? ' gsep' : ''}"><th class="who"><span>${esc(r.label)}</span><small class="${r.bad ? 'bad' : ''}">${esc(r.sub)}</small></th>${days.map(d => cellHtml(r, d)).join('')}</tr>`).join('')}</tbody></table></div>`;

  // ---------- מגש: HTML ----------
  const trayRow = (x, i) => `<div class="btray-i" draggable="true" data-drag="t|${i}" style="--pc:${hue(x.pid)}">
      <span class="grow"><b>${esc(pshort(x.name))}</b><small>${x.kind === 'cx' ? `בוטל ${mono(dm(x.day))}${x.why ? ' · ' + esc(x.why) : ''}` : x.n == null ? 'בלי תאריך' : `${x.n === 1 ? 'יום אחד' : mono(x.n) + ' ימים'}${x.from ? ` · ${mono(dm(x.from))}${x.to && x.to !== x.from ? '–' + mono(dm(x.to)) : ''}` : ''}`}</small></span>
      <button type="button" class="btn ${i === 0 ? 'primary' : 'ghost'} sm" data-ti="${i}">שיבוץ</button></div>`;
  const trayHtml = () => tray.length ? `<aside class="btray" aria-label="מחכים לשיבוץ"><div class="btray-h"><b>מחכים לשיבוץ</b><span class="count">${mono(tray.length)}</span></div>${tray.map(trayRow).join('')}</aside>` : '';
  const live = winDays.length, unc = winDays.filter(unconf).length;
  const sum = live ? `<div class="dsum"><b>${live}</b> ימי שטח${unc ? ` · <b>${unc}</b> עם הגעה לא מאושרת` : ''}</div>` : '';

  // ---------- טלפון: רשימה לפי יום ----------
  const phone = innerWidth < 900;
  const dayLine = w => {
    const pil = crewOf(w).filter(u => PIL.has(u)).map(u => NM.get(u)), dr = DR.get(w.drone_id);
    return `<div class="bline ${w.status === 'done' ? 'done' : ''}" style="--pc:${hue(w.project_id)}"><button type="button" class="grow bl-main" data-w="${w.id}" data-st="${w.status}"><b>${esc(pshort(w.projects?.name))}${dtTag(w)}${nightTag(w)}</b>
      <small>${esc([pil.join(', ') || (crewOf(w).length ? crewOf(w).map(u => NM.get(u)).join(', ') : 'בלי צוות'), dr ? dr.name.split('(')[0].trim() : 'בלי רחפן'].join(' · '))}${whyTxt(w)}</small></button>${dot(w)}
      ${w.status === 'planned' ? `<button type="button" class="hbtn" data-mv="${w.id}" aria-label="העברה ליום אחר">${icon('calendar', 18)}</button>` : ''}</div>`;
  };
  const phoneList = () => days.filter(d => dow(d) < 6 && (!isNow || d >= t0)).map(d => {
    const ws = winDays.filter(w => w.day === d), sv = svOn(d);
    if (!ws.length && !sv.length && d < t0) return '';
    return `<section class="bday ${d === t0 ? 'today' : ''}" data-fday="${d}"><div class="bday-h"><b>${HE_D1[dow(d)]} ${mono(dm(d))}</b>${d === t0 ? '<span class="pill">היום</span>' : ''}${!ws.length && !sv.length ? '<span class="muted">פנוי</span>' : ''}</div>
      ${ws.map(dayLine).join('')}${sv.map(v => `<a class="bline spec" href="#/site/${esc(v.slug)}"><span class="grow"><b>${icon('clipboard', 14)} ${esc(pshort(v.name))}</b><small>סיור אפיון</small></span></a>`).join('')}</section>`;
  }).join('');

  const draw = () => {
    box.innerHTML = phone ? `${trayHtml()}${sum}<div class="blist">${phoneList()}</div>${adh()}`
      : `${sum}<div class="bmain${tray.length ? ' has-tray' : ''}">${grid()}${trayHtml()}</div>${adh()}`;
    bind();
  };

  // ---------- פעולות ----------
  const dayOf = id => wds.find(w => w.id === id);
  const openDay = (id, st) => st === 'planned' ? openAdmin(id, reload) : (location.hash = '#/day/' + id);
  const offline = () => { if (navigator.onLine) return false; toast('צריך קליטה כדי לשנות את הלוח'); return true; };
  // הזזה: move_day (השרת בודק חסימות), ואז "להכין הודעה ללקוח?"
  async function moveTo(id, d) {
    const w = dayOf(id); if (!w || w.day === d || offline()) return;
    if (dow(d) === 6) return toast('לא עובדים בשבת');
    const { error, cancelled } = await rpcWarn('move_day', { w: id, d });
    if (cancelled) return;
    if (error) return toast(errText(error, 'היום לא הועבר'), 5000);
    toast(`הועבר ל${sd(d)} · הצוות קיבל עדכון`, 2200, 'success');
    clientMsg({ pid: w.project_id, name: w.projects?.name, siteId: w.projects?.site_id, from: w.day, to: d, at: w.site_arrival || w.report_time }, reload);
  }
  async function swapPilot(id, outU, inU) {
    if (offline()) return;
    const { error } = await sb.rpc('swap_crew', { w: id, out_u: outU, in_u: inU });
    if (error) return toast(errText(error, 'ההחלפה לא נשמרה'), 5000);
    toast(`${NM.get(inU)} במקום ${NM.get(outU)} · שניהם קיבלו עדכון`, 2200, 'success'); reload();
  }
  async function setDrone(id, drone) {
    const w = dayOf(id); if (!w || offline()) return;
    const x = drone && DR.get(drone);
    // חסימה קשיחה (החלטת אביחי): רחפן מקורקע / ביטוח / רישום שפג ליום הזה. השרת אוכף (set_day_drone, db/300); כאן רק הודעה מהירה
    if (x && x.health === 'grounded') return toast(`${x.name} מקורקע`, 4000);
    if (x && x.insurance_until && x.insurance_until < w.day) return toast(`${x.name}: הביטוח פג ב-${dm(x.insurance_until)}`, 4000);
    if (x && x.license_until && x.license_until < w.day) return toast(`${x.name}: הרישום פג ב-${dm(x.license_until)}`, 4000);
    const { error } = await sb.rpc('set_day_drone', { w: id, drone: drone || null });
    if (error) return toast(errText(error, 'לא נשמר — נסו שוב'), 5000);
    RDY.delete(id); toast(x ? `${x.name} ביום הזה` : 'הרחפן הוסר מהיום', 2000, 'success'); reload();
  }
  async function place(x, d) {
    if (offline()) return;
    if (dow(d) === 6) return toast('לא עובדים בשבת');
    if (x.kind === 'p') { location.hash = `#/p/${x.pid}/sch/${d}`; return; }   // גיליון השיבוץ של הפרויקט, עם התאריך שנבחר
    const { error, cancelled } = await rpcWarn('rebook_day', { w: x.id, d });
    if (cancelled) return;
    if (error) return toast(errText(error, 'היום לא הועבר'), 5000);
    toast(`נקבע ל${sd(d)} · הצוות קיבל עדכון`, 2200, 'success');
    const p = PJ.get(x.pid);
    clientMsg({ pid: x.pid, name: x.name, siteId: p?.site_id, from: x.day, to: d }, reload);
  }
  // בחירת יום (טלפון, או לחיצה במקום גרירה): הימים הקרובים עם עומס ומטיסים פנויים
  function pickDay(title, cur, go) {
    const opts = []; for (let d = t0 > start ? t0 : start; d <= hi && opts.length < 14; d = addDays(d, 1)) if (dow(d) < 6 && d !== cur) opts.push(d);
    const load = d => { const ws = wds.filter(w => w.day === d), busy = new Set(ws.flatMap(crewOf));
      const free = pilots.filter(p => !busy.has(p.id) && !abs.some(a => a.user_id === p.id && a.status === 'approved' && a.date_from <= d && a.date_to >= d)).length;
      return [ws.length ? `${ws.length === 1 ? 'יום שטח אחד' : ws.length + ' ימי שטח'}` : 'פנוי', pilots.length ? (free ? (free === 1 ? 'מטיס פנוי' : `${free} מטיסים פנויים`) : 'אין מטיס פנוי') : ''].filter(Boolean).join(' · '); };
    sheet(`<h3>${esc(title)}</h3><div class="list">${opts.map(d => `<button type="button" class="lrow" data-pd="${d}"><span class="grow"><b>${HE_DOW[dow(d)]} ${mono(dm(d))}</b><small>${esc(load(d))}</small></span><span class="chev">${icon('chev', 16)}</span></button>`).join('')}</div>
      <div class="row-btns"><button class="btn ghost" data-close>סגירה</button></div>`, (s, close) => {
      $$('[data-pd]', s).forEach(b => b.onclick = () => { close(); go(b.dataset.pd); });
    });
  }

  function bind() {
    $$('[data-w]', box).forEach(b => b.onclick = e => { e.stopPropagation(); openDay(b.dataset.w, b.dataset.st); });
    $$('[data-ti]', box).forEach(b => b.onclick = () => { const x = tray[+b.dataset.ti]; pickDay(`${pshort(x.name)} · לאיזה יום?`, x.day, d => place(x, d)); });
    $$('[data-mv]', box).forEach(b => b.onclick = () => { const w = dayOf(b.dataset.mv); pickDay(`${pshort(w?.projects?.name)} · להעביר ל…`, w?.day, d => moveTo(w.id, d)); });
    focusDay();
    if (phone) return;
    // גרירה: משבצת ליום אחר באותה שורה = הזזה · לשורה אחרת באותו יום = החלפת מטיס / רחפן · פריט מהמגש לכל משבצת = שיבוץ ליום הזה
    $$('[data-drag]', box).forEach(c => {
      c.ondragstart = e => { e.stopPropagation(); e.dataTransfer.setData('text/plain', c.dataset.drag); e.dataTransfer.effectAllowed = 'move'; box.classList.add('dragging'); };
      c.ondragend = () => { box.classList.remove('dragging'); $$('.dropok', box).forEach(x => x.classList.remove('dropok')); };
    });
    $$('td[data-cell]', box).forEach(td => {
      td.ondragover = e => { e.preventDefault(); td.classList.add('dropok'); };
      td.ondragleave = () => td.classList.remove('dropok');
      td.ondrop = e => { e.preventDefault(); td.classList.remove('dropok');
        const src = e.dataTransfer.getData('text/plain').split('|'), [k, rid, d] = td.dataset.cell.split('|');
        if (src[0] === 't') { const x = tray[+src[1]]; if (x) place(x, d); return; }
        const [, id, from, d0] = src;
        if (d === d0 && rid === from) return;
        if (d !== d0 && rid !== from) return toast('גוררים ליום אחר באותה שורה, או לשורה אחרת באותו יום');
        if (d !== d0) return moveTo(id, d);
        if (k === 'pilot') { if (!PIL.has(from)) return toast('גוררים ממטיס למטיס'); return swapPilot(id, from, rid); }
        if (k === 'drone' || k === 'none') { if (PIL.has(from)) return toast('גוררים מרחפן לרחפן'); return setDrone(id, k === 'none' ? null : rid); }
      };
    });
  }
  // יום שנלחץ בחודש: מסומן כאן
  function focusDay() { const d = sessionStorage.getItem('board:focus'); if (!d) return; sessionStorage.removeItem('board:focus');
    $$(`[data-fday="${d}"]`, box).forEach(x => x.classList.add('dfocus')); const s = $(`section[data-fday="${d}"]`, box); if (s) requestAnimationFrame(() => s.scrollIntoView({ block: 'center' })); }

  draw();
  // מוכנות מהשרת (day_ready, אותו מנוע של "מוכן למחר"): קריאה אחת לכל הטווח. הנקודות מתעדכנות במקום, בלי קפיצה
  const fill = () => { $$('[data-rdy]', box).forEach(s => { const w = dayOf(s.dataset.rdy); if (w) s.outerHTML = dot(w); });
    $$('[data-why]', box).forEach(s => { const w = dayOf(s.dataset.why); if (w) s.outerHTML = whyTxt(w); }); };
  const planned = winDays.filter(w => w.status === 'planned' && w.day >= t0);
  if (planned.length) {
    const ds = planned.map(w => w.day).sort(), L = await dayReadyList(ds[0], ds.at(-1)).catch(() => []);
    if (!box.isConnected) return 'board';
    for (const r of L) if (r && r.id) RDY.set(r.id, r);
    fill();
  }
  return 'board';
}

// "להכין הודעה ללקוח?" — טיוטה שאפשר לערוך, להעתיק או לפתוח בוואטסאפ של המנהל. האפליקציה לא שולחת כלום בעצמה.
export async function clientMsg(m, after) {
  let ct = null;
  if (m.siteId) { const { data } = await sb.from('sites').select('name,contact_name,contact_phone').eq('id', m.siteId).maybeSingle(); ct = data; }
  const me = first(state.profile?.full_name), who = first(ct?.contact_name);
  const site = ct?.name || String(m.name || '').split(/\s[—–·]\s/)[0].trim();
  const txt = `שלום${who ? ' ' + who : ''}, ${me ? `כאן ${me} מ-` : ''}E-Drone. יום העבודה ב${site} עבר מיום ${HE_DOW[dow(m.from)]} ${dm(m.from)} ליום ${HE_DOW[dow(m.to)]} ${dm(m.to)}${m.at ? `, הגעה בסביבות ${String(m.at).slice(0, 5)}` : ''}. אם התאריך לא מתאים, נשמח לשמוע. תודה!`;
  const digits = String(ct?.contact_phone || '').replace(/\D/g, '').replace(/^0/, '972');
  sheet(`<h3>להכין הודעה ללקוח?</h3>
    ${ct?.contact_phone ? `<div class="lrow"><span class="grow"><b>${esc(ct.contact_name || 'איש קשר באתר')}</b><small><bdi dir="ltr">${esc(ct.contact_phone)}</bdi></small></span></div>` : ''}
    <label class="field">הנוסח<textarea id="cm-t" rows="5" dir="rtl">${esc(txt)}</textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>לא עכשיו</button><button class="btn ghost" id="cm-copy">העתקה</button><button class="btn primary" id="cm-wa">וואטסאפ</button></div>`, (s, close) => {
    const val = () => $('#cm-t', s).value.trim();
    $('#cm-copy', s).onclick = async () => { try { await navigator.clipboard.writeText(val()); toast('הועתק', 1500, 'success'); } catch { toast('לא הועתק — סמנו והעתיקו ידנית'); } };
    // נפתח בוואטסאפ של המנהל עם הנוסח. השליחה עצמה — רק בלחיצה שלו שם
    $('#cm-wa', s).onclick = () => { window.open(`https://wa.me/${digits.length >= 11 ? digits : ''}?text=${encodeURIComponent(val())}`, '_blank', 'noopener'); close(); };
  });
  const sh = $('#sheet'); const obs = new MutationObserver(() => { if (sh.hidden) { obs.disconnect(); after?.(); } }); obs.observe(sh, { attributes: true, attributeFilter: ['hidden'] });
}
