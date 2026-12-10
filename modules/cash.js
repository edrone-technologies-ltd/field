// כסף · תזרים (כ-cash, ממשק): #/cash (תזרים), #/cash/bank (בנק, cashbank.js), #/cash/floor (רצפה ומעטפות), #/cash/books (לרו"ח).
// שותפים בלבד (isPartner; השער ב-app.js מחזיר לבית בשקט, והשרת חוסם כל קריאה ב-can_see_money()). מקור: db/376, 375, 380.
// אב-טיפוס ועיצוב: ~/edrone-wt/cash-design (CONCEPT.md, DATA_CONTRACT.md). החלטות אביחי 10/12: רצפה מדורגת (אדום = החלטה 14, "כסף שלנו", יעד כרית),
// במחשב בלי לוח 13 עמודות (רק השבוע הנבחר, כמו בטלפון), הזמן משמאל לימין, יתרה יומית בתצוגה שבועית (השפל = היום הנמוך), צנרת = מתג,
// קו "אם כולם היו משלמים בזמן", פס טווח מ-P90, דיוק התחזית.
// ליים אחד במסך: "לשמור" במה-אם, אחרת "לנסות" של מה לעשות עכשיו, אחרת העלאת קובץ ראשון. אדום רק מתחת לרצפה ולקו הרצפה.
import { sb, state, $, esc, icon, toast, haptic, sheet, noteErr, replaceHash, enqueue, isPartner, backBtn, skeleton } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { ring } from '../lib/viz.js';
import * as C from '../lib/cash.js';
import { notesBtn, bindNotes } from '../lib/cashnotes.js';
import * as P from '../lib/cashplan.js';

const { money, ils, D } = C;
const TABS = [['', 'תזרים'], ['bank', 'בנק'], ['floor', 'רצפה'], ['books', 'לרו״ח']];
const S = { sc: 'expected', pipe: false, sel: null, moves: {}, v: null, key: '', acc: null, A: null, over: {} };   // נשמר בין לשוניות (לא בכתובת)
const CK = k => `edrone-cash:${state.user?.id || ''}:${k}`;
const rd = k => { try { return JSON.parse(localStorage.getItem(CK(k)) || 'null'); } catch { return null; } };
const wr = (k, v) => { try { localStorage.setItem(CK(k), JSON.stringify(v)); } catch { /* מקום */ } };
const gone = e => e?.code === '42501';
const missing = e => e?.code === 'PGRST202' || /Could not find the function/i.test(e?.message || '');

// ---------- מעטפת: כותרת, לשוניות, הערות ----------
export function shell(el, tab, ctx) {
  el.innerHTML = `<div class="cs" data-tab="${tab || 'cash'}"><header class="phead">${backBtn('#/')}<h1 class="grow">כסף</h1><span id="csage"></span>${notesBtn()}</header>
    <div class="tabs cs-tabs" role="tablist" aria-label="כסף">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${(tab || '') === k}">${t}</button>`).join('')}</div>
    <div id="csb"></div></div>`;
  el.querySelectorAll('.cs-tabs [data-tab]').forEach(b => b.onclick = () => { haptic('tap'); replaceHash('#/cash' + (b.dataset.tab ? '/' + b.dataset.tab : '')); });
  bindNotes(el, ctx);
  return el.querySelector('#csb');
}
const age = v => !v?.bank_as_of ? '' : `<span class="cs-age${v.state === 'stale' ? ' stale' : ''}"><i></i>${v.state === 'stale' ? `בנק לפני <bdi dir="ltr" class="num">${Number(v.bank_age_days) || 0}</bdi> ימים` : `בנק עד ${D(v.bank_as_of)}`}</span>`;
const oops = (t, retry = true) => `<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${t}</b>${retry ? `<button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button>` : ''}</div>`;
const staleNote = at => `<p class="cs-stale">אין חיבור · המספרים נכונים ל-<bdi dir="ltr" class="num">${new Date(at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}</bdi></p>`;

export async function renderCash(el, sub = '', arg = '') {
  if (!isPartner()) { replaceHash('#/', true); return; }   // לא שותף: בית, בלי הודעה
  if (sub === 'bank') return (await import('./cashbank.js')).renderBank(el, arg);
  if (sub === 'floor') return renderFloor(el);
  if (sub === 'books') return renderBooks(el);
  return renderFlow(el);
}

// =====================================================================================================
// תזרים
// =====================================================================================================
async function renderFlow(el) {
  const b = shell(el, '', () => ({ screen: 'cash', scenario: S.sc, pipeline: S.pipe || undefined, week: S.sel ?? S.v?.low_point?.week_idx, line: S.line, tab: S.acc || undefined }));
  const key = `${S.sc}:${S.pipe ? 1 : 0}`;
  if (S.key !== key) { S.v = rd('v:' + key); S.key = key; }
  S.A ||= rd('acc'); P.setServer(rd('reco'));
  if (S.v) paint(el, b, S.v); else b.innerHTML = `<div class="cs-sk"><i class="skb"></i><i class="skb tall"></i><i class="skb"></i></div>`;
  const [{ data, error }, ac] = await Promise.all([sb.rpc('cash_view', { p_scenario: S.sc, p_pipeline: S.pipe }).then(r => r, e => ({ error: e })),
    sb.rpc('cash_accounts').then(r => r, e => ({ error: e })),   // לפני 381: בלי חשבונות, בשקט
    sb.rpc('cash_reco_states').then(r => { if (!r.error) { P.setServer(r.data); wr('reco', r.data); } }, () => {})]);   // לפני 382: סימונים בטלפון בלבד
  if (!el.isConnected || S.key !== key) return;
  if (!ac.error && ac.data?.accounts) { S.A = ac.data; wr('acc', ac.data); }
  if (error || !C.okView(data) && data?.state !== 'no_bank') {
    if (gone(error)) { replaceHash('#/', true); return; }
    if (error) noteErr(error, 'cash');
    if (S.v) { paint(el, b, S.v, true); return; }
    b.innerHTML = oops(missing(error) ? 'התזרים עוד לא פעיל בשרת' : navigator.onLine ? 'התזרים לא נטען' : 'אין קליטה כרגע', !missing(error));
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderFlow(el));
    return;
  }
  const { days, ...keep } = data; wr('v:' + key, { ...keep, _at: Date.now() });   // בלי days: חוסך מקום בטלפון
  S.v = data; paint(el, b, data);
}
const acctOf = id => S.over[id] || S.A?.lines?.[id]?.account || null;
const accs = () => (S.A?.accounts || []).filter(a => !a.restricted && a.kind === 'current');
const dayHead = d => `${C.dow(d)} ${D(d)}`;

function paint(el, b, v, stale = false) {
  $('#csage', el).innerHTML = age(v);
  if (v.state === 'no_bank' || !C.okView(v)) {
    b.innerHTML = `<div class="card cs-empty"><div class="cs-empty-g" aria-hidden="true"></div><h2>עוד אין תזרים</h2><p class="muted">התזרים מתחיל מיתרה אמיתית בבנק. אחרי קובץ הבנק הראשון יופיעו כאן 13 שבועות קדימה.</p>
      <a class="btn primary" href="#/cash/bank">להעלות קובץ בנק</a></div>`;
    return;
  }
  const AC = accs(); if (S.acc && !AC.some(a => a.code === S.acc)) S.acc = null;
  const acct = S.acc ? AC.find(a => a.code === S.acc) : null;
  const V = acct ? P.acctView(v, S.A, acct.code, acctOf) : v;   // חשבון: השורות שלו, "רצפה" = סוף המסגרת
  const moved = Object.keys(S.moves).length;
  const B = acct ? C.model(V, {}) : C.base(v), m = moved || acct ? C.model(V, S.moves) : B;
  const low = m.low, bad = Number(low.above_floor) < 0, lineOf = id => m.lines.find(l => l.id === id) || v.lines.find(l => l.id === id);
  const vsx = n => acct ? (Number(n) < 0 ? 'מעבר למסגרת' : 'לפני סוף המסגרת') : C.vs(n);
  if (S.sel == null || S.sel < 0 || S.sel > 12) S.sel = low.week_idx;
  // --- כל הכסף + השפל ---
  const all = AC.reduce((s, a) => s + Number(a.balance || 0), 0), dep = (S.A?.accounts || []).filter(a => a.restricted || a.kind === 'deposit');
  const now = v.now || {};
  const topN = acct ? Number(acct.balance) : AC.length ? all : Number(now.own_cash);
  const cz = (low.causes || []).slice(0, 3), czSum = (low.causes || []).reduce((s, c) => s + Number(c.amount || 0), 0);
  const hold = low.holding_line_id && lineOf(low.holding_line_id), late = m.lines.find(l => Number(l.scenario_shift_days) > 0);
  const why = cz.length ? `באותו שבוע יוצאים <b>${cz.map(c => esc(c.label)).join(', ')}</b> (${money(czSum)})${late ? `, ו<b>${esc(late.label)}</b> עוד לא שילם` : hold ? `. מחזיק אותך: <b>${esc(hold.label)}</b> ב-${D(hold.date)}` : ''}.` : '';
  const hero = `<div class="card cs-hero"><div class="cs-lbl">${acct ? esc(P.accName(acct)) + ' · היום' : 'כל הכסף היום'}</div>
    <div class="cs-top">${money(topN)}</div>
    ${acct ? `<small class="muted">מסגרת ${money(acct.credit_limit)} · נשאר בה ${money(Math.min(Number(acct.liquid), Number(acct.credit_limit)))}</small>`
      : dep.length ? `<small class="muted">${dep.map(a => `${esc(P.accName(a) || a.label)} ${money(a.balance)} בנפרד, לא נספר`).join(' · ')}</small>` : ''}
    <div class="cs-lowrow"><div class="cs-lbl">הכי נמוך ב-13 השבועות הבאים</div>
      <div class="cs-big${bad ? ' bad' : ''}">${money(low.above_floor)}<small>${vsx(low.above_floor)} · ${C.dow(low.date)} ${D(low.date)}</small></div></div>
    ${why && !acct ? `<p class="cs-why">${why}</p>` : ''}</div>`;
  // --- שבבי חשבון ---
  const today = v.today || C.todayIL();
  const chips = AC.length > 1 ? `<div class="cs-accs" role="group" aria-label="חשבון"><button type="button" class="cs-acc all" data-acc="" aria-pressed="${!S.acc}"><b>הכל</b></button>${AC.map(a => {
      const av = P.acctView(v, S.A, a.code, acctOf), xd = P.firstCross(av, S.moves), lim = Number(a.credit_limit) || 0, bal = Number(a.balance) || 0;
      const over = bal < -lim, soon = !over && !!xd, used = lim ? Math.max(0, Math.min(100, -bal / lim * 100)) : 0;
      return `<button type="button" class="cs-acc${over || soon ? ' bad' : ''}" data-acc="${esc(a.code)}" aria-pressed="${S.acc === a.code}"><b>${esc(P.accName(a))}</b><span class="num">${money(bal)}</span>
        ${lim ? `<small class="nw">${bal < 0 ? `${money(-bal)} מתוך ${money(lim)}` : `מסגרת ${money(lim)}`}</small><i class="cs-accbar" aria-hidden="true"><i style="width:${used.toFixed(0)}%"></i></i>` : ''}
        ${over ? '<small class="cs-accw">חרגת מהמסגרת</small>' : soon ? `<small class="cs-accw">${lim ? 'יעבור את המסגרת' : 'ייכנס למינוס'} ב-${D(xd)}</small>` : ''}</button>`; }).join('')}</div>` : '';
  // --- תרחיש + צנרת ---
  const seg = `<div class="cs-segw"><div class="seg cs-seg" role="group" aria-label="תרחיש">${['pessimistic', 'expected', 'optimistic'].map(k => { const x = v.scenarios?.[k]?.above_floor;
      return `<button type="button" data-sc="${k}" aria-pressed="${S.sc === k}">${C.SCEN[k].t}${x != null && !acct ? `<small class="${x < 0 ? 'bad' : ''}">${money(x, true)}</small>` : ''}</button>`; }).join('')}</div>
    <label class="cs-sw"><input type="checkbox" id="cspipe" ${S.pipe ? 'checked' : ''}><span class="cs-swk" aria-hidden="true"></span>עם הצעות פתוחות</label></div>`;
  // --- איזון: עד 3 המלצות ---
  const recs = P.plan(v, S.A, acctOf, S.moves);
  const recT = r => r.kind === 'transfer' ? `להעביר ${C.ils(r.amount)} מ${esc(r.from)} ל${esc(r.to)} עד ${D(r.by)}${r.before.length ? `, לפני ${r.before.map(esc).join(' ו')}` : ''}`
    : r.kind === 'bill' ? `להוציא עכשיו חשבוניות על מה שבוצע (${money(r.amount)})`
    : r.kind === 'late' ? `לטלפן ל${esc(r.label)}: מאחר <bdi dir="ltr" class="num">${r.days}</bdi> ימים מעבר לרגיל`
    : r.kind === 'move' ? `לדחות את ${esc(r.label)} ל-${D(r.to)}, עד ${D(r.by)}`
    : `ניכיון לחשבונית של ${esc(r.label)} (${money(r.amount)})`;
  const recS = r => [r.kind === 'transfer' ? `${esc(r.to)} לא עובר את המסגרת${r.partial ? ' (חלקי)' : ''}` : r.kind === 'late' ? `שומר על ${money(r.gain)} בשפל` : `השפל ${money(r.gain, true)}`,
    r.kind === 'transfer' || r.kind === 'move' ? '' : `עד ${D(r.by)}`, r.cost ? `עלות כ-${C.ils(r.cost)}` : 'בלי עלות'].filter(Boolean).join(' · ');
  const bal = recs.length ? `<h2 class="sh cs-h">איזון</h2><div class="card cs-levs cs-recs">${recs.map(r => `<div class="cs-rec" data-rk="${esc(r.key)}">
      <div class="grow"><b>${recT(r)}</b><small>${recS(r)}</small></div>
      <div class="cs-rec-a">${r.kind === 'move' ? `<button type="button" class="btn sm ghost" data-try="${esc(r.line)}" data-to="${esc(r.to)}">לנסות</button>` : ''}
        <button type="button" class="btn sm ghost" data-done="done">בוצע</button><button type="button" class="link sm" data-done="na">לא רלוונטי</button></div></div>`).join('')}</div>` : '';
  // --- גרף ---
  const acc = v.accuracy;
  const chart = `<div class="card cs-chart"><div class="cs-hz" id="cshz"></div>
    <div class="cs-leg"><span><i class="fl"></i>${acct ? 'סוף המסגרת' : 'רצפה'}</span>${acct ? '' : '<span><i class="cu"></i>יעד כרית</span><span><i class="band"></i>טווח: מאחרים כמו בעבר ↔ כולם בזמן</span><span><i class="tm"></i>אם כולם היו משלמים בזמן</span>'}${moved ? '<span><i class="gh"></i>לפני השינוי</span>' : ''}</div>
    <p class="cs-src">${esc(C.SCEN[S.sc].why)}${S.pipe ? ', ועוד הצעות פתוחות לפי הסיכוי' : ''} · ${acc && acc.accuracy_pct != null ? `התחזית ל-4 שבועות קדימה פגעה ב-<b class="num">${Number(acc.accuracy_pct)}%</b>` : 'דיוק התחזית יופיע אחרי 4 שבועות'}</p></div>`;
  // --- מה עלול להחמיר (כל החברה) ---
  const inRecs = new Set(recs.filter(r => r.kind === 'late').map(r => r.key.slice(5)));   // לא כופלים את מה שכבר בהמלצות
  const risks = acct ? [] : (v.levers || []).filter(x => x.kind === 'risk' && !inRecs.has(x.line_id)).map(x => ({ ...x, line: lineOf(x.line_id) })).filter(x => x.line);
  const risk = risks.length ? `<h2 class="sh cs-h">מה עלול להחמיר</h2><div class="card cs-levs">${risks.map(x => `<div class="cs-lev"><div class="grow"><b>${esc(x.line.label)} משלם ב-${D(x.line.date)}</b>
      <small>${money(x.amount)} · אם מאחר בחודש: <span class="cs-d${Number(x.delta_low) < 0 ? ' bad' : ''}">${money(x.delta_low, true)}</span> לשפל</small></div></div>`).join('')}</div>` : '';
  // --- מה אם ---
  const wi = moved ? `<div class="cs-wi" role="status"><div class="grow">מה אם · <bdi dir="ltr" class="num">${moved}</bdi> ${moved === 1 ? 'שינוי' : 'שינויים'}<br><span class="muted">השפל: ${money(B.low.above_floor)} ←</span> <b class="${bad ? 'bad' : ''}">${money(low.above_floor)}</b></div>
    <button type="button" class="btn sm ghost" data-undo>לבטל</button><button type="button" class="btn sm primary" data-save>לשמור</button></div>` : '';
  // --- השבוע הנבחר, לפי יום ---
  const w = m.weeks[S.sel], wl = m.lines.filter(l => l.week_idx === S.sel).sort((a, c) => a.date < c.date ? -1 : a.date > c.date ? 1 : c.amount - a.amount);
  const wbad = Number(w.min_above_floor) < 0, byDay = [];
  for (const l of wl) { const g = byDay[byDay.length - 1]; if (g && g.d === l.date) g.ls.push(l); else byDay.push({ d: l.date, ls: [l] }); }
  const aTag = id => { const c = acctOf(id), a = AC.find(x => x.code === c); return !acct && AC.length > 1 && a ? `<span class="cs-at">${esc(P.accName(a))}</span>` : ''; };
  const week = `<div class="card cs-wk${w.zone === 'rough' ? ' rough' : ''}" data-w="${S.sel}">
    <div class="cs-wk-h"><button type="button" class="cs-wk-nav" data-wk="-1" aria-label="שבוע קודם" ${S.sel === 0 ? 'disabled' : ''}>${icon('chev', 18)}</button>
      <div class="grow"><b>${S.sel === 0 ? 'השבוע' : 'שבוע ' + (S.sel + 1)}${w.zone === 'rough' ? ' · הערכה' : ''}</b><small><span class="nw">${D(w.start)}–${D(w.end)}</span> · <span class="nw">נכנס ${money(w.inflow)}</span> · <span class="nw">יוצא ${money(w.outflow)}</span></small></div>
      <div class="cs-wk-v"><b class="${wbad ? 'bad' : ''}">${money(w.min_above_floor)}</b><small>${acct ? (wbad ? 'מעבר למסגרת' : 'לפני סוף המסגרת') : wbad ? 'מתחת לרצפה' : 'מעל הרצפה'} ביום הנמוך</small></div>
      <button type="button" class="cs-wk-nav next" data-wk="1" aria-label="שבוע הבא" ${S.sel === 12 ? 'disabled' : ''}>${icon('chev', 18)}</button></div>
    <div class="cs-lns">${byDay.map(g => `<div class="cs-day">${dayHead(g.d)}</div>${g.ls.map(l => `<button type="button" class="cs-ln${l.moved ? ' moved' : ''}${l.can_move === false || l.confidence === 'actual' ? ' fixed' : ''}" data-id="${esc(l.id)}">
        <span class="grow"><b>${esc(l.label)}${l.moved ? ' <small class="muted">· הוזז</small>' : ''}</b><small><span class="cs-conf ${esc(l.confidence)}">${C.CONF[l.confidence] || ''}</span> · ${C.SRC[l.source?.type] || ''}${aTag(l.id) ? ' · ' + aTag(l.id) : ''}</small></span>
        <span class="cs-amt">${ils(l.dir === 'in' ? l.amount : -l.amount, true)}</span></button>`).join('')}`).join('') || '<p class="muted cs-none">אין תנועות בשבוע הזה</p>'}</div></div>`;
  b.innerHTML = `${stale ? staleNote(v._at || v.as_of) : ''}${wi}<div class="cs-grid"><div class="cs-a">${hero}${chips}${bal}${seg}</div><div class="cs-c">${chart}${week}</div><div class="cs-l">${risk}</div></div>`;
  const hz = $('#cshz', b), draw = () => { if (!hz.isConnected) return; hz.innerHTML = C.horizon(m, V, { W: Math.max(260, hz.clientWidth), h: innerWidth >= 1024 ? 250 : 210, ghost: moved ? B.weeks.map(x => Number(x.min_liquid)) : null, sel: S.sel, floorLabel: acct ? 'סוף המסגרת' : 'רצפה' }); };
  draw();
  if (!paint.rz) { paint.rz = true; let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { const root = document.querySelector('.cs[data-tab="cash"]'); if (root && S.v) paint(root.parentElement, root.querySelector('#csb'), S.v); }, 150); }); }
  const again = () => { paint(el, b, v, stale); };
  hz.onclick = e => { const c = e.target.closest('[data-w]'); if (c) { S.sel = +c.dataset.w; haptic('tap'); again(); } };
  b.querySelectorAll('[data-acc]').forEach(x => x.onclick = () => { const c = x.dataset.acc || null; S.acc = S.acc === c ? null : c; S.sel = null; haptic('tap'); again(); });
  b.querySelectorAll('[data-sc]').forEach(x => x.onclick = () => { if (S.sc === x.dataset.sc) return; S.sc = x.dataset.sc; S.moves = {}; S.sel = null; haptic('tap'); renderFlow(el); });
  $('#cspipe', b).onchange = e => { S.pipe = e.target.checked; S.moves = {}; renderFlow(el); };
  b.querySelectorAll('[data-wk]').forEach(x => x.onclick = () => { S.sel = Math.max(0, Math.min(12, S.sel + +x.dataset.wk)); again(); });
  b.querySelectorAll('[data-try]').forEach(x => x.onclick = () => { S.moves[x.dataset.try] = x.dataset.to; S.sel = C.wkIdx(v.weeks[0].start, x.dataset.to); haptic('tap'); again(); });
  // בוצע / לא רלוונטי: משותף לשותפים (cash_reco_set, 382). בלי קליטה: לתור. לפני 382: נשאר בטלפון
  b.querySelectorAll('[data-done]').forEach(x => x.onclick = async () => {
    const key = x.closest('[data-rk]').dataset.rk, st = x.dataset.done, args = { p_key: key, p_state: st };
    P.dismiss(key, st); haptic('tap'); toast(st === 'done' ? 'סומן כבוצע' : 'הוסר מהרשימה', 1600); again();
    if (!navigator.onLine) return enqueue({ kind: 'rpc', fn: 'cash_reco_set', qk: 'cash_reco:' + key, args });
    const { error } = await sb.rpc('cash_reco_set', args);
    if (error && !missing(error)) toast(errText(error, 'הסימון לא נשמר לשותפים'), 3000, 'error');
  });
  b.querySelector('[data-undo]')?.addEventListener('click', () => { S.moves = {}; again(); });
  b.querySelector('[data-save]')?.addEventListener('click', e => save(el, v, e.currentTarget));
  lineEvents(b, v, m, again);
}

// שורה: לחיצה = חלון עם הזזה בשבועות (חלופה נגישה לגרירה) והחלפת חשבון. גרירה: עכבר מיד, מגע בלחיצה ארוכה, נוחתים על עמודה בגרף
function lineEvents(b, v, m, again) {
  b.querySelectorAll('.cs-ln').forEach(el => {
    const L = m.lines.find(l => l.id === el.dataset.id); if (!L) return;
    const fixed = L.can_move === false || L.confidence === 'actual';
    let timer = null, ghost = null, st = null, target = null;
    const at = (x, y) => { const t = document.elementFromPoint(x, y)?.closest('#cshz [data-w]'); return t ? +t.dataset.w : null; };
    const mark = w => b.querySelectorAll('#cshz [data-w]').forEach(n => n.classList.toggle('drop', +n.dataset.w === w));
    const begin = e => { ghost = document.createElement('div'); ghost.className = 'cs-ghostdrag'; ghost.textContent = L.label; document.body.appendChild(ghost); el.classList.add('dragging'); move(e); };
    const move = e => { if (!ghost) return; ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; target = at(e.clientX, e.clientY); mark(target); };
    const stop = () => { ghost?.remove(); ghost = null; el.classList.remove('dragging'); mark(-1); };
    if (!fixed) {
      el.addEventListener('pointerdown', e => { st = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'mouse') timer = 'm'; else timer = setTimeout(() => { try { el.setPointerCapture(e.pointerId); } catch { /* */ } begin(e); haptic('light'); }, 320); });
      el.addEventListener('pointermove', e => {
        if (!st) return; const far = Math.hypot(e.clientX - st.x, e.clientY - st.y);
        if (timer === 'm' && !ghost && far > 6) { try { el.setPointerCapture(e.pointerId); } catch { /* */ } begin(e); }
        else if (timer && timer !== 'm' && !ghost && far > 8) { clearTimeout(timer); timer = null; }
        move(e); if (ghost) e.preventDefault();
      });
      el.addEventListener('pointerup', () => { if (timer && timer !== 'm') clearTimeout(timer);
        if (ghost) { const w = target; stop(); if (w != null && w !== L.week_idx) { S.moves[L.id] = C.shiftTo(v, L, w); S.sel = w; again(); } el.dataset.dragged = '1'; setTimeout(() => delete el.dataset.dragged, 50); }
        timer = null; st = null; });
      el.addEventListener('pointercancel', () => { stop(); timer = null; st = null; });
    }
    el.addEventListener('click', () => { if (el.dataset.dragged) return; S.line = L.id; openLine(v, L, fixed, again); });
  });
}
function openLine(v, L, fixed, again) {
  let w = L.week_idx;
  const AC = accs(), canAcc = AC.length > 1 && !String(L.id).startsWith('b:');
  const body = () => {
    const d = C.shiftTo(v, L, w), mm = { ...S.moves }; if (w === L.week_idx) delete mm[L.id]; else mm[L.id] = d;
    const before = (Object.keys(S.moves).length ? C.model(v, S.moves) : C.base(v)).low, after = C.model(v, mm).low, cur = acctOf(L.id);
    return `<div class="cs-ls"><div class="cs-ls-h"><div class="grow"><h2>${esc(L.label)}</h2><small class="muted">${L.dir === 'in' ? 'כסף שנכנס' : 'כסף שיוצא'} · <span class="cs-conf ${esc(L.confidence)}">${C.CONF[L.confidence] || ''}</span> · ${C.SRC[L.source?.type] || ''}${L.source?.ref ? ` · <bdi>${esc(L.source.ref)}</bdi>` : ''}</small></div><b class="cs-ls-a">${ils(L.amount)}</b></div>
      ${canAcc ? `<div class="seg cs-lacc" role="group" aria-label="חשבון">${AC.map(a => `<button type="button" data-setacc="${esc(a.code)}" aria-pressed="${cur === a.code}">${esc(P.accName(a))}</button>`).join('')}</div>` : ''}
      ${fixed ? '' : `
      <div class="cs-step"><button type="button" data-s="-1" aria-label="שבוע מוקדם יותר" ${w <= 0 ? 'disabled' : ''}>${icon('chev', 20)}</button>
        <div class="grow"><b>${C.dow(d)} ${D(d)}</b><small class="muted">${w === L.week_idx ? 'התאריך הנוכחי' : `${w > L.week_idx ? 'מאוחר' : 'מוקדם'} ב-<bdi dir="ltr" class="num">${Math.abs(w - L.week_idx)}</bdi> ${Math.abs(w - L.week_idx) === 1 ? 'שבוע' : 'שבועות'}`}</small></div>
        <button type="button" class="next" data-s="1" aria-label="שבוע מאוחר יותר" ${w >= 12 ? 'disabled' : ''}>${icon('chev', 20)}</button></div>
      <p class="cs-delta">הכי נמוך: ${money(before.above_floor)} ← <b class="${after.above_floor < 0 ? 'bad' : ''}">${money(after.above_floor)}</b> · ${D(after.date)}</p>`}
      ${L.payer_delay_days ? `<p class="muted small">הלקוח משלם בממוצע <bdi dir="ltr" class="num">${Number(L.payer_delay_days)}</bdi> ימים אחרי המועד. התאריך כבר כולל את זה.</p>` : ''}
      <div class="cs-ls-act"><button type="button" class="btn ghost" data-close>סגירה</button>${fixed ? '' : `<button type="button" class="btn" data-go ${w === L.week_idx && S.moves[L.id] == null ? 'disabled' : ''}>לנסות את התאריך</button>`}</div></div>`;
  };
  sheet(body(), (s, close) => {
    const bind = () => {
      s.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { w = Math.max(0, Math.min(12, w + +x.dataset.s)); s.querySelector('.cs-ls').outerHTML = body(); bind(); });
      s.querySelector('[data-close]')?.addEventListener('click', close);
      s.querySelector('[data-go]')?.addEventListener('click', () => { if (w === L.week_idx) delete S.moves[L.id]; else { S.moves[L.id] = C.shiftTo(v, L, w); S.sel = w; } close(); again(); });
      s.querySelectorAll('[data-setacc]').forEach(x => x.onclick = async () => {
        const code = x.dataset.setacc; if (acctOf(L.id) === code) return;
        const prev = S.over[L.id]; S.over[L.id] = code; haptic('tap');
        s.querySelector('.cs-ls').outerHTML = body(); bind(); again();
        const args = { p_line_id: L.id, p_account: code };
        if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'cash_line_account_set', qk: 'cash_acc:' + L.id, args }); return toast('נשמר בטלפון. יישלח כשיש קליטה', 2400); }
        const { error } = await sb.rpc('cash_line_account_set', args);
        if (error) { if (prev) S.over[L.id] = prev; else delete S.over[L.id]; again(); return toast(errText(error, 'החשבון לא נשמר'), 3000, 'error'); }
      });
    };
    bind();
  });
}
// לשמור: כל הזזה = cash_move_line (משותף, override; לא נוגע במקור). בלי קליטה: לתור, לפי סדר
async function save(el, v, btn) {
  btn.disabled = true;
  const list = Object.entries(S.moves);
  try {
    if (!navigator.onLine) {
      for (const [id, d] of list) await enqueue({ kind: 'rpc', fn: 'cash_move_line', qk: 'cash_move:' + id, args: { p_line_id: id, p_date: d, p_reason: null } });
      toast('נשמר בטלפון. יישלח כשיש קליטה', 2600);
    } else {
      const bad = [];
      for (const [id, d] of list) { const { error } = await sb.rpc('cash_move_line', { p_line_id: id, p_date: d, p_reason: null }); if (error) bad.push([id, error]); }
      if (bad.length) { btn.disabled = false; return toast(bad[0][1].message === 'not_movable' ? 'אחת השורות לא ניתנת להזזה' : errText(bad[0][1], 'לא נשמר'), 3500, 'error'); }
      toast('נשמר כתאריך צפוי חדש. התחזית של כולם מתעדכנת', 2600, 'success');
    }
    S.moves = {}; try { Object.keys(localStorage).filter(k => k.startsWith(CK('v:'))).forEach(k => localStorage.removeItem(k)); } catch { /* */ }
    S.key = ''; renderFlow(el);
  } catch (e) { btn.disabled = false; toast(errText(e, 'לא נשמר'), 3500, 'error'); }
}

// =====================================================================================================
// רצפה ומעטפות (תצוגה בלבד)
// =====================================================================================================
async function renderFloor(el) {
  const b = shell(el, 'floor', () => ({ screen: 'floor' }));
  const c = rd('floor'); if (c) paintFloor(b, c); else b.innerHTML = skeleton('home');
  const { data, error } = await sb.rpc('cash_floor').then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'cash_floor');
    if (c) return paintFloor(b, c, true); b.innerHTML = oops(missing(error) ? 'הרצפה עוד לא פעילה בשרת' : 'הרצפה לא נטענה', !missing(error)); b.querySelector('[data-retry]')?.addEventListener('click', () => renderFloor(el)); return; }
  wr('floor', { ...data, _at: Date.now() }); paintFloor(b, data);
}
function paintFloor(b, f, stale = false) {
  const v = rd('v:expected:0'), cush = v?.now?.cushion, own = v?.now?.own_cash;
  const parts = (f.parts || []).filter(p => Number(p.amount) > 0), floor = Number(f.floor) || 0, liq = Number(f.liquid) || 0, free = liq - floor, bad = free < 0;
  const tank = `<div class="cs-tank" role="img" aria-label="מתוך ${C.K(liq)} שאפשר להשתמש בהם, ${C.K(floor)} שמורים לרצפה">${parts.map(p => `<i class="r" style="flex:${Number(p.amount)}"></i>`).join('')}<i class="f${bad ? ' bad' : ''}" style="flex:${Math.max(1, Math.abs(free))}"></i></div>
    <div class="cs-tank-l"><span style="flex:${Math.max(1, floor)}">שמור לרצפה ${money(floor)}</span><span class="on" style="flex:${Math.max(1, Math.abs(free))}">פנוי ${money(free)}</span></div>`;
  const cushRow = cush && Number(cush.amount) > 0 ? (() => { const pct = Math.max(0, Math.min(100, free / Number(cush.amount) * 100));
    return `<div class="cs-env"><div class="grow"><b>יעד כרית: <bdi dir="ltr" class="num">${Number(cush.weeks)}</bdi> שבועות של קבועות</b><small>${money(cush.amount)}${cush.next_step ? ` · עולה בשבוע ב-${D(cush.next_step)}` : ''} · מתמלא מהפנוי</small></div><div class="cs-prog" role="img" aria-label="${Math.round(pct)}%"><i style="width:${pct.toFixed(0)}%"></i></div></div>`; })() : '';
  const E = f.envelopes || {}, cap = E.cap || [];
  const envs = `<div class="card"><div class="cs-row"><h2 class="sh grow">מעטפות</h2><span class="pill">תצוגה בלבד</span></div>
    <p class="muted small">מכל 100 ₪ שנכנסים</p><div class="cs-split">${cap.filter(e => Number(e.pct) > 0).map((e, i) => `<i style="flex:${Number(e.pct)};opacity:${[.35, .5, .65, .8, 1][i] ?? 1}"></i>`).join('')}</div>
    ${cap.map(e => `<div class="cs-env"><span class="cs-pct num">${Number(e.pct)}</span><div class="grow"><b>${esc(e.label)}</b></div><span class="cs-v">${money(e.amount)}</span></div>`).join('')}
    <p class="cs-note">נכנס מ-${D(E.period_from)}: ${money(E.received)}. <b>מותר להוציא מהתפעול עד התקבול הבא: ${money(E.ops_left)}</b></p></div>`;
  const credit = (f.credit || []).map(x => `<div class="cs-env"><div class="grow"><b>מסגרת ב${esc(x.label)}</b><small>בשימוש ${money(x.used)} מתוך ${money(x.limit)}</small></div><div class="cs-prog"><i style="width:${Math.min(100, Number(x.used) / Math.max(1, Number(x.limit)) * 100).toFixed(0)}%"></i></div></div>`).join('');
  const excl = (f.excluded || []).length ? `<div class="cs-env"><div class="grow"><b>לא נספר</b><small>${f.excluded.map(x => `${esc(x.label)} ${money(x.amount)}`).join(' · ')}</small></div></div>` : '';
  b.innerHTML = `${stale ? staleNote(f._at || f.as_of) : ''}<div class="cs-grid2"><div class="cs-stack">
    <div class="card cs-hero"><div class="cs-lbl">מזומן זמין היום</div><div class="cs-big${bad ? ' bad' : ''}">${money(free)}<small>${C.vs(free)}</small></div>
      <p class="cs-why">מתוך ${money(liq)} שאפשר להשתמש בהם (כולל המסגרת, בלי כסף מוקפא), ${money(floor)} כבר שמורים.${own != null ? ` כסף שלנו, בלי המסגרת: ${money(own)}.` : ''}</p>${tank}</div>
    <div class="card cs-levs">${parts.map(p => `<div class="cs-env"><div class="grow"><b>${esc(p.label)}</b><small>${p.due ? C.dow(p.due) + ' ' + D(p.due) : 'שמור תמיד'}</small></div><span class="cs-v">${money(p.amount)}</span></div>`).join('')}
      <div class="cs-env"><div class="grow"><b>הרצפה</b><small>מה שחייב להישאר כדי לשלם את 30 הימים הבאים</small></div><span class="cs-v strong">${money(floor)}</span></div>${cushRow}</div>
    ${credit || excl ? `<div class="card cs-levs">${credit}${excl}</div>` : ''}</div><div class="cs-stack">${envs}</div></div>`;
}

// =====================================================================================================
// לרו"ח: חבילת החודש הקודם. "להכין טיוטה" = close_pack (גרסה חדשה, טיוטה בתוך המערכת). שום דבר לא נשלח
// =====================================================================================================
const prevMonth = () => { const t = C.todayIL(); const y = +t.slice(0, 4), mo = +t.slice(5, 7); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 10); };
const monthHe = s => new Date(s + 'T12:00:00Z').toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
async function renderBooks(el, made = null) {
  const month = prevMonth();
  const b = shell(el, 'books', () => ({ screen: 'books', month: month.slice(0, 7) }));
  const c = rd('books:' + month); if (c) paintBooks(el, b, c, month, made); else b.innerHTML = skeleton('list', 6);
  const { data, error } = await sb.rpc('close_package', { p_month: month }).then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'close_package');
    if (c) return paintBooks(el, b, c, month, made, true); b.innerHTML = oops(missing(error) ? 'החבילה לרו״ח עוד לא פעילה בשרת' : 'החבילה לא נטענה', !missing(error)); b.querySelector('[data-retry]')?.addEventListener('click', () => renderBooks(el)); return; }
  wr('books:' + month, { ...data, _at: Date.now() }); paintBooks(el, b, data, month, made);
}
function paintBooks(el, b, p, month, made, stale = false) {
  const it = p.items || [], ok = it.filter(x => x.ok).length, left = it.length - ok;
  const cnt = x => x.total != null ? `<bdi dir="ltr" class="num">${Number(x.done) || 0}/${Number(x.total)}</bdi>` : '';
  const sub = x => x.missing?.length ? 'חסרות: ' + x.missing.slice(0, 3).map(m => `${esc(m.label)} ${D(m.date)}`).join(', ') + (x.missing.length > 3 ? ` ועוד ${x.missing.length - 3}` : '') : x.note ? esc(x.note) : '';
  const last = (p.history || []).find(h => h.month === month);
  b.innerHTML = `${stale ? staleNote(p._at || p.as_of) : ''}<div class="cs-grid2"><div class="cs-stack">
    <div class="card cs-ringw">${ring(it.length ? ok / it.length * 100 : 0, { size: 64, label: `${ok} מתוך ${it.length}` })}<div class="grow"><small class="muted">חבילת ${monthHe(month)} · עד ${D(p.due)}</small><h2>${left ? `כמעט מוכנה: עוד <bdi dir="ltr" class="num">${left}</bdi>` : 'מוכנה'}</h2></div></div>
    <div class="card cs-levs">${it.map(x => `<div class="cs-chk"><span class="cs-mk${x.ok ? ' ok' : ' warn'}">${icon(x.ok ? 'check' : 'alert', 16)}</span><div class="grow"><b>${esc(x.label)}</b>${sub(x) ? `<small>${sub(x)}</small>` : ''}</div>${cnt(x)}</div>`).join('')}</div></div>
    <div class="cs-stack"><div class="card"><h3 class="sh">${(p.files || []).length} קבצים בטיוטה</h3><div class="cs-files">${(p.files || []).map(f => `<button type="button" class="cs-file" data-part="${esc(f.part)}" ${made || last ? '' : 'disabled'}>${icon('file', 18)}<span class="grow"><bdi dir="ltr">${esc(f.name)}</bdi><small class="muted">${esc(f.desc || '')}</small></span></button>`).join('')}</div>
      ${made ? `<p class="cs-note"><b>טיוטה גרסה <bdi dir="ltr" class="num">${Number(made.version)}</bdi> נשמרה במערכת. שום דבר לא נשלח.</b>${left ? ` החוסרים מסומנים בקובץ missing.` : ''} אפשר להוריד את הקבצים.</p>`
        : `<button type="button" class="btn primary lg block" id="csdraft">להכין טיוטה לרו״ח</button><p class="muted small cs-c">טיוטה בלבד, בתוך המערכת. לא נשלח מייל.</p>`}</div>
    ${(p.history || []).length ? `<div class="card cs-levs">${p.history.slice(0, 6).map(h => `<div class="cs-env"><div class="grow"><b>${monthHe(h.month)}</b><small>טיוטה <bdi dir="ltr" class="num">${Number(h.version)}</bdi> · ${D(String(h.draft_at).slice(0, 10))}</small></div></div>`).join('')}</div>` : ''}</div></div>`;
  $('#csdraft', b)?.addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    const { data, error } = await sb.rpc('close_pack', { p_month: month });
    if (error) { e.currentTarget.disabled = false; return toast(errText(error, 'הטיוטה לא נוצרה'), 3500, 'error'); }
    toast('הטיוטה נשמרה. לא נשלח כלום', 2400, 'success'); renderBooks(el, data);
  });
  b.querySelectorAll('[data-part]').forEach(x => x.onclick = async () => {
    const { data, error } = await sb.rpc('close_pack_export', { p_month: month, p_part: x.dataset.part });
    if (error) return toast(errText(error, 'הקובץ לא ירד'), 3000, 'error');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + (data || '')], { type: 'text/csv;charset=utf-8' }));
    a.download = x.querySelector('bdi').textContent; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
}
