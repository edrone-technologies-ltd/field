// 210: הסכם שירות ברמת האתר + הזדמנויות בקבוצה (whitespace). צד ימין של הפרפר.
// עקרונות: שורה אחת "מועד הבא" במסך האתר ובגיליון האתר. גיליון אחד עם מינימום שדות, ממולא מהעסקה שזכתה.
// בכרטיס המסירה: שאלה אחת "חוזה חוזר?". בכרטיס הלקוח (שותפים): קיפול "הזדמנויות בקבוצה (N)" עם "פתח ליד" בנגיעה.
// כסף: רק לשותף, והשרת לא מחזיר אותו לאחרים. ה-cron (agreements_daily) פותח לבד משימת תיאום / עסקת חידוש / שטיפה חוזרת.
import { sb, isPartner, isRep, isManager, $, $$, esc, icon, toast, sheet, haptic, dm } from './core.js';
import { errText } from './audit.js';

const SVC = { wash: 'שטיפה', scan: 'סריקה', other: 'אחר' };
const MON = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יוני', 'יולי', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
const ST = { contract: ['בחוזה', 'ok'], served: ['משורת', 'ok'], pilot: ['פיילוט', 'lime'], lead: ['ליד פתוח', 'lime'], quoted: ['קיבל הצעה', 'warn'], lost: ['הפסדנו', 'muted'], untouched: ['לא נגענו', ''] };
const today = () => new Date().toLocaleDateString('en-CA');
const dmy = d => d ? `${dm(d)}.${String(d).slice(2, 4)}` : '';
const monTxt = d => d ? `${MON[+d.slice(5, 7) - 1]} ${d.slice(2, 4)}` : '';
const cadence = r => r.months?.length ? r.months.map(m => MON[m - 1]).join(', ') : r.every_months ? `כל ${r.every_months} חודשים` : '';
const live = r => r.implied || ['active', 'paused'].includes(r.status);
const canWrite = () => isManager() || isPartner() || isRep();

async function list(siteId) {
  const { data, error } = await sb.rpc('site_agreements', { p_site: siteId });
  return error ? null : (data || []);
}

// מועד הבא: "שטיפה · מרץ 27 · 1/2 ביקורים" + גוון (עבר = warn, בתוך 45 יום = lime)
function nextLine(r) {
  const t = today(), d = r.next_due;
  const when = r.open_project ? 'בתיאום' : r.status === 'paused' ? 'מושהה' : r.exhausted ? 'נוצלו כל הביקורים' : d ? monTxt(d) : r.expired ? 'ההסכם הסתיים' : '—';
  const tone = r.open_project ? 'lime' : !d ? (r.exhausted || r.expired ? 'warn' : 'muted') : d < t ? 'warn' : (new Date(d) - new Date(t)) / 864e5 <= 45 ? 'lime' : '';
  const sub = [SVC[r.service] || '', r.implied ? 'לפי עבודה' : r.kind === 'cycle' ? 'מחזור מומלץ' : 'חוזה',
    r.kind === 'contract' && r.visits_total ? `${r.visits_done || 0}/${r.visits_total} ביקורים` : '', r.last_done ? `אחרון ${dmy(r.last_done)}` : ''].filter(Boolean).join(' · ');
  return { when, tone, sub };
}

// שורת "מועד הבא" (מסך האתר, גיליון האתר). אין גישה / אין כלום ואין הרשאה — לא מוצג
export async function siteAgreementRow(box, siteId, { onChange } = {}) {
  if (!box || !siteId || !canWrite()) return;
  const R = await list(siteId);
  if (!box.isConnected || !R) return;
  const L = R.filter(live);
  const canAdd = (isManager() || isPartner()) && !L.some(r => !r.implied && r.status === 'active');
  if (!L.length && !canAdd) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="list agr-ls">${L.map((r, i) => { const n = nextLine(r);
      return `<button type="button" class="lrow agr-row" data-i="${i}"><span class="grow"><b>מועד הבא</b><small>${esc(n.sub)}</small></span><span class="pill ${n.tone}">${esc(n.when)}</span>${r.can_edit ? `<span class="chev">${icon('chev', 18)}</span>` : ''}</button>`; }).join('')}
    ${canAdd ? `<button type="button" class="lrow agr-add" id="agradd"><span class="grow muted">${icon('plus', 16)} הסכם שירות</span></button>` : ''}</div>`;
  const re = () => { siteAgreementRow(box, siteId, { onChange }); onChange?.(); };
  $$('[data-i]', box).forEach(b => b.onclick = () => { const r = L[+b.dataset.i]; if (r.can_edit) agreementSheet({ siteId, row: r.implied ? { ...r, kind: 'cycle', id: null } : r, onDone: re }); });
  $('#agradd', box) && ($('#agradd', box).onclick = () => agreementSheet({ siteId, onDone: re }));
}

// כרטיס המסירה: שאלה אחת. יש הסכם → שורת מועד הבא; אין → "חוזה חוזר?" (מי שיכול לשמור בלבד)
export async function handoffAsk(box, projectId, onChange) {
  if (!box || !projectId || !canWrite()) return;
  const { data: p, error } = await sb.rpc('agreement_prefill', { p_project: projectId });
  if (!box.isConnected || error || !p?.site_id) return;
  if (p.existing) {
    const R = await list(p.site_id); const r = (R || []).find(x => x.id === p.existing);
    if (!r || !box.isConnected) return;
    const n = nextLine(r);
    box.innerHTML = `<div class="ho-ln"><span class="muted">הסכם</span><span class="grow">${esc(cadence(r))} · מועד הבא ${esc(n.when)}</span></div>`;
    return;
  }
  if (!p.can_edit) return;
  box.innerHTML = `<div class="ho-ln agr-ask"><span class="muted">חוזה חוזר?</span><span class="grow"></span><button type="button" class="chip sm" id="agryes">כן, הסכם שירות</button></div>`;
  $('#agryes', box).onclick = () => agreementSheet({ siteId: p.site_id, projectId, prefill: p, onDone: () => { handoffAsk(box, projectId, onChange); onChange?.(); } });
}

// גיליון ההסכם. row = עריכה, אחרת חדש (ממולא מהעסקה שזכתה: agreement_prefill)
export async function agreementSheet({ siteId, row = null, projectId = null, prefill = null, onDone } = {}) {
  let p = prefill;
  if (!row?.id && !p) { const { data } = await sb.rpc('agreement_prefill', projectId ? { p_project: projectId } : { p_site: siteId }); p = data || {}; }
  if (!row?.id && p?.existing) { const r = ((await list(p.site_id || siteId)) || []).find(x => x.id === p.existing); if (r) row = r; }
  const x = row?.id ? row : { kind: row?.kind || 'contract', service: row?.service || p?.service || 'wash', every_months: row?.every_months || 12, starts_on: p?.starts_on || today(),
    visits_total: null, lead_days: 30, status: 'active', money: p?.money || null };
  const money = isPartner();
  const M = new Set(x.months || []);
  const seg = (id, opts, v) => `<div class="seg" id="${id}" role="group">${opts.map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === String(v)}">${l}</button>`).join('')}</div>`;
  sheet(`<h3>הסכם שירות</h3><div class="muted small">${esc([p?.site_name, p?.opp_title && p.opp_title !== p.site_name ? p.opp_title : '', x.payer?.name || p?.payer?.name].filter(Boolean).join(' · '))}</div>
    <div class="stack tight agr-f">
      ${seg('agk', [['contract', 'חוזה'], ['cycle', 'לפי עבודה']], x.kind)}
      ${seg('ags', [['wash', 'שטיפה'], ['scan', 'סריקה'], ['other', 'אחר']], x.service)}
      <div class="field"><span>תדירות</span><div class="chips" id="age">${[3, 6, 12].map(n => `<button type="button" class="chip" data-n="${n}" aria-pressed="${!M.size && x.every_months === n}">כל ${n} חודשים</button>`).join('')}
        <button type="button" class="chip" data-n="m" aria-pressed="${M.size > 0}">חודשים קבועים</button></div>
        <div class="chips agr-mon" id="agm" ${M.size ? '' : 'hidden'}>${MON.map((m, i) => `<button type="button" class="chip sm" data-m="${i + 1}" aria-pressed="${M.has(i + 1)}">${m}</button>`).join('')}</div></div>
      <div id="agc" class="stack tight" ${x.kind === 'cycle' ? 'hidden' : ''}>
        <div class="row2"><label class="field">התחלה<input id="ag1" type="date" value="${esc(x.starts_on || '')}"></label><label class="field">סיום<input id="ag2" type="date" value="${esc(x.ends_on || '')}"></label></div>
        <label class="field">ביקורים בחוזה<input id="agv" type="number" inputmode="numeric" min="1" max="120" value="${esc(x.visits_total ?? '')}" placeholder="למשל 2"></label></div>
      ${money ? `<details class="fold"${x.money ? ' open' : ''}><summary class="muted small">מחיר (שותפים)</summary><div class="row2">
        <label class="field">לביקור ₪<input id="agp" type="number" inputmode="decimal" min="0" value="${esc(x.money?.price_per_visit ?? '')}"></label>
        <label class="field">שנתי ₪<input id="aga" type="number" inputmode="decimal" min="0" value="${esc(x.money?.annual_value ?? '')}"></label></div></details>` : ''}
      <details class="fold"><summary class="muted small">עוד</summary><div class="stack tight">
        <label class="field">לפתוח תיאום כמה ימים לפני<input id="agl" type="number" inputmode="numeric" min="0" max="180" value="${esc(x.lead_days ?? 30)}"></label>
        ${row?.id ? seg('agst', [['active', 'פעיל'], ['paused', 'מושהה'], ['ended', 'הסתיים']], x.status === 'renewed' ? 'ended' : x.status) : ''}
        <label class="field">הערות<textarea id="agn" rows="2" maxlength="2000">${esc(x.notes || '')}</textarea></label></div></details>
    </div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="agok">שמור</button></div>`, (sh, close) => {
    const pick = id => $(`#${id} [aria-pressed="true"]`, sh)?.dataset.v;
    $$('.seg', sh).forEach(g => $$('button', g).forEach(b => b.onclick = () => { $$('button', g).forEach(y => y.setAttribute('aria-pressed', y === b)); haptic('tap');
      if (g.id === 'agk') $('#agc', sh).hidden = b.dataset.v === 'cycle'; }));
    $$('#age [data-n]', sh).forEach(b => b.onclick = () => { $$('#age [data-n]', sh).forEach(y => y.setAttribute('aria-pressed', y === b)); $('#agm', sh).hidden = b.dataset.n !== 'm'; });
    $$('#agm [data-m]', sh).forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
    $('#agok', sh).onclick = async e => {
      if (!navigator.onLine) return toast('שמירה דורשת קליטה', 2400, 'error');
      const ev = $('#age [aria-pressed="true"]', sh)?.dataset.n, months = ev === 'm' ? $$('#agm [aria-pressed="true"]', sh).map(b => +b.dataset.m) : null;
      if (!ev || (ev === 'm' && !months.length)) return toast('בחרו תדירות');
      const kind = pick('agk'), v = id => $(`#${id}`, sh)?.value?.trim() || '';
      const q = { id: row?.id || null, site_id: siteId || p?.site_id, opp_id: row?.id ? null : p?.opp_id || null, payer_client_id: x.payer?.id || p?.payer?.id || null,
        kind, service: pick('ags'), every_months: ev === 'm' ? null : +ev, months, starts_on: kind === 'contract' ? v('ag1') || null : row?.starts_on || null,
        ends_on: kind === 'contract' ? v('ag2') || null : null, visits_total: kind === 'contract' ? v('agv') || null : null, lead_days: v('agl') || null,
        status: row?.id ? pick('agst') || x.status : 'active', notes: v('agn') || null };
      if (money && (v('agp') || v('aga'))) q.money = { price_per_visit: v('agp') || null, annual_value: v('aga') || null, quote_id: p?.money?.quote_id || null };
      e.target.disabled = true;
      const { data, error } = await sb.rpc('agreement_save', { p: q }); e.target.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 3000, 'error');
      if (data?.ok === false) return toast((data.missing || []).map(m => m.label).join(', ') || 'לא נשמר', 2600, 'error');
      close(); haptic('success');
      const r = data?.row; toast(r?.next_due ? `נשמר · מועד הבא ${monTxt(r.next_due)}` : 'נשמר', 2200, 'success');
      onDone?.();
    };
  });
}

// ---------- הזדמנויות בקבוצה (שותפים) ----------
// רק לקבוצה / חברה שזכינו בה לפחות באתר אחד. ברשימה: מה שאפשר למכור (לא נגענו, הפסדנו מזמן, שירות צולב, חברה בלי אתר).
// כל השאר — שורת סיכום אחת. "פתח ליד" → ליד חדש (או הקיים) ומעבר אליו
export async function whitespaceFold(box, clientId) {
  if (!box || !clientId || !isPartner()) return;
  const { data: w, error } = await sb.rpc('group_whitespace', { p_client: clientId });
  if (!box.isConnected || error || !w?.won) { if (box.isConnected) box.innerHTML = ''; return; }
  const S = w.sites || [], C = (w.companies || []).filter(c => c.status === 'untouched');
  const open = S.filter(s => s.status === 'untouched' || s.status === 'lost'), cross = S.filter(s => s.cross);
  const n = open.length + cross.length + C.length;
  if (!n) { box.innerHTML = ''; return; }
  const cnt = k => S.filter(s => k.includes(s.status)).length;
  const sum = [[cnt(['contract']), 'בחוזה'], [cnt(['served']), 'משורתים'], [cnt(['lead', 'pilot']), 'בטיפול'], [cnt(['quoted']), 'קיבלו הצעה']].filter(([v]) => v).map(([v, l]) => `${v} ${l}`).join(' · ');
  const row = (key, name, sub, tone, lbl) => `<div class="lrow ws-row"><span class="grow"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    ${lbl ? `<span class="pill ${tone}">${esc(lbl)}</span>` : ''}<button type="button" class="chip sm" data-k="${esc(key)}">פתח ליד</button></div>`;
  box.innerHTML = `<details class="fold ws"><summary><span class="sh">הזדמנויות בקבוצה</span><span class="count">${n}</span></summary><div class="stack tight">
    ${sum ? `<small class="muted">${esc(w.root?.name || '')} · ${esc(sum)}</small>` : ''}
    <div class="list">${open.map(s => row(`s:${s.id}:wash`, s.name, s.company, 'muted', s.status === 'lost' ? 'הפסדנו' : '')).join('')}
      ${cross.map(s => row(`s:${s.id}:${s.cross}`, s.name, `${ST[s.status][0]} ב${s.cross === 'scan' ? 'שטיפה' : 'סריקה'}`, 'lime', SVC[s.cross])).join('')}
      ${C.map(c => row(`c:${c.id}:wash`, c.name, 'חברה בקבוצה · אין אתר רשום', '', '')).join('')}</div></div></details>`;
  $$('[data-k]', box).forEach(b => b.onclick = async e => {
    e.preventDefault(); if (!navigator.onLine) return toast('דורש קליטה', 2000, 'error');
    const [t, id, svc] = b.dataset.k.split(':'); b.disabled = true;
    const { data, error } = await sb.rpc('whitespace_open_lead', { p_site: t === 's' ? id : null, p_client: t === 'c' ? id : null, p_service: svc });
    b.disabled = false;
    if (error || !data?.id) return toast(errText(error, 'לא נפתח'), 2600, 'error');
    haptic('success'); toast(data.dup ? 'יש כבר ליד פתוח' : 'הליד נפתח', 1400, 'success'); location.hash = '#/opp/' + data.id;
  });
}
