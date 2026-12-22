// כסף · בנק: #/cash/bank (קובץ בנק, חשבונות, חריגים) ו-#/cash/bank/review (סקירה, שורה אחת בכל פעם).
// 404: קובץ אשראי (אותה פונקציה bank-import, kind=card) · #/cash/bank/cards (סיווג לפי בית עסק) · #/cash/bank/pay (אישור תשלום ↔ חשבונית).
//      fin_match_status: כרטיסים (מחזור אחרון = N תנועות, ירד מהבנק?), כמה מחכה. fin_automation_health: שורה אחת "רץ לבד". כל כפתור / שורה מוצגים רק כשיש בהם מידע.
// קובץ: bank-import (db/377 + functions/bank-import). קודם תצוגה מקדימה (commit=0), ורק "לשמור" שומר (commit=1). שם הקובץ: textContent בלבד.
// סקירה: bank_review_queue / bank_review_decide (db/371). בלי קליטה: ההחלטה נכנסת לתור לפי הסדר.
import { sb, $, esc, icon, toast, haptic, sheet, noteErr, replaceHash, enqueue, skeleton } from '../lib/core.js';
import { SUPABASE_URL, SUPABASE_ANON } from '../config.js';
import { errText } from '../lib/audit.js';
import * as C from '../lib/cash.js';
import { shell, forget } from './cash.js';

const { D, agorot } = C;
export const CAT = { collections: 'גבייה מלקוחות', refunds: 'החזרים', other_in: 'הכנסה אחרת', payroll_net: 'שכר נטו', payroll_tax: 'מס ניכויים וביטוח לאומי', vat: 'מע״מ',
  suppliers: 'ספקים', equipment_maint: 'ציוד ותחזוקה', vehicle_fuel: 'רכב ודלק', insurance: 'ביטוח', software: 'תוכנה ומנויים', office_misc: 'משרד ושונות', bank_fees: 'עמלות בנק',
  capex: 'השקעה ברכוש', card_settlement: 'חיוב כרטיס אשראי', debt: 'הלוואות', owners: 'בעלים', internal_transfer: 'העברה בין חשבונות' };
const REASON = { chain_broken: 'היתרה בקובץ לא ממשיכה את היתרה האחרונה', gap: 'חסרים ימים בין הקובץ הקודם לזה', account_unknown: 'החשבון בקובץ לא מוכר' };
const gone = e => e?.code === '42501';
const missing = e => e?.code === 'PGRST202' || /Could not find the function/i.test(e?.message || '');

export async function renderBank(el, sub) {
  if (sub === 'review') return renderReview(el);
  if (sub === 'cards') return renderCards(el);
  if (sub === 'pay') return renderPay(el);
  const b = shell(el, 'bank', () => ({ screen: 'bank' }));
  b.innerHTML = skeleton('list', 4);
  const { data, error } = await sb.rpc('bank_status').then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) {
    if (gone(error)) return replaceHash('#/', true);
    if (error) noteErr(error, 'bank_status');
    b.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('alert', 28)}</span><b>${missing(error) ? 'הבנק עוד לא פעיל בשרת' : navigator.onLine ? 'הבנק לא נטען' : 'אין קליטה כרגע'}</b>${missing(error) ? '' : `<button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button>`}</div>`;
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderBank(el, sub)); return;
  }
  // 404: כרטיסים, תורים, ריצה לבד. שרת לפני 404 = פשוט לא מוצג
  const [ms, ah] = await Promise.all([sb.rpc('fin_match_status').then(r => r.data, () => null), sb.rpc('fin_automation_health').then(r => r.data, () => null)]);
  if (!el.isConnected) return;
  paintBank(el, b, data, ms, ah);
}

const ago = t => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 2 ? 'עכשיו' : m < 60 ? `לפני ${m} דק׳` : m < 1440 ? `לפני ${Math.round(m / 60)} שע׳` : D(String(t).slice(0, 10)); };
const num = n => `<bdi dir="ltr" class="num">${Number(n) || 0}</bdi>`;
function matchBlocks(ms, ah) {
  if (!ms) return { top: '', side: '', up: '' };
  const pw = Number(ms.pay_waiting) || 0, cw = Number(ms.card_waiting) || 0;
  const top = (pw ? `<a class="card cs-revc" href="#/cash/bank/pay"><div class="grow"><b>${pw === 1 ? 'תשלום אחד מלקוח לאישור' : `${num(pw)} תשלומים מלקוחות לאישור`}</b><small class="muted">המערכת מצאה חשבונית, צריך "כן" או "לא"</small></div><span class="btn primary sm">לאשר</span></a>` : '')
    + (cw ? `<a class="card cs-revc" href="#/cash/bank/cards"><div class="grow"><b>לסווג ${num(cw)} תנועות אשראי</b><small class="muted">לפי בית עסק: החלטה אחת לכל המקום</small></div><span class="btn primary sm">לסווג</span></a>` : '');
  const cards = (ms.cards || []).filter(c => c.cycle).map(c => { const y = c.cycle;
    return `<div class="cs-env"><div class="grow"><b>${esc(c.label)} <bdi dir="ltr" class="num">${esc(c.last4 || '')}</bdi></b>
      <small>חיוב ${D(y.charge_date)}: ${num(y.n)} תנועות${y.settled ? ` · <span class="ok">ירד מהבנק ${D(y.bank_date)}</span>` : y.charge_date < C.todayIL() ? ' · <span class="bad">לא נמצא חיוב תואם בבנק</span>' : ' · עוד לא ירד מהבנק'}</small></div>
      <span class="cs-v">${C.ils(y.total)}</span></div>`; }).join('');
  const run = autoTable(ms, ah);
  const up = `<div class="card cs-up"><div class="grow"><b>קובץ אשראי</b><small class="muted">פירוט חיובים מחברת האשראי: לאומי, דיינרס, מקס, כאל, ישראכרט</small></div>
      <label class="btn ghost">${icon('file', 18)} להעלות<input type="file" id="cscf" accept=".xls,.xlsx,.csv,.html,.htm" hidden></label></div>`;
  return { top, side: cards ? `<h2 class="sh cs-h">כרטיסי אשראי</h2><div class="card cs-levs">${cards}</div>` : '', up, run };
}

// "מה רץ לבד · מה דורש אדם": שורה לכל תהליך. עמודה שמאלית = מה מחכה לאדם (קישור למקום שבו עושים את זה), או ✓
const UNLINKED = '#/cash/all/s:' + encodeURIComponent(JSON.stringify({ f: { range: 'all', from: null, to: null, dir: 'in', party_kinds: ['unlinked'] }, g: 'party', s: 'amount', o: 'desc' }));
function autoTable(ms, ah) {
  if (!ah) return '';
  const w = ah.waiting || {}, dn = ah.done || {}, cl = ms?.classified || ah.classified || {}, pct = cl.lines ? Math.round(cl.sorted / cl.lines * 100) : null;
  const need = (n, href, verb) => Number(n) ? (href ? `<a class="cs-need" href="${href}">${num(n)} ${verb}</a>` : `<span class="cs-need bad">${num(n)} ${verb}</span>`) : `<span class="ok cs-none" aria-label="אין">${icon('check', 16)}</span>`;
  const rows = [
    ['קובץ בנק', 'מזהה חשבון, מסווג ומתאים', `<span class="muted">להעלות פעם בשבוע</span>`],
    ['קובץ אשראי', 'מפרק לחודשים ומקשר לחיוב בבנק', `<span class="muted">להעלות פעם בחודש</span>`],
    ['סיווג תנועות בנק', pct != null ? `${pct}% מסווג${Number(dn.bank_auto) ? ` · ${num(dn.bank_auto)} לבד` : ''}` : 'לפי חוקים ושמות שנלמדו', need(w.bank_review, '#/cash/bank/review', 'לסקור')],
    ['סיווג אשראי', `${num(dn.card_auto)} לבד${Number(dn.learned_merchants) ? ` · ${num(dn.learned_merchants)} בתי עסק נלמדו` : ''}`, need(w.card_lines, '#/cash/bank/cards', 'לסווג')],
    ['תשלום מלקוח ↔ חשבונית', `${num(dn.pay_auto_30d)} לבד ב-30 יום`, need(w.pay_match, '#/cash/bank/pay', 'לאשר')],
    ['תקבול בלי לקוח', 'אין חשבונית מתאימה במורנינג', need(ah.unmatched_in, UNLINKED, 'לבדוק')],
    ['חיוב אשראי בבנק', `${num(dn.card_cycles_linked)} חודשים קושרו`, need(ah.cards_unlinked, null, 'לא נמצאו')],
    ['שיוך הוצאה לפרויקט', 'הצעה לכל הוצאה', need(w.cost_queue, '#/pcost', 'לאשר')],
  ];
  const f = Number(ah.failed_24h) || 0;
  return `<h2 class="sh cs-h">מה רץ לבד · מה דורש אדם</h2><div class="card cs-autot"><table class="t"><thead><tr><th scope="col">תהליך</th><th scope="col">רץ לבד</th><th scope="col">אדם</th></tr></thead>
    <tbody>${rows.map(([a, bb, c]) => `<tr><th scope="row">${a}</th><td>${bb}</td><td>${c}</td></tr>`).join('')}</tbody></table>
    <p class="muted small cs-auto">${f ? `<span class="bad">${num(f)} ריצות נכשלו ב-24 שעות</span> · ` : ''}רץ כל 15 דקות${ah.last_run ? ` · אחרון ${ago(ah.last_run)}` : ' · עוד לא רץ'}</p></div>`;
}

function paintBank(el, b, s, ms, ah) {
  const mb = matchBlocks(ms, ah);
  const li = s.last_import, toReview = Math.max(Number(li?.to_review) || 0, Number(ah?.waiting?.bank_review) || 0), ce = s.chain_error, broken = s.state === 'chain_broken' && ce;
  const accounts = (s.accounts || []).map(a => `<div class="cs-env"><div class="grow"><b>${esc(a.label || a.bank)}${a.restricted ? ' <small class="muted">· מוקפא, לא נספר</small>' : ''}</b>
      <small>${a.last_line_date ? `תנועה אחרונה ${D(a.last_line_date)}` : 'עוד אין קובץ'}${a.chain_ok === false ? ' · <span class="bad">השרשרת נשברה</span>' : ''}</small></div><span class="cs-v">${a.balance_agorot != null ? C.money(Number(a.balance_agorot) / 100) : ''}</span></div>`).join('');
  const brk = broken ? `<div class="card cs-break" role="alert"><b>${icon('alert', 18)} ${REASON[ce.reason] || 'השרשרת נשברה'}</b>
      <p>${ce.gap_from ? `חסר מ-${D(ce.gap_from)}${ce.gap_to ? ` עד ${D(ce.gap_to)}` : ''}. ` : ''}${ce.export_from ? `להוציא מהבנק קובץ שמתחיל ב-${D(ce.export_from)} ולהעלות אותו.` : 'להוציא קובץ שממשיך מהתנועה האחרונה ולהעלות אותו.'}</p></div>` : '';
  const uploadPrimary = !toReview;
  const up = `<div class="card cs-up"><div class="grow"><b>קובץ בנק</b><small class="muted">${li ? `אחרון: ${D(li.date || String(li.at).slice(0, 10))} · <bdi dir="ltr" class="num">${Number(li.new_lines) || 0}</bdi> שורות חדשות` : 'Excel או HTML מהבנק'}</small></div>
      <label class="btn ${uploadPrimary ? 'primary' : 'ghost'}">${icon('file', 18)} להעלות קובץ<input type="file" id="csbf" accept=".xls,.xlsx,.html,.htm,.csv" hidden></label></div>`;
  const rev = toReview ? `<a class="card cs-revc" href="#/cash/bank/review"><div class="grow"><b>${toReview === 1 ? 'שורה אחת לסיווג' : `${num(toReview)} שורות לסיווג`}</b><small class="muted">שורה אחת בכל פעם. מה שאושר פעם אחת נלמד</small></div><span class="btn primary sm">לסקור</span></a>` : '';
  const an = (s.anomalies || []).length ? `<h2 class="sh cs-h">חריגים</h2><div class="card cs-levs">${s.anomalies.slice(0, 8).map(a => `<div class="cs-env"><div class="grow"><b>${esc(a.label)}</b>
      <small>${a.kind === 'price_up' ? `עלה מ-${C.money(Number(a.prev_agorot) / 100)}` : 'מוטב חדש'} · ${D(a.date)}</small></div><span class="cs-v">${C.money(Number(a.amount_agorot) / 100)}</span></div>`).join('')}</div>` : '';
  b.innerHTML = `<div class="cs-grid2"><div class="cs-stack">${brk}${mb.top}${rev}${up}${mb.up}${mb.run || ''}</div><div class="cs-stack">${accounts ? `<div class="card cs-levs">${accounts}</div>` : ''}${mb.side}${an}</div></div>
    <a class="btn ghost cs-books" href="#/cash/books">${icon('file', 18)} חבילה לרו״ח</a>`;
  $('#csbf', b).onchange = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) preview(el, f); };
  $('#cscf', b)?.addEventListener('change', e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) cardPreview(el, f); });
}

async function call(file, commit, kind = '') {
  const { data: { session } } = await sb.auth.getSession();
  const fd = new FormData(); fd.append('file', file); fd.append('commit', commit ? '1' : '0'); if (kind) fd.append('kind', kind);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/bank-import`, { method: 'POST', body: fd, headers: { Authorization: 'Bearer ' + (session?.access_token || ''), apikey: SUPABASE_ANON } });
  let j = {}; try { j = await r.json(); } catch { /* */ }
  return { code: r.status, j };
}
async function preview(el, file) {
  if (!navigator.onLine) return toast('קובץ בנק צריך קליטה', 2600, 'error');
  if (file.size > 10 * 1024 * 1024) return toast('הקובץ גדול מ-10MB', 3000, 'error');
  const close = sheet(`<div class="cs-pv"><h2>תצוגה מקדימה</h2><p class="muted cs-fn"></p><div id="cspv">${skeleton('list', 3)}</div></div>`, s => { s.querySelector('.cs-fn').textContent = file.name; });
  let r; try { r = await call(file, false); } catch (e) { close(); return toast(errText(e, 'הקובץ לא נקרא'), 3500, 'error'); }
  const box = document.querySelector('#cspv'); if (!box) return;
  const j = r.j || {};
  if (r.code === 415 || j.error === 'format') { box.innerHTML = `<p class="cs-note warn">הקובץ לא נראה כמו ייצוא מהבנק. צריך Excel או HTML מתוך האתר של הבנק.</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  if (r.code >= 400 && r.code !== 409 && r.code !== 422) { box.innerHTML = `<p class="cs-note warn">${r.code === 403 || r.code === 401 ? 'אין הרשאה' : 'הקובץ לא נקרא. לנסות שוב'}</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  if (j.status === 'duplicate_file') { box.innerHTML = `<p class="cs-note">הקובץ הזה כבר הועלה. אין מה לשמור.</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  const rej = j.status === 'rejected';
  box.innerHTML = `<div class="cs-levs">
      <div class="cs-env"><div class="grow"><b>${esc(j.account_label || j.account || '')}</b><small>${j.from ? `${D(j.from)} עד ${D(j.to)}` : ''}</small></div></div>
      <div class="cs-env"><div class="grow"><b>שורות</b><small><bdi dir="ltr" class="num">${Number(j.new) || 0}</bdi> חדשות · <bdi dir="ltr" class="num">${Number(j.dup) || 0}</bdi> כבר במערכת</small></div><span class="cs-v num">${Number(j.lines ?? j.parsed) || 0}</span></div>
      ${j.opening != null ? `<div class="cs-env"><div class="grow"><b>יתרה</b><small>פתיחה ← סגירה</small></div><span class="cs-v">${C.ils(j.opening)} ← ${C.ils(j.closing)}</span></div>` : ''}</div>
    ${rej ? `<p class="cs-note bad">${REASON[j.reason] || 'הקובץ לא מתאים'}${j.export_from ? `. להוציא קובץ שמתחיל ב-${D(j.export_from)}` : ''}</p><button class="btn ghost block" data-close>סגירה</button>`
      : `<div class="cs-ls-act"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="cscommit" ${Number(j.new) ? '' : 'disabled'}>לשמור <bdi dir="ltr" class="num">${Number(j.new) || 0}</bdi> שורות</button></div>`}`;
  bindClose();
  document.querySelector('#cscommit')?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;
    let c; try { c = await call(file, true); } catch (er) { btn.disabled = false; return toast(errText(er, 'לא נשמר'), 3500, 'error'); }
    if (c.code >= 400 || c.j.status === 'rejected') { btn.disabled = false; return toast(REASON[c.j.reason] || 'לא נשמר. לנסות שוב', 3500, 'error'); }
    close(); haptic('success');
    // התחזית נבנית פעם ביום (390): אחרי קובץ בנק בונים מיד, והתזרים נטען מחדש בכניסה הבאה
    forget(); sb.rpc('fin_forecast_build').then(() => forget(), () => {});
    const n = Number(c.j.to_review ?? c.j.classified?.to_review) || 0;
    toast(`נשמרו ${Number(c.j.new) || 0} שורות${n ? `. ${n} לסקירה` : ''}`, 2600, 'success');
    if (n) replaceHash('#/cash/bank/review'); else renderBank(el);
  });
  function bindClose() { document.querySelectorAll('#sheet [data-close]').forEach(x => x.onclick = close); }
}

// ---------- סקירה ----------
async function renderReview(el) {
  const b = shell(el, 'bank', () => ({ screen: 'review', line: R.cur ? String(R.cur.line_id) : undefined }));
  b.innerHTML = skeleton('detail', 3);
  const { data, error } = await sb.rpc('bank_review_queue', { p_limit: 30 }).then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'bank_review_queue');
    b.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('alert', 28)}</span><b>הסקירה לא נטענה</b><button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button></div>`;
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderReview(el)); return; }
  R.items = data.items || []; R.total = Number(data.total) || R.items.length; R.done = 0;
  const { data: G } = R.skip ? {} : await sb.rpc('bank_groups').then(r => r, () => ({})); R.skip = false;
  if (!el.isConnected) return;
  if (G?.groups?.length) return groups(el, b, G);
  next(el, b);
}
// 487: קודם מה שאפשר לאשר יחד (העברות עם צד שני, משכורות של חודש), ואחר כך אחת אחת. מורידים סימון ממה שלא נכון
function groups(el, b, G) {
  const N = n => `<bdi dir="ltr" class="num">${n}</bdi>`, sum = g => g.k === 'pair' ? `${g.n} תנועות` : `${g.n} תשלומים · ${C.ils(g.out)}`, top = G.groups.slice(0, 3), more = G.groups.slice(3);
  const card = (g, i) => `<div class="card bg-g" data-g="${esc(g.k)}"><b>${esc(g.title)}</b><small class="muted">${sum(g)}</small><small class="muted">${esc(g.why)}</small>
    <details><summary>לראות מה בפנים</summary><div class="bg-l">${g.lines.map(l => `<label class="cs-chk2"><input type="checkbox" checked value="${l.id}"><span><b>${C.ils(l.amount)}</b> ${D(l.date)} · <span class="bg-t">${esc(l.text || '')}</span></span></label>`).join('')}</div></details>
    <button type="button" class="btn ${i ? 'ghost' : 'primary'} block" data-ok>לאשר ${N(g.n)}</button></div>`;
  b.innerHTML = `<div class="stack bg"><div class="card bg-top"><b>${G.rest_new ? `${N(G.rest_new)} תנועות חדשות מחכות${G.big ? `, מתוכן ${N(G.big)} גדולות` : ''}` : 'אין תנועות חדשות שמחכות'}</b><small class="muted">${G.rest_new ? 'אלה שמשפיעות על התחזית. אחת אחת, הגדולה קודם' : 'מה שנשאר הוא היסטוריה, ולא משפיע על התחזית'}</small>
      ${G.rest ? `<button type="button" class="btn ${G.rest_new ? 'primary' : 'ghost'} block" data-one>${G.rest_new ? 'להתחיל' : 'לעבור על השאר'}</button>` : ''}</div>
    <h3 class="sh">אפשר לאשר יחד</h3>${top.map((g, i) => card(g, G.rest_new ? 1 : i)).join('')}
    ${more.length ? `<details class="fold"><summary><span class="sh">חודשים קודמים</span><span class="count">${more.length}</span></summary><div class="stack">${more.map(g => card(g, 1)).join('')}</div></details>` : ''}</div>`;
  b.querySelector('[data-one]')?.addEventListener('click', () => { haptic('tap'); next(el, b); });
  b.querySelectorAll('[data-g]').forEach(w => {
    const btn = w.querySelector('[data-ok]'), pick = () => [...w.querySelectorAll('input:checked')].map(x => +x.value);
    w.addEventListener('change', () => { const n = pick().length; btn.disabled = !n; btn.innerHTML = `לאשר ${N(n)}`; });
    btn.onclick = async () => { if (!navigator.onLine) return toast('אישור קבוצה דורש קליטה', 2600, 'error');
      btn.disabled = true; const { data, error } = await sb.rpc('bank_group_approve', { p_key: w.dataset.g, p_lines: pick() }); forget();
      if (error) { btn.disabled = false; return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
      haptic('success'); toast(`אושרו ${data.n}. נשארו ${data.left}`, 2200, 'success'); renderReview(el); };
  });
}
const R = { items: [], total: 0, done: 0, cur: null };
function next(el, b) {
  const it = R.cur = R.items.shift();
  if (!it) { b.innerHTML = `<div class="card cs-empty"><div class="cs-empty-g ok" aria-hidden="true">${icon('check', 28)}</div><h2>הכל נסקר</h2><a class="btn ghost" href="#/cash">לתזרים</a></div>`; return; }
  const sg = it.suggestion, inn = Number(it.amount_agorot) > 0, left = R.total - R.done;
  const cats = (it.categories || []).filter(k => CAT[k]);
  b.innerHTML = `<div class="cs-rv"><div class="cs-rv-c"><small class="muted"><bdi dir="ltr" class="num">${left}</bdi> לסקירה</small><div class="cs-prog"><i style="width:${R.total ? Math.round(R.done / R.total * 100) : 0}%"></i></div></div>
    <div class="card cs-rvl"><small class="muted">${esc(it.account || '')} · ${C.dow(it.date)} ${D(it.date)}</small><div class="cs-rv-a ${inn ? 'in' : ''}">${agorot(it.amount_agorot)}</div>
      <p class="cs-raw"></p><small class="muted cs-ext"></small></div>
    ${sg ? `<div class="card cs-sug"><small class="muted">נראה כמו</small><b>${esc(sg.title)}</b><small>${esc(sg.sub || '')}${sg.amount != null ? ` · ${C.ils(sg.amount)}` : ''}</small>${(sg.why || []).length ? `<ul>${sg.why.slice(0, 3).map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>` : ''}
    ${it.alias_candidate ? `<label class="cs-chk2"><input type="checkbox" id="csalias" checked><span>בפעם הבאה לזהות לבד</span></label>` : ''}
    <div class="cs-rv-act">${sg ? `<button class="btn primary lg" data-a="approve">כן, זה</button><button class="btn ghost" data-a="reject">לא</button>` : ''}
      <button class="btn ghost" data-a="cat">${sg ? 'קטגוריה אחרת' : 'לבחור קטגוריה'}</button><button class="btn ghost sm" data-a="later">אחר כך</button></div></div>`;
  b.querySelector('.cs-raw').textContent = it.raw || ''; b.querySelector('.cs-ext').textContent = it.extended || '';
  const go = async (action, category = null) => {
    const args = { p_line_id: it.line_id, p_action: action, p_category: category, p_make_alias: !!$('#csalias', b)?.checked && action !== 'later' };
    b.querySelectorAll('[data-a]').forEach(x => x.disabled = true);
    if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'bank_review_decide', qk: 'bank_review:' + it.line_id, args }); }
    else { const { data, error } = await sb.rpc('bank_review_decide', args); forget();
      if (error) { b.querySelectorAll('[data-a]').forEach(x => x.disabled = false); return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
      if (data?.left != null) R.total = R.done + 1 + Number(data.left); }
    haptic('tap'); if (action !== 'later') R.done++; else { R.items.push(it); R.total = Math.max(R.total, R.done + R.items.length); }
    next(el, b);
  };
  b.querySelectorAll('[data-a]').forEach(x => x.onclick = () => {
    const a = x.dataset.a; if (a !== 'cat') return go(a);
    sheet(`<div class="cs-cats"><h2>קטגוריה</h2><div class="chips big">${(cats.length ? cats : Object.keys(CAT)).map(k => `<button type="button" class="chip" data-c="${k}">${CAT[k]}</button>`).join('')}</div></div>`,
      (s, close) => s.querySelectorAll('[data-c]').forEach(c => c.onclick = () => { close(); go('categorize', c.dataset.c); }));
  });
}

// ---------- קובץ אשראי (404) ----------
const CREASON = { account_unknown: 'כרטיס שלא מוכר במערכת', duplicate_cycle: 'כבר במערכת', total_mismatch: 'הסכום לא תואם לדף', error: 'לא נקרא' };
async function cardPreview(el, file) {
  if (!navigator.onLine) return toast('קובץ אשראי צריך קליטה', 2600, 'error');
  if (file.size > 10 * 1024 * 1024) return toast('הקובץ גדול מ-10MB', 3000, 'error');
  const close = sheet(`<div class="cs-pv"><h2>קובץ אשראי</h2><p class="muted cs-fn"></p><div id="cspv">${skeleton('list', 3)}</div></div>`, s => { s.querySelector('.cs-fn').textContent = file.name; });
  let r; try { r = await call(file, false, 'card'); } catch (e) { close(); return toast(errText(e, 'הקובץ לא נקרא'), 3500, 'error'); }
  const box = document.querySelector('#cspv'); if (!box) return;
  const j = r.j || {}, bindClose = () => document.querySelectorAll('#sheet [data-close]').forEach(x => x.onclick = close);
  if (r.code === 415) { box.innerHTML = `<p class="cs-note warn">זה לא נראה כמו פירוט עסקאות. באתר של חברת האשראי: פירוט חיובים → ייצוא ל-Excel.</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  if (r.code === 422) { box.innerHTML = `<p class="cs-note warn">${esc(j.hint || 'בקובץ אין תאריך חיוב')}</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  if (r.code >= 400) { box.innerHTML = `<p class="cs-note warn">${r.code === 403 || r.code === 401 ? 'אין הרשאה' : 'הקובץ לא נקרא. לנסות שוב'}</p><button class="btn ghost block" data-close>סגירה</button>`; return bindClose(); }
  const cyc = (j.cycles || []).slice().sort((a, b) => String(b.charge_date).localeCompare(String(a.charge_date)));
  const nnew = Number(j.new) || 0;
  box.innerHTML = `<div class="cs-levs">${cyc.slice(0, 14).map(c => `<div class="cs-env"><div class="grow"><b>${esc(c.account_label || 'כרטיס')} <bdi dir="ltr" class="num">${esc(c.last4 || '')}</bdi> · חיוב ${D(c.charge_date)}</b>
      <small>${num(c.lines)} תנועות${c.status === 'preview' ? ` · ${num(c.new)} חדשות` : ` · ${CREASON[c.reason || c.status] || ''}`}</small></div>
      <span class="cs-v">${c.statement_total != null ? C.ils(c.statement_total) : ''}</span></div>`).join('')}
      ${cyc.length > 14 ? `<p class="muted small">ועוד ${num(cyc.length - 14)} חודשים</p>` : ''}</div>
    ${(j.unknown_cards || []).length ? `<p class="cs-note warn">כרטיס שלא מוכר: <bdi dir="ltr">${(j.unknown_cards || []).map(esc).join(', ')}</bdi>. התנועות שלו לא ייכנסו.</p>` : ''}
    <div class="cs-ls-act"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="csccommit" ${nnew ? '' : 'disabled'}>לשמור ${num(nnew)} תנועות</button></div>`;
  bindClose();
  document.querySelector('#csccommit')?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'שומר ומסווג…';
    let c; try { c = await call(file, true, 'card'); } catch (er) { btn.disabled = false; return toast(errText(er, 'לא נשמר'), 3500, 'error'); }
    if (c.code >= 400 || c.j.status !== 'committed') { btn.disabled = false; return toast('לא נשמר. לנסות שוב', 3500, 'error'); }
    haptic('success'); forget(); sb.rpc('fin_forecast_build').then(() => forget(), () => {});
    const w = Number(c.j.waiting) || 0;
    box.innerHTML = `<div class="cs-done"><p class="cs-big">${num(c.j.received)} תנועות נקלטו</p><p>${num(c.j.sorted)} סווגו לבד${w ? ` · <b>${num(w)} מחכות לך</b>` : ''}</p></div>
      <div class="cs-ls-act">${w ? `<button class="btn ghost" data-close>אחר כך</button><a class="btn primary" href="#/cash/bank/cards" data-go>לסווג עכשיו</a>` : `<button class="btn primary block" data-close>סגירה</button>`}</div>`;
    bindClose(); document.querySelector('#sheet [data-go]')?.addEventListener('click', () => close());
    if (!w) renderBank(el);
  });
}

// ---------- סיווג אשראי לפי בית עסק ----------
const CQ = { items: [], total: 0, done: 0, cats: [] };
async function renderCards(el) {
  const b = shell(el, 'bank', () => ({ screen: 'cards' }));
  b.innerHTML = skeleton('detail', 3);
  const { data, error } = await sb.rpc('card_review_queue', { p_limit: 50 }).then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'card_review_queue');
    b.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('alert', 28)}</span><b>הרשימה לא נטענה</b><button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button></div>`;
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderCards(el)); return; }
  CQ.items = data.items || []; CQ.total = Number(data.merchants) || CQ.items.length; CQ.done = 0; CQ.cats = (data.categories || []).filter(k => CAT[k]);
  nextCard(el, b);
}
function nextCard(el, b) {
  const it = CQ.items.shift();
  if (!it) { b.innerHTML = `<div class="card cs-empty"><div class="cs-empty-g ok" aria-hidden="true">${icon('check', 28)}</div><h2>כל האשראי מסווג</h2><a class="btn ghost" href="#/cash/bank">לבנק</a></div>`; return; }
  b.innerHTML = `<div class="cs-rv"><div class="cs-rv-c"><small class="muted">${num(CQ.total - CQ.done)} בתי עסק</small><div class="cs-prog"><i style="width:${CQ.total ? Math.round(CQ.done / CQ.total * 100) : 0}%"></i></div></div>
    <div class="card cs-rvl"><small class="muted cs-cards"></small><div class="cs-rv-a">${C.ils(-it.total)}</div><p class="cs-raw"></p>
      <small class="muted">${num(it.n)} ${Number(it.n) === 1 ? 'תנועה' : 'תנועות'} · אחרונה ${D(it.last_date)}</small></div>
    <label class="cs-chk2"><input type="checkbox" id="csalw" checked><span>תמיד לבית העסק הזה</span></label>
    <div class="chips big" role="group" aria-label="קטגוריה">${CQ.cats.map(k => `<button type="button" class="chip" data-c="${k}">${CAT[k]}</button>`).join('')}</div>
    <div class="cs-rv-act"><button class="btn ghost sm" data-later>אחר כך</button></div></div>`;
  b.querySelector('.cs-raw').textContent = it.merchant || ''; b.querySelector('.cs-cards').textContent = it.cards || '';
  b.querySelector('[data-later]').onclick = () => { haptic('tap'); CQ.items.push(it); nextCard(el, b); };
  b.querySelectorAll('[data-c]').forEach(x => x.onclick = async () => {
    b.querySelectorAll('[data-c],[data-later]').forEach(y => y.disabled = true);
    const args = { p_key: it.key, p_category: x.dataset.c, p_always: $('#csalw', b).checked, p_line: null };
    if (!navigator.onLine) await enqueue({ kind: 'rpc', fn: 'card_review_decide', qk: 'card_review:' + it.key, args });
    else { const { error } = await sb.rpc('card_review_decide', args); if (error) { b.querySelectorAll('[data-c],[data-later]').forEach(y => y.disabled = false); return toast(errText(error, 'לא נשמר'), 3000, 'error'); } forget(); }
    haptic('tap'); CQ.done++; nextCard(el, b);
  });
}

// ---------- אישור תשלום מלקוח ↔ חשבונית ----------
const PQ = { items: [], total: 0, done: 0 };
const DOC = { 300: 'חשבון עסקה', 305: 'חשבונית מס', 320: 'חשבונית מס קבלה', 330: 'זיכוי', 400: 'קבלה' };
async function renderPay(el) {
  const b = shell(el, 'bank', () => ({ screen: 'pay' }));
  b.innerHTML = skeleton('detail', 3);
  const { data, error } = await sb.rpc('pay_match_queue', { p_limit: 50 }).then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'pay_match_queue');
    b.innerHTML = `<div class="oops" role="alert"><span class="oops-ic">${icon('alert', 28)}</span><b>הרשימה לא נטענה</b><button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button></div>`;
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderPay(el)); return; }
  PQ.items = data.items || []; PQ.total = Number(data.total) || PQ.items.length; PQ.done = 0;
  nextPay(el, b);
}
function nextPay(el, b) {
  const it = PQ.items.shift();
  if (!it) { b.innerHTML = `<div class="card cs-empty"><div class="cs-empty-g ok" aria-hidden="true">${icon('check', 28)}</div><h2>כל התשלומים מותאמים</h2><a class="btn ghost" href="#/cash/bank">לבנק</a></div>`; return; }
  const docs = it.docs || [], d0 = docs[0] || {};
  b.innerHTML = `<div class="cs-rv"><div class="cs-rv-c"><small class="muted">${num(PQ.total - PQ.done)} לאישור</small><div class="cs-prog"><i style="width:${PQ.total ? Math.round(PQ.done / PQ.total * 100) : 0}%"></i></div></div>
    <div class="card cs-rvl"><small class="muted">${esc(it.account || '')} · ${C.dow(it.date)} ${D(it.date)}</small><div class="cs-rv-a in">${C.ils(it.amount)}</div><p class="cs-raw"></p></div>
    <div class="card cs-sug"><small class="muted">זה התשלום על</small><b class="cs-payer"></b>
      <small>${docs.map(d => `${DOC[d.type] || 'מסמך'} <bdi dir="ltr" class="num">${esc(d.number)}</bdi> · ${D(d.date)} · ${C.ils(d.amount)}`).join('<br>')}</small>
      ${it.why ? `<ul>${String(it.why).split(/\s*·\s*/).filter(Boolean).slice(0, 4).map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>
    <div class="cs-rv-act"><button class="btn primary lg" data-a="1">כן, זה</button><button class="btn ghost" data-a="0">לא</button><button class="btn ghost sm" data-a="later">אחר כך</button></div></div>`;
  b.querySelector('.cs-raw').textContent = it.name || ''; b.querySelector('.cs-payer').textContent = d0.payer || '';
  b.querySelectorAll('[data-a]').forEach(x => x.onclick = async () => {
    const a = x.dataset.a; if (a === 'later') { haptic('tap'); PQ.items.push(it); return nextPay(el, b); }
    b.querySelectorAll('[data-a]').forEach(y => y.disabled = true);
    const args = { p_line: it.line_id, p_ok: a === '1' };
    if (!navigator.onLine) await enqueue({ kind: 'rpc', fn: 'pay_match_decide', qk: 'pay_match:' + it.line_id, args });
    else { const { error } = await sb.rpc('pay_match_decide', args); if (error) { b.querySelectorAll('[data-a]').forEach(y => y.disabled = false); return toast(errText(error, 'לא נשמר'), 3000, 'error'); } forget(); }
    haptic('tap'); PQ.done++; nextPay(el, b);
  });
}
