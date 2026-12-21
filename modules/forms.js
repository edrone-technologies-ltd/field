// טפסים (470). ארבעה מסכים: הספרייה, מילוי, טופס שמולא (מה קורה איתו ואצל מי), ובונה הטפסים. השרת אוכף הרשאות, חובה ותנאים.
import { sb, state, isManager, isPartner, cache, enqueue, sheet, uid, $, $$, esc, toast, icon, haptic, backBtn, goBack, replaceHash, addFieldPhoto, thumbUrls, zoom, ask, confirmBox, dm, isoDay, sendsLabel, skeleton } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { CTX, ROLES, OWNERS, TYPES, SRC, SRC_BY, whenOk, valTxt, formsFor, subRow, takeInit } from '../lib/forms.js';

const first = n => String(n || '').split(/\s+/)[0];
const fail = (el, title, retry) => { el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">${title}</h1></header><div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${navigator.onLine ? 'לא נטען' : 'אין קליטה כרגע'}</b><button class="btn primary" id="fmre">${icon('sync', 18)} לנסות שוב</button></div>`; $('#fmre', el).onclick = retry; };

// ---------- ספרייה ----------
export async function renderForms(el, a, b) {
  if (a === 'edit') return renderBuilder(el, b);
  if (a === 't') return renderTable(el, b);
  const M = isManager();
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1 class="grow">טפסים</h1>${M ? `<a class="hbtn" href="#/forms/edit/new" aria-label="טופס חדש">${icon('plus', 20)}</a>` : ''}</header><div id="fml" class="stack lg">${skeleton('list', 4)}</div>`;
  const [F, S] = await Promise.all([formsFor(null), sb.rpc('form_subs_list', {}).then(r => r.data, () => null)]);
  const box = $('#fml', el); if (!box) return; if (!F) return fail(el, 'טפסים', () => renderForms(el));
  const open = (S || []).filter(s => !s.void && s.open.length), live = F.filter(f => f.active), off = F.filter(f => !f.active);
  const fr = f => `<div class="lrow fm-f"><${f.ctx.includes('none') ? `a href="#/form/new/${f.id}/none"` : f.can_edit || M ? `a href="#/forms/t/${f.id}"` : 'span'} class="grow fm-o"><b>${esc(f.title)}</b><small>${esc(f.ctx.includes('none') ? f.hint || 'למילוי מכאן' : 'נפתח מתוך: ' + f.ctx.map(c => CTX[c]).join(', '))}</small></${f.ctx.includes('none') || f.can_edit || M ? 'a' : 'span'}>
    ${M ? `<a class="hbtn" href="#/forms/t/${f.id}" aria-label="מה מולא: ${esc(f.title)}">${icon('report', 18)}</a>` : ''}${f.can_edit ? `<a class="hbtn" href="#/forms/edit/${f.id}" aria-label="עריכה: ${esc(f.title)}">${icon('pen', 18)}</a>` : ''}</div>`;
  box.innerHTML = `${open.length ? `<section><div class="sh-row"><h3 class="sh">בטיפול</h3><span class="count">${open.length}</span></div><div class="list">${open.slice(0, 12).map(subRow).join('')}</div></section>` : ''}
    <section><div class="sh-row"><h3 class="sh">הטפסים</h3></div>${live.length ? `<div class="list">${live.map(fr).join('')}</div>` : '<div class="empty-line">אין עדיין טפסים</div>'}</section>
    ${off.length ? `<details class="fold"><summary><span class="sh">כבויים</span><span class="count">${off.length}</span></summary><div class="list">${off.map(fr).join('')}</div></details>` : ''}
    ${M ? `<a class="btn ghost block" href="#/forms/edit/new">${icon('plus', 18)} טופס חדש</a>` : ''}`;
}

// ---------- שדה למילוי ----------
const chips = (id, opts, v, multi) => `<div class="chips big" role="group">${opts.map(o => `<button type="button" class="chip" data-c="${esc(id)}" data-v="${esc(o)}" aria-pressed="${multi ? (v || []).includes(o) : v === o}">${esc(o)}</button>`).join('')}</div>`;
const fieldHtml = (f, v, n) => {
  const lb = `${esc(f.label)}${f.req ? '' : ' <small class="muted">לא חובה</small>'}`, id = esc(f.id);
  if (['choice', 'multi', 'yesno'].includes(f.type)) return `<div class="field fm-q" data-q="${id}"><span>${lb}</span>${chips(f.id, f.type === 'yesno' ? ['כן', 'לא'] : f.options || [], v, f.type === 'multi')}</div>`;
  if (f.type === 'photo') return `<div class="field fm-q" data-q="${id}"><span>${lb}</span><label class="btn ghost block">${icon('photo', 18)} ${n ? `צורפו ${n}` : 'צילום או מהגלריה'}<input type="file" accept="image/*" multiple data-ph="${id}" hidden></label></div>`;
  if (f.type === 'long') return `<label class="field fm-q" data-q="${id}"><span>${lb}</span><textarea rows="3" maxlength="2000" data-i="${id}">${esc(v ?? '')}</textarea></label>`;
  return `<label class="field fm-q" data-q="${id}"><span>${lb}</span><input type="${f.type === 'date' ? 'date' : 'text'}"${f.type === 'number' ? ' inputmode="decimal"' : ''} maxlength="300" data-i="${id}" value="${esc(v ?? '')}"></label>`;
};
const EMPTY = v => v == null || v === '' || (Array.isArray(v) && !v.length);
// מה יקרה אחרי השליחה, לפי התשובות עכשיו. אותו חישוב כמו בשרת
export const planOf = (steps, a) => { const on = (steps || []).filter(s => whenOk(s.when, a)), ids = new Set(on.map(s => s.id)); return on.map(s => ({ ...s, wait: s.after && ids.has(s.after) ? s.after : null })); };
const who = (to, W, P) => to?.startsWith('u:') ? first(P?.get(to.slice(2))) || 'עובד' : W?.[to] || OWNERS[to] || '';
const planHtml = (L, W, P) => { const n = L.filter(s => s.do !== 'scope'), sc = L.filter(s => s.do === 'scope'); if (!L.length) return '';
  return `<div class="card fm-plan"><b>מה יקרה אחרי השליחה</b><ol>${n.map(s => `<li${s.wait ? ' class="then"' : ''}><b>${esc(who(s.to, W, P))}</b><span>${s.wait ? 'אחר כך: ' : ''}${esc(s.title)}</span></li>`).join('')}</ol>${sc.length ? '<small>תיפתח טיוטת שינוי היקף בפרויקט. המחיר לא משתנה בלי אישור.</small>' : ''}</div>`; };

// ---------- מילוי ----------
export async function renderFill(el, fid, ctx, ref) {
  ctx = ctx || 'none'; ref = ref || null; const back = { project: '#/p/' + ref, day: '#/day/' + ref, lead: '#/opp/' + ref, client: '#/client/' + ref, equipment: '#/eq/' + ref }[ctx] || '#/forms';
  const init = takeInit(), dk = `form-draft:${fid}:${ref || ''}`;
  el.innerHTML = `<header class="phead">${backBtn(back)}<h1 class="grow">טופס</h1></header>${skeleton('list', 4)}`;
  const q = (fn, a) => sb.rpc(fn, a).then(r => r.error ? null : r.data, () => null);
  const [L, pre, W, draft] = await Promise.all([formsFor(ctx), q('form_prefill_list', { p_ctx: ctx, p_ref: ref }), q('form_owners_list', { p_ctx: ctx, p_ref: ref }), cache.get(dk).catch(() => null)]);
  if (!el.isConnected || !location.hash.startsWith('#/form/new/' + fid)) return;
  if (!L) return fail(el, 'טופס', () => renderFill(el, fid, ctx, ref));
  const f = L.find(x => x.id === fid); if (!f) { el.innerHTML = `<header class="phead">${backBtn(back)}<h1 class="grow">טופס</h1></header><div class="empty-line">הטופס לא פתוח לך, או שכובה</div>`; return; }
  const A = {}, FL = {}; let people = null;
  f.fields.forEach(x => { const v = x.src ? pre?.[x.src] : null; if (v != null) A[x.id] = x.type === 'number' ? v : String(v); });
  if (draft?.a && Date.now() - draft.at < 2 * 864e5) Object.assign(A, draft.a);
  if (init) Object.assign(A, init);
  if (f.steps.some(s => s.to?.startsWith('u:'))) people = new Map(((await sb.from('profiles').select('id,full_name').then(r => r, () => ({}))).data || []).map(p => [p.id, p.full_name]));
  // בחירה שכבר לא ברשימה (הטופס נערך מאז הטיוטה) — נופלת, במקום להיתקע בשליחה
  f.fields.forEach(x => { if (x.type === 'choice' && A[x.id] && !x.options.includes(A[x.id])) delete A[x.id]; if (x.type === 'multi' && A[x.id]) A[x.id] = [].concat(A[x.id]).filter(o => x.options.includes(o)); if (x.type === 'photo') delete A[x.id]; });
  const vis = () => { const out = [], a = {}; for (const x of f.fields) if (whenOk(x.show, a)) { out.push(x); if (!EMPTY(A[x.id])) a[x.id] = A[x.id]; if (x.type === 'photo' && FL[x.id]?.length) a[x.id] = FL[x.id].length; } return [out, a]; };
  el.innerHTML = `<header class="phead">${backBtn(back)}<h1 class="grow">${esc(f.title)}</h1></header>${pre?.place && ctx !== 'none' ? `<div class="fm-at">${icon(ctx === 'equipment' ? 'drone' : 'pin', 16)} ${esc(pre.place)}</div>` : ''}<form id="fmf" class="stack lg fm-form" autocomplete="off"><div id="fmq" class="stack lg"></div><div id="fmp"></div><button class="btn primary block" id="fmgo" type="submit">שליחה</button></form>`;
  const keep = () => cache.set(dk, { a: A, at: Date.now() }).catch(() => {});
  const plan = () => { $('#fmp', el).innerHTML = planHtml(planOf(f.steps, vis()[1]), W, people); };
  let shown = '';
  const draw = () => { const [V] = vis(); shown = V.map(x => x.id).join(); $('#fmq', el).innerHTML = V.map(x => fieldHtml(x, A[x.id], FL[x.id]?.length)).join('');
    $$('[data-i]', el).forEach(i => i.oninput = () => { A[i.dataset.i] = i.value; i.closest('.fm-q').classList.remove('need'); keep(); });
    $$('[data-c]', el).forEach(b => b.onclick = () => { const x = f.fields.find(z => z.id === b.dataset.c), v = b.dataset.v; haptic('tap');
      if (x.type === 'multi') { const s = new Set(A[x.id] || []); s.has(v) ? s.delete(v) : s.add(v); A[x.id] = x.options.filter(o => s.has(o)); } else A[x.id] = A[x.id] === v ? null : v;
      keep(); const y = scrollY, now = vis()[0].map(z => z.id).join();
      if (now !== shown) { draw(); scrollTo(0, y); } else { $$(`[data-c="${x.id}"]`, el).forEach(z => z.setAttribute('aria-pressed', x.type === 'multi' ? A[x.id].includes(z.dataset.v) : A[x.id] === z.dataset.v)); b.closest('.fm-q').classList.remove('need'); plan(); } });
    $$('[data-ph]', el).forEach(i => i.onchange = () => { FL[i.dataset.ph] = [...(FL[i.dataset.ph] || []), ...i.files].slice(0, 20); draw(); });
    plan(); };
  draw();
  $('#fmf', el).onsubmit = async e => {
    e.preventDefault(); const go = $('#fmgo', el); if (go.disabled) return;
    const [V, a] = vis(), miss = V.find(x => x.req && EMPTY(a[x.id]));
    if (miss) { const n = $(`[data-q="${miss.id}"]`, el); n.classList.add('need'); n.scrollIntoView({ behavior: 'smooth', block: 'center' }); haptic('warn'); $('[data-i]', n)?.focus({ preventScroll: true }); return toast('חסר: ' + miss.label); }
    const nb = V.find(x => x.type === 'number' && a[x.id] != null && !/^-?\d{1,9}([.]\d{1,3})?$/.test(String(a[x.id]).replace(/[,₪\s]/g, '')));
    if (nb) { const n = $(`[data-q="${nb.id}"]`, el); n.classList.add('need'); n.scrollIntoView({ block: 'center' }); return toast(nb.label + ': מספר בלבד'); }
    V.forEach(x => { if (x.type === 'number' && a[x.id] != null) a[x.id] = Number(String(a[x.id]).replace(/[,₪\s]/g, '')); });
    go.disabled = true; go.textContent = 'נשלח…'; const id = uid(), args = { p_id: id, p_form: f.id, p_ctx: ctx, p_ref: ref, p_answers: a };
    let res = null, queued = !navigator.onLine;
    if (!queued) { const r = await sb.rpc('form_submit', args).then(x => x, () => ({ error: { net: 1 } }));
      if (r.error && (r.error.net || !r.error.code)) queued = true;   // הקליטה נפלה באמצע: אותו מזהה בתור, השרת לא יפתח פעמיים
      else if (r.error) { go.disabled = false; go.textContent = 'שליחה'; return toast(errText(r.error, 'לא נשלח — נסו שוב'), 4000, 'error'); }
      else res = r.data; }
    try { if (queued) await enqueue({ kind: 'rpc', fn: 'form_submit', args, qk: 'form:' + id }); } catch (er) { go.disabled = false; go.textContent = 'שליחה'; if (!er?.quota) toast('לא נשמר — נסו שוב', 3000, 'error'); return; }
    let phErr = 0; for (const x of V) if (x.type === 'photo') for (const file of FL[x.id] || []) try { await addFieldPhoto(file, { kind: 'issue', form_sub_id: id }); } catch { phErr++; }
    cache.set(dk, null).catch(() => {}); haptic('success'); if (phErr) toast(phErr === 1 ? 'תמונה אחת לא נשמרה' : `${phErr} תמונות לא נשמרו`, 4000, 'warn');
    if (res) return replaceHash('#/form/' + id);
    const P = planOf(f.steps, a).filter(s => s.do !== 'scope');
    el.innerHTML = `<header class="phead">${backBtn(back)}<h1 class="grow">${esc(f.title)}</h1></header><div class="empty-card ok"><span class="ei">${icon('clock', 26)}</span><span><b>נשמר בטלפון</b><small>${sendsLabel()}</small></span></div>${planHtml(P, W, people)}<a class="btn block" href="${back}">חזרה</a>`;
  };
}

// ---------- טופס שמולא ----------
const ST = { wait: ['ממתין לצעד הקודם', ''], open: ['פתוח', 'warn'], done: ['בוצע', 'ok'], no: ['לא אושר', 'bad'], dropped: ['ירד', ''] };
export async function renderSub(el, id) {
  id = String(id || '').split('?')[0];
  el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">טופס</h1></header>${skeleton('list', 4)}`;
  const { data: s, error } = await sb.rpc('form_sub_list', { p_sub: id }).then(r => r, e => ({ error: e })); if (!el.isConnected) return;
  if (error) return fail(el, 'טופס', () => renderSub(el, id));
  if (!s) { el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">טופס</h1></header><div class="empty-line">הטופס לא נמצא, או שאינו פתוח לך</div>`; return; }
  const again = () => renderSub(el, id), dec = s.steps.find(t => t.can_decide), link = s.ctx === 'none' ? null : { day: ['#/day/' + s.ref, 'ליום'], project: ['#/p/' + s.ref, 'לפרויקט'], lead: ['#/opp/' + s.ref, 'לליד'], client: ['#/client/' + s.ref, 'ללקוח'], equipment: ['#/eq/' + s.ref, 'לכלי'] }[s.ctx];
  const step = t => { const [l, c] = t.do === 'approve' && t.state === 'done' ? ['אושר', 'ok'] : t.do === 'approve' && t.state === 'open' ? ['מחכה להחלטה', 'warn'] : ST[t.state], w = t.who ? first(t.who) : OWNERS[t.to] || '';
    const in_ = `<span class="grow"><b>${esc(t.title)}</b><small>${esc([w, t.state === 'open' && t.due ? 'עד ' + dm(t.due) : '', t.closed_at ? dm(isoDay(new Date(t.closed_at))) : ''].filter(Boolean).join(' · '))}</small>${t.note ? `<small class="fm-note">${esc(t.note)}</small>` : ''}</span><span class="pill ${c}">${l}</span>`;
    return t.task && t.state === 'open' && t.do !== 'approve' ? `<a class="lrow" href="#/task/${t.task}">${in_}</a>` : `<div class="lrow${t.state === 'wait' || t.state === 'dropped' ? ' fm-dim' : ''}">${in_}</div>`; };
  el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">${esc(s.title)}</h1></header>
    <div class="fm-at">${esc([s.place, dm(isoDay(new Date(s.at))), s.who].filter(Boolean).join(' · '))}</div>
    ${s.void_at ? `<div class="note"><b>בוטל</b> ${esc([first(s.void_who), s.void_note].filter(Boolean).join(' · '))}</div>` : ''}
    <div class="stack lg fm-end">${dec ? `<div class="card stack tight fm-dec"><b>${esc(dec.title)}</b><div class="row-btns"><button class="btn ghost" id="fdno">לא מאשר</button><button class="btn primary" id="fdok">${icon('check', 18)} מאשר</button></div></div>` : ''}
    ${s.steps.length ? `<section><div class="sh-row"><h3 class="sh">מה קורה עם זה</h3></div><div class="list">${s.steps.map(step).join('')}</div></section>` : ''}
    <section><div class="sh-row"><h3 class="sh">מה נכתב</h3></div><div class="card fm-kv">${s.fields.filter(f => s.answers[f.id] != null).map(f => `<div><small>${esc(f.label)}</small><span>${esc(valTxt(f, s.answers[f.id]))}</span></div>`).join('')}</div><div class="photos" id="fsph" hidden></div></section>
    <div class="row-btns">${link ? `<a class="btn ghost" href="${link[0]}">${link[1]}</a>` : ''}${s.can_void ? '<button class="btn ghost" id="fsv">ביטול הטופס</button>' : ''}</div></div>`;
  const decide = async (ok, b) => { let note = null; if (!ok) { note = await ask('למה לא?', { ok: 'לא מאשר', placeholder: 'המבקש יקבל את זה' }); if (!note) return; }
    b.disabled = true; const { error: e } = await sb.rpc('form_decide', { p_sub: id, p_idx: dec.idx, p_ok: ok, p_note: note }).then(r => r, x => ({ error: x }));
    if (e) { b.disabled = false; return toast(errText(e, 'לא נשמר — נסו שוב'), 4000, 'error'); } haptic('success'); toast(ok ? 'אושר, ועבר הלאה' : 'חזר למי שביקש'); again(); };
  if (dec) { $('#fdok', el).onclick = e => decide(true, e.currentTarget); $('#fdno', el).onclick = e => decide(false, e.currentTarget); }
  const v = $('#fsv', el); if (v) v.onclick = async () => { const n = await ask('לבטל את הטופס?', { ok: 'ביטול הטופס', placeholder: 'למה? לא חובה', optional: true, hint: 'המשימות הפתוחות שלו ירדו. הטופס נשאר בהיסטוריה.' }); if (n == null) return;
    const { error: e } = await sb.rpc('form_void', { p_sub: id, p_note: n || null }).then(r => r, x => ({ error: x })); if (e) return toast(errText(e, 'לא בוטל'), 4000, 'error'); toast('הטופס בוטל'); again(); };
  const { data: ph } = await sb.from('photos').select('storage_path').eq('form_sub_id', id).limit(20).then(r => r, () => ({})); if (!(ph || []).length) return;
  const u = await thumbUrls('field', ph.map(p => p.storage_path)).catch(() => ({})), box = $('#fsph', el); if (!box) return;
  box.innerHTML = ph.filter(p => u[p.storage_path]).map(p => `<button type="button" class="ph" data-z="${esc(u[p.storage_path].f)}"><img src="${esc(u[p.storage_path].t)}" alt="" loading="lazy"></button>`).join(''); box.hidden = !box.children.length;
  $$('[data-z]', box).forEach(z => z.onclick = () => zoom(z.dataset.z, ''));
}

// ---------- כל מה שמולא בטופס אחד: ספירה לפי תשובה, רשימה, ייצוא ----------
async function renderTable(el, fid) {
  el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">מה מולא</h1></header>${skeleton('list', 5)}`;
  const [F, r] = await Promise.all([formsFor(null), sb.rpc('form_subs_list', { p_form: fid }).then(x => x, e => ({ error: e }))]); if (!el.isConnected) return;
  const f = (F || []).find(x => x.id === fid); if (!F || r.error) return fail(el, 'מה מולא', () => renderTable(el, fid)); if (!f) { el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">מה מולא</h1></header><div class="empty-line">הטופס לא נמצא</div>`; return; }
  const S = r.data || [], by = f.fields.find(x => x.type === 'choice'); let pick = null;
  const draw = () => { const live = S.filter(s => !s.void), cnt = by ? by.options.map(o => [o, live.filter(s => s.answers[by.id] === o).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]) : [], L = pick ? S.filter(s => s.answers[by.id] === pick) : S;
    el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">${esc(f.title)}</h1>${S.length ? `<button class="hbtn" id="fmx" aria-label="ייצוא לאקסל">${icon('M12 4v11 M7 11l5 5 5-5 M5 20h14', 20)}</button>` : ''}</header>
      <div class="stack lg">${cnt.length ? `<div class="chips">${cnt.map(([o, n]) => `<button type="button" class="chip" data-o="${esc(o)}" aria-pressed="${pick === o}">${esc(o)} · ${n}</button>`).join('')}</div>` : ''}${L.length ? `<div class="list">${L.map(s => subRow({ ...s, title: by && s.answers[by.id] ? s.answers[by.id] : s.title })).join('')}</div>` : '<div class="empty-line">עוד לא מולא</div>'}</div>`;
    $$('[data-o]', el).forEach(b => b.onclick = () => { pick = pick === b.dataset.o ? null : b.dataset.o; draw(); });
    const x = $('#fmx', el); if (x) x.onclick = () => { const q = v => { let t = String(v ?? ''); if (/^[=+\-@\t]/.test(t) && !/^-?\d+([.]\d+)?$/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };   // תא שמתחיל ב-= לא רץ כנוסחה
      const rows = [['תאריך', 'מתחם', 'מי מילא', ...f.fields.map(z => z.label), 'מצב'], ...L.map(s => [isoDay(new Date(s.at)), s.place, s.who, ...f.fields.map(z => [].concat(s.answers[z.id] ?? '').join(', ')), s.void ? 'בוטל' : s.open.length ? 'בטיפול' : 'טופל'])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(z => z.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = f.title.replace(/[\\/:*?"<>|]/g, ' ') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  };
  draw();
}

// ---------- בונה ----------
const AUTO = { '': 'רק כשפותחים אותו', day_done: 'בסוף כל יום שטח', last_day_done: 'בסוף היום האחרון', project_new: 'כשנפתח פרויקט', lead_won: 'כשליד נסגר בהצלחה' }, AUTO_CTX = { day_done: 'day', last_day_done: 'project', project_new: 'project', lead_won: 'lead' };
async function renderBuilder(el, id) {
  if (!isManager()) { el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">טופס</h1></header><div class="empty-line">בניית טפסים: שותפים ומנהל תפעול</div>`; return; }
  el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">${id === 'new' ? 'טופס חדש' : 'עריכת טופס'}</h1></header>${skeleton('list', 4)}`;
  const [L, pp] = await Promise.all([formsFor(null), sb.from('profiles').select('id,full_name').eq('is_active', true).then(r => r.data || [], () => [])]); if (!el.isConnected) return;
  if (!L) return fail(el, 'טופס', () => renderBuilder(el, id));
  const old = id === 'new' ? null : L.find(x => x.id === id); if (id !== 'new' && !old?.can_edit) { el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">טופס</h1></header><div class="empty-line">הטופס לא פתוח לעריכה</div>`; return; }
  const B = old ? JSON.parse(JSON.stringify(old)) : { title: '', hint: '', ctx: [], roles: ['all'], fields: [], steps: [], auto: null, money: false, active: true };
  let k = 0; const nid = p => { let n; do n = p + (++k); while ([...B.fields, ...B.steps].some(x => x.id === n)); return n; };
  let openF = -1, openS = -1;
  // חצי טופס לא הולך לאיבוד ביציאה מהמסך
  const bk = 'form-build:' + id, saved = await cache.get(bk).catch(() => null); let resumed = false;
  if (saved?.b && saved.u === (old?.updated_at || '') && Date.now() - saved.at < 7 * 864e5) { Object.assign(B, saved.b); resumed = true; }
  const keepB = () => cache.set(bk, { b: B, u: old?.updated_at || '', at: Date.now() }).catch(() => {});
  const P = new Map(pp.map(p => [p.id, p.full_name]));
  const srcs = () => [...new Set(B.ctx.flatMap(c => SRC_BY[c] || []))].filter(s => s !== 'amount' || B.money);
  const optSel = (list, v) => list.map(([a, t]) => `<option value="${esc(a)}"${String(v ?? '') === String(a) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  // תנאי אחד או יותר: "שדה הוא אחד מ…". שדות בחירה בלבד
  const picky = lim => B.fields.slice(0, lim ?? B.fields.length).filter(f => ['choice', 'multi', 'yesno'].includes(f.type) && f.label);
  const condHtml = (w, kind, i, lim) => { const F = picky(lim); if (!F.length && !(w || []).length) return '';
    return `<div class="field">מתי<div class="stack tight">${(w || []).map((c, j) => { const f = B.fields.find(x => x.id === c.f), O = f?.type === 'yesno' ? ['כן', 'לא'] : f?.options || []; return `<div class="fm-c"><div class="row"><select class="grow" data-cf="${kind}:${i}:${j}">${optSel(F.map(x => [x.id, x.label]), c.f)}</select><button type="button" class="hbtn" data-cx="${kind}:${i}:${j}" aria-label="הסרת התנאי">${icon('x', 16)}</button></div><div class="chips">${O.map(o => `<button type="button" class="chip" data-cv="${kind}:${i}:${j}" data-v="${esc(o)}" aria-pressed="${(c.in || []).includes(o)}">${esc(o)}</button>`).join('')}</div></div>`; }).join('')}
      ${F.length ? `<button type="button" class="chip" data-ca="${kind}:${i}">${icon('plus', 14)} ${(w || []).length ? 'עוד תנאי' : 'רק בתשובה מסוימת'}</button>` : ''}</div></div>`; };
  const condTxt = w => (w || []).map(c => (c.in || []).join(' / ')).filter(Boolean).join(' + ');
  const fHtml = (f, i) => i !== openF ? `<button type="button" class="lrow" data-of="${i}"><span class="grow"><b>${esc(f.label || 'שדה בלי שם')}</b><small>${esc([TYPES[f.type], f.req ? 'חובה' : '', f.src ? 'נשאב: ' + SRC[f.src]?.[0] : '', f.show?.length ? 'רק ב: ' + condTxt(f.show) : ''].filter(Boolean).join(' · '))}</small></span></button>`
    : `<div class="card stack tight fm-e"><label class="field">מה שואלים?<input type="text" data-fl="${i}" value="${esc(f.label)}" maxlength="120"></label>
      <div class="row"><label class="field grow">סוג<select data-ft="${i}">${optSel(Object.entries(TYPES), f.type)}</select></label><button type="button" class="chip fm-rq" data-fr="${i}" aria-pressed="${!!f.req}">חובה</button></div>
      ${['choice', 'multi'].includes(f.type) ? `<label class="field">אפשרויות, כל אחת בשורה<textarea rows="${Math.max(3, (f.options || []).length + 1)}" data-fo="${i}">${esc((f.options || []).join('\n'))}</textarea></label>` : ''}
      ${['text', 'long', 'number', 'date'].includes(f.type) && srcs().length ? `<label class="field">מתמלא לבד מהמסך<select data-fs="${i}">${optSel([['', 'לא'], ...srcs().map(s => [s, SRC[s][0]])], f.src || '')}</select></label>` : ''}
      ${condHtml(f.show, 'f', i, i)}
      <div class="row-btns"><button type="button" class="btn ghost sm" data-fu="${i}"${i ? '' : ' disabled'}>למעלה</button><button type="button" class="btn ghost sm" data-fx="${i}">הסרה</button><button type="button" class="btn sm" data-of="-1">סיום</button></div></div>`;
  const toTxt = t => t?.startsWith('u:') ? first(P.get(t.slice(2))) : OWNERS[t] || '';
  const sHtml = (s, i) => s.do === 'scope' ? `<div class="lrow"><span class="grow"><b>טיוטת שינוי היקף: ${s.kind === 'remove' ? 'הורדה' : 'תוספת'}</b><small>${esc(['אוטומטי', condTxt(s.when)].filter(Boolean).join(' · '))}</small></span><button type="button" class="hbtn" data-sx="${i}" aria-label="הסרה">${icon('x', 16)}</button></div>`
    : i !== openS ? `<button type="button" class="lrow" data-os="${i}"><span class="fm-n">${i + 1}</span><span class="grow"><b>${esc(s.title || 'צעד בלי שם')}</b><small>${esc([toTxt(s.to), s.do === 'approve' ? 'אישור' : '', s.after ? 'אחרי: ' + (B.steps.find(x => x.id === s.after)?.title || '') : '', condTxt(s.when)].filter(Boolean).join(' · '))}</small></span></button>`
    : `<div class="card stack tight fm-e"><label class="field">מה צריך לעשות?<input type="text" data-sl="${i}" value="${esc(s.title || '')}" maxlength="120" placeholder="למשל: לתאם יום חדש"></label>
      <div class="row"><label class="field grow">מי<select data-st="${i}">${optSel([...Object.entries(OWNERS).filter(([o]) => o !== 'finance' || isPartner()), ...pp.map(p => ['u:' + p.id, p.full_name])], s.to)}</select></label><label class="field">תוך ימים<input type="number" inputmode="numeric" min="0" max="60" class="fm-d" data-sd="${i}" value="${s.days ?? 1}"></label></div>
      <div class="chips"><button type="button" class="chip" data-sk="${i}" data-v="task" aria-pressed="${s.do === 'task'}">משימה</button><button type="button" class="chip" data-sk="${i}" data-v="approve" aria-pressed="${s.do === 'approve'}">צריך לאשר</button></div>
      ${i ? `<label class="field">מתחיל<select data-sa="${i}">${optSel([['', 'מיד אחרי השליחה'], ...B.steps.slice(0, i).filter(x => x.do !== 'scope').map(x => [x.id, 'אחרי: ' + (x.title || '')])], s.after || '')}</select></label>` : ''}
      ${condHtml(s.when, 's', i)}
      <div class="chips"><button type="button" class="chip" data-sc="${i}" aria-pressed="${s.closes === 'new_day'}">נסגר לבד כשנקבע יום עבודה חדש</button></div>
      <div class="row-btns"><button type="button" class="btn ghost sm" data-sx="${i}">הסרה</button><button type="button" class="btn sm" data-os="-1">סיום</button></div></div>`;
  const draw = () => {
    const y = scrollY;
    el.innerHTML = `<header class="phead">${backBtn('#/forms')}<h1 class="grow">${old ? 'עריכת טופס' : 'טופס חדש'}</h1></header><div class="stack lg fm-b">${resumed ? '<div class="row"><span class="grow muted small">ממשיכים מאיפה שהפסקת</span><button type="button" class="chip" id="brs">להתחיל מחדש</button></div>' : ''}
      ${!old && !B.fields.length && L.length ? `<div class="field">להתחיל מטופס קיים<div class="chips">${L.filter(x => x.can_edit).map(x => `<button type="button" class="chip" data-dup="${x.id}">${esc(x.title)}</button>`).join('')}</div></div>` : ''}
      <label class="field">שם הטופס<input type="text" id="bt" maxlength="120" value="${esc(B.title)}"></label>
      <div class="field">מאיפה פותחים?<div class="chips">${Object.entries(CTX).map(([c, t]) => `<button type="button" class="chip" data-x="${c}" aria-pressed="${B.ctx.includes(c)}">${t}</button>`).join('')}</div></div>
      <div class="field">מי ממלא?<div class="chips">${Object.entries(ROLES).map(([c, t]) => `<button type="button" class="chip" data-ro="${c}" aria-pressed="${B.roles.includes(c)}">${t}</button>`).join('')}</div></div>
      ${isPartner() ? `<button type="button" class="chip" id="bm" aria-pressed="${B.money}">יש בו סכומים: רק שותפים ואחראי הליד יראו</button>` : ''}
      <section class="stack tight"><h3 class="sh">השאלות</h3>${srcs().length ? `<div class="field">להוסיף מהמסך, מתמלא לבד<div class="chips">${srcs().filter(s => !B.fields.some(f => f.src === s)).map(s => `<button type="button" class="chip" data-add="${s}">${icon('plus', 14)} ${SRC[s][0]}</button>`).join('')}</div></div>` : ''}
        ${B.fields.length ? `<div class="list">${B.fields.map(fHtml).join('')}</div>` : ''}<button type="button" class="btn ghost block" id="bfa">${icon('plus', 18)} שאלה</button></section>
      <section class="stack tight"><h3 class="sh">מה קורה אחרי השליחה</h3>${B.steps.length ? `<div class="list">${B.steps.map(sHtml).join('')}</div>` : ''}<button type="button" class="btn ghost block" id="bsa">${icon('plus', 18)} צעד</button></section>
      <label class="field">לבקש למלא לבד<select id="bau">${optSel(Object.entries(AUTO), B.auto?.on || '')}</select></label>
      ${B.auto?.on ? `<label class="field">ממי<select id="bat">${optSel(Object.entries(OWNERS).filter(([o]) => !['me', 'finance'].includes(o)), B.auto.to || 'ops')}</select></label>` : ''}
      <div class="row-btns">${old ? `<button type="button" class="btn ghost" id="boff">${B.active ? 'כיבוי הטופס' : 'הפעלה'}</button>` : ''}<button type="button" class="btn primary" id="bgo">שמירה</button></div></div>`;
    scrollTo(0, y); bind();
  };
  const cw = (kind, i) => { const o = kind === 'f' ? B.fields[i] : B.steps[i], key = kind === 'f' ? 'show' : 'when'; return [o, key]; };
  const bind = () => {
    const on = (sel, ev, fn) => $$(sel, el).forEach(b => b[ev] = e => { fn(b, e); keepB(); }), re = (sel, fn) => on(sel, 'onclick', b => { fn(b); draw(); });
    $('#bt', el).oninput = e => { B.title = e.target.value; keepB(); };
    re('[data-dup]', b => { const s = JSON.parse(JSON.stringify(L.find(x => x.id === b.dataset.dup))); Object.assign(B, { hint: s.hint, ctx: s.ctx, roles: s.roles, fields: s.fields, steps: s.steps, money: s.money, title: B.title || s.title + ' · עותק' }); });
    re('[data-x]', b => { const c = b.dataset.x; B.ctx = B.ctx.includes(c) ? B.ctx.filter(z => z !== c) : [...B.ctx, c]; });
    re('[data-ro]', b => { const c = b.dataset.ro; B.roles = c === 'all' ? ['all'] : B.roles.includes(c) ? B.roles.filter(z => z !== c) : [...B.roles.filter(z => z !== 'all'), c]; if (!B.roles.length) B.roles = ['all']; });
    re('#bm', () => { B.money = !B.money; if (!B.money) B.fields.forEach(f => { if (f.src === 'amount') delete f.src; }); });
    re('[data-add]', b => { const [t, ty] = SRC[b.dataset.add]; B.fields.push({ id: nid('q'), label: t, type: ty, src: b.dataset.add }); openF = -1; });
    re('#bfa', () => { B.fields.push({ id: nid('q'), label: '', type: 'text' }); openF = B.fields.length - 1; openS = -1; });
    re('[data-of]', b => { openF = +b.dataset.of; openS = -1; }); re('[data-os]', b => { openS = +b.dataset.os; openF = -1; });
    on('[data-fl]', 'oninput', b => { B.fields[b.dataset.fl].label = b.value; }); on('[data-fo]', 'oninput', b => { B.fields[b.dataset.fo].options = [...new Set(b.value.split('\n').map(x => x.trim()).filter(Boolean))]; });
    on('[data-ft]', 'onchange', b => { const f = B.fields[b.dataset.ft]; f.type = b.value; if (!['choice', 'multi'].includes(f.type)) delete f.options; else f.options ||= []; if (!['text', 'long', 'number', 'date'].includes(f.type)) delete f.src; draw(); });
    on('[data-fs]', 'onchange', b => { const f = B.fields[b.dataset.fs]; if (b.value) { f.src = b.value; if (!f.label) f.label = SRC[b.value][0]; draw(); } else delete f.src; });
    re('[data-fr]', b => { const f = B.fields[b.dataset.fr]; f.req = !f.req; });
    re('[data-fx]', b => { const f = B.fields.splice(+b.dataset.fx, 1)[0]; [...B.fields.map(x => [x, 'show']), ...B.steps.map(x => [x, 'when'])].forEach(([o, q]) => { if (o[q]) o[q] = o[q].filter(c => c.f !== f.id); }); openF = -1; });
    re('[data-fu]', b => { const i = +b.dataset.fu; [B.fields[i - 1], B.fields[i]] = [B.fields[i], B.fields[i - 1]]; const pos = new Map(B.fields.map((f, n) => [f.id, n])); B.fields.forEach((f, n) => { if (f.show) f.show = f.show.filter(c => pos.get(c.f) < n); }); openF = i - 1; });
    re('#bsa', () => { B.steps.push({ id: nid('s'), do: 'task', to: 'ops', title: '', days: 1 }); openS = B.steps.length - 1; openF = -1; });
    on('[data-sl]', 'oninput', b => { B.steps[b.dataset.sl].title = b.value; }); on('[data-sd]', 'oninput', b => { B.steps[b.dataset.sd].days = Math.min(60, Math.max(0, parseInt(b.value, 10) || 0)); }); on('[data-st]', 'onchange', b => { B.steps[b.dataset.st].to = b.value; });
    on('[data-sa]', 'onchange', b => { const s = B.steps[b.dataset.sa]; if (b.value) s.after = b.value; else delete s.after; });
    re('[data-sk]', b => { B.steps[b.dataset.sk].do = b.dataset.v; }); re('[data-sc]', b => { const s = B.steps[b.dataset.sc]; if (s.closes) delete s.closes; else s.closes = 'new_day'; });
    re('[data-sx]', b => { const s = B.steps.splice(+b.dataset.sx, 1)[0]; B.steps.forEach(x => { if (x.after === s.id) { if (s.after) x.after = s.after; else delete x.after; } }); openS = -1; });
    re('[data-ca]', b => { const [kind, i] = b.dataset.ca.split(':'), [o, q] = cw(kind, i), F = picky(kind === 'f' ? +i : null); (o[q] ||= []).push({ f: F[0].id, in: [] }); });
    on('[data-cf]', 'onchange', b => { const [kind, i, j] = b.dataset.cf.split(':'), [o, q] = cw(kind, i); o[q][j] = { f: b.value, in: [] }; draw(); });
    re('[data-cv]', b => { const [kind, i, j] = b.dataset.cv.split(':'), [o, q] = cw(kind, i), c = o[q][j], v = b.dataset.v; c.in = c.in.includes(v) ? c.in.filter(x => x !== v) : [...c.in, v]; });
    re('[data-cx]', b => { const [kind, i, j] = b.dataset.cx.split(':'), [o, q] = cw(kind, i); o[q].splice(+j, 1); });
    $('#bau', el).onchange = e => { const v = e.target.value; B.auto = v ? { on: v, to: v === 'day_done' ? 'crew_lead' : v === 'lead_won' ? 'rep' : 'ops' } : null; if (v && !B.ctx.includes(AUTO_CTX[v])) B.ctx.push(AUTO_CTX[v]); keepB(); draw(); };
    const at = $('#bat', el); if (at) at.onchange = e => { B.auto.to = e.target.value; keepB(); };
    const off = $('#boff', el); if (off) off.onclick = () => { if (B.active) confirmBox('לכבות את הטופס?', { body: 'לא יהיה אפשר למלא אותו. מה שכבר מולא נשאר.', ok: 'כיבוי' }).then(y => { if (y) { B.active = false; save(); } }); else { B.active = true; save(); } };
    $('#bgo', el).onclick = save; const rs = $('#brs', el); if (rs) rs.onclick = async () => { await cache.set(bk, null).catch(() => {}); renderBuilder(el, id); };
  };
  const save = async () => {
    // מה חסר, ליד המקום שחסר. השרת בודק שוב
    if (B.title.trim().length < 2) { toast('מה שם הטופס?'); return $('#bt', el).focus(); }
    if (!B.ctx.length) return toast('מאיפה פותחים את הטופס?');
    if (!B.fields.length) return toast('צריך לפחות שאלה אחת');
    let i = B.fields.findIndex(f => !f.label.trim() || (['choice', 'multi'].includes(f.type) && (f.options || []).length < 2)); if (i >= 0) { openF = i; openS = -1; draw(); $('.fm-e', el)?.scrollIntoView({ block: 'center' }); return toast(B.fields[i].label.trim() ? 'צריך לפחות שתי אפשרויות' : 'חסר שם לשאלה'); }
    i = B.steps.findIndex(s => s.do !== 'scope' && (s.title || '').trim().length < 2); if (i >= 0) { openS = i; openF = -1; draw(); $('.fm-e', el)?.scrollIntoView({ block: 'center' }); return toast('מה צריך לעשות בצעד הזה?'); }
    if ([...B.fields.map(f => f.show), ...B.steps.map(s => s.when)].some(w => (w || []).some(c => !(c.in || []).length))) return toast('יש תנאי בלי תשובה שנבחרה');
    const b = $('#bgo', el); b.disabled = true;
    const { error } = await sb.rpc('form_save', { p_id: old?.id || uid(), p: B }).then(r => r, e => ({ error: e }));
    if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב'), 4000, 'error'); }
    cache.set(bk, null).catch(() => {}); haptic('success'); toast(B.active ? 'הטופס נשמר' : 'הטופס כובה'); replaceHash('#/forms');
  };
  draw();
}
