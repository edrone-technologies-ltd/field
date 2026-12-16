// רשימות (#/lists, #/lists/<רשימה>) — 410, שותפים בלבד. הוספה, שינוי שם, סדר והסתרה בלי גרסה. אין מחיקה: ערך מוסתר תקף ברשומות ישנות.
// list_save / list_order בשרת: הרשאה, כפילות, נעילה ותיעוד. ההיסטוריה = data_changes (מי, מתי, ממה למה).
import { sb, $, $$, esc, icon, toast, sheet, backBtn, loadFail, replaceHash, fmtTime } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { loadLists } from '../lib/lists.js';
import { nb, missTxt, wide, toastUndo } from '../lib/fillui.js';

const K = {
  lead_source: ['מקורות ליד', 'מקור חדש'], service: ['שירותים', 'שירות חדש'], loss: ['סיבות הפסד', 'סיבה חדשה'], template: ['נוסחי הודעה', 'נוסח חדש'],
  trial_result: ['פיילוט שלא הומר', 'סיבה חדשה'], gate_fold: ['פיילוט שהופסק בתחילת עבודה', 'סיבה חדשה'], day_cancel: ['יום שלא בוצע', 'סיבה חדשה'],
};
// אותן נעילות כמו list_lock בשרת. full = קבוע · keep = רק שינוי שם
const LOCK = (k, c) => ['other', 'unknown'].includes(c) && ['loss', 'lead_source', 'trial_result', 'gate_fold'].includes(k) ? 'full' : k === 'service' && ['facades', 'evision'].includes(c) ? 'full'
  : (k === 'day_cancel' && ['wind', 'crew'].includes(c)) || (k === 'template' && ['first_contact', 'schedule_survey', 'quote_followup', 'hold_return'].includes(c)) ? 'keep' : '';
// השדות בנוסח מוצגים בעברית ונשמרים בקוד
const PH = { first_name: 'שם פרטי', sender: 'השם שלי', site: 'אתר', service: 'שירות', quote_no: 'מספר הצעה', quote_date: 'תאריך הצעה', visit_date: 'מועד סיור' };
const toHe = t => String(t || '').replace(/\{(\w+)\}/g, (m, c) => PH[c] ? `{${PH[c]}}` : m);
const toCode = t => t.replace(/\{([^{}]*)\}/g, (m, l) => { const c = Object.keys(PH).find(x => PH[x] === l.trim()); return c ? `{${c}}` : m; });
const nrm = s => String(s || '').replace(/["״׳'`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
let D = null;

async function load() {
  const [a, l, s, t] = await Promise.all([sb.from('app_lists').select('list,code,label,active,sort,personal').order('sort'), sb.from('opp_loss_reasons').select('code,label,applies,active,sort').order('sort'),
    sb.from('service_catalog').select('id,name,active,sort').order('sort'), sb.from('sales_templates').select('code,title,body,active,sort').order('sort')]);
  const e = a.error || l.error || s.error || t.error; if (e) throw e;
  const by = k => (a.data || []).filter(x => x.list === k).map(x => ({ c: x.code, t: x.label, on: x.active, p: x.personal }));
  D = { lead_source: by('lead_source'), trial_result: by('trial_result'), gate_fold: by('gate_fold'), day_cancel: by('day_cancel'),
    loss: (l.data || []).filter(x => (x.applies || []).includes('lead')).map(x => ({ c: x.code, t: x.label, on: x.active })),
    service: (s.data || []).map(x => ({ c: x.id, t: x.name, on: x.active })), template: (t.data || []).map(x => ({ c: x.code, t: x.title, b: x.body, on: x.active !== false })) };
  for (const k of Object.keys(D)) D[k] = D[k].filter(x => x.c !== 'unknown');
}

export async function renderLists(app, key = '') {
  if (key && !Object.hasOwn(K, key)) { replaceHash('#/lists', false); key = ''; }
  const back = key ? '#/lists' : '#/menu', ttl = key ? K[key][0] : 'רשימות';
  if (!D) app.innerHTML = `<div class="df"><header class="phead">${backBtn(back)}<h1>${ttl}</h1></header><div class="df-l">${'<div class="df-sk skel" style="height:56px;border-radius:0;margin:0"></div>'.repeat(7)}</div></div>`;
  try { await load(); } catch { if (!D || navigator.onLine) { if (app.isConnected) { app.innerHTML = loadFail(back, ttl); $('[data-retry]', app).onclick = () => renderLists(app, key); } return; } }
  if (!app.isConnected) return;
  if (wide()) { const cur = key || Object.keys(K)[0];
    app.innerHTML = '<div class="md"><div class="md-list df" id="dfo"></div><div class="md-pane"><div class="df n" id="dfp"></div></div></div>'; index($('#dfo', app), cur); one($('#dfp', app), cur, () => index($('#dfo', app), cur));
  } else { app.innerHTML = '<div class="df" id="dfo"></div>'; key ? one($('#dfo', app), key, () => {}) : index($('#dfo', app), ''); }
}
function index(el, cur) {
  if (!el) return;
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1>רשימות</h1></header><div class="df-l">${Object.keys(K).map(k => `<a class="df-a${k === cur ? ' on' : ''}" href="#/lists/${k}"${k === cur ? ' aria-current="true"' : ''}><span class="grow"><b>${K[k][0]}</b></span><span class="n">${nb(D[k].filter(x => x.on).length)}</span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div>`;
  if (wide()) $$('a.df-a', el).forEach(a => a.onclick = e => { e.preventDefault(); replaceHash(a.getAttribute('href')); });
}

function one(el, k, onCount) {
  let ord = null, off = false;   // ord = מצב סדר; off = הקיפול פתוח
  const ws = wide(), save = async (c, p) => {
    if (!navigator.onLine) return 'אין קליטה';
    const { data, error } = await sb.rpc('list_save', { p_list: k, p_code: c, p }); if (error) return errText(error, 'לא נשמר'); if (data?.ok === false) return missTxt(data);
    await after(); return { code: data.code }; };
  const after = async () => { try { await load(); } catch { /* */ } loadLists(true); if (el.isConnected) { draw(); onCount(); } };
  const hide = async (x, on) => { const r = await save(x.c, { active: on }); if (typeof r === 'string') { toast(r, 2800, 'error'); return false; }
    toastUndo(`${x.t} ${on ? 'הוחזר' : 'הוסתר'}`, async () => { const y = await save(x.c, { active: !on }); toast(typeof y === 'string' ? y : 'בוטל', 1800); }); return true; };
  const draw = () => {
    const A = D[k].filter(x => x.on), H = D[k].filter(x => !x.on), net = navigator.onLine, R = ord || A;
    const row = (x, i) => { const lk = LOCK(k, x.c), sub = k === 'template' ? `<small>${esc(toHe(x.b).replace(/\s+/g, ' '))}</small>` : '', t = `<span class="grow"><b>${esc(x.t)}</b>${sub}</span>`;
      if (ord) return `<div class="df-a fix" style="color:var(--ink)">${t}${fixed(x) ? '' : `<span class="df-mv"><button type="button" data-up="${i}" aria-label="למעלה: ${esc(x.t)}"${i === 0 ? ' disabled' : ''}><span style="transform:rotate(90deg);display:grid">${icon('chev', 18)}</span></button><button type="button" data-dn="${i}" aria-label="למטה: ${esc(x.t)}"${i === R.length - 1 || fixed(R[i + 1]) ? ' disabled' : ''}><span style="transform:rotate(-90deg);display:grid">${icon('chev', 18)}</span></button></span>`}</div>`;
      return lk === 'full' || !net ? `<div class="df-a fix" aria-label="${esc(x.t)}, קבוע">${t}</div>` : `<button type="button" class="df-a" data-ed="${esc(x.c)}">${t}<span class="chev">${icon('chev', 16)}</span></button>`; };
    el.innerHTML = `<header class="phead${ws ? '' : ' sticky'}">${ord || ws ? '' : backBtn('#/lists')}<h1 class="grow">${K[k][0]}</h1>${ord ? '<button type="button" class="df-q" data-oc>ביטול</button><button type="button" class="btn primary sm" style="min-height:44px;margin:0" data-ok>סיום</button>'
        : `${net && A.filter(x => !fixed(x)).length > 1 ? '<button type="button" class="df-q" data-ord>סדר</button>' : ''}<button type="button" class="df-q" data-his>היסטוריה</button>`}</header>
      <div class="df-l">${R.map(row).join('')}${ord || !net ? '' : `<button type="button" class="df-a" data-add><span class="df-plus">${icon('plus', 18)}</span><span class="grow"><b>${K[k][1]}</b></span></button>`}</div>
      ${H.length && !ord ? `<details class="df-fold"${off ? ' open' : ''}><summary><span class="grow">מוסתרים · ${nb(H.length)}</span><span class="chev">${icon('chev', 16)}</span></summary><div class="df-l">${H.map(x => `<div class="df-a fix"><span class="grow"><b>${esc(x.t)}</b></span>${net ? `<button type="button" class="df-q" data-sh="${esc(x.c)}">להחזיר</button>` : ''}</div>`).join('')}</div></details>` : ''}`;
    $('details', el)?.addEventListener('toggle', e => { off = e.target.open; });
    $$('[data-ed]', el).forEach(b => b.onclick = () => edit(D[k].find(x => x.c === b.dataset.ed)));
    $$('[data-sh]', el).forEach(b => b.onclick = () => { b.disabled = true; hide(D[k].find(x => x.c === b.dataset.sh), true).then(() => { b.disabled = false; }); });
    const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; };
    on('[data-add]', () => edit(null)); on('[data-his]', history); on('[data-ord]', () => { ord = [...A]; draw(); }); on('[data-oc]', () => { ord = null; draw(); });
    on('[data-ok]', async e => { const c = ord.filter(x => !fixed(x)).map(x => x.c); if (c.join() === A.filter(x => !fixed(x)).map(x => x.c).join()) { ord = null; return draw(); }
      e.target.disabled = true; const { error } = await sb.rpc('list_order', { p_list: k, p_codes: c }); if (error) { e.target.disabled = false; return toast(errText(error, 'לא נשמר'), 2800, 'error'); } ord = null; await after(); toast('הסדר נשמר', 1600, 'success'); });
    const mv = (i, d, q) => { [ord[i], ord[i + d]] = [ord[i + d], ord[i]]; draw(); $(`[data-${q}="${i + d}"]`, el)?.focus(); };
    $$('[data-up]', el).forEach(b => b.onclick = () => mv(+b.dataset.up, -1, 'up')); $$('[data-dn]', el).forEach(b => b.onclick = () => mv(+b.dataset.dn, 1, 'dn'));
  };
  const fixed = x => x && x.c === 'other' && LOCK(k, 'other') === 'full';   // "אחר" תמיד אחרון

  const edit = x => sheet(`<div class="df-ss"><h3>${x ? esc(x.t) : K[k][1]}</h3><input class="df-in" id="dln" value="${esc(x?.t || '')}" placeholder="שם" aria-label="שם" maxlength="60" autocomplete="off">
      ${k === 'template' ? `<textarea class="df-in" id="dlb" aria-label="הנוסח" placeholder="הנוסח" maxlength="1500">${esc(toHe(x?.b))}</textarea><div class="df-chips">${Object.entries(PH).map(([, l]) => `<button type="button" class="chip" data-ph="${l}">${l}</button>`).join('')}</div>` : ''}
      ${k === 'day_cancel' && LOCK(k, x?.c) !== 'keep' ? `<div class="df-chips" role="radiogroup" aria-label="על מי הסיבה">${[[1, 'על אדם · בלי הערה'], [0, 'לא על אדם']].map(([v, l]) => `<button type="button" class="chip" role="radio" data-pe="${v}" aria-checked="${!!x && !!x.p === !!v}" aria-pressed="${!!x && !!x.p === !!v}">${l}</button>`).join('')}</div>` : ''}
      <p class="df-err" role="alert" hidden></p><button type="button" class="btn primary block" id="dls" disabled>שמירה</button>
      ${x && !LOCK(k, x.c) ? '<button type="button" class="df-q" style="align-self:center" id="dlh">להסתיר מהבחירה</button>' : ''}</div>`, (s, close) => {
    const n = $('#dln', s), b = $('#dlb', s), ok = $('#dls', s), er = $('.df-err', s);
    const pe = $$('[data-pe]', s); let per = x ? !!x.p : null;
    const upd = () => { ok.disabled = n.value.trim().length < 2 || (b && b.value.trim().length < 5) || (pe.length && per == null) || (x && n.value.trim() === x.t && per === !!x.p && (!b || toCode(b.value) === x.b)); er.hidden = true; };
    pe.forEach(c => c.onclick = () => { per = c.dataset.pe === '1'; pe.forEach(y => { const on = y === c; y.setAttribute('aria-checked', on); y.setAttribute('aria-pressed', on); }); upd(); });
    n.oninput = upd; if (b) { b.oninput = upd; b.onfocus = () => { b.dataset.seen = '1'; }; } if (!x || ws) n.focus();
    $$('[data-ph]', s).forEach(p => { p.onpointerdown = e => e.preventDefault(); p.onclick = () => { const at = b.dataset.seen ? b.selectionStart : b.value.length, t = `{${p.dataset.ph}}`; b.setRangeText(t, at, b.dataset.seen ? b.selectionEnd : at, 'end'); b.focus(); upd(); }; });
    ok.onclick = async () => { ok.disabled = true; ok.textContent = 'שומר…'; const name = n.value.trim();
      const r = await save(x?.c || null, { ...(x && name === x.t ? {} : { label: name }), ...(b ? { body: toCode(b.value) } : {}), ...(pe.length && per !== (x ? !!x.p : null) ? { personal: per } : {}) });
      ok.textContent = 'שמירה';
      if (typeof r === 'string') { ok.disabled = false; er.textContent = r; er.hidden = false;
        const h = D[k].find(y => !y.on && y.c !== x?.c && nrm(y.t) === nrm(name)); if (h) { const z = document.createElement('button'); z.type = 'button'; z.className = 'df-q'; z.textContent = 'להחזיר אותו'; z.onclick = async () => { z.disabled = true; if (await hide(h, true)) close(); else z.disabled = false; }; er.append(' ', z); }
        return; }
      close(); toast(x ? 'נשמר' : 'נוסף', 1600, 'success'); };
    if ($('#dlh', s)) $('#dlh', s).onclick = async e => { e.target.disabled = true; if (await hide(x, false)) close(); else e.target.disabled = false; };
  });

  // מי, מתי, ממה למה. שינוי סדר = אירוע אחד (batch)
  const history = () => sheet(`<div class="df-ss"><h3>היסטוריה · ${K[k][0]}</h3><div class="df-pick" id="dlhi"><div class="df-sk"></div><div class="df-sk"></div></div></div>`, async s => {
    let lim = 60; const box = $('#dlhi', s);
    const run = async () => {
      const { data, error } = await sb.from('data_changes').select('id,batch,ref,label,old,new,by,at').eq('area', 'list').eq('key', k).order('id', { ascending: false }).limit(lim);
      if (!box.isConnected) return; if (error) { box.innerHTML = '<div class="df-none">לא נטען</div>'; return; }
      const ids = [...new Set((data || []).map(r => r.by).filter(Boolean))], { data: P } = ids.length ? await sb.from('profiles').select('id,full_name').in('id', ids) : { data: [] };
      const who = Object.fromEntries((P || []).map(p => [p.id, p.full_name])), seen = new Set(), out = [];
      for (const r of data || []) {
        const N = r.new || {}, O = r.old || {}, nm = N.label ?? N.name ?? N.title, was = O.label ?? O.name ?? O.title; let t = '';
        if (!r.old) t = `נוסף: ${r.label}`;
        else { const a = []; if (nm != null) a.push(`שם: ${was} ל־${nm}`); if (N.body != null) a.push(`${r.label}: הנוסח השתנה`); if (O.personal != null && N.personal != null) a.push(`${r.label}: ${N.personal ? 'על אדם, בלי הערה' : 'לא על אדם'}`); if (N.active === false) a.push(`${r.label} הוסתר`); if (N.active === true) a.push(`${r.label} הוחזר`);
          if (!a.length && 'sort' in N) { if (seen.has(r.batch)) continue; seen.add(r.batch); a.push('הסדר השתנה'); } t = a.join(' · '); }
        if (t) out.push(`<div class="df-po" style="cursor:default"><span class="grow"><b>${esc(t)}</b><small>${[who[r.by] && esc(who[r.by]), nb(fmtTime(r.at))].filter(Boolean).join(' · ')}</small>${N.body != null && O.body != null ? `<details class="df-fold"><summary>הנוסח הקודם</summary><p style="white-space:pre-wrap;margin:0 4px 8px">${esc(toHe(O.body))}</p></details>` : ''}</span></div>`);
      }
      box.innerHTML = out.join('') || '<div class="df-none">עוד לא היו שינויים</div>';
      if ((data || []).length === lim) { const m = document.createElement('button'); m.type = 'button'; m.className = 'df-q'; m.textContent = 'עוד'; m.onclick = () => { lim += 100; run(); }; box.append(m); }
    };
    run();
  });
  draw();
}
