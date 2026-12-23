// "מחכה לך" (db/456, אביחי 20/12): רשימה אחת לכל תפקיד, מכל השרשרת: שיחה → סיור → אפיון → הצעה → פרויקט → ימי עבודה → דוח ללקוח, ואישורים.
// השרת גוזר אותה מהמצב האמיתי (my_waiting). שורה יורדת רק כשהצעד נעשה, ולא כשמישהו ראה הודעה. כאן רק מציגים.
// אין פונקציה בשרת / שגיאה = false, והמסך נשאר עם הרשימה הקודמת שלו.
import { sb, state, icon, $, $$, esc, toast, haptic, isoDay, isPartner, sheet, pushState, enablePush } from './core.js';
import { errText } from './audit.js';

const days = t => Math.max(0, Math.round((new Date(isoDay() + 'T12:00') - new Date(isoDay(new Date(t)) + 'T12:00')) / 864e5));
const age = t => { const n = days(t); return n === 0 ? 'מהיום' : n === 1 ? 'מאתמול' : `${n} ימים`; };
const short = s => String(s || '').split(' · ')[0];
const GO = { morning: 'לשייך', tender: 'להחליט', followup: 'לליד', lead_start: 'לליד', pilot_sum: 'לסכם', issue_open: 'להחליט', invoice_send: 'לשלוח', air_go: 'להחליט', recontact: 'לליד', collect: 'לברר', doc_link: 'לקשר', day_tell: 'לעדכן', invoice: 'להכין', sign: 'להחתים', survey_approve: 'לאשר', survey_date: 'לקבוע', survey_send: 'לשלוח בקשה', survey_answer: 'לענות', client_ok: 'לאשר', handoff: 'לפתוח', quote_make: 'להצעה', pilot: 'לאשר', spec_finish: 'לאפיון', days_plan: 'לשבץ', day_close: 'לסגור', report_send: 'לדוח', purchase: 'לאשר', expense: 'לאשר', hours: 'לאשר', absence: 'לאשר', close: 'לאשר' };
// 23/12: העותק האחרון נשמר בטלפון ומוצג מיד. תשובה ישנה מהמחסן של core (אחרי 8 שניות) לא מחליפה עותק חדש יותר
let last = null, lastAt = 0;
const LK = () => 'edrone-wait:' + (state.user?.id || ''), FRESH = 3 * 864e5;
const recall = () => { if (last?.uid && last.uid !== state.user?.id) last = null; if (!last) try { const v = JSON.parse(localStorage.getItem(LK()) || 'null'); if (v?.d?.groups && Date.now() - v.at < FRESH) { last = v.d; lastAt = v.at; last.uid = state.user?.id; } } catch { /* */ } return last; };
export const lastWaiting = () => recall();
export async function loadWaiting() {
  const n0 = state.storedN, [{ data, error }, gp] = await Promise.all([sb.rpc('my_waiting').then(r => r, e => ({ error: e })), isPartner() ? sb.rpc('push_gaps').then(r => r, () => ({})) : {}]);
  if (error || !Array.isArray(data?.groups)) return null;
  if (state.storedN > n0 && recall()) return null;   // העותק שלנו חדש לפחות כמוהו
  if (isPartner()) data.gaps = gp.data || [];
  data.uid = state.user?.id; last = data; lastAt = Date.now(); if (state.storedN === n0) try { localStorage.setItem(LK(), JSON.stringify({ at: lastAt, d: data })); } catch { /* */ }
  return data; }

// צעד שנסגר במקום: כפתור בכל שורה, לא רק כשיש אחת (חשבונית: לא הייתה שום פעולה בטלפון, 5 חיכו עד 48 יום)
const HERE = new Set(['day_tell', 'invoice', 'days_plan', 'survey_send']);
const item = (x, k, i) => HERE.has(k) ? `<div class="lrow wt-i"><a class="grow wt-go" href="${esc(x.url)}"><b>${esc(short(x.t))}</b><small>${esc(age(x.since))}</small></a><button type="button" class="btn ghost sm" data-wg="${k}" data-i="${i}">${GO[k]}</button></div>` : `<a class="lrow wt-i" href="${esc(x.url)}"><span class="grow"><b>${esc(short(x.t))}</b><small>${esc([x.by ? 'מ' + x.by : '', x.sub || (x.since ? age(x.since) : '')].filter(Boolean).join(' · '))}</small></span>${x.old ? '<span class="pill warn">מתעכב</span>' : ''}<span class="chev">${icon('chev', 16)}</span></a>`;
// יחיד: שם + פעולה בלחיצה אחת. רבים: שורה שנפתחת
function group(g) {
  const x = g.items[0];
  if (g.n === 1) return `<div class="lrow wt-g"><a class="grow wt-go"${g.k === 'lead_start' ? ' data-ls' : g.k === 'morning' ? ' data-mqs' : ''} href="${esc(x.url)}"><b>${esc(short(x.t))}</b><small>${esc([g.t, x.sub || (x.since ? age(x.since) : '')].filter(Boolean).join(' · '))}</small></a>${GO[g.k] ? `<button type="button" class="btn ghost sm" data-wg="${g.k}">${GO[g.k]}</button>` : `<a class="chev"${g.k === 'lead_start' ? ' data-ls' : ''} href="${esc(x.url)}" aria-label="פתיחה">${icon('chev', 16)}</a>`}</div>`;
  return `<details class="wt-d"><summary class="lrow"><span class="grow"><b>${esc(g.t)}</b><small>${esc([...new Set(g.items.slice(0, 3).map(z => short(z.t)))].join(', '))}</small></span>${g.old ? '<span class="pill warn">מתעכב</span>' : ''}<span class="chev">${icon('chev', 16)}</span></summary><div class="wt-in">${g.items.map((z, i) => item(z, g.k, i)).join('')}</div></details>`;
}
// ---------- דבר אחד בכל פעם (22/12, אביחי: "איך אני ניגש בקלות לכל מה שמחכה לי, בלי שמונה טון בלגאן") ----------
// למעלה כרטיס אחד: מה צריך, אצל מי, וכפתור שמבצע. הסדר = סדר השרת (מי שמחכה לתשובה קודם, לידים בסוף). הרשימה המלאה מקופלת מתחת.
// "לא עכשיו" = חוזר מחר (במכשיר הזה בלבד; הפריט נשאר ברשימה המלאה). מעקב לידים: 3 ביום, הוותיקים קודם, ולא ערימה של 18.
const ONE = { survey_approve: 'לקבוע סיור אפיון', survey_date: 'לקבוע מועד לסיור', survey_send: 'הלקוח רוצה סיור, לשלוח בקשה', survey_answer: 'הוצע מועד אחר לסיור, לענות', client_ok: 'הלקוח אישר, לאשר זכייה', handoff: 'לפתוח פרויקט', handoff_fix: 'להשלים פרטים לפני ביצוע', quote_make: 'האפיון מוכן, להוציא הצעה', pilot: 'לאשר פיילוט', spec_finish: 'הסיור עבר, להשלים אפיון', days_plan: 'לקבוע ימי עבודה', day_tell: 'היום זז, לעדכן את הלקוח', air_go: 'אזור מוגבל, לאשר ביצוע', air_submit: 'אזור מוגבל, להגיש בקשה', air_wait: 'אזור מוגבל, ממתין לתשובה', invoice_send: 'לשלוח חשבונית ללקוח', day_prep: 'היום הקרוב לא מוכן', missing: 'חסר ציוד בשטח', scope: 'שינוי בהיקף, לסגור מול הלקוח', defect: 'ליקוי פתוח אצל הלקוח', office: 'בקשה מהצוות', pilot_sum: 'הפיילוט בוצע, להוציא סיכום', lead_start: 'לקבוע צעד הבא', day_close: 'לסגור את יום השטח', report_send: 'לשלוח דוח ללקוח', invoice: 'העבודה הסתיימה, להוציא חשבונית', order: 'הרכש אושר, להזמין', close: 'לאשר סגירה בלי חתימה', purchase: 'לאשר רכש', expense: 'לאשר הוצאה', hours: 'לאשר תיקון שעות', absence: 'לאשר היעדרות', issue_confirm: 'התקלה טופלה, לאשר', collect: 'גבייה', doc_link: 'לקשר חשבונית לעבודה', bank_review: 'לסווג תנועות בנק', sign: 'להחתים את הלקוח', system: 'אוטומציה לא רצה, לבדוק', recontact: 'הגיע המועד לחזור ללקוח', expiry: 'התוקף נגמר בקרוב, לחדש', receive: 'הרכש הוזמן, לקלוט למלאי', restock: 'מלאי נמוך, להזמין', issue_open: 'תקלה פתוחה, להחליט', followup: 'לחזור ללקוח', task: 'משימה', tender: 'מכרז, להחליט אם ניגשים', morning: 'לשייך לליד הנכון' };
const DAILY = 3, SK = () => 'edrone-later:' + (state.user?.id || ''), key = (k, x) => k + '|' + x.url + '|' + x.t;
const store = () => { let v = null; try { v = JSON.parse(localStorage.getItem(SK()) || 'null'); } catch { /* */ } return v?.d === isoDay() ? v : { d: isoDay(), later: [], leads: null }; };
const save = v => { try { localStorage.setItem(SK(), JSON.stringify(v)); } catch { /* */ } };
export function queue(G) {
  const S = store(), F = G.find(g => g.k === 'followup');
  if (F && !S.leads) { S.leads = F.items.slice(0, DAILY).map(x => x.url); save(S); }   // המנה של היום נקבעת פעם אחת: ליד שטופל לא מביא אחריו עוד אחד
  const all = G.flatMap(g => g.items.map((x, i) => ({ g, x, i }))).filter(q => q.g.k !== 'followup' || S.leads.includes(q.x.url));
  return { now: all.filter(q => !S.later.includes(key(q.g.k, q.x))), later: all.filter(q => S.later.includes(key(q.g.k, q.x))).length };
}
const later = q => { const S = store(); S.later.push(key(q.g.k, q.x)); save(S); };
function oneCard(q) {
  const x = q.x, sub = [x.by ? 'מ' + x.by : '', x.sub || (x.since ? age(x.since) : '')].filter(Boolean).join(' · ');
  return `<div class="card wt-one" data-kind="${q.g.k}"><small class="wt-what">${esc(ONE[q.g.k] || q.g.t)}</small><b class="wt-ttl">${esc(short(x.t))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}
    <div class="wt-btns"><button type="button" class="btn primary" data-do>${esc(GO[q.g.k] || 'לפתוח')}</button><button type="button" class="btn ghost" data-later>לא עכשיו</button></div></div>`;
}
// opts: skip = סוגים שהמסך כבר מציג בעצמו · more = קבוצות נוספות מהמסך (מכרזים, מורנינג) · badge = לעדכן את התג
export async function waitingBlock(box, { skip = [], more = [], badge = true, onData = null, refresh = null } = {}) {
  if (!box) return false;
  const opt = { skip, more, badge, onData, refresh };
  const paint = d => {
    const g0 = d.groups.filter(g => !skip.includes(g.k)), at = g0.findIndex(g => ['followup', 'lead_start', 'task', 'issue_open'].includes(g.k)), G = at < 0 ? [...g0, ...more] : [...g0.slice(0, at), ...more, ...g0.slice(at)];
    const Q = queue(G), q = Q.now[0], S = [...(d.orphan || []).map(o => ({ ...o, who: 'בלי אחראי' })), ...(d.stuck || [])], total = G.reduce((a, g) => a + g.items.length, 0);
    const open = new Set($$('details[open]', box).map(x => x.dataset.k)), again = () => waitingBlock(box, opt), fresh = k => k === 'morning' && refresh ? refresh : again;   // קבוצות שהמסך הביא: גם הן נטענות מחדש
    box.innerHTML = `<section class="wt" aria-label="מחכה לך"><div class="sh-row"><h2 class="sh">${q ? 'הדבר הבא שלך' : 'מחכה לך'}</h2>${Q.now.length > 1 ? `<span class="wt-left">נשארו ${Q.now.length}</span>` : ''}</div>
      ${q ? oneCard(q) : `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>${total ? 'סיימת להיום' : 'אין כלום שמחכה לך'}</b>${Q.later ? `<small>${Q.later === 1 ? 'דבר אחד נדחה' : Q.later + ' דברים נדחו'} למחר</small>` : ''}</span></div>`}
      ${total > 1 || (total && !q) ? `<details class="wt-more" data-k="more"><summary class="more">כל הרשימה · ${total}</summary><div class="stack tight">${G.map(g => group(g)).join('')}</div></details>` : ''}
      ${S.length || d.gaps?.length ? `<details class="wt-st" data-k="st"><summary class="lrow"><span class="grow"><b>${S.length ? `תקוע אצל אחרים · ${S.length}` : 'לא מקבלים התראות בטלפון'}</b><small>${esc([...new Set(S.length ? S.map(x => x.who) : d.gaps.map(x => x.name))].join(', '))}</small></span><span class="chev">${icon('chev', 16)}</span></summary><div class="wt-in">${S.map(x => `<div class="lrow wt-i"><a class="grow wt-go" href="${esc(x.url)}"><b>${esc(short(x.t))}</b><small>${esc(x.what)} · ${esc(x.who)} · ${esc(age(x.since))}</small></a>${x.ref ? `<button type="button" class="btn ghost sm" data-rm="${esc(x.k)}" data-ref="${esc(x.ref)}" data-who="${esc(x.who)}"${x.asked ? ' disabled' : ''}>${x.asked ? 'נשלחה' : 'להזכיר'}</button>` : ''}</div>`).join('')}${d.gaps?.length ? `<div class="lrow wt-i"><span class="grow"><b>לא מקבלים התראות בטלפון</b><small>${esc(d.gaps.map(x => x.name).join(', '))}</small></span></div>` : ''}</div></details>` : ''}</section>`;
    $$('details[data-k]', box).forEach(x => { x.open = open.has(x.dataset.k); });
    if (q) { $('[data-do]', box).onclick = e => act(e.currentTarget, q.g, fresh(q.g.k), q.i); $('[data-later]', box).onclick = () => { haptic('tap'); later(q); paint(d); toast('חוזר מחר', 1600); }; }
    $$('[data-wg]', box).forEach(b => b.onclick = () => act(b, G.find(g => g.k === b.dataset.wg), fresh(b.dataset.wg), +(b.dataset.i || 0)));
    $$('[data-mqs]', box).forEach(a => a.onclick = e => { e.preventDefault(); act(a, G.find(g => g.k === 'morning'), fresh('morning')); });
    $$('[data-rm]', box).forEach(b => b.onclick = async () => { if (!navigator.onLine) return toast('תזכורת דורשת קליטה', 2400, 'error'); b.disabled = true; haptic('tap');   // 492
      const { data: r, error } = await sb.rpc('chain_remind', { p_kind: b.dataset.rm, p_ref: b.dataset.ref }).then(z => z, e => ({ error: e }));
      if (error) { b.disabled = false; return toast(errText(error, 'לא נשלח'), 3000, 'error'); }
      b.textContent = 'נשלחה'; toast(r?.reach ? `נשלחה תזכורת ל${b.dataset.who}` : `ל${b.dataset.who} אין התראות בטלפון. כדאי להתקשר`, r?.reach ? 1800 : 4200, r?.reach ? 'success' : 'error'); });
    $$('[data-ls]', box).forEach(a => a.onclick = e => { e.preventDefault(); leadStart(a.getAttribute('href')); });
    if (badge) { state.waitN = d.n; dispatchEvent(new CustomEvent('edrone:wait', { detail: d.n })); }
  };
  if (recall()) paint(last);
  const get = async () => { const d = await loadWaiting(); if (!box.isConnected) return !!d; if (!d) return false; paint(d); onData?.(d); return true; };
  if (await get()) return true;
  if (!recall()) return false;
  // לא הגיעה תשובה חדשה: אומרים ממתי הרשימה, ומנסים שוב לבד עד שמגיעה
  const note = () => { if (!$('.wt-at', box)) $('.wt', box)?.insertAdjacentHTML('beforeend', `<p class="mg-stale wt-at" role="status">הרשימה מ-<bdi dir="ltr" class="num">${new Date(lastAt).toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', ...(isoDay(new Date(lastAt)) === isoDay() ? {} : { day: 'numeric', month: 'numeric' }), timeZone: 'Asia/Jerusalem' })}</bdi> · מתעדכן</p>`); };
  note(); let busy = false, done = false; const again = async () => { if (busy || done || !box.isConnected) return; busy = true; done = await get(); busy = false; if (!done && box.isConnected) note(); };
  const late = e => { if (!box.isConnected || done) return removeEventListener('edrone:late', late); if (e.detail === 'my_waiting') again(); };
  addEventListener('edrone:late', late); for (const s of [5, 15, 40]) setTimeout(again, s * 1000);
  onData?.(last); return true;
}
// "ליד אחד בלי צעד הבא": לליד עצמו, לא למסך המכירות. כמה לידים = רשימה קצרה לבחירה
async function leadStart(url) {
  haptic('tap');
  const { data } = await sb.from('opportunities').select('id,title,created_at').eq('type', 'lead').eq('owner_id', state.user?.id).is('next_action_at', null).is('dup_of', null).is('bank_rep', null)
    .in('stage', ['new', 'contact']).lt('created_at', new Date(Date.now() - 3 * 864e5).toISOString()).order('created_at').limit(40).then(r => r, () => ({}));
  if (!data?.length) { location.hash = url; return; }
  if (data.length === 1) { location.hash = '#/opp/' + data[0].id; return; }
  sheet(`<h3>בלי צעד הבא</h3><div class="list">${data.map(o => `<a class="lrow" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${esc(age(o.created_at))}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div>`, (s, close) => $$('a', s).forEach(a => a.addEventListener('click', close)));
}
async function act(b, g, again, i = 0) {
  const x = g.items[i], id = x.url.split('/').pop(); haptic('tap');
  if (g.k === 'morning') return import('../modules/sales-health.js').then(m => m.morningSheet(again)).catch(() => { location.hash = x.url; });   // החלון נפתח כאן, בלי מסך המכירות
  if (g.k === 'lead_start') return leadStart(x.url);
  if (g.k === 'survey_send') {   // הבקשה נשלחת מכאן, בלי לחפש את הכפתור בכרטיס
    const m = await import('../modules/survey-req.js'); return m.requestSheet({ id, title: x.t }, again);
  }
  if (g.k === 'day_tell') { const m = await import('./daytell.js'); if (!await m.tellClient(id, again)) { toast('הלקוח כבר עודכן'); again(); } return; }   // 471
  if (g.k === 'days_plan') { location.hash = x.url + '/sch'; return; }
  if (g.k === 'spec_finish' && /^#\/site\/[^/]+$/.test(x.url)) { location.hash = x.url + '/go'; return; }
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
