// 491: "מה אם" ומסגרות הבנק (#/cash/if). משנים מסגרת או מוסיפים הוצאה / הכנסה, ורואים מיד מה זה עושה לשבוע הכי קשה.
// הניסוי לא נשמר (cash_sim מבטל הכול בשרת). "לשמור את המסגרות" כותב למקור היחיד, וממנו מתעדכנים התחזית, הרמזור, הבנקים וההתראות. שותפים בלבד.
import { sb, $, $$, esc, toast, haptic, sheet, isoDay, noteErr, replaceHash } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import * as C from '../lib/cash.js';

const ils = n => C.ils(Math.abs(Number(n) || 0)), num = v => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const fmt = n => n || n === 0 ? Math.round(n).toLocaleString('en-US') : '', plus = d => isoDay(new Date(Date.now() + d * 864e5));
const ST = { red: 'אדום', yellow: 'צהוב', green: 'ירוק' };
export async function renderIf(el, shell) {
  const b = shell(el, '', () => ({ screen: 'if' })); b.innerHTML = '<div class="cs-sk"><i class="skb"></i><i class="skb tall"></i></div>';
  let G, X = [], T = null, seq = 0;
  const load = async () => {
    const { data, error } = await sb.rpc('cash_credit_get').then(r => r, e => ({ error: e })); if (!b.isConnected) return;
    if (error?.code === '42501') return replaceHash('#/', true);
    if (error || !data?.banks) { if (error) noteErr(error, 'cash_credit_get'); b.innerHTML = `<div class="oops" role="alert"><b>${navigator.onLine ? 'המסגרות לא נטענו' : 'אין קליטה כרגע'}</b><button class="btn" data-retry>לנסות שוב</button></div>`; $('[data-retry]', b).onclick = load; return; }
    G = data; G.orig = JSON.stringify(lines()); paint(); run();
  };
  const lines = () => G.banks.flatMap(k => k.lines.map(l => ({ ...l, account: k.code })));
  const dirty = () => JSON.stringify(lines()) !== G.orig;
  const paint = () => {
    b.innerHTML = `<div class="stack ci"><h2 class="sh">מה אם</h2><div class="card ci-r" id="cir" aria-live="polite"><p class="muted">מחשב…</p></div>
      <section><h3 class="sh">מסגרות הבנק</h3>${G.banks.map((k, i) => `<div class="card ci-k"><b>${esc(k.label)}</b>${k.lines.map((l, j) => `<div class="ci-l" data-i="${i}" data-j="${j}"><small>${esc(l.tier)}${l.temporary ? '' : ' · קבועה'}</small><div class="ci-f"><label class="field">סכום ₪<input inputmode="numeric" data-f="limit" dir="ltr" value="${fmt(l.limit)}"></label>${l.temporary ? `<label class="field">עד<input type="date" data-f="until" min="${isoDay()}" value="${esc(l.until || '')}"></label>` : ''}${l.temporary ? '<button type="button" class="btn ghost sm" data-del>להוריד</button>' : ''}</div></div>`).join('')}
        <button type="button" class="btn ghost sm" data-add="${i}">+ תוספת זמנית</button></div>`).join('')}
        ${G.updated_at ? `<p class="muted small">עודכן ${C.D(String(G.updated_at).slice(0, 10))}${G.updated_by ? ' · ' + esc(G.updated_by) : ''}</p>` : ''}</section>
      <section><h3 class="sh">הוצאה או הכנסה, לניסוי</h3>${X.map((x, i) => `<div class="card ci-x" data-x="${i}"><div class="chips"><button type="button" class="chip" data-dir="out" aria-pressed="${x.dir === 'out'}">יוצא</button><button type="button" class="chip" data-dir="in" aria-pressed="${x.dir === 'in'}">נכנס</button></div><div class="ci-f"><label class="field">סכום ₪<input inputmode="numeric" data-f="amount" dir="ltr" value="${fmt(x.amount)}"></label><label class="field">מתי<input type="date" data-f="date" min="${isoDay()}" max="${plus(90)}" value="${x.date}"></label><button type="button" class="btn ghost sm" data-xdel>להוריד</button></div></div>`).join('')}
        ${X.length < 6 ? '<button type="button" class="btn ghost block" data-xadd>+ הוצאה או הכנסה</button>' : ''}<p class="muted small">ניסוי בלבד. לא נכנס לתחזית.</p></section>
      <div class="ci-s" id="cis"></div></div>`;
    $$('.ci-l', b).forEach(w => { const l = G.banks[w.dataset.i].lines[w.dataset.j];
      $$('input', w).forEach(n => { n.oninput = () => { l[n.dataset.f] = n.dataset.f === 'limit' ? num(n.value) : n.value || null; later(); }; if (n.dataset.f === 'limit') n.onblur = () => { n.value = fmt(l.limit); }; });
      const d = $('[data-del]', w); if (d) d.onclick = () => { G.banks[w.dataset.i].lines.splice(+w.dataset.j, 1); paint(); run(); }; });
    $$('[data-add]', b).forEach(n => n.onclick = () => { haptic('tap'); G.banks[n.dataset.add].lines.push({ tier: 'תוספת זמנית', limit: 0, until: plus(30), temporary: true }); paint(); run(); $$('.ci-k', b)[n.dataset.add].querySelector('.ci-l:last-of-type input')?.focus(); });
    $$('.ci-x', b).forEach(w => { const x = X[w.dataset.x]; $$('[data-dir]', w).forEach(n => n.onclick = () => { x.dir = n.dataset.dir; $$('[data-dir]', w).forEach(y => y.setAttribute('aria-pressed', String(y === n))); later(); });
      $$('input', w).forEach(n => { n.oninput = () => { x[n.dataset.f] = n.dataset.f === 'amount' ? num(n.value) : n.value; later(); }; if (n.dataset.f === 'amount') n.onblur = () => { n.value = x.amount ? fmt(x.amount) : ''; }; }); $('[data-xdel]', w).onclick = () => { X.splice(+w.dataset.x, 1); paint(); run(); }; });
    const a = $('[data-xadd]', b); if (a) a.onclick = () => { haptic('tap'); X.push({ dir: 'out', amount: 0, date: plus(14) }); paint(); run(); $('.ci-x:last-of-type input', b)?.focus(); };
    foot();
  };
  const later = () => { clearTimeout(T); T = setTimeout(run, 500); foot(); };
  const foot = () => { const s = $('#cis', b); if (!s) return; s.innerHTML = dirty() ? '<button type="button" class="btn primary block lg" data-save>לשמור את המסגרות</button><button type="button" class="btn ghost block" data-undo>להחזיר למה שהיה</button>' : '';
    const v = $('[data-save]', s); if (v) v.onclick = save; const u = $('[data-undo]', s); if (u) u.onclick = load; };
  const pt = p => Number(p.room) >= 0 ? `${ils(p.room)} מעל הקו` : `חסרים ${ils(p.room)}`;
  const run = async () => { const my = ++seq, r = $('#cir', b); if (!r) return;
    if (!navigator.onLine) { r.innerHTML = '<p class="muted">החישוב דורש קליטה</p>'; return; }
    r.classList.add('busy'); const { data: d, error } = await sb.rpc('cash_sim', { p: { lines: lines(), extra: X.filter(x => x.amount > 0 && x.date) } }).then(z => z, e => ({ error: e })); if (my !== seq || !r.isConnected) return; r.classList.remove('busy');
    if (error) { r.innerHTML = `<p class="cs-note warn">${esc(errText(error, 'לא חושב'))}</p>`; return; }
    const A = d.after, B = d.before, k = Number(d.delta) || 0, same = !k && A.date === B.date;
    r.innerHTML = `<small>השבוע הכי קשה</small>${same ? `<b>${C.D(A.date)} · ${pt(A)}</b><small>${dirty() || X.some(x => x.amount > 0) ? 'לא משתנה' : 'משנים משהו למטה, ורואים כאן את ההשפעה'}</small>`
      : `<b>${C.D(A.date)} · ${pt(A)}</b><small>היום: ${C.D(B.date)} · ${pt(B)}</small><span class="pill ${k >= 0 ? 'ok' : 'bad'}">${k >= 0 ? 'משתפר' : 'מחמיר'} ב-${ils(k)}</span>`}<small>${A.cross ? `יורדים מתחת לקו ב-${C.D(A.cross)}` : 'לא יורדים מתחת לקו'} · ${ST[A.state]}${A.state !== B.state ? ` במקום ${ST[B.state]}` : ''}</small>`; };
  const save = () => { const L = lines(); if (L.some(l => l.temporary && !l.until)) return toast('למסגרת זמנית צריך תאריך סיום', 2600, 'error');
    sheet(`<h3>לשמור את המסגרות?</h3><p>התחזית, הרמזור וההתראות יתעדכנו לכל השותפים.${X.some(x => x.amount > 0) ? ' ההוצאות וההכנסות שבניסוי לא יישמרו.' : ''}</p><label class="field">מה השתנה (לא חובה)<input id="cin" maxlength="300" placeholder="למשל: הבנק האריך בחודש"></label><div class="row-btns"><button class="btn ghost" data-close>עוד לא</button><button class="btn primary" id="ciy">לשמור</button></div>`, (s, close) => {
      $('#ciy', s).onclick = async e => { const t = e.currentTarget; if (!navigator.onLine) return toast('השמירה דורשת קליטה', 2600, 'error'); t.disabled = true; const { error } = await sb.rpc('cash_credit_save', { p_lines: L, p_note: $('#cin', s).value || null }).then(z => z, x => ({ error: x }));
        if (error) { t.disabled = false; return toast(errText(error, 'לא נשמר'), 3200, 'error'); } close(); (await import('./cash.js')).forget?.(); haptic('success'); toast('המסגרות עודכנו', 2000, 'success'); load(); }; }); };
  await load();
}
