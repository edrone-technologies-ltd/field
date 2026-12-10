// כסף · בנק: #/cash/bank (קובץ בנק, חשבונות, חריגים) ו-#/cash/bank/review (סקירה, שורה אחת בכל פעם).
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
  paintBank(el, b, data);
}

function paintBank(el, b, s) {
  const li = s.last_import, toReview = Number(li?.to_review) || 0, ce = s.chain_error, broken = s.state === 'chain_broken' && ce;
  const accounts = (s.accounts || []).map(a => `<div class="cs-env"><div class="grow"><b>${esc(a.label || a.bank)}${a.restricted ? ' <small class="muted">· מוקפא, לא נספר</small>' : ''}</b>
      <small>${a.last_line_date ? `תנועה אחרונה ${D(a.last_line_date)}` : 'עוד אין קובץ'}${a.chain_ok === false ? ' · <span class="bad">השרשרת נשברה</span>' : ''}</small></div><span class="cs-v">${a.balance_agorot != null ? C.money(Number(a.balance_agorot) / 100) : ''}</span></div>`).join('');
  const brk = broken ? `<div class="card cs-break" role="alert"><b>${icon('alert', 18)} ${REASON[ce.reason] || 'השרשרת נשברה'}</b>
      <p>${ce.gap_from ? `חסר מ-${D(ce.gap_from)}${ce.gap_to ? ` עד ${D(ce.gap_to)}` : ''}. ` : ''}${ce.export_from ? `להוציא מהבנק קובץ שמתחיל ב-${D(ce.export_from)} ולהעלות אותו.` : 'להוציא קובץ שממשיך מהתנועה האחרונה ולהעלות אותו.'}</p></div>` : '';
  const uploadPrimary = !toReview;
  const up = `<div class="card cs-up"><div class="grow"><b>קובץ בנק</b><small class="muted">${li ? `אחרון: ${D(li.date || String(li.at).slice(0, 10))} · <bdi dir="ltr" class="num">${Number(li.new_lines) || 0}</bdi> שורות חדשות` : 'Excel או HTML מהבנק'}</small></div>
      <label class="btn ${uploadPrimary ? 'primary' : 'ghost'}">${icon('file', 18)} להעלות קובץ<input type="file" id="csbf" accept=".xls,.xlsx,.html,.htm,.csv" hidden></label></div>`;
  const rev = toReview ? `<a class="card cs-revc" href="#/cash/bank/review"><div class="grow"><b>לסקור <bdi dir="ltr" class="num">${toReview}</bdi> שורות</b><small class="muted">${li?.auto ? `<bdi dir="ltr" class="num">${Number(li.auto)}</bdi> זוהו לבד · ` : ''}שורה אחת בכל פעם</small></div><span class="btn primary sm">לסקור</span></a>` : '';
  const an = (s.anomalies || []).length ? `<h2 class="sh cs-h">חריגים</h2><div class="card cs-levs">${s.anomalies.slice(0, 8).map(a => `<div class="cs-env"><div class="grow"><b>${esc(a.label)}</b>
      <small>${a.kind === 'price_up' ? `עלה מ-${C.money(Number(a.prev_agorot) / 100)}` : 'מוטב חדש'} · ${D(a.date)}</small></div><span class="cs-v">${C.money(Number(a.amount_agorot) / 100)}</span></div>`).join('')}</div>` : '';
  b.innerHTML = `<div class="cs-grid2"><div class="cs-stack">${brk}${rev}${up}</div><div class="cs-stack">${accounts ? `<div class="card cs-levs">${accounts}</div>` : ''}${an}</div></div>
    <a class="btn ghost cs-books" href="#/cash/books">${icon('file', 18)} חבילה לרו״ח</a>`;
  $('#csbf', b).onchange = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) preview(el, f); };
}

async function call(file, commit) {
  const { data: { session } } = await sb.auth.getSession();
  const fd = new FormData(); fd.append('file', file); fd.append('commit', commit ? '1' : '0');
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
    e.currentTarget.disabled = true;
    let c; try { c = await call(file, true); } catch (er) { e.currentTarget.disabled = false; return toast(errText(er, 'לא נשמר'), 3500, 'error'); }
    if (c.code >= 400 || c.j.status === 'rejected') { e.currentTarget.disabled = false; return toast(REASON[c.j.reason] || 'לא נשמר. לנסות שוב', 3500, 'error'); }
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
  next(el, b);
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
