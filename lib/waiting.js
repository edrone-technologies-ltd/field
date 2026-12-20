// "מחכה לך" (db/456, אביחי 20/12): רשימה אחת לכל תפקיד, מכל השרשרת: שיחה → סיור → אפיון → הצעה → פרויקט → ימי עבודה → דוח ללקוח, ואישורים.
// השרת גוזר אותה מהמצב האמיתי (my_waiting). שורה יורדת רק כשהצעד נעשה, ולא כשמישהו ראה הודעה. כאן רק מציגים.
// אין פונקציה בשרת / שגיאה = false, והמסך נשאר עם הרשימה הקודמת שלו.
import { sb, state, icon, $, $$, esc, toast, haptic, isoDay, isPartner, sheet, pushState, enablePush } from './core.js';
import { errText } from './audit.js';

const days = t => Math.max(0, Math.round((new Date(isoDay() + 'T12:00') - new Date(isoDay(new Date(t)) + 'T12:00')) / 864e5));
const age = t => { const n = days(t); return n === 0 ? 'מהיום' : n === 1 ? 'מאתמול' : `${n} ימים`; };
const short = s => String(s || '').split(' · ')[0];
const GO = { invoice: 'נשלחה', sign: 'להחתים', survey_approve: 'לאשר', survey_date: 'לקבוע', survey_send: 'לשלוח בקשה', survey_answer: 'לענות', client_ok: 'לאשר', handoff: 'לפתוח', quote_make: 'להצעה', pilot: 'לאשר', spec_finish: 'לאפיון', days_plan: 'לשבץ', day_close: 'לסגור', report_send: 'לדוח', purchase: 'לאשר', expense: 'לאשר', hours: 'לאשר', absence: 'לאשר', close: 'לאשר' };
let last = null;
export async function loadWaiting() { const { data, error } = await sb.rpc('my_waiting').then(r => r, e => ({ error: e })); if (error || !Array.isArray(data?.groups)) return null; if (isPartner()) data.gaps = (await sb.rpc('push_gaps').then(r => r, () => ({}))).data || []; last = data; return data; }

// צעד שנסגר במקום: כפתור בכל שורה, לא רק כשיש אחת (חשבונית: לא הייתה שום פעולה בטלפון, 5 חיכו עד 48 יום)
const HERE = new Set(['invoice', 'days_plan', 'survey_send']);
const item = (x, k, i) => HERE.has(k) ? `<div class="lrow wt-i"><a class="grow wt-go" href="${esc(x.url)}"><b>${esc(short(x.t))}</b><small>${esc(age(x.since))}</small></a><button type="button" class="btn ghost sm" data-wg="${k}" data-i="${i}">${GO[k]}</button></div>` : `<a class="lrow wt-i" href="${esc(x.url)}"><span class="grow"><b>${esc(short(x.t))}</b><small>${esc([x.by ? 'מ' + x.by : '', age(x.since)].filter(Boolean).join(' · '))}</small></span>${x.old ? '<span class="pill warn">מתעכב</span>' : ''}<span class="chev">${icon('chev', 16)}</span></a>`;
// יחיד: שם + פעולה בלחיצה אחת. רבים: שורה שנפתחת
function group(g, lead) {
  const x = g.items[0];
  if (g.n === 1) return `<div class="lrow wt-g"><a class="grow wt-go" href="${esc(x.url)}"><b>${esc(short(x.t))}</b><small>${esc(g.t)} · ${esc(age(x.since))}</small></a>${GO[g.k] ? `<button type="button" class="btn ${lead ? 'primary' : 'ghost'} sm" data-wg="${g.k}">${GO[g.k]}</button>` : `<a class="chev" href="${esc(x.url)}" aria-label="פתיחה">${icon('chev', 16)}</a>`}</div>`;
  return `<details class="wt-d"><summary class="lrow"><span class="grow"><b>${esc(g.t)}</b><small>${esc([...new Set(g.items.slice(0, 3).map(z => short(z.t)))].join(', '))}</small></span>${g.old ? '<span class="pill warn">מתעכב</span>' : ''}<span class="chev">${icon('chev', 16)}</span></summary><div class="wt-in">${g.items.map((z, i) => item(z, g.k, i)).join('')}</div></details>`;
}
// opts: skip = סוגים שהמסך כבר מציג בעצמו · extra = HTML של שורות נוספות · badge = לעדכן את התג
export async function waitingBlock(box, { skip = [], extra = '', badge = true, onData = null } = {}) {
  if (!box) return false;
  const paint = d => {
    const G = d.groups.filter(g => !skip.includes(g.k)), top = G.slice(0, 3), more = G.slice(3), S = [...(d.orphan || []).map(o => ({ ...o, who: 'בלי אחראי' })), ...(d.stuck || [])];
    const open = new Set($$('details[open]', box).map(x => x.dataset.k));
    box.innerHTML = `<section class="wt" aria-label="מחכה לך"><div class="sh-row"><h2 class="sh">מחכה לך</h2>${G.length ? `<span class="count">${G.reduce((a, g) => a + (['followup', 'task', 'issue_open'].includes(g.k) ? 1 : g.n), 0)}</span>` : ''}</div>
      ${G.length || extra ? `<div class="stack tight">${top.map((g, i) => group(g, i === 0)).join('')}</div>${more.length || extra ? `<details class="wt-more" data-k="more"><summary class="more">עוד ${more.length + (extra.match(/class="lrow"/g) || []).length}</summary><div class="stack tight">${more.map(g => group(g)).join('')}${extra}</div></details>` : ''}` : `<div class="empty-card"><span class="ei">${icon('check', 24)}</span><span><b>אין כלום שמחכה לך</b></span></div>`}
      ${S.length || d.gaps?.length ? `<details class="wt-st" data-k="st"><summary class="lrow"><span class="grow"><b>${S.length ? `תקוע אצל אחרים · ${S.length}` : 'לא מקבלים התראות בטלפון'}</b><small>${esc([...new Set(S.length ? S.map(x => x.who) : d.gaps.map(x => x.name))].join(', '))}</small></span><span class="chev">${icon('chev', 16)}</span></summary><div class="wt-in">${S.map(x => `<a class="lrow wt-i" href="${esc(x.url)}"><span class="grow"><b>${esc(short(x.t))}</b><small>${esc(x.what)} · ${esc(x.who)}</small></span><span class="wt-age">${esc(age(x.since))}</span></a>`).join('')}${d.gaps?.length ? `<div class="lrow wt-i"><span class="grow"><b>לא מקבלים התראות בטלפון</b><small>${esc(d.gaps.map(x => x.name).join(', '))}</small></span></div>` : ''}</div></details>` : ''}</section>`;
    $$('details[data-k]', box).forEach(x => { x.open = open.has(x.dataset.k); });
    $$('[data-wg]', box).forEach(b => b.onclick = () => act(b, G.find(g => g.k === b.dataset.wg), () => waitingBlock(box, { skip, extra, badge, onData }), +(b.dataset.i || 0)));
    if (badge) { state.waitN = d.n; dispatchEvent(new CustomEvent('edrone:wait', { detail: d.n })); }
  };
  if (last) paint(last);
  const d = await loadWaiting(); if (!box.isConnected) return !!d; if (!d) return false;
  paint(d); onData?.(d); return true;
}
async function act(b, g, again, i = 0) {
  const x = g.items[i], id = x.url.split('/').pop(); haptic('tap');
  if (g.k === 'survey_send') {   // הבקשה נשלחת מכאן, בלי לחפש את הכפתור בכרטיס
    const m = await import('../modules/survey-req.js'); return m.requestSheet({ id, title: x.t }, again);
  }
  if (g.k === 'invoice') {   // כמו במסך הכספים במחשב (438): תאריך השליחה, ואז "ממתין לתשלום"
    const td = isoDay();
    return sheet(`<h3>חשבונית נשלחה ללקוח</h3><p class="muted">${esc(short(x.t))}</p><label class="field">תאריך השליחה<input type="date" id="imd" value="${td}" max="${td}"></label>
      <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="imok">נשלחה</button></div>`, (sh, close) => {
      $('#imok', sh).onclick = async e => { const k = e.currentTarget, d = $('#imd', sh).value || td; k.disabled = true;
        const { error } = await sb.rpc('invoice_mark_set', { p_project: id, p_on: d }).then(r => r, z => ({ error: z }));
        if (error) { k.disabled = false; return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
        close(); toast('נשלחה · ממתין לתשלום', 1800, 'success'); again(); }; });
  }
  if (g.k === 'days_plan') { location.hash = x.url + '/sch'; return; }
  if (g.k === 'pilot') {
    b.disabled = true; const { data: t } = await sb.from('trials').select('id').eq('opp_id', id).eq('status', 'proposed').is('result', null).maybeSingle();
    if (!t) { location.hash = x.url; return; }
    const { data: r, error } = await sb.rpc('trial_approve', { p_trial: t.id });
    if (error || !r || r.ok === false) { b.disabled = false; return toast(error ? errText(error, 'לא אושר') : r?.missing ? 'חסר: ' + r.missing.map(z => z.label || z.code).join(' · ') : 'לא אושר. פותחים את הכרטיס', 3500, 'error'); }
    toast('אושר · נפתח פרויקט פיילוט בתפעול', 2600, 'success'); return again();
  }
  location.hash = x.url;
}

// ---------- "איפה זה עומד" בכרטיס הליד ובפרויקט (db/458 chain_now): אצל מי הצעד הבא, ממתי, ומה כבר נעשה. במקום לשאול בוואטסאפ ----------
export async function nowStrip(anchor, { opp = null, project = null } = {}) {
  if (!anchor) return;
  const { data: d } = await sb.rpc('chain_now', { p_opp: opp, p_project: project }).then(r => r, () => ({}));
  if (!anchor.isConnected || !Array.isArray(d?.now) || (!d.now.length && !d.done?.length)) return;
  anchor.parentElement.querySelector(':scope>.nowst')?.remove();
  const el = document.createElement('div'); el.className = 'nowst'; el.setAttribute('role', 'status');
  const x = d.now[0], done = d.done?.[0];
  el.innerHTML = (x ? `<span class="nowst-a${x.mine ? ' me' : ''}" aria-hidden="true">${esc((x.mine ? 'אני' : x.who || '?').slice(0, 2))}</span><span class="grow"><b>${x.mine ? 'עכשיו אצלך' : `עכשיו אצל ${esc(x.who || 'אף אחד')}`}</b><small>${esc(x.what)} · ${esc(age(x.since))}${d.now.length > 1 ? ` · ועוד ${d.now.length - 1}` : ''}</small></span>` : `<span class="nowst-a ok" aria-hidden="true">${icon('check', 16)}</span><span class="grow"><b>אין צעד שמחכה</b></span>`)
    + (done ? `<small class="nowst-d">נעשה: ${esc(done.what)} · ${esc(age(done.at))}</small>` : '');
  anchor.before(el);
}

// ההתראות כבויות אצלי: שורה אחת בבית עד שמפעילים. בלי זה כל ההעברה האוטומטית לא מגיעה לטלפון (20/12: ארבעה אנשים בלי התראות, ואף מסך לא אמר להם)
export async function pushRow(anchor) {
  const st = await pushState().catch(() => 'on'); if (st === 'on' || !anchor?.isConnected || document.getElementById('pushme')) return;
  const el = document.createElement('div'); el.className = 'lrow wt-push'; el.id = 'pushme';
  el.innerHTML = `<span class="grow"><b>ההתראות כבויות אצלך</b><small>${st === 'denied' ? 'לאשר בהגדרות הטלפון, ואז לפתוח שוב' : st === 'install' ? 'קודם להוסיף את האפליקציה למסך הבית' : 'בלי זה לא תדע שמשהו עבר אליך'}</small></span>${st === 'off' ? '<button type="button" class="btn primary sm">הפעלה</button>' : ''}`;
  anchor.before(el); const b = $('button', el);
  if (b) b.onclick = async () => { b.disabled = true; try { await enablePush(); toast('ההתראות הופעלו', 2000, 'success'); el.remove(); } catch (e) { b.disabled = false; toast(errText(e, 'ההתראות לא הופעלו'), 3500, 'error'); } };
}
