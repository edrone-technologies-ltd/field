// 491: "מה אם" ומסגרות הבנק (#/cash/if). משנים מסגרת או מוסיפים הוצאה / הכנסה, ורואים מיד מה זה עושה לשבוע הכי קשה.
// הניסוי לא נשמר (cash_sim מבטל הכול בשרת). "לשמור את המסגרות" כותב למקור היחיד, וממנו מתעדכנים התחזית, הרמזור, הבנקים וההתראות. שותפים בלבד.
import { sb, $, $$, esc, toast, haptic, sheet, isoDay, noteErr, replaceHash } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import * as C from '../lib/cash.js';

const ils = n => C.ils(Math.abs(Number(n) || 0)), num = v => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const fmt = n => n || n === 0 ? Math.round(n).toLocaleString('en-US') : '', plus = d => isoDay(new Date(Date.now() + d * 864e5));
const ST = { red: 'אדום', yellow: 'צהוב', green: 'ירוק' };
// 23/12: שאלות מוכנות. כל שאלה הופכת לשורות ניסוי באותו חישוב (cash_sim), עד שש שורות ביחד
const ASK = [['late', 'לקוח ישלם באיחור'], ['buy', 'נקנה ציוד'], ['hire', 'נגייס עובד'], ['cash', 'ייכנס כסף: הלוואה או מקדמה']];
const shift = (d, n) => isoDay(new Date(new Date(d + 'T12:00').getTime() + n * 864e5));
const nextM = (d, n) => { const x = new Date(d + 'T12:00'), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return isoDay(x); };
export async function renderIf(el, shell) {
  const b = shell(el, '', () => ({ screen: 'if' })); b.innerHTML = '<div class="cs-sk"><i class="skb"></i><i class="skb tall"></i></div>';
  let G, X = [], Q = [], T = null, seq = 0;   // Q = שאלות שנוספו: { t, rows }
  const rowsN = () => X.length + Q.reduce((s, q) => s + q.rows.length, 0), trying = () => Q.length > 0 || X.some(x => x.amount > 0);
  const load = async () => {
    const { data, error } = await sb.rpc('cash_credit_get').then(r => r, e => ({ error: e })); if (!b.isConnected) return;
    if (error?.code === '42501') return replaceHash('#/', true);
    if (error || !data?.banks) { if (error) noteErr(error, 'cash_credit_get'); b.innerHTML = `<div class="oops" role="alert"><b>${navigator.onLine ? 'המסגרות לא נטענו' : 'אין קליטה כרגע'}</b><button class="btn" data-retry>לנסות שוב</button></div>`; $('[data-retry]', b).onclick = load; return; }
    G = data; G.orig = JSON.stringify(lines()); paint(); run();
  };
  const lines = () => G.banks.flatMap(k => k.lines.map(l => ({ ...l, account: k.code })));
  const dirty = () => JSON.stringify(lines()) !== G.orig;
  const paint = () => {
    b.innerHTML = `<div class="stack ci"><h2 class="sh">מה יקרה אם…</h2><div class="card ci-r" id="cir" aria-live="polite"><p class="muted">מחשב…</p></div>
      <section><h3 class="sh">מה לבדוק?</h3><div class="ci-q">${ASK.map(([k, t]) => `<button type="button" class="btn" data-ask="${k}">${t}</button>`).join('')}</div>
        ${Q.length ? `<div class="list">${Q.map((q, i) => `<div class="lrow"><span class="grow"><b>${esc(q.t)}</b><small>${q.sub}</small></span><button type="button" class="btn ghost sm" data-qdel="${i}" aria-label="להוריד: ${esc(q.t)}">להוריד</button></div>`).join('')}</div>` : ''}<p class="muted small">ניסוי בלבד. שום דבר לא נכנס לתחזית.</p></section>
      <section><h3 class="sh">מסגרות הבנק</h3>${G.banks.map((k, i) => `<div class="card ci-k"><b>${esc(k.label)}</b>${k.lines.map((l, j) => `<div class="ci-l" data-i="${i}" data-j="${j}"><small>${l.temporary ? 'תוספת זמנית' : 'מסגרת קבועה'}</small><div class="ci-f"><label class="field">סכום ₪<input inputmode="numeric" data-f="limit" dir="ltr" value="${fmt(l.limit)}"></label>${l.temporary ? `<label class="field">עד<input type="date" data-f="until" min="${isoDay()}" value="${esc(l.until || '')}"></label>` : ''}${l.temporary ? '<button type="button" class="btn ghost sm" data-del>להוריד</button>' : ''}</div></div>`).join('')}
        <button type="button" class="btn ghost sm" data-add="${i}">+ תוספת זמנית</button></div>`).join('')}
        ${G.updated_at ? `<p class="muted small">עודכן ${C.D(String(G.updated_at).slice(0, 10))}${G.updated_by ? ' · ' + esc(G.updated_by) : ''}</p>` : ''}</section>
      <section><h3 class="sh">הוצאה או הכנסה אחרת, לניסוי</h3>${X.map((x, i) => `<div class="card ci-x" data-x="${i}"><div class="chips"><button type="button" class="chip" data-dir="out" aria-pressed="${x.dir === 'out'}">יוצא</button><button type="button" class="chip" data-dir="in" aria-pressed="${x.dir === 'in'}">נכנס</button></div><div class="ci-f"><label class="field">סכום ₪<input inputmode="numeric" data-f="amount" dir="ltr" value="${fmt(x.amount)}"></label><label class="field">מתי<input type="date" data-f="date" min="${isoDay()}" max="${plus(90)}" value="${x.date}"></label><button type="button" class="btn ghost sm" data-xdel>להוריד</button></div></div>`).join('')}
        ${rowsN() < 6 ? '<button type="button" class="btn ghost block" data-xadd>+ הוצאה או הכנסה</button>' : ''}</section>
      <div class="ci-s" id="cis"></div></div>`;
    $$('[data-ask]', b).forEach(n => n.onclick = () => { haptic('tap'); ask(n.dataset.ask); }); $$('[data-qdel]', b).forEach(n => n.onclick = () => { Q.splice(+n.dataset.qdel, 1); paint(); run(); });
    $$('.ci-l', b).forEach(w => { const l = G.banks[w.dataset.i].lines[w.dataset.j];
      $$('input', w).forEach(n => { n.oninput = () => { l[n.dataset.f] = n.dataset.f === 'limit' ? num(n.value) : n.value || null; later(); }; if (n.dataset.f === 'limit') n.onblur = () => { n.value = fmt(l.limit); }; });
      const d = $('[data-del]', w); if (d) d.onclick = () => { G.banks[w.dataset.i].lines.splice(+w.dataset.j, 1); paint(); run(); }; });
    $$('[data-add]', b).forEach(n => n.onclick = () => { haptic('tap'); G.banks[n.dataset.add].lines.push({ tier: 'תוספת זמנית', limit: 0, until: plus(30), temporary: true }); paint(); run(); $$('.ci-k', b)[n.dataset.add].querySelector('.ci-l:last-of-type input')?.focus(); });
    $$('.ci-x', b).forEach(w => { const x = X[w.dataset.x]; $$('[data-dir]', w).forEach(n => n.onclick = () => { x.dir = n.dataset.dir; $$('[data-dir]', w).forEach(y => y.setAttribute('aria-pressed', String(y === n))); later(); });
      $$('input', w).forEach(n => { n.oninput = () => { x[n.dataset.f] = n.dataset.f === 'amount' ? num(n.value) : n.value; later(); }; if (n.dataset.f === 'amount') n.onblur = () => { n.value = x.amount ? fmt(x.amount) : ''; }; }); $('[data-xdel]', w).onclick = () => { X.splice(+w.dataset.x, 1); paint(); run(); }; });
    const a = $('[data-xadd]', b); if (a) a.onclick = () => { haptic('tap'); X.push({ dir: 'out', amount: 0, date: plus(14) }); paint(); run(); $('.ci-x:last-of-type input', b)?.focus(); };
    foot();
  };
  const addQ = (t, sub, rows, close) => { rows = rows.filter(r => r.date >= isoDay() && r.date <= plus(90)); if (rowsN() + rows.length > 6) return toast('יותר מדי דברים בניסוי. להוריד אחד קודם', 2800, 'error');
    Q.push({ t, sub, rows }); close(); paint(); run(); scrollTo(0, 0); };
  const ask = async k => {
    if (k === 'late') { if (!navigator.onLine) return toast('החישוב דורש קליטה', 2600, 'error');
      const { data, error } = await sb.rpc('cash_view', { p_scenario: 'expected', p_pipeline: false, p_at_risk: false, p_run_rate: false }).then(z => z, e => ({ error: e })); if (!b.isConnected) return; if (error || !Array.isArray(data?.lines)) return toast(errText(error, 'הרשימה לא נטענה'), 3000, 'error');
      const L = data.lines.filter(l => (l.dir || l.direction) === 'in' && l.confidence !== 'actual' && l.date >= isoDay() && l.date <= plus(90)).sort((p, q) => q.amount - p.amount).slice(0, 6); if (!L.length) return toast('אין כרגע כסף שצפוי להיכנס', 2600);
      let c = L[0], n = 30; return void sheet(`<h3>מי ישלם באיחור?</h3><div class="ci-p" role="group" aria-label="לקוח">${L.map((l, i) => `<button type="button" class="chip" data-c="${i}" aria-pressed="${!i}"><b>${esc(l.label)}</b><small>${ils(l.amount)} · צפוי ב-${C.D(l.date)}</small></button>`).join('')}</div><div class="sx-q">בכמה זמן?</div><div class="chips">${[[14, 'שבועיים'], [30, 'חודש'], [60, 'חודשיים']].map(([v, t]) => `<button type="button" class="chip" data-n="${v}" aria-pressed="${v === 30}">${t}</button>`).join('')}</div><button type="button" class="btn primary block" id="cqk">לבדוק</button>`, (s, close) => {
        const one = (sel, on) => $$(sel, s).forEach(x => x.onclick = () => { $$(sel, s).forEach(y => y.setAttribute('aria-pressed', String(y === x))); on(x); }); one('[data-c]', x => { c = L[+x.dataset.c]; }); one('[data-n]', x => { n = +x.dataset.n; });
        $('#cqk', s).onclick = () => { const d = shift(c.date, n); addQ(`${c.label} משלם באיחור`, `${ils(c.amount)} ב-${C.D(d)}, במקום ב-${C.D(c.date)}`, [{ dir: 'out', amount: Number(c.amount), date: c.date }, { dir: 'in', amount: Number(c.amount), date: d }], close); }; }); }
    const W = { buy: ['כמה יעלה הציוד?', 'סכום כולל מע״מ ₪', 'מתי משלמים'], hire: ['כמה יעלה העובד בחודש?', 'עלות חודשית ₪, כולל הפרשות', 'משכורת ראשונה'], cash: ['כמה כסף ייכנס?', 'סכום ₪', 'מתי'] }[k];
    sheet(`<h3>${W[0]}</h3><label class="field">${W[1]}<input id="cqa" inputmode="numeric" dir="ltr"></label><label class="field">${W[2]}<input id="cqd" type="date" min="${isoDay()}" max="${plus(90)}" value="${plus(k === 'hire' ? 30 : 14)}"></label>${k === 'cash' ? '<p class="muted small">החזרי הלוואה לא נכללים כאן. אפשר להוסיף אותם כהוצאה.</p>' : ''}<button type="button" class="btn primary block" id="cqk">לבדוק</button>`, (s, close) => {
      $('#cqk', s).onclick = () => { const a = num($('#cqa', s).value), d = $('#cqd', s).value; if (!a) return toast('חסר סכום', 2000, 'error'); if (!d || d < isoDay() || d > plus(90)) return toast('תאריך בשלושת החודשים הקרובים', 2400, 'error');
        if (k === 'buy') addQ('קונים ציוד', `${ils(a)} ב-${C.D(d)}`, [{ dir: 'out', amount: a, date: d }], close);
        else if (k === 'cash') addQ('נכנס כסף', `${ils(a)} ב-${C.D(d)}`, [{ dir: 'in', amount: a, date: d }], close);
        else addQ('מגייסים עובד', `${ils(a)} בכל חודש, החל מ-${C.D(d)}`, [0, 1, 2, 3].map(i => ({ dir: 'out', amount: a, date: nextM(d, i) })), close); }; });
  };
  const later = () => { clearTimeout(T); T = setTimeout(run, 500); foot(); };
  const foot = () => { const s = $('#cis', b); if (!s) return; s.innerHTML = dirty() ? '<button type="button" class="btn primary block lg" data-save>לשמור את המסגרות</button><button type="button" class="btn ghost block" data-undo>להחזיר למה שהיה</button>' : '';
    const v = $('[data-save]', s); if (v) v.onclick = save; const u = $('[data-undo]', s); if (u) u.onclick = load; };
  const pt = p => Number(p.room) >= 0 ? `${ils(p.room)} מעל המינימום שלנו` : `חסרים ${ils(p.room)} למינימום שלנו`;
  const run = async () => { const my = ++seq, r = $('#cir', b); if (!r) return;
    if (!navigator.onLine) { r.innerHTML = '<p class="muted">החישוב דורש קליטה</p>'; return; }
    r.classList.add('busy'); const { data: d, error } = await sb.rpc('cash_sim', { p: { lines: lines(), extra: [...Q.flatMap(q => q.rows), ...X.filter(x => x.amount > 0 && x.date)] } }).then(z => z, e => ({ error: e })); if (my !== seq || !r.isConnected) return; r.classList.remove('busy');
    if (error) { r.innerHTML = `<p class="cs-note warn">${esc(errText(error, 'לא חושב'))}</p>`; return; }
    const A = d.after, B = d.before, k = Number(d.delta) || 0, same = !k && A.date === B.date;
    r.innerHTML = `<small>השבוע הכי קשה</small>${same ? `<b>${C.D(A.date)} · ${pt(A)}</b><small>${dirty() || trying() ? 'זה לא משנה את השבוע הכי קשה' : 'בוחרים שאלה למטה, ורואים כאן מה יקרה'}</small>`
      : `<b>${C.D(A.date)} · ${pt(A)}</b><small>בלי השינוי: ${C.D(B.date)} · ${pt(B)}</small><span class="pill ${k >= 0 ? 'ok' : 'bad'}">${k >= 0 ? 'משתפר' : 'מחמיר'} ב-${ils(k)}</span>`}<small>${A.cross ? `יורדים מתחת למינימום ב-${C.D(A.cross)}` : 'לא יורדים מתחת למינימום'} · ${ST[A.state]}${A.state !== B.state ? ` במקום ${ST[B.state]}` : ''}</small>`; };
  const save = () => { const L = lines(); if (L.some(l => l.temporary && !l.until)) return toast('למסגרת זמנית צריך תאריך סיום', 2600, 'error');
    sheet(`<h3>לשמור את המסגרות?</h3><p>התחזית, הרמזור וההתראות יתעדכנו לכל השותפים.${trying() ? ' מה שבניסוי לא יישמר.' : ''}</p><label class="field">מה השתנה (לא חובה)<input id="cin" maxlength="300" placeholder="למשל: הבנק האריך בחודש"></label><div class="row-btns"><button class="btn ghost" data-close>עוד לא</button><button class="btn primary" id="ciy">לשמור</button></div>`, (s, close) => {
      $('#ciy', s).onclick = async e => { const t = e.currentTarget; if (!navigator.onLine) return toast('השמירה דורשת קליטה', 2600, 'error'); t.disabled = true; const { error } = await sb.rpc('cash_credit_save', { p_lines: L, p_note: $('#cin', s).value || null }).then(z => z, x => ({ error: x }));
        if (error) { t.disabled = false; return toast(errText(error, 'לא נשמר'), 3200, 'error'); } close(); (await import('./cash.js')).forget?.(); haptic('success'); toast('המסגרות עודכנו', 2000, 'success'); load(); }; }); };
  await load();
}
