// 403: לוגים של רחפנים (#/logs, #/logs/<רחפן>/<ראשון של השבוע> מהמשימה השבועית). 405: שותפים + מנהל התפעול בלבד (seesLogs / can_see_flight_logs).
// 405: לוגי רחפן בלבד (סיומות למטה, אותה רשימה ב-policy של הדלי), עד 50MB לקובץ. קובץ גדול = zip. שמירה שנתיים, אחר כך ארכיון (לא נמחק).
// לכל רחפן שטס בשבועיים האחרונים: ימי הטיסה, כמה קבצים עלו ומה סוכם. יום = קובצי הלוג (BIN / tlog / csv) + סיכום של ארבעה מספרים.
// הסיכום ממלא את יום השטח (טיסות, דקות אוויר) וסוגר את המשימה השבועית כשכל הימים סוכמו (drone_log_summary, db/403).
// פענוח הקבצים בשרת = שלב 2 (drone_logs.parse_status = pending). עד אז הסיכום ידני, מתוך הלוג.
// העלאה דרך התור (עובד בלי קליטה, קובץ גדול נשלח בחלקים). הסיכום נכנס לתור אחרי הקבצים, כך שהשרת רואה את הקובץ קודם.
import { sb, seesLogs, sheet, icon, $, $$, esc, toast, dm, isoDay, backBtn, haptic, enqueue, uid, cache } from '../lib/core.js';
import { errText } from '../lib/audit.js';

// ArduPilot: bin, log, tlog · PX4: ulg · DJI: txt (FlightRecord), dat · ייצוא: csv · zip של אלה
const FMT = { bin: 'bin', tlog: 'tlog', csv: 'csv', txt: 'txt', log: 'log', ulg: 'ulg', dat: 'dat', zip: 'zip' };
const MIME = { zip: 'application/zip', csv: 'text/csv', txt: 'text/plain', log: 'text/plain' };
const MAX = 50 * 1048576;
const extOf = n => String(n).includes('.') ? String(n).split('.').pop().toLowerCase() : '';
const fmtOf = n => FMT[extOf(n)] || 'other';
const ACCEPT = Object.keys(FMT).map(x => '.' + x).join(',');
export const badLog = f => !FMT[extOf(f.name)] ? 'לא קובץ לוג של רחפן' : f.size > MAX ? 'גדול מ-50MB · לדחוס ל-zip' : f.size === 0 ? 'קובץ ריק' : '';
const safe = n => String(n).normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'log.bin';   // הסיומת בסוף נשמרת (slice מהסוף)
const mb = b => b >= 1048576 ? `${(b / 1048576).toFixed(b >= 1e8 ? 0 : 1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`;

export async function renderLogs(el, drone = null, ws = null) {
  if (!seesLogs()) { el.innerHTML = '<div class="empty-line">לשותפים ולמנהל התפעול בלבד</div>'; return; }
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1 class="grow">לוגים של רחפנים</h1></header><div id="lg" class="stack lg"><div class="skel tall"></div><div class="skel"></div></div>`;
  const box = $('#lg', el);
  let L;
  try { const { data, error } = await sb.rpc('drone_log_status', { p_weeks: 2 }); if (error) throw error; L = data || []; cache.set('logs:status', L).catch(() => {}); }
  catch (e) { L = await cache.get('logs:status').catch(() => null); if (!L) { box.innerHTML = `<div class="empty-card"><span class="ei">${icon('alert', 24)}</span><span class="grow"><b>לא נטען</b><small>${esc(errText(e, 'בדקו קליטה'))}</small></span></div>`; return; } }
  const draw = () => {
    const flew = L.filter(d => d.days?.length), rest = L.filter(d => !d.days?.length);
    const open = d => d.days.filter(x => x.flights == null).length;
    box.innerHTML = (flew.length ? flew.map(d => `<section class="card lg-d${d.id === drone ? ' hl' : ''}" data-d="${d.id}">
        <div class="lg-h"><b class="grow">${esc(d.name)}</b>${open(d) ? `<span class="pill warn">${open(d) === 1 ? 'יום אחד לסכם' : `${open(d)} ימים לסכם`}</span>` : '<span class="pill ok">הכל סוכם</span>'}</div>
        <div class="list">${d.days.map(x => `<button type="button" class="lrow" data-day="${x.day}"><span class="datebox"><b>${+x.day.slice(8)}.${+x.day.slice(5, 7)}</b></span>
          <span class="grow"><b>${x.flights != null ? `${x.flights} טיסות · ${Math.round(x.air)} דק׳ אוויר` : 'חסר סיכום'}</b><small>${x.files ? `${x.files} קבצים` : 'אין קובץ'}${x.source === 'monday' ? ' · ממאנדי' : ''}</small></span>
          <span class="chev">${icon('chev', 16)}</span></button>`).join('')}</div></section>`).join('')
      : `<div class="empty-card"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>אין ימי טיסה בשבועיים האחרונים</b></span></div>`)
      + `<button type="button" class="addrow" id="lgadd">${icon('plus', 16)} לוג של יום אחר</button>`;
    $$('[data-day]', box).forEach(b => b.onclick = () => { const d = L.find(x => x.id === b.closest('[data-d]').dataset.d); dayForm(d, b.dataset.day); });
    $('#lgadd', box).onclick = () => pickDay(L);
    if (drone) $(`[data-d="${drone}"]`, box)?.scrollIntoView({ block: 'center' });
  };
  // יום שלא ברשימה (טיסת ניסוי, לוג מאוחר): רחפן + תאריך
  const pickDay = D => sheet(`<h3>לוג של יום אחר</h3><div class="chips" id="pkd">${D.map(d => `<button type="button" class="chip" data-v="${d.id}">${esc(d.name)}</button>`).join('')}</div>
      <label class="field">תאריך<input type="date" id="pkt" max="${isoDay()}" value="${isoDay()}"></label><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pko">המשך</button></div>`, (sh, close) => {
    let v = D.length === 1 ? D[0].id : null; if (v) $(`#pkd [data-v="${v}"]`, sh).setAttribute('aria-pressed', 'true');
    $$('#pkd [data-v]', sh).forEach(b => b.onclick = () => { v = b.dataset.v; $$('#pkd [data-v]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); });
    $('#pko', sh).onclick = () => { const t = $('#pkt', sh).value; if (!v || !t) return toast('רחפן ותאריך'); close(); dayForm(D.find(d => d.id === v), t); };
  });
  const dayForm = (d, day) => {
    const x = d.days.find(y => y.day === day) || { day, files: 0 };
    let files = [];
    sheet(`<h3>${esc(d.name)} · ${dm(day)}</h3>
      <label class="upl" id="lgf"><input type="file" id="lgfi" multiple accept="${ACCEPT}"><span>${icon('file', 18)} <b id="lgfn">${x.files ? `${x.files} קבצים כבר עלו · להוסיף` : 'קובצי הלוג של היום'}</b></span></label>
      <div class="small muted">קובצי לוג בלבד: <bdi dir="ltr">BIN · LOG · TLOG · ULG · DAT · TXT · CSV · ZIP</bdi> · עד 50MB לקובץ, גדול יותר = לדחוס ל-ZIP</div>
      <div class="sec"><b>סיכום מהלוג</b>
        <div class="row"><label class="field grow">טיסות<input id="lgfl" class="num-big" type="number" inputmode="numeric" min="0" max="200" value="${x.flights ?? ''}"></label>
        <label class="field grow">דקות אוויר<input id="lgam" class="num-big" type="number" inputmode="decimal" min="0" max="1440" step="0.1" value="${x.air ?? ''}"></label></div>
        <div class="row"><label class="field grow">סוללות<input id="lgbt" type="number" inputmode="numeric" min="0" max="200"></label></div>
        <label class="field">שגיאות / אירועים<textarea id="lger" rows="2" placeholder="ריק = לא היו"></textarea></label></div>
      <div class="km-err" id="lge" role="alert" hidden></div>
      <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="lgok">שמירה</button></div>`, (sh, close) => {
      const err = t => { const e = $('#lge', sh); e.textContent = t || ''; e.hidden = !t; if (t) haptic('warn'); };
      $('#lgfi', sh).onchange = e => {
        const all = [...e.target.files], bad = all.filter(badLog); files = all.filter(f => !badLog(f));
        $('#lgfn', sh).innerHTML = files.length ? files.map(f => `<bdi dir="ltr">${esc(f.name)} (${mb(f.size)})</bdi>`).join(' · ') : 'קובצי הלוג של היום';
        err(bad.length ? 'לא נוסף: ' + bad.map(f => `\u2066${f.name}\u2069 (${badLog(f)})`).join(' · ') : '');   // \u2066…\u2069 = שם קובץ משמאל לימין בתוך עברית
      };
      $('#lgok', sh).onclick = async e => {
        const fl = $('#lgfl', sh).value, am = $('#lgam', sh).value, bt = $('#lgbt', sh).value, er = $('#lger', sh).value.trim();
        if (!files.length && !x.files) return err('קודם קובץ הלוג של היום');
        if (fl === '' || am === '') return err('טיסות ודקות אוויר, מתוך הלוג');
        if (+fl === 0 && +am > 0) return err('דקות אוויר בלי טיסות');
        const btn = e.currentTarget; btn.disabled = true;
        try {
          for (const f of files) {
            const id = uid(), path = `${d.id}/${day}/${uid()}_${safe(f.name)}`;
            await enqueue({ kind: 'file', bucket: 'drone-logs', path, blob: f, type: MIME[extOf(f.name)] || 'application/octet-stream' });
            await enqueue({ kind: 'insert', table: 'drone_logs', row: { id, equipment_id: d.id, day, path, file_name: f.name.slice(0, 200), fmt: fmtOf(f.name), size_bytes: f.size } });
          }
          await enqueue({ kind: 'rpc', fn: 'drone_log_summary', args: { p_drone: d.id, p_day: day, p_flights: +fl, p_air: +am, p_batteries: bt === '' ? null : +bt, p_errors: er || null } });
        } catch (x2) { btn.disabled = false; return err(errText(x2, 'לא נשמר')); }
        Object.assign(x, { flights: +fl, air: +am, files: (x.files || 0) + files.length, source: 'summary' });
        if (!d.days.includes(x)) d.days.unshift(x);
        close(); haptic('success'); toast('נשמר · יום השטח מתעדכן מהלוג', 1800, 'success'); draw();
      };
    });
  };
  draw();
  if (drone && ws) { const d = L.find(x => x.id === drone), first = d?.days?.filter(x => x.day >= ws && x.flights == null).pop(); if (first) dayForm(d, first.day); }
}
