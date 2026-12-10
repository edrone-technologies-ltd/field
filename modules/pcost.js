// שיוך עלויות לפרויקט (#/pcost) ורווחיות פרויקט (#/pcost/p/<id>). שותפים בלבד (can_see_money, db/395).
// התור: המנוע (fin_cost_suggest, כל שעה) מציע פרויקט לכל תנועה. "שייך N" מאשר בלחיצה את כל ההצעות הבטוחות; השאר אחת-אחת (✓ / ✕ / אחר).
import { sb, $, $$, esc, icon, toast, sheet, backBtn, dm, ask } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const ils = n => n == null ? '—' : (n < 0 ? '−' : '') + '₪' + Math.abs(Math.round(Number(n))).toLocaleString('he-IL');
const SRC = { bank: 'בנק', card: 'כרטיס', expense: 'קבלה', clock: 'שעון', manual: 'ידני' };
const KIND = { labor: 'שכר', fuel: 'דלק', tolls: 'אגרות', parking: 'חניה', lodging: 'לינה', food: 'אוכל', materials: 'חומרים', subcontract: 'קבלן משנה', equipment: 'ציוד', overhead: 'תקורה', other: 'אחר' };
const TGT = { overhead: 'תקורה', excluded: 'לא לפרויקט', covered: 'מכוסה' };
const SURE = 80;   // ציון שמעליו "שייך הכל" מאשר בלחיצה אחת

export async function renderCostQueue(el) {
  el.innerHTML = `<header class="phead">${backBtn('#/expenses')}<h1 class="grow">שיוך עלויות</h1><button class="btn ghost sm" id="pcrun">רענון הצעות</button></header>
    <div id="pcb" class="stack lg"><div class="skel"></div></div>`;
  const reload = () => renderCostQueue(el);
  $('#pcrun').onclick = async e => { e.target.disabled = true; const { data, error } = await sb.rpc('fin_cost_suggest', {}); if (error) { e.target.disabled = false; return toast(errText(error)); }
    toast(data?.proposed || data?.auto ? `${(data.proposed || 0) + (data.auto || 0)} חדשות` : 'אין חדש'); reload(); };
  const { data: Q, error } = await sb.rpc('fin_cost_queue', { p_days: 90 });
  if (error) { $('#pcb').innerHTML = `<p class="muted">${esc(errText(error))}</p>`; return; }
  const pend = Q.pending || [], open = Q.open || [], st = Q.stats || {}, sure = pend.filter(x => (x.score || 0) >= SURE);
  const row = x => `<div class="lrow pcrow" data-id="${x.id}">
      <span class="grow"><b>${ils(x.amount)} · ${esc(x.label || SRC[x.type])}</b>
        <small>${dm(x.d)} · ${SRC[x.type]}${x.kind ? ' · ' + (KIND[x.kind] || '') : ''}</small>
        <span class="pcsug"><span class="pill lime">${x.target === 'project' ? esc(x.project || '') + (x.day ? ' · יום ' + dm(x.day) : '') : TGT[x.target] || ''}</span></span>
        ${x.ev ? `<small class="muted">${esc(x.ev)}</small>` : ''}</span>
      <span class="stack tight"><button class="chip" data-ok="${x.id}" aria-label="אישור">${icon('check', 16)}</button><button class="chip" data-no="${x.id}" aria-label="לא נכון">✕</button><button class="chip" data-other="${x.type}|${esc(x.sid)}">אחר</button></span></div>`;
  const orow = x => `<div class="lrow"><span class="grow"><b>${ils(x.amount)} · ${esc(x.label || SRC[x.type])}</b><small>${dm(x.d)} · ${SRC[x.type]} · אין יום שטח קרוב</small></span>
      <button class="chip" data-other="${x.type}|${esc(x.sid)}">שייך</button></div>`;
  $('#pcb').innerHTML = `
    ${st.total > 0 ? `<section class="pcacc"><div class="sh-row"><h3 class="sh">${st.pct ?? 0}% מהעלות משויך</h3><span class="more">${st.certain_pct ?? 0}% בוודאות · 90 יום</span></div>
      <div class="pcbar"><i style="width:${st.certain_pct || 0}%"></i><i class="lt" style="width:${Math.max(0, (st.pct || 0) - (st.certain_pct || 0))}%"></i></div></section>` : ''}
    ${sure.length ? `<button class="btn primary pcall" id="pcall">${icon('check', 18)} שייך ${sure.length} הוצאות · ${ils(sure.reduce((t, x) => t + Number(x.amount), 0))}</button>` : ''}
    ${pend.length ? `<section><div class="sh-row"><h3 class="sh">לאישור</h3><span class="count">${pend.length}</span></div><div class="list">${pend.map(row).join('')}</div></section>` : ''}
    ${open.length ? `<details class="fold"${pend.length ? '' : ' open'}><summary><span class="sh">בלי הצעה</span><span class="count">${open.length}</span></summary><div class="list">${open.map(orow).join('')}</div></details>` : ''}
    ${!pend.length && !open.length ? `<div class="empty">${icon('check', 28)}<b>הכל משויך</b></div>` : ''}`;
  const decide = async (ids, ok, b) => { if (b) b.disabled = true;
    const { data, error } = await sb.rpc('fin_cost_decide', { p_ids: ids, p_ok: ok });
    if (error) { if (b) b.disabled = false; return toast(errText(error)); }
    toast(ok ? (data > 1 ? `שויכו ${data}` : 'שויך') : 'לא יוצע שוב'); reload(); };
  const all = $('#pcall'); if (all) all.onclick = () => decide(sure.map(x => x.id), true, all);
  $$('[data-ok]', el).forEach(b => b.onclick = () => decide([+b.dataset.ok], true, b));
  $$('[data-no]', el).forEach(b => b.onclick = () => decide([+b.dataset.no], false, b));
  $$('[data-other]', el).forEach(b => b.onclick = () => { const [t, s] = b.dataset.other.split('|'); const x = pend.find(p => p.type === t && p.sid === s) || open.find(p => p.type === t && p.sid === s); assignSheet(x, t, s, Q.projects || [], reload); });
}

function assignSheet(x, type, sid, projects, done) {
  let tgt = 'project';
  sheet(`<h3>${ils(x?.amount)} · ${esc(x?.label || SRC[type])}</h3><small class="muted">${dm(x?.d)} · ${SRC[type]}</small>
    <div class="chips" id="pat">${[['project', 'פרויקט'], ['overhead', 'תקורה'], ['excluded', 'לא לפרויקט']].map(([k, t]) => `<button class="chip" data-t="${k}" aria-pressed="${k === tgt}">${t}</button>`).join('')}</div>
    <label class="field" id="pap">פרויקט<select id="pas"><option value="">בחירה</option>${projects.map(p => `<option value="${p.id}" ${p.id === x?.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="paw"> תמיד לספק הזה</label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pago">שמירה</button></div>`, (s, close) => {
    $$('[data-t]', s).forEach(b => b.onclick = () => { tgt = b.dataset.t; $$('[data-t]', s).forEach(y => y.setAttribute('aria-pressed', y === b)); $('#pap', s).hidden = tgt !== 'project'; });
    $('#pago', s).onclick = async () => {
      const pid = $('#pas', s).value || null; if (tgt === 'project' && !pid) return toast('בחרו פרויקט');
      const go = $('#pago', s); if (go.disabled) return; go.disabled = true;
      const { error } = await sb.rpc('fin_cost_assign', { p_type: type, p_id: sid, p_target: tgt, p_project: tgt === 'project' ? pid : null, p_always: $('#paw', s).checked });
      if (error) { go.disabled = false; return toast(errText(error)); }
      close(); toast('שויך'); done();
    };
  });
}

// ---------- רווחיות פרויקט ----------
export async function renderProjectPnl(el, id) {
  el.innerHTML = `<header class="phead">${backBtn('#/p/' + id)}<h1 class="grow">רווחיות</h1></header><div id="ppb" class="stack lg"><div class="skel"></div></div>`;
  const { data: R, error } = await sb.rpc('fin_project_pnl', { p: id });
  if (error) { $('#ppb').innerHTML = `<p class="muted">${esc(errText(error))}</p>`; return; }
  el.querySelector('h1').textContent = R.name ? `רווחיות · ${R.name}` : 'רווחיות';
  const tone = R.contribution_pct == null ? '' : R.contribution_pct < 15 ? 'bad' : R.contribution_pct < 30 ? 'warn' : 'ok';
  const kinds = Object.entries(R.by_kind || {}).sort((a, b) => b[1] - a[1]);
  const acc = R.accuracy_pct;
  $('#ppb').innerHTML = `
    <div class="kpis pcm"><div class="kpi"><b>${ils(R.revenue)}</b><span>הכנסה${R.revenue_basis === 'contract' ? ' · לפי מחיר' : R.revenue_basis === 'none' ? ' · אין' : ''}</span></div>
      <div class="kpi"><b>${ils(R.cost)}</b><span>עלות ישירה</span></div>
      <div class="kpi pcw"><b class="${tone}">${ils(R.contribution)}</b><span>תרומה${R.contribution_pct != null ? ` · ${R.contribution_pct}%` : ''}</span></div></div>
    <div class="kpis"><div class="kpi"><b>${R.field_days ?? 0}</b><span>ימי שטח</span></div><div class="kpi"><b>${R.crew_days ?? 0}</b><span>ימי אדם</span></div><div class="kpi"><b>${ils(R.cost_per_day)}</b><span>עלות ליום</span></div></div>
    ${acc != null ? `<section class="pcacc"><div class="sh-row"><h3 class="sh">${acc}% מהעלות משויך בוודאות</h3></div><div class="pcbar"><i style="width:${acc}%"></i></div></section>` : ''}
    ${R.pending_n ? `<a class="arow warn" href="#/pcost"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>${R.pending_n} הוצאות ממתינות לשיוך</b><small>${ils(R.pending)}</small></span><span class="chev">${icon('chev', 18)}</span></a>` : ''}
    <section><h3 class="sh">פירוט</h3><div class="menu">
      <div class="lrow"><span class="grow"><b>שכר</b><small>${R.labor_basis === 'clock' ? `משעון · ${R.clock_hours ?? 0} שעות` : R.labor_basis === 'attendance' ? 'מהנוכחות' : 'לא נמדד'}</small></span><b>${ils(R.labor)}</b></div>
      ${kinds.map(([k, v]) => `<div class="lrow"><span class="grow"><b>${KIND[k] || k}</b></span><b>${ils(v)}</b></div>`).join('')}</div></section>
    ${(R.lines || []).length ? `<details class="fold"><summary><span class="sh">תנועות</span><span class="count">${R.lines.length}</span></summary><div class="list">${R.lines.map(l => `<div class="lrow"><span class="grow"><b>${ils(l.amount)} · ${esc(l.label || KIND[l.kind] || '')}</b>
        <small>${dm(l.d)} · ${SRC[l.type]}${l.hours ? ` · ${l.hours} שעות` : ''} · ${l.state === 'proposed' ? 'ממתין' : { definite: 'ודאי', confirmed: 'אושר', likely: 'כלל', estimate: 'הערכה' }[l.conf]}</small></span>
        ${l.state === 'approved' ? `<button class="chip" data-rev="${l.id}">ביטול</button>` : ''}</div>`).join('')}</div></details>` : ''}`;
  $$('[data-rev]', el).forEach(b => b.onclick = async () => { const r = await ask('למה לבטל את השיוך?', { ok: 'ביטול שיוך' }); if (!r) return;
    const { error: e } = await sb.rpc('fin_cost_reverse', { p_id: +b.dataset.rev, p_reason: r }); if (e) return toast(errText(e)); toast('בוטל'); renderProjectPnl(el, id); });
}
