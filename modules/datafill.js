// השלמת מידע (#/fill, #/fill/<חוסר>) — 410. כל מה שחסר עכשיו, ומילוי במקום. בלי גרסה ובלי לפתוח רשומה אחרי רשומה.
// הנתונים: data_gaps() (שותף: הכל; נציג: הלידים שלו, בלי כסף ואנשים). שמירה: data_fill, והפעולות הקיימות לאיש קשר / צעד הבא / מחליט / תוצאה / מורנינג / עובד.
// "לא ידוע" / "לא רלוונטי" = תשובה: לא נכתבת בשדה, יוצאת מהרשימה, ונשארת בקיפול למטה עם "להחזיר".
// ביטול: רק איפה שהשרת מחזיר batch (data_fill). שורה אחת פתוחה בכל רגע; אחרי מילוי הבאה נפתחת לבד.
import { sb, state, isPartner, $, $$, esc, icon, toast, sheet, haptic, isoDay, backBtn, loadFail, replaceHash, uid, noteErr } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { liveList, loadLists, onLists } from '../lib/lists.js';
import { loadOrgs } from '../lib/contacts.js';
import { nb, dmy, missTxt, wide, toastUndo, searchSheet } from '../lib/fillui.js';

const UNK = ['unknown', 'לא ידוע'], NA = ['na', 'לא רלוונטי'];
const GAPS = {
  lead_next: { g: 'לידים', t: 'צעד הבא', h: 'לידים בלי צעד הבא', ok: 'לכל הלידים יש צעד הבא', f: 'next' },
  lead_source: { g: 'לידים', t: 'מקור', h: 'לידים בלי מקור', ok: 'לכל הלידים יש מקור', f: 'chips', na: UNK, w: 'מקור', ph: 'מאיפה הגיע?' },
  lead_service: { g: 'לידים', t: 'שירות', h: 'לידים בלי שירות', ok: 'לכל הלידים יש שירות', f: 'chips', na: UNK, w: 'שירות' },
  lead_site: { g: 'לידים', t: 'אתר', h: 'לידים בלי אתר', ok: 'לכל הלידים יש אתר', f: 'site', na: NA },
  lead_contact: { g: 'לידים', t: 'איש קשר', h: 'לידים בלי איש קשר', ok: 'לכל הלידים יש איש קשר', f: 'contact', na: UNK },
  lost_reason: { g: 'לידים', t: 'סיבת הפסד', h: 'הפסדים בלי סיבה', ok: 'לכל ההפסדים יש סיבה', f: 'chips', na: UNK, w: 'סיבה', ph: 'מה קרה?' },
  morning: { g: 'הצעות ופיילוטים', t: 'הצעות ממורנינג לחיבור', h: 'הצעות ממורנינג לחיבור', ok: 'כל ההצעות ממורנינג מחוברות', f: 'morning', na: NA },
  quote_doc: { g: 'הצעות ופיילוטים', t: 'הצעות בלי מספר מורנינג', h: 'הצעות בלי מספר מורנינג', ok: 'לכל ההצעות יש מספר', f: 'doc', na: ['na', 'אין במורנינג'] },
  trial_result: { g: 'הצעות ופיילוטים', t: 'תוצאת פיילוט', h: 'פיילוטים בלי תוצאה', ok: 'לכל הפיילוטים יש תוצאה', f: 'result' },
  trial_dm: { g: 'הצעות ופיילוטים', t: 'מי מחליט על הפיילוט', h: 'פיילוטים בלי מחליט', ok: 'לכל הפיילוטים יש מחליט', f: 'dm', na: UNK },
  proj_client: { g: 'פרויקטים', t: 'לקוח', h: 'פרויקטים בלי לקוח', ok: 'לכל הפרויקטים יש לקוח', f: 'client', na: NA },
  proj_site: { g: 'פרויקטים', t: 'אתר', h: 'פרויקטים בלי אתר', ok: 'לכל הפרויקטים יש אתר', f: 'site', na: NA },
  proj_price: { g: 'פרויקטים', t: 'מחיר', h: 'פרויקטים בלי מחיר', ok: 'לכל הפרויקטים יש מחיר', f: 'price', na: NA },
  ppl_start: { g: 'אנשים', t: 'תאריך התחלה', h: 'עובדים בלי תאריך התחלה', ok: 'לכולם יש תאריך התחלה', f: 'start', na: UNK },
  ppl_emergency: { g: 'אנשים', t: 'איש קשר לחירום', h: 'עובדים בלי איש קשר לחירום', ok: 'לכולם יש איש קשר לחירום', f: 'emg', na: UNK },
};
const KEYS = Object.keys(GAPS), GRP = [...new Set(KEYS.map(k => GAPS[k].g))];
const TRK = { demo: 'פיילוט', pilot_standalone: 'פיילוט',   // 442: הדגמה = פיילוט
  pilot_start: 'פיילוט בתחילת עבודה', pilot_legacy: 'פיילוט' };
const nis = v => nb('₪' + Math.round(Number(v)).toLocaleString('en-US'));
const M = { G: null, at: 0, by: '', opts: null, oTop: 0 };
onLists(() => { M.opts = null; });

async function load() {
  const { data, error } = await sb.rpc('data_gaps'); if (error) throw error;
  M.G = data || {}; M.at = Date.now(); M.by = state.user?.id; return M.G;
}
// הבחירות: רק ערכים פעילים. "אחר" = במילים
async function options() {
  if (M.opts) return M.opts;
  const [s, l] = await Promise.all([sb.from('service_catalog').select('name,active,sort').eq('active', true).order('sort'),
    sb.from('opp_loss_reasons').select('code,label,applies,needs_text,sort').eq('active', true).order('sort'), loadLists()]);
  if (s.error || l.error) throw s.error || l.error;
  const lead = (l.data || []).filter(x => x.code !== 'unknown' && (x.applies || []).includes('lead'));
  return M.opts = { lead_service: (s.data || []).map(x => [x.name, x.name]), lost_reason: lead.map(x => [x.code, x.label]), txt: new Set(lead.filter(x => x.needs_text || x.code === 'other').map(x => x.code)) };
}
const optsOf = k => k === 'lead_source' ? liveList('lead_source') : M.opts?.[k] || [];
const needsText = (k, v) => k === 'lead_source' ? v === 'other' : k === 'lost_reason' && M.opts?.txt.has(v);
const left = k => (M.G?.[k] || []).length;
const alive = () => KEYS.filter(k => left(k));
const marks = k => M.G?._na?.[k] || [];

export async function renderFill(app, gap = '') {
  if (gap && !Object.hasOwn(GAPS, gap)) { replaceHash('#/fill', false); gap = ''; }
  const back = gap ? '#/fill' : '#/menu', warm = M.G && M.by === state.user?.id && Date.now() - M.at < 3e5;
  const ttl = gap ? GAPS[gap].h : 'השלמת מידע';
  if (!warm) app.innerHTML = `<div class="df"><header class="phead">${backBtn(back)}<h1>${ttl}</h1></header><div class="df-l">${'<div class="df-sk skel" style="height:56px;border-radius:0;margin:0"></div>'.repeat(6)}</div></div>`;
  try { await Promise.all([warm ? 0 : load(), options()]); }
  catch (e) { noteErr(e, 'datafill'); if (!app.isConnected) return; app.innerHTML = loadFail(back, ttl); $('[data-retry]', app).onclick = () => renderFill(app, gap); return; }
  if (!app.isConnected) return;
  const ws = wide(); let cur = gap;
  if (ws && !cur) cur = alive()[0] || '';
  if (ws) {
    app.innerHTML = `<div class="md"><div class="md-list df" id="dfo"></div><div class="md-pane"><div class="df" id="dfp"></div></div></div>`;
    over($('#dfo', app), cur); if (cur) gapView($('#dfp', app), cur, () => over($('#dfo', app), cur)); else $('#dfp', app).innerHTML = allDone();
  } else if (cur) { app.innerHTML = '<div class="df" id="dfp1"></div>'; gapView($('#dfp1', app), cur, () => {}); }
  else { app.innerHTML = '<div class="df" id="dfo"></div>'; over($('#dfo', app), ''); }
  // חזרה לסקירה ממסך אחר: מה שבזיכרון מוצג מיד, והמספרים מתעדכנים ברקע
  if (warm && !gap && Date.now() - M.at > 15e3) load().then(() => { const o = $('#dfo', app); if (o) over(o, cur); }, () => {});
}

const allDone = () => `<div class="df-done">${icon('check', 32)}<b>הכל מלא</b></div>`;
function over(el, cur) {
  if (!el) return;
  const G = GRP.map(g => [g, KEYS.filter(k => GAPS[k].g === g && (left(k) || marks(k).length || k === cur))]).filter(([, K]) => K.length);
  const top = el.scrollTop;
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1>השלמת מידע</h1></header>${!alive().length && !cur ? allDone() : ''}` + G.map(([g, K]) => `<section class="df-g">${G.length > 1 ? `<h2 class="sh">${g}</h2>` : ''}
    <div class="df-l">${K.map(k => `<a class="df-a${k === cur ? ' on' : ''}" href="#/fill/${k}" data-gap="${k}"${k === cur ? ' aria-current="true"' : ''}><span class="grow"><b>${GAPS[k].t}</b></span>${left(k) ? `<span class="n">${nb(left(k))}</span>` : `<span class="chev" aria-label="מלא">${icon('check', 18)}</span>`}<span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div></section>`).join('');
  el.scrollTop = top;
  if (wide()) $$('[data-gap]', el).forEach(a => a.onclick = e => { e.preventDefault(); replaceHash(a.getAttribute('href')); });   // במחשב: מחליפים פאנל, "חזרה" יוצאת מהמסך
}

const subOf = (k, r) => {
  const w = isPartner() ? r.w : '';
  const A = k === 'morning' ? [] : k === 'quote_doc' ? [r.s && r.s !== r.t && esc(r.s), r.v != null && nis(r.v), r.d && 'נשלחה ' + nb(dmy(r.d))]
    : [r.s && r.s !== r.t && esc(r.s), r.kind && esc(TRK[r.kind] || ''), r.st && esc(r.st), w && esc(w), r.d && nb(dmy(r.d))];
  if (k === 'morning') A.push(r.no && 'הצעה ' + nb(r.no), r.amt != null && nis(r.amt), r.date && nb(dmy(r.date)), r.desc && esc(r.desc));
  return A.filter(Boolean).join(' · ');
};
const linkOf = (k, r) => k.startsWith('proj_') ? ['#/p/' + r.id, 'לפרויקט'] : k.startsWith('ppl_') ? ['#/staff/' + r.id, 'לתיק'] : k === 'morning' ? null : ['#/opp/' + (r.opp || r.id), 'לליד'];

function form(k, r) {
  const c = GAPS[k], save = '<button type="button" class="btn primary" data-save>שמירה</button>';
  const na = c.na ? `<button type="button" class="df-q" data-na="${c.na[0]}">${c.na[1]}</button>` : '', l = linkOf(k, r), lnk = l ? `<a class="df-q lnk" href="${l[0]}">${l[1]}</a>` : '';
  const inp = (n, ph, type = 'text', x = '') => `<input class="df-in" name="${n}" type="${type}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" ${x}>`;
  let b = '';
  if (c.f === 'chips') b = `${r.r ? `<p class="was">"${esc(r.r)}"</p>` : ''}${optsOf(k).map(([v, t]) => `<button type="button" class="chip" data-v="${esc(v)}">${esc(t)}</button>`).join('')}`;
  else if (c.f === 'next') b = `${inp('a', 'מה הצעד הבא?', 'text', `maxlength="120" value="${esc(r.a || '')}"`).replace('df-in"', 'df-in w"')}${inp('d', 'מועד', 'date', `min="${isoDay()}" value="${isoDay(new Date(Date.now() + 864e5))}"`)}${save}`;
  else if (c.f === 'contact') b = r.org ? `${inp('n', 'שם', 'text', 'maxlength="120"')}${inp('p', 'טלפון', 'tel', 'dir="ltr" inputmode="tel" maxlength="20"')}${save}` : `<a class="btn ghost" href="#/opp/${r.id}">לבחור לקוח בליד</a>`;
  else if (c.f === 'site') b = '<button type="button" class="btn ghost" data-site>לבחור אתר</button>';
  else if (c.f === 'client') b = '<button type="button" class="btn ghost" data-client>לבחור לקוח</button>';
  else if (c.f === 'price') b = `${inp('v', 'מחיר לפני מע״מ', 'text', 'inputmode="decimal" dir="ltr" maxlength="12"')}${save}`;
  else if (c.f === 'dm') b = `${inp('v', 'מי מחליט אצל הלקוח?', 'text', 'maxlength="120"')}${save}`;
  else if (c.f === 'result') b = '<button type="button" class="btn ghost" data-res>מה הוחלט?</button>';
  else if (c.f === 'start') b = `${inp('v', 'תאריך התחלה', 'date', `max="${isoDay(new Date(Date.now() + 90 * 864e5))}"`)}${save}`;
  else if (c.f === 'emg') b = `${inp('v', 'שם וטלפון', 'text', 'maxlength="120"')}${save}`;
  else if (c.f === 'doc') b = '<button type="button" class="btn ghost" data-doc>לבחור מסמך</button>';
  else if (c.f === 'morning') { const s = r.opp ? [r.opp, r.opp_title] : r.sug ? [r.sug, r.sug_t] : null;
    b = `${s ? `<button type="button" class="btn ghost" data-ml>לקשר ל${esc(s[1] || 'ליד')}</button>` : ''}<button type="button" class="${s ? 'df-q' : 'btn ghost'}" data-mo>${s ? 'ליד אחר' : 'לבחור ליד'}</button>`; }
  return `<div class="df-f">${b}${na}${lnk}</div>`;
}

function gapView(el, k, onCount) {
  const c = GAPS[k], S = { open: null, sel: new Set(), q: '', err: new Map(), busy: new Set() }, bulk = c.f === 'chips', ws = wide();
  const rows = () => M.G[k] || [], shown = () => rows().filter(r => !S.q || [r.t, r.s, r.w, r.r].some(x => String(x || '').includes(S.q)));
  S.open = rows()[0]?.id || null;
  const row = r => { const on = r.id === S.open && !S.sel.size, ck = S.sel.has(r.id), e = S.err.get(r.id), sub = subOf(k, r);
    return `<div class="df-r${on ? ' open' : ''}" data-id="${esc(r.id)}">${bulk ? `<button type="button" class="df-ck" role="checkbox" aria-checked="${ck}" aria-label="לסמן את ${esc(r.t)}"><i>${icon('check', 14)}</i></button>` : ''}
      <div class="df-rb"><button type="button" class="df-t" aria-expanded="${on}"><span class="grow"><b>${esc(r.t || 'בלי שם')}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="chev">${icon('chev', 16)}</span></button>
      ${on ? form(k, r) : ''}${e ? `<p class="df-err" role="alert">${esc(e)}</p>` : ''}</div></div>`; };
  const next = () => { const A = alive(), i = KEYS.indexOf(k); return A.find(x => KEYS.indexOf(x) > i) || A[0]; };
  const n1 = () => `<span class="df-h1n" aria-live="polite">${left(k) ? nb(left(k)) : ''}</span>`;
  el.innerHTML = `<header class="phead${ws ? '' : ' sticky'}">${ws ? '' : backBtn('#/fill')}<h1>${c.h}</h1>${n1()}</header>
    <div class="df-bar0" hidden>${bulk ? `<button type="button" class="df-all" role="checkbox" aria-checked="false"><span class="df-ck"><i>${icon('check', 14)}</i></span>הכל</button>` : ''}<input type="search" class="df-in" placeholder="חיפוש" aria-label="חיפוש" autocomplete="off"></div><div data-list></div><div data-marks></div>`;
  const L = $('[data-list]', el), B0 = $('.df-bar0', el), sq = $('input', B0);
  if (rows().length <= 12) sq.hidden = true;
  const draw = () => {
    if (!L.isConnected) return;
    const R = shown(); S.sel.forEach(id => { if (!rows().some(r => r.id === id)) S.sel.delete(id); });
    if (!S.sel.size && !R.some(r => r.id === S.open)) S.open = R[0]?.id || null;
    $('.df-h1n', el).innerHTML = left(k) ? nb(left(k)) : '';
    B0.hidden = !rows().length || (!bulk && sq.hidden);
    if (!rows().length) { const n = next(); L.innerHTML = `<div class="df-done">${icon('check', 32)}<b>${c.ok}</b>${n ? `<button type="button" class="btn primary" data-next="${n}"><span>הבא: ${esc(GAPS[n].h)} · ${nb(left(n))}</span></button>` : ''}</div>`; $('[data-next]', L)?.addEventListener('click', () => replaceHash('#/fill/' + n)); }
    else L.innerHTML = R.length ? `<div class="df-l">${R.map(row).join('')}</div>` : `<div class="df-none">אין תוצאות <button type="button" class="df-q" data-clr>ניקוי</button></div>`;
    $('[data-clr]', L)?.addEventListener('click', () => { S.q = sq.value = ''; draw(); });
    if (bulk) $('.df-all', B0).setAttribute('aria-checked', String(R.length > 0 && R.every(r => S.sel.has(r.id)))), $('.df-all .df-ck', B0).setAttribute('aria-checked', String(R.length > 0 && R.every(r => S.sel.has(r.id))));
    bar(); drawMarks();
  };
  const drawMarks = () => { const m = marks(k), was = $('details', el)?.open;
    $('[data-marks]', el).innerHTML = m.length ? `<details class="df-fold"${was ? ' open' : ''}><summary><span class="grow">סומנו ${c.na ? c.na[1] : ''} · ${nb(m.length)}</span><span class="chev">${icon('chev', 16)}</span></summary><div class="df-l">${m.map(x => `<div class="df-a fix"><span class="grow"><b>${esc(x.t || '')}</b><small>${[x.w && esc(x.w), x.d && nb(dmy(x.d))].filter(Boolean).join(' · ')}</small></span><button type="button" class="df-q" data-un="${esc(x.b)}" data-ref="${esc(x.id)}">להחזיר</button></div>`).join('')}</div></details>` : '';
    $$('[data-un]', el).forEach(b => b.onclick = async () => { if (!online()) return; b.disabled = true;
      const { data, error } = await sb.rpc('data_fill_undo', { p_batch: b.dataset.un, p_ref: b.dataset.ref }); b.disabled = false;
      if (error || !data?.undone) return toast(error ? errText(error, 'לא הוחזר') : 'כבר השתנה בינתיים', 2600, 'error');
      await refresh(); }); };
  const online = () => navigator.onLine || (toast('אין קליטה. אפשר למלא כשיחזור החיבור', 2600, 'error'), false);
  const refresh = async () => { try { await load(); } catch (e) { noteErr(e, 'datafill'); return; } if (el.isConnected) { draw(); onCount(); } else if (location.hash.startsWith('#/fill')) replaceHash(location.hash); };   // ביטול אחרי שכבר עברו לחוסר אחר
  // ---- בחירה מרובה ----
  const bar = () => { let b = $('.bar.df-sel');
    if (!S.sel.size) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'bar df-sel'; document.body.append(b); }
    b.innerHTML = `<button type="button" class="hbtn" aria-label="ביטול הבחירה">${icon('x', 20)}</button><span class="grow"><b>${nb(S.sel.size)}</b> נבחרו</span><button type="button" class="btn primary">לבחור ${c.w}</button>`;
    $('.hbtn', b).onclick = () => { S.sel.clear(); draw(); }; $('.btn', b).onclick = bulkSheet; };
  const bulkSheet = () => { const R = rows().filter(r => S.sel.has(r.id)), N = R.length, many = N === 1 ? (k === 'lost_reason' ? 'הפסד אחד' : 'ליד אחד') : `${N} ${k === 'lost_reason' ? 'הפסדים' : 'לידים'}`; let v = null, lab = '';
    sheet(`<div class="df-ss"><h3>${c.w} ל־${many}</h3><div class="df-chips">${optsOf(k).map(([x, t]) => `<button type="button" class="chip" data-v="${esc(x)}" aria-pressed="false">${esc(t)}</button>`).join('')}<button type="button" class="chip" data-n="${c.na[0]}" aria-pressed="false">${c.na[1]}</button></div>
      <input class="df-in" id="dft" placeholder="${esc(c.ph || '')}" aria-label="${esc(c.ph || '')}" maxlength="200" hidden><ul class="df-nm">${R.slice(0, 4).map(r => `<li>${esc(r.t)}</li>`).join('')}${N > 4 ? `<li><button type="button" class="df-q" style="padding:0" data-more>ועוד ${N - 4}</button></li>` : ''}</ul>
      <p class="df-err" role="alert" hidden></p><button type="button" class="btn primary block" id="dfok" disabled>לשמור</button></div>`, (s, close) => {
      const ok = $('#dfok', s), tx = $('#dft', s), er = $('.df-err', s);
      const upd = () => { ok.disabled = !v || (!tx.hidden && tx.value.trim().length < 2); ok.textContent = !v ? 'לשמור' : v.na ? `לסמן ${many} כלא ידוע` : `לשמור ${lab} ל־${many}`; };
      $$('.chip', s).forEach(b => b.onclick = () => { $$('.chip', s).forEach(x => x.setAttribute('aria-pressed', String(x === b))); v = b.dataset.n ? { na: b.dataset.n } : { v: b.dataset.v }; lab = b.textContent; tx.hidden = !(v.v && needsText(k, v.v)); if (!tx.hidden) tx.focus(); upd(); });
      tx.oninput = upd; $('[data-more]', s)?.addEventListener('click', e => { e.target.closest('ul').innerHTML = R.map(r => `<li>${esc(r.t)}</li>`).join(''); });
      ok.onclick = async () => { if (!online()) return; ok.disabled = true; ok.textContent = 'שומר…'; er.hidden = true;
        const res = await put(R.map(r => r.id), v.na ? v : { ...v, ...(tx.hidden ? {} : { text: tx.value.trim() }) }, v.na ? c.na[1] : lab);
        if (res !== true) { er.textContent = res; er.hidden = false; upd(); return; } close(); };
    }); };
  // ---- שמירה ----
  // data_fill: done יוצאות, failed נשארות עם הסיבה. "כבר מולא" = מישהו אחר מילא, יוצאת בלי שגיאה
  const put = async (ids, value, label) => {
    const { data, error } = await sb.rpc('data_fill', { p_gap: k, p_ids: ids, p_value: value });
    if (error) return errText(error, 'לא נשמר'); const F = data?.failed || [], real = F.filter(f => f.why !== 'כבר מולא');
    if (!data?.done?.length && !F.length) return missTxt(data);
    const one = ids.length === 1 ? rows().find(r => r.id === ids[0]) : null, gone = new Set([...(data.done || []), ...F.filter(f => f.why === 'כבר מולא').map(f => f.id)]);
    if (one && real.length) return real[0].why;
    S.err.clear(); real.forEach(f => S.err.set(f.id, f.why)); S.sel = new Set(real.map(f => f.id));
    await leave([...gone]); const n = data.done?.length || 0, b = data.batch;
    if (value.na) refresh();   // הקיפול "סומנו" מתעדכן
    if (n) toastUndo(`${label} · ${ids.length === 1 ? one?.t || '' : real.length ? `${n} נשמרו · ${real.length} לא` : n + ' נשמרו'}`, async () => {
      const r = await sb.rpc('data_fill_undo', { p_batch: b });
      if (r.error || !r.data?.undone) return toast(r.error ? errText(r.error, 'לא בוטל') : 'כבר השתנה בינתיים', 2600, 'error');
      await refresh(); if (ids.length === 1) { S.open = ids[0]; draw(); } toast(r.data.kept ? `${r.data.undone} בוטלו · ${r.data.kept} כבר השתנו` : 'בוטל', 1800); }, ids.length > 1 ? 10000 : 6000);
    else toast('כבר מולא', 1800);
    return true;
  };
  const leave = async ids => { const X = new Set(ids), R = shown(), i = R.findIndex(r => r.id === S.open), focus = ws && (S.kb || el.contains(document.activeElement)); S.kb = false;
    if (X.has(S.open)) S.open = (R.slice(i + 1).find(r => !X.has(r.id)) || R.find(r => !X.has(r.id)))?.id || null;
    $$('.df-r', L).forEach(x => X.has(x.dataset.id) && x.classList.add('df-out'));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(r => setTimeout(r, 170));
    M.G[k] = rows().filter(r => !X.has(r.id)); draw(); onCount(); if (focus) $('.df-r.open input', L)?.focus(); };
  const saved = async (r, txt) => { haptic('success'); await leave([r.id]); toast(txt ? `${txt} · ${r.t}` : 'נשמר', 2200, 'success'); };
  const rpc = async (fn, a) => { const { data, error } = await sb.rpc(fn, a); if (error) throw new Error(errText(error, 'לא נשמר')); return data; };
  // שורה אחת. מחזיר true / טקסט שגיאה
  const act = async (w, r, fn) => { if (!online() || S.busy.has(r.id)) return; S.busy.add(r.id); S.err.delete(r.id); S.kb = w.contains(document.activeElement);   // שדה כבוי מאבד פוקוס; אחרי השמירה ממשיכים לשורה הבאה
    $('.df-err', w)?.remove(); $$('.df-f button,.df-f input', w).forEach(b => b.disabled = true);
    let e = true; try { e = await fn(); } catch (x) { if (x?.constructor !== Error) noteErr(x, 'datafill'); e = x.message || 'לא נשמר'; }   // Error רגיל = סירוב השרת (rpc), מוצג בשורה; TypeError וכו' = באג → ללוג
    S.busy.delete(r.id); $$('.df-f button,.df-f input', w).forEach(b => b.disabled = false);
    if (typeof e === 'string') { haptic('error'); S.err.set(r.id, e); if (w.isConnected) { $('.df-rb', w).insertAdjacentHTML('beforeend', `<p class="df-err" role="alert">${esc(e)}</p>`); } } };
  const bad = (w, n, t) => { const i = $(`[name=${n}]`, w); i?.focus(); return t; };
  const val = (w, n) => ($(`[name=${n}]`, w)?.value || '').trim();
  const SAVE = {
    next: async (w, r) => { const a = val(w, 'a'), d = val(w, 'd'); if (a.length < 2) return bad(w, 'a', 'מה הצעד הבא?'); if (!d || d < isoDay()) return bad(w, 'd', 'מועד מהיום והלאה');
      const x = await rpc('opp_act', { p_opp: r.id, p_action: 'note', p_payload: { note: 'צעד הבא: ' + a, next: { action: a, due: d }, ck: uid() } }); if (x?.ok === false) return missTxt(x); await saved(r, a); },
    contact: async (w, r) => { const n = val(w, 'n'), p = val(w, 'p'); if (n.length < 2) return bad(w, 'n', 'חסר שם');
      const x = await rpc('contact_save', { p: { opp: r.id, slot: 'main', name: n, phone: p || null } });
      if (x?.dup) { const y = await rpc('opp_set_contact', { p_opp: r.id, p_slot: 'main', p_contact: x.dup.id }); if (y?.ok === false) return missTxt(y); await saved(r, x.dup.name || n); return; }
      if (x?.ok === false) return missTxt(x); await saved(r, n); },
    price: async (w, r) => { const v = val(w, 'v').replace(/[,\s₪]/g, ''); if (!/^\d{1,9}(\.\d{1,2})?$/.test(v) || !Number(v)) return bad(w, 'v', 'סכום לא תקין'); return put([r.id], { v }, '₪' + Number(v).toLocaleString('en-US')); },
    dm: async (w, r) => { const v = val(w, 'v'); if (v.length < 2) return bad(w, 'v', 'מי מחליט?'); const x = await rpc('trial_save', { p_opp: r.opp, p: { decision_maker: v } }); if (x?.ok === false) return missTxt(x); await saved(r, v); },
    start: (w, r) => person(w, r, 'start_date', 'חסר תאריך'), emg: (w, r) => person(w, r, 'emergency_contact', 'שם וטלפון'),
  };
  const person = async (w, r, col, t) => { const v = val(w, 'v'); if (v.length < 2) return bad(w, 'v', t);
    const row = { [col]: v, updated_at: new Date().toISOString() }, u = await sb.from('employee_profile').update(row).eq('user_id', r.id).or(`${col}.is.null${col === 'start_date' ? '' : `,${col}.eq.`}`).select('user_id');   // לא דורס מה שמישהו אחר מילא בינתיים
    if (u.error) return errText(u.error, 'לא נשמר');
    if (!u.data?.length) { const { error } = await sb.from('employee_profile').insert({ user_id: r.id, ...row }); if (error?.code === '23505') { await leave([r.id]); toast('כבר מולא', 1800); return; } if (error) return errText(error, 'לא נשמר'); }
    await saved(r, col === 'start_date' ? dmy(v) : v); };
  // מורנינג: הצעת השיוך של השרת (407) → mq_info_decide; אחרת morning_quote_link. אחרי כל חיבור שני המונים של ההצעות יכולים לרדת
  const linkM = async (r, opp, title) => { const x = opp === r.sug && opp !== r.opp ? await rpc('mq_info_decide', { p_doc: r.id, p_opp: opp, p_ok: true })
      : await rpc('morning_quote_link', { p_doc: r.id, p_opp: opp, ...(opp === r.opp && r.quote ? { p_quote: r.quote } : {}) });
    if (x?.ok === false) return missTxt(x); await saved(r, 'קושר ל' + (title || 'ליד')); refresh(); };
  const pickSite = (w, r) => searchSheet('איזה אתר?', { empty: 'אין אתר בשם הזה', onPick: x => act(w, r, () => put([r.id], { v: x.id }, x.t)),
    rows: async t => { const O = await loadOrgs(), near = s => r.client && (s.client_id === r.client || s.end_client_id === r.client);
      return O.S.filter(s => !t || (s.name + ' ' + (O.by.get(s.client_id)?.name || '')).includes(t)).sort((a, b) => !!near(b) - !!near(a)).slice(0, 60).map(s => ({ id: s.id, t: s.name, s: [O.by.get(s.client_id)?.name, s.address].filter(Boolean).join(' · '), hit: near(s) })); } });
  const pickClient = (w, r) => searchSheet('איזה לקוח?', { onPick: x => act(w, r, () => put([r.id], { v: x.id }, x.t)),
    rows: async t => { const O = await loadOrgs(); return O.C.filter(c => !t || c.name.includes(t)).slice(0, 60).map(c => ({ id: c.id, t: c.name, s: c.hp ? 'ח״פ ' + c.hp : '', sh: c.hp ? 'ח״פ ' + nb(c.hp) : '', hit: r.s && c.name === r.s })).sort((a, b) => !!b.hit - !!a.hit); },
    add: { t: 'לקוח חדש', fn: async t => { const { data, error } = await sb.rpc('client_save', { p: { name: t, kind: 'company' } }); if (error || (data?.ok === false && !data.dup)) { toast(error ? errText(error, 'לא נשמר') : missTxt(data), 2600, 'error'); return null; }
      loadOrgs(true); return { id: data.dup?.id || data.id, t: data.dup?.name || t }; } } });
  const pickLead = (w, r) => searchSheet('לאיזה ליד?', { empty: 'לא נמצא ליד', onPick: x => act(w, r, () => linkM(r, x.id, x.t)),
    rows: (P => async t => (await (P ||= sb.from('opportunities').select('id,title,stage').eq('type', 'lead').not('stage', 'in', '(lost,handed)').order('updated_at', { ascending: false }).limit(300).then(x => { if (x.error) throw x.error; return x.data || []; }))).filter(o => !t || o.title.includes(t)).slice(0, 60).map(o => ({ id: o.id, t: o.title })))(null) });
  const pickDoc = (w, r) => searchSheet('איזה מסמך במורנינג?', { ph: 'לקוח, מספר או תיאור', empty: 'אין מסמכים פנויים', onPick: x => act(w, r, async () => { const y = await rpc('morning_quote_link', { p_doc: x.id, p_opp: r.opp, p_quote: r.id }); if (y?.ok === false) return missTxt(y); await saved(r, 'הצעה ' + (x.no || '')); refresh(); }),
    rows: async t => { const { data, error } = await sb.rpc('morning_quotes_pick', { p_opp: r.opp, p_q: t || null }); if (error) throw error;
      return (data || []).map(m => ({ id: m.doc, no: m.no, t: m.client || 'בלי שם לקוח', s: 'x', sh: ['הצעה ' + nb(m.no || ''), m.date && nb(dmy(m.date)), m.amt != null && nis(m.amt), m.desc && esc(m.desc)].filter(Boolean).join(' · '), hit: m.rank >= 2 })); } });

  L.onclick = e => {
    const w = e.target.closest('.df-r'); if (!w || S.busy.has(w.dataset.id)) return; const r = rows().find(x => x.id === w.dataset.id), b = e.target.closest('button'); if (!r || !b) return;
    if (b.matches('.df-ck')) { S.sel.has(r.id) ? S.sel.delete(r.id) : S.sel.add(r.id); haptic('tap'); return draw(); }
    if (b.matches('.df-t')) { if (S.sel.size) { S.sel.has(r.id) ? S.sel.delete(r.id) : S.sel.add(r.id); } else if (S.open === r.id) return; S.open = r.id; draw(); if (ws) $('.df-r.open input', L)?.focus(); return; }
    if (b.dataset.na) return act(w, r, () => put([r.id], { na: b.dataset.na }, b.textContent));
    if (b.dataset.v) { if (needsText(k, b.dataset.v)) { $('.df-f', w).innerHTML = `<input class="df-in w" name="tx" placeholder="${esc(c.ph)}" aria-label="${esc(c.ph)}" maxlength="200"><button type="button" class="btn primary" data-tx="${esc(b.dataset.v)}">שמירה</button><button type="button" class="df-q" data-bk>חזרה</button>`; $('[name=tx]', w).focus(); return; }
      return act(w, r, () => put([r.id], { v: b.dataset.v }, b.textContent)); }
    if ('bk' in b.dataset) return draw();
    if (b.dataset.tx) return act(w, r, async () => { const t = val(w, 'tx'); return t.length < 2 ? bad(w, 'tx', c.ph) : put([r.id], { v: b.dataset.tx, text: t }, t); });
    if ('save' in b.dataset) return act(w, r, () => SAVE[c.f](w, r));
    if (!online()) return;
    if ('site' in b.dataset) return pickSite(w, r); if ('client' in b.dataset) return pickClient(w, r); if ('doc' in b.dataset) return pickDoc(w, r); if ('mo' in b.dataset) return pickLead(w, r);
    if ('ml' in b.dataset) return act(w, r, () => linkM(r, r.opp || r.sug, r.opp ? r.opp_title : r.sug_t));
    if ('res' in b.dataset) return import('../lib/trials.js').then(T => T.decideSheet({ id: r.id, kind: r.kind }, () => leave([r.id]).then(refresh)));
  };
  L.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.df-f input')) { e.preventDefault(); $('[data-save],[data-tx]', e.target.closest('.df-f'))?.click(); } };
  L.oninput = e => { const w = e.target.closest('.df-r'); if (w) { S.err.delete(w.dataset.id); $('.df-err', w)?.remove(); } };
  sq.oninput = () => { S.q = sq.value.trim(); draw(); };
  if (bulk) $('.df-all', B0).onclick = () => { const R = shown(), all = R.every(r => S.sel.has(r.id)); R.forEach(r => all ? S.sel.delete(r.id) : S.sel.add(r.id)); draw(); };
  draw();
}
