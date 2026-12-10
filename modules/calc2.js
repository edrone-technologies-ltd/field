// מחשבון תמחור v2 (db/397). כל החישוב בשרת (calc_v2): שותף רואה רצפה, מטרה, תרומה ושורות עם נוסחה; נציג רואה מחיר מטרה בלבד.
// דלק: "דלק וחומרים" ליום בלבד, כולל דלק הרכב (אביחי 10/12). המרחק מוצג למידע, בלי עלות. אגרות: מתג.
// פרמטרים, פרויקטי ייחוס וכיול: שותפים בלבד. כיול = הצעה מפרויקטי ייחוס, שותף מאשר כל מקדם. המחשבון הקודם נשאר במתג עד אישור.
import { sb, $, $$, esc, nf, icon, sheet, toast, ask, isPartner } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const ils = n => n == null ? '—' : '₪' + nf(Math.round(n));
const dd = iso => iso ? new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' }) : '';
const TOG = [['lodging', 'לינה'], ['pilot', 'טייס שכור'], ['tolls', 'אגרות'], ['financing', 'מימון']];
const GRP = [['var', 'עלות משתנה'], ['ext', 'חריגים'], ['floor', 'נוסף ברצפה'], ['fixed', 'בסיס קבוע (במטרה)']];
// מצב פרמטר: ברירת מחדל / ידני / כויל מפרויקטי ייחוס
export const stateTxt = (state, n, at) => state === 'calibrated' ? `כויל מ-${nf(n)} פרויקטי ייחוס · ${dd(at)}` : state === 'manual' ? `עודכן ידנית · ${dd(at)}` : 'ברירת מחדל, עוד לא כויל';

// box: אלמנט ריק. s: האתר (id). days: ימי העבודה מהאפיון (null = הזנה). opts: אפשרויות הצעה (l, site). onOld: מעבר למחשבון הקודם (שותפים)
export async function calcCard(box, s, days, opts = [], onOld = null) {
  if (!box) return;
  const reopen = () => sheet(`<div class="card" id="price"></div><button class="btn ghost block" data-close>סגירה</button>`, () => calcCard($('#price'), s, days, opts, onOld));
  const head = sub => `<div class="row"><span class="mic">${icon('cash', 19)}</span><span class="grow"><b>הערכת מחיר</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span>
    ${isPartner() ? `<button class="hbtn" type="button" id="c2set" aria-label="פרמטרים">${icon('settings', 19)}</button>` : ''}</div>`;
  const st = { site: s.id, days: days || null, lodging: false, pilot: false, tolls: false, financing: false, km: null, trips: null, vehicles: null, nights: null, subcontract: null, price: null };
  let seq = 0, timer = null;
  function bindHead() { const g = $('#c2set', box); if (g) g.onclick = () => paramsSheet(reopen); }
  const req = () => Object.fromEntries(Object.entries(st).filter(([, v]) => v !== null && v !== '' && v !== undefined));
  const daysIn = () => `<label class="field c2days">ימי עבודה<input type="number" inputmode="decimal" data-in="days" value="${st.days ?? ''}" placeholder="0"></label>`;
  const bindIn = () => $$('[data-in]', box).forEach(i => i.oninput = () => { st[i.dataset.in] = i.value === '' ? null : Number(i.value); later(); });
  const run = async () => {
    const my = ++seq;
    if (!(st.days > 0)) { box.innerHTML = head('חסרים ימי עבודה') + daysIn(); bindHead(); bindIn(); $('[data-in=days]', box)?.focus({ preventScroll: true }); return; }
    const { data, error } = await sb.rpc('calc_v2', { p: req() });
    if (my !== seq) return;
    if (error) { box.innerHTML = head(esc(errText(error, 'החישוב נכשל'))); return bindHead(); }
    const a = document.activeElement, fk = box.contains(a) ? (a.dataset?.in ? `[data-in="${a.dataset.in}"]` : a.id ? '#' + a.id : '') : '';
    data.role === 'rep' ? drawRep(data) : drawPartner(data);
    if (fk) $(fk, box)?.focus({ preventScroll: true });   // הקלדה לא נקטעת בחישוב מחדש
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 280); };
  const togs = () => `<div class="chips c2tog" role="group" aria-label="תוספות">${TOG.map(([k, l]) => `<button type="button" class="chip sm" data-tg="${k}" aria-pressed="${!!st[k]}">${l}</button>`).join('')}</div>`;
  const bindTogs = () => $$('[data-tg]', box).forEach(b => b.onclick = () => { const k = b.dataset.tg; st[k] = !st[k]; if (k === 'lodging') { st.trips = null; st.nights = null; } b.setAttribute('aria-pressed', st[k]); later(); });

  function drawRep(r) {
    box.innerHTML = `${head(`${nf(r.days)} ימים`)}
      <div class="kpis c2k1"><div class="kpi"><b>${ils(r.target)}</b><span>מחיר לפני מע״מ</span></div><div class="kpi"><b>${ils(r.target_day)}</b><span>ליום</span></div></div>
      ${daysIn()}`;
    bindIn();   // v187: לנציג אין מתגים (השרת מתעלם מהם)
  }

  function drawPartner(r) {
    const I = r.in, M = r.month, low = r.below_floor, F = r.rates.field_day_state || {};
    const bal = M.need == null ? `החודש ${nf(M.days)} ימים · במחיר הזה העבודה לא תורמת לבסיס`
      : M.missing > 0 ? `החודש ${nf(M.days)} ימים, חסרים ${nf(M.missing)} לאיזון` : `החודש ${nf(M.days)} ימים · מאוזן`;
    const lines = GRP.map(([g, gl]) => { const L = r.lines.filter(x => x.grp === g); if (!L.length) return '';
      return `<div class="c2g"><small class="muted">${gl}</small>${L.map(x => `<details class="c2l"><summary><span class="grow">${esc(x.label)}</span><b>${ils(x.amt)}</b><span class="chev">${icon('chev', 14)}</span></summary><div class="c2f">${esc(x.f)}</div></details>`).join('')}</div>`; }).join('');
    const kmTxt = I.km == null ? '' : ` · ${nf(I.km)} ק״מ${I.km_src === 'site' ? ' (משוער)' : ''}`;
    box.innerHTML = `${head(`${nf(I.days)} ימים${kmTxt}`)}
      <div class="c2bal ${M.missing > 0 || M.need == null ? 'warn' : 'ok'}" id="c2bal">${bal}</div>
      <div class="kpis c2k">
        <div class="kpi"><b>${ils(r.target)}</b><span>מטרה<small>${ils(r.target_day)} ליום</small></span></div>
        <div class="kpi ${low ? 'c2low' : ''}" id="c2floor"><b>${ils(r.floor)}</b><span>רצפה<small>${ils(r.floor_day)} ליום</small></span></div>
        <div class="kpi"><b>${ils(r.contribution)}</b><span>תרומה<small>${r.contribution_pct == null ? '—' : nf(r.contribution_pct) + '%'} מהחודש</small></span></div></div>
      <label class="field c2price">מחיר מוצע לפני מע״מ<input type="number" inputmode="numeric" id="c2p" placeholder="${Math.round(r.target)}" value="${st.price ?? ''}"></label>
      ${low ? `<small class="c2warn">מתחת לרצפה ב-${ils(r.floor - r.price)}</small>` : ''}
      ${togs()}
      <div class="c2in">
        <label class="field">ימים<input type="number" inputmode="decimal" data-in="days" value="${st.days ?? ''}"></label>
        <label class="field">ק״מ לכיוון<input type="number" inputmode="numeric" data-in="km" value="${st.km ?? (I.km ?? '')}"></label>
        ${I.tolls ? `<label class="field">נסיעות<input type="number" inputmode="numeric" data-in="trips" value="${st.trips ?? I.trips}"></label>
        <label class="field">רכבים<input type="number" inputmode="numeric" data-in="vehicles" value="${st.vehicles ?? I.vehicles}"></label>` : ''}
        ${I.lodging ? `<label class="field">לילות<input type="number" inputmode="numeric" data-in="nights" value="${st.nights ?? I.nights}"></label>` : ''}
        <label class="field">קבלני משנה ₪<input type="number" inputmode="numeric" data-in="subcontract" value="${st.subcontract ?? ''}" placeholder="0"></label>
      </div>
      <div class="c2lines">${lines}</div>
      <div class="c2opts" id="c2opts"></div>
      <div class="row c2foot"><small class="grow muted">דלק וחומרים ₪${nf(r.rates.field_day)} ליום · ${esc(stateTxt(F.state, F.n, F.at))}</small>${onOld ? '<button class="chip sm" type="button" id="c2old">מחשבון קודם</button>' : ''}</div>`;
    bindHead(); bindTogs(); bindIn();
    $('#c2p', box).oninput = e => { st.price = e.target.value === '' ? null : Number(e.target.value); later(); };
    const o = $('#c2old', box); if (o) o.onclick = onOld;
    drawOpts();
  }

  // אפשרויות הצעה: מחיר מטרה לכל אפשרות באותם מתגים
  async function drawOpts() {
    const el = $('#c2opts', box); if (!el || !opts.length) return;
    const rows = await Promise.all(opts.map(async o => { const d = Math.ceil(o.site - 1e-3); if (d <= 0) return [o.l, null];
      const { data } = await sb.rpc('calc_v2', { p: { ...req(), days: d, price: undefined } }); return [o.l + ' · ' + d + ' ימים', data?.target]; }));
    if (!$('#c2opts', box)) return;
    el.innerHTML = `<div class="list optsum">${rows.map(([l, t]) => `<div class="lrow optrow"><span class="grow">${esc(l)}</span><b>${t == null ? '—' : ils(t)}</b></div>`).join('')}</div>`;
  }

  box.innerHTML = head(st.days ? 'מחשב…' : ''); bindHead();
  await run();
}

// ---------- פרמטרים: שותפים בלבד ----------
export async function paramsSheet(back) {
  const { data, error } = await sb.from('calc_params').select('key,value,label,unit,grp,ord,min_v,max_v,state,calibrated_n,updated_at').order('grp').order('ord');
  if (error || !data?.length) return toast('אין הרשאה לפרמטרים');
  const G = [['base', 'בסיס ומחיר'], ['field', 'דלק וחומרים'], ['travel', 'מרחק ואגרות'], ['ext', 'תוספות וחריגים']];
  const self = () => paramsSheet(back);
  sheet(`<h3>פרמטרי מחשבון</h3>
    <div class="row-btns c2acts"><button class="btn ghost" type="button" id="c2refs">פרויקטי ייחוס</button><button class="btn primary" type="button" id="c2recal">כייל מחדש</button></div>
    ${G.map(([g, gl]) => `<div class="c2g"><small class="muted">${gl}</small>${data.filter(x => x.grp === g).map(x => `
      <label class="field c2par"><span>${esc(x.label)}${x.unit ? ` <small class="muted">(${esc(x.unit)})</small>` : ''}</span>
        <input type="number" inputmode="decimal" step="any" data-k="${esc(x.key)}" value="${x.value}" min="${x.min_v ?? ''}" max="${x.max_v ?? ''}">
        <small class="muted c2st ${x.state === 'default' ? 'def' : ''}" data-at="${esc(x.key)}">${esc(stateTxt(x.state, x.calibrated_n, x.updated_at))}</small></label>`).join('')}</div>`).join('')}
    <button class="btn ghost block" data-close>סגירה</button>`, sh => {
    $$('[data-k]', sh).forEach(i => i.onchange = async () => {
      const { data: r, error: e } = await sb.rpc('calc_param_set', { p_key: i.dataset.k, p_value: Number(i.value) });
      if (e) return toast(errText(e, 'השמירה נכשלה'));
      const t = $(`[data-at="${i.dataset.k}"]`, sh); t.textContent = stateTxt(r.state, null, r.updated_at); t.classList.remove('def'); toast('נשמר');
    });
    $('#c2refs', sh).onclick = () => refsSheet(self);
    $('#c2recal', sh).onclick = () => recalSheet(self);
  }, { back });
}

// ---------- פרויקטי ייחוס: רשימת פרויקטים שהסתיימו + מתג ----------
export async function refsSheet(back) {
  const { data, error } = await sb.rpc('calc_ref_list');
  if (error) return toast(errText(error, 'אין הרשאה'));
  const self = () => refsSheet(back);
  const pct = v => v == null ? '—' : nf(v) + '%';
  const nref = data.filter(x => x.is_ref).length;
  sheet(`<h3>פרויקטי ייחוס</h3><div class="small muted">${nref ? `${nref} נבחרו. הכיול נעשה רק מהם.` : 'עוד לא נבחרו. בלי ייחוס, המקדמים נשארים ברירת מחדל.'}</div>
    <div class="list c2refs">${data.length ? data.map(x => `<div class="lrow c2ref">
      <span class="grow"><b>${esc(x.name)}</b><small>${esc([x.client, x.label].filter(Boolean).join(' · '))}</small>
        <span class="c2kv"><span>${x.days != null ? nf(x.days) + ' ימים' : 'ימים —'}</span><span>${ils(x.revenue)}</span><span>גולמי ${pct(x.gross_pct)}</span><span>כיסוי ${pct(x.coverage_pct)}</span></span>
        ${(x.flags || []).length ? `<span class="c2flags">${x.flags.map(f => `<span class="pill warn">${esc(f)}</span>`).join('')}</span>` : ''}
        ${x.is_ref && x.note ? `<small class="c2note">${esc(x.note)}</small>` : ''}</span>
      <button type="button" class="chip sm" data-ref="${x.id}" aria-pressed="${!!x.is_ref}">ייחוס</button></div>`).join('') : '<div class="empty-line">אין פרויקטים שהסתיימו</div>'}</div>
    <button class="btn ghost block" data-close>סגירה</button>`, sh => {
    $$('[data-ref]', sh).forEach(b => b.onclick = async () => {
      const on = b.getAttribute('aria-pressed') !== 'true'; let note = null;
      if (on) { note = await ask('למה זה פרויקט ייחוס?', { placeholder: 'בוצע כמו שצריך, נתונים מלאים', ok: 'סימון' }); if (!note?.trim()) return self(); }
      const { error: e } = await sb.rpc('calc_ref_set', { p_project: b.dataset.ref, p_ref: on, p_note: note });
      if (e) toast(errText(e, 'השמירה נכשלה'));
      self();
    });
  }, { back });
}

// ---------- כייל מחדש: מוצע מול נוכחי, אישור לכל מקדם ----------
export async function recalSheet(back) {
  const { data, error } = await sb.rpc('calc_recal');
  if (error) return toast(errText(error, 'אין הרשאה'));
  const self = () => recalSheet(back);
  const fmt = v => v == null ? '—' : nf(v);
  sheet(`<h3>כייל מחדש</h3><div class="small muted">${data.refs ? `לפי ${nf(data.refs)} פרויקטי ייחוס. שום ערך לא משתנה בלי אישור.` : 'עוד לא נבחרו פרויקטי ייחוס.'}</div>
    <div class="list c2recal">${data.rows.map(r => { const can = r.key && r.proposed != null && r.n > 0 && Number(r.proposed) !== Number(r.current);
      return `<div class="lrow"><span class="grow"><b>${esc(r.label)}</b><small>${esc(r.basis)}${r.n ? ` · ${nf(r.n)} פרויקטים` : ''}</small>
        <span class="c2kv">${r.key ? `<span>נוכחי ${fmt(r.current)}</span>` : ''}<span><b>${r.key ? 'מוצע' : 'בפועל'} ${fmt(r.proposed)}</b></span>${r.key ? `<span>${esc(stateTxt(r.state))}</span>` : ''}</span></span>
        ${can ? `<button type="button" class="btn primary sm" data-ok="${esc(r.key)}">אישור</button>` : ''}</div>`; }).join('')}</div>
    <button class="btn ghost block" data-close>סגירה</button>`, sh => {
    $$('[data-ok]', sh).forEach(b => b.onclick = async () => {
      b.disabled = true;
      const { error: e } = await sb.rpc('calc_recal_apply', { p_key: b.dataset.ok });
      if (e) { b.disabled = false; return toast(errText(e, 'האישור נכשל')); }
      toast('עודכן'); self();
    });
  }, { back });
}
