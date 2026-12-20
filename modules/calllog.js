// סיכומי שיחות (אביחי 15/12/2026, db/412 + 413). גיליון אחד לכל שיחה: בחזרה מחיוג / וואטסאפ, ומ"תיעוד".
//   לא ענה / השארתי הודעה = לחיצה אחת. דיברנו = "מה סוכם?" (מקלידים או מכתיבים), וכל השאר רשות: עם מי, תוצאה, התנגדות. הצעד הבא ממולא מראש.
//   סגירה אחרי שנכתב טקסט = השיחה נשמרת. סגירה בלי כלום אחרי חיוג = "חיוג בלי תוצאה" (פעם אחת לשיחה), ושורה שקטה ב"היום".
// חזרה מחיוג: כל קישור tel: / wa.me במכירות, בכרטיס הליד, בתיק הלקוח ובכרטיס האתר. בתיק לקוח עם כמה לידים: הליד הסביר מסומן, מחליפים בלחיצה, או "כללי".
// שמירה: ליד פתוח → opp_act (called / no_answer). נציג כשההצעה אצל מוציא ההצעות, וליד סגור / בהמתנה → opp_log_activity (לא נוגע בשלב ובמשימה).
// "כללי" → client_call_log (413). שרת בלי 412: אותן קריאות בלי השדות החדשים (השרת הישן מתעלם מהם).
import { sb, state, isPartner, isRep, hasSales, $, $$, esc, icon, toast, sheet, haptic, enqueue, uid, dm, isoDay } from '../lib/core.js';
import { addMic } from '../lib/mic.js';
import { errText } from '../lib/audit.js';

const me = () => state.user?.id || '';
const today = () => isoDay();
const plus = n => isoDay(new Date(Date.now() + n * 864e5));
const hm = t => new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const digits = p => String(p || '').replace(/\D/g, '').replace(/^972/, '0');
const NOFN = e => !!e && /PGRST202|42883|Could not find the function/.test(`${e.code} ${e.message}`);
const NET = e => !navigator.onLine || /fetch|network|Load failed|timeout|AbortError/i.test(`${e?.name} ${e?.message || e}`);

export const OBJ = [['price', 'מחיר'], ['incumbent', 'ספק קיים'], ['timing', 'תזמון'], ['approval', 'צריך אישור'], ['technical', 'חשש טכני'], ['no_need', 'אין צורך']];
export const OBJ_HE = Object.fromEntries(OBJ);
const OUTC = [['survey', 'רוצים סיור'], ['quote', 'שולח הצעה'], ['thinking', 'שוקלים'], ['later', 'חוזרים בתאריך'], ['not_interested', 'לא מעוניין']];
const FU_DAYS = { survey: 1, quote: 2, thinking: 3, later: 7 };
const canAskSurvey = o => !!o && !o.issuer && ['new', 'contact'].includes(o.stage) && (isPartner() || (isRep() && (!o.owner_id || o.owner_id === me())));
const CLOSED = new Set(['won', 'handed', 'lost', 'no_go', 'hold']);
// שם התוצאה לבד הוא לא סיכום (כמו call_summary_empty בשרת)
const NAMES = new Set(['שיחה', 'פגישה', 'וואטסאפ', 'חיוג', 'דיברנו', 'לא ענה', 'השארתי הודעה', 'לא רלוונטי', 'רוצים סיור', 'שולח הצעה', 'שוקלים', 'חוזרים בתאריך', 'לא מעוניין']);
export const emptySum = t => { const x = String(t || '').replace(/^\s*((שיחה|פגישה|וואטסאפ|חיוג)\s*[·:,-]\s*)+/, '').replace(/[\s.·:,!-]+$/, '').trim();
  return x.replace(/[^0-9A-Za-zא-ת]/g, '').length < 2 || NAMES.has(x); };

// ---------- מצב בטלפון: יציאה לחיוג, טיוטות, שיחות שנסגרו בלי סיכום ----------
const K = n => `sx-${n}-${me()}`;
const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const jset = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
const outGet = () => { const x = jget(K('out'), null); return x && Date.now() - x.at < 12 * 36e5 ? x : null; };
const draftKey = x => K('draft') + ':' + (x.opp || 'c:' + x.client);
export const missList = () => jget(K('miss'), []).filter(m => m.day === today());
const missDrop = opp => jset(K('miss'), missList().filter(m => m.opp !== opp));
const missAdd = x => jset(K('miss'), [...missList().filter(m => m.opp !== x.opp), { opp: x.opp, client: x.client, title: x.title, at: x.at, ch: x.ch, day: today() }]);

// הקשר ליציאה: הכרטיס / השורה רושמים כאן את הליד (sales.js), תיק הלקוח את הלקוח
export const CTX = new Map();   // opp_id → { id, title, client, client_id, stage, type, owner_id, hold_from, next_action, contact, issuer, q_due }
let CLIENT = null;   // { id, name } כשתיק לקוח מוצג
export const setClientCtx = c => { CLIENT = c; };
const routeOpp = () => (location.hash.match(/^#\/opp\/([0-9a-f-]{36})/) || [])[1] || '';
const routeClient = () => (location.hash.match(/^#\/client\/([0-9a-f-]{36})/) || [])[1] || '';

document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="tel:"], a[href*="wa.me/"]'); if (!a || !hasSales()) return;
  const ch = /^tel:/.test(a.getAttribute('href')) ? 'tel' : 'wa', phone = digits(a.getAttribute('href').replace(/^tel:|.*wa\.me\//g, '').split('?')[0]);
  const opp = a.dataset.oid || routeOpp(), cl = routeClient();
  if (!opp && !(cl && CLIENT?.id === cl)) return;   // רשימות בלי הקשר: לא שואלים
  const c = opp ? CTX.get(opp) : null;
  jset(K('out'), { opp: opp || null, client: c?.client_id || (cl || null), client_name: CLIENT?.id === cl ? CLIENT.name : c?.client || '', title: c?.title || CLIENT?.name || '',
    cid: a.dataset.cid || null, phone, ch, at: Date.now() });
  haptic('tap');
}, true);
let SHOWING = false;
export function outCheck() {
  if (document.visibilityState !== 'visible' || SHOWING || !hasSales()) return;
  const x = outGet(); if (!x || Date.now() - x.at < 1200) return;
  if (Date.now() - x.at > 3 * 3600e3) { jset(K('out'), null); return; }   // חיוג ישן (האפליקציה נשארה פתוחה ברקע יום שלם): לא שואלים
  const s = $('#sheet'); if (s && !s.hidden) { const tok = s.dataset.t; const mo = new MutationObserver(() => { if (s.hidden || s.dataset.t !== tok) { mo.disconnect(); setTimeout(outCheck, 300); } }); mo.observe(s, { attributes: true, attributeFilter: ['hidden', 'data-t'] }); return; }
  jset(K('out'), null);
  callSheet({ ...x, ret: true });
}
document.addEventListener('visibilitychange', () => setTimeout(outCheck, 350));
addEventListener('focus', () => setTimeout(outCheck, 350));

// ---------- נתונים לגיליון ----------
async function leadsOf(client) {
  if (!client || !navigator.onLine) return [];
  const { data } = await sb.from('opportunities').select('id,title,stage,type,owner_id,hold_from,next_action,next_action_at,next_action_owner,contact_id,site_id,client_id,stage_at,dup_of')
    .or(`client_id.eq.${client},orderer_client_id.eq.${client}`).eq('type', 'lead').order('stage_at', { ascending: false }).limit(30);
  return (data || []).filter(o => !o.dup_of && (isPartner() || o.owner_id === me()));
}
async function oppOf(id) {
  if (CTX.get(id)?.client_id !== undefined && CTX.get(id)?.site_id !== undefined) return CTX.get(id);
  const { data: o } = navigator.onLine ? await sb.from('opportunities').select('id,title,stage,type,owner_id,hold_from,next_action,next_action_owner,contact_id,site_id,client_id,clients!opportunities_client_id_fkey(name)').eq('id', id).maybeSingle() : { data: null };
  return { ...(CTX.get(id) || {}), ...(o ? { id: o.id, title: o.title, stage: o.stage, type: o.type, owner_id: o.owner_id, hold_from: o.hold_from, next_action: o.next_action,
    client_id: o.client_id, site_id: o.site_id, client: o.clients?.name || '', contact_id: o.contact_id, issuer: o.next_action_owner && o.next_action_owner !== me() && isRep() } : {}) };
}
async function contactsOf(o, client) {
  if (!navigator.onLine) return [];
  const or = [client && `client_id.eq.${client}`, o?.client_id && o.client_id !== client && `client_id.eq.${o.client_id}`, o?.site_id && `site_id.eq.${o.site_id}`, o?.contact_id && `id.eq.${o.contact_id}`].filter(Boolean);
  if (!or.length) return [];
  const { data } = await sb.from('contacts').select('id,name,role,phone,active').or(or.join(',')).limit(40);
  return (data || []).filter(c => c.active !== false && c.name);
}
// ליד שאפשר לרשום עליו שיחה: שלי (נציג) או כל ליד (שותף). נציג בקרדיט בלבד: לא
const canLog = o => o && (o.type || 'lead') === 'lead' && (isPartner() || o.owner_id === me());

// ---------- הגיליון ----------
// x: { opp?, client?, client_name?, title?, cid?, phone?, ch?, at?, ret? }. done(text) אחרי שמירה
// כרטיס ליד פשוט (16/12): "עדכון" = הגיליון הזה עם כותרת "מה קרה?" (head), "שלחתי וואטסאפ" (wa: opp_act note + הצעד הבא מהגיליון),
//   כפתורים מהכרטיס (extra: [[תווית, פעולה]], למשל "הלקוח מאשר" → opp_client_ok), ומקור חסר שנשאל פעם אחת (src: { list, save })
export async function callSheet(x, { done = null, lost = null, meeting = null, head = '', waBtn = false, extra = [], src = null } = {}) {
  SHOWING = true;
  const [L, o0] = await Promise.all([x.client && !x.opp ? leadsOf(x.client) : [], x.opp ? oppOf(x.opp) : null]);
  // תיק לקוח: הליד הסביר = של איש הקשר שחויג, אחרת הפתוח היחיד / האחרון שזז. "כללי" = על הלקוח
  const open = L.filter(l => !CLOSED.has(l.stage) && canLog(l));
  let pickOpp = x.opp || (open.find(l => x.cid && l.contact_id === x.cid) || open[0] || L.find(canLog) || {}).id || '';
  const C = await contactsOf(o0 || L.find(l => l.id === pickOpp), x.client || o0?.client_id);
  const cByPhone = x.phone ? C.find(c => digits(c.phone) === x.phone) : null;
  let cid = x.cid || cByPhone?.id || (C.length === 1 ? C[0].id : '') || o0?.contact_id || '';
  const wa = x.ch === 'wa', dkey = draftKey({ opp: pickOpp || null, client: x.client });
  let out = '', obj = '', due = '', nextT = '', typed = false, settled = false, srcV = ''; const live = true;   // שליחה ישירה מגרסה חדשה. מהתור: false (call())
  const ctxOf = id => id ? (id === o0?.id ? o0 : { ...(L.find(l => l.id === id) || {}), issuer: (() => { const l = L.find(z => z.id === id); return l && isRep() && l.next_action_owner && l.next_action_owner !== me(); })() }) : null;
  const oNow = () => ctxOf(pickOpp);
  const shut = () => { const o = oNow(); return !o || CLOSED.has(o.stage); };
  const who = () => first(C.find(c => c.id === cid)?.name || o0?.contact || '');
  const title = head && !x.ret ? esc(head) : x.ret ? (wa ? `וואטסאפ${who() ? ' עם ' + esc(who()) : ''}` : `שיחה${who() ? ' עם ' + esc(who()) : ''}`) : 'תיעוד שיחה';
  const sub = [o0?.title || x.title || x.client_name, x.at ? hm(x.at) : ''].filter(Boolean).join(' · ');
  const leadPick = L.length && !x.opp ? `<div class="sx-q">על</div><div class="sx-pick" data-pk="lead">${[...L.slice(0, 6).map(l => [l.id, esc(String(l.title || '').split(' — ')[0])]), ['', 'כללי']].map(([v, l]) =>
    `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === pickOpp}">${l}</button>`).join('')}</div>` : '';
  const chips = (k, opts, sel) => `<div class="sx-pick" data-pk="${k}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${v === sel}">${esc(l)}</button>`).join('')}</div>`;
  const draft = (d => d && Date.now() - (d.at || 0) < 7 * 864e5 ? d : null)(jget(dkey, null));   // טיוטה עד שבוע
  sheet(`<h3>${title}</h3><div class="sx-subh">${esc(sub)}</div>${leadPick}
    <div class="sx-cl1"><button type="button" class="sx-opt" data-q="no_answer">${wa ? 'לא ענו' : 'לא ענה'}</button><button type="button" class="sx-opt" data-q="left_msg">${wa ? 'נשלחה הודעה' : 'השארתי הודעה'}</button>${waBtn && !wa ? '<button type="button" class="sx-opt" data-q="wa_sent">שלחתי וואטסאפ</button>' : ''}${extra.map(([l], i) => `<button type="button" class="sx-opt" data-xi="${i}">${esc(l)}</button>`).join('')}</div>
    <div class="sx-q">דיברנו · מה סוכם?</div>
    <div class="cl-ta"><textarea id="clsum" class="sx-ta" rows="3" aria-label="מה סוכם?"></textarea></div>
    <div id="clmore">
      ${C.length > 1 ? `<div class="sx-q">עם מי</div>${chips('who', C.slice(0, 8).map(c => [c.id, first(c.name) + (c.role ? ' · ' + c.role : '')]), cid)}` : ''}
      <div class="sx-q">תוצאה</div>${chips('out', OUTC.filter(([k]) => (k !== 'quote' || !isRep()) && (k !== 'survey' || !o0 || canAskSurvey(o0))), '')}
      <div class="sx-q">התנגדות</div>${chips('obj', OBJ, '')}
      ${src ? `<div class="sx-q">מאיפה הגיע הליד?</div>${chips('src', src.list.map(([k, l]) => [k, l]), '')}` : ''}
      <div id="clnx"><div class="sx-q">הצעד הבא</div><input id="clnt" class="sx-in" autocomplete="off" aria-label="הצעד הבא">${chips('nd', [['1', 'מחר'], ['3', '3 ימים'], ['7', 'שבוע'], ['pick', 'תאריך']], '3')}<input type="date" class="sx-date" id="clnd" hidden></div>
    </div>
    ${meeting && !x.ret ? '<button type="button" class="sx-alt2" id="clmeet">זו הייתה פגישה</button>' : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="clok">שמירה</button></div>`, (sh, close) => {
    $('#clmeet', sh) && ($('#clmeet', sh).onclick = () => { settled = true; SHOWING = false; close(); meeting(); });
    const ta = $('#clsum', sh); addMic(ta);
    if (draft?.t) { ta.value = draft.t; typed = true; }
    const setNx = () => { const o = oNow(); $('#clnx', sh).hidden = shut() || out === 'not_interested';
      const back = who() ? 'לחזור ל' + who() : 'לחזור ללקוח';
      const FU = { survey: 'לתאם סיור', quote: 'להכין הצעה', thinking: back, later: back };
      if (!nextT) $('#clnt', sh).value = FU[out] || (o?.next_action && !o.issuer ? o.next_action : back);
      if (!due) { const n = FU_DAYS[out] || 3; due = o?.q_due && !out ? o.q_due : plus(n); } };
    const pk = (k, on) => $$(`[data-pk="${k}"] [data-v]`, sh).forEach(b => b.onclick = () => { const was = b.getAttribute('aria-pressed') === 'true';
      $$(`[data-pk="${k}"] [data-v]`, sh).forEach(y => y.setAttribute('aria-pressed', 'false')); if (!was || k === 'lead' || k === 'nd') b.setAttribute('aria-pressed', 'true'); on(was && k !== 'lead' && k !== 'nd' ? '' : b.dataset.v); });
    pk('lead', v => { pickOpp = v; setNx(); });
    pk('who', v => { cid = v; });
    pk('out', v => { out = v; due = ''; setNx(); });
    pk('obj', v => { obj = v; });
    pk('src', v => { srcV = v; });
    $$('[data-xi]', sh).forEach(b => b.onclick = () => { settled = true; SHOWING = false; close(); extra[+b.dataset.xi]?.[1]?.(); });
    pk('nd', v => { const inp = $('#clnd', sh); inp.hidden = v !== 'pick'; if (v === 'pick') { try { inp.showPicker?.(); } catch { /* */ } inp.focus(); } else due = plus(+v); });
    $('#clnd', sh).onchange = e => { if (e.target.value) due = e.target.value; };
    $('#clnt', sh).oninput = () => { nextT = $('#clnt', sh).value; };
    ta.oninput = () => { typed = !!ta.value.trim(); jset(dkey, typed ? { t: ta.value, at: Date.now() } : null); };
    setNx();
    const go = async (kind, summary) => { settled = true; close(); SHOWING = false; const r = await save(x, { kind, summary, out, obj, cid, due, nextT: $('#clnt', sh)?.value.trim(), opp: pickOpp, ctx: oNow(), live, lost });
      if (r) { jset(dkey, null); missDrop(x.opp || pickOpp); if (srcV) await src?.save?.(srcV); done?.(r);
        // 20/12: "רוצים סיור" = גם הבקשה עצמה לטל (מועד + הערה), לא רק תזכורת אצל האחראי. כמו בגיליון הקודם (203), נעלם ב-15/12
        if (kind === 'spoke' && out === 'survey' && pickOpp && navigator.onLine && canAskSurvey(oNow())) setTimeout(() => import('./survey-req.js').then(m => m.requestSheet({ id: pickOpp, title: oNow()?.title || x.title }, () => done?.('בקשת הסיור נשלחה לטל'))), 250); } };
    $$('[data-q]', sh).forEach(b => b.onclick = () => go(b.dataset.q, ta.value.trim()));
    $('#clok', sh).onclick = () => { const t = ta.value.trim() || (out === 'survey' ? 'הלקוח רוצה סיור אפיון' : '');
      if (emptySum(t)) { ta.setAttribute('aria-invalid', 'true'); ta.focus(); return toast('מה סוכם?'); }
      if (!shut() && out !== 'not_interested' && (!due || due < today())) return toast('תאריך מהיום והלאה');
      go('spoke', t); };
    // סגירה: טקסט שנכתב נשמר כשיחה. בלי טקסט, בחזרה מחיוג: "בלי תוצאה" (פעם אחת), ושורה שקטה ב"היום"
    const s = $('#sheet'), tok = s.dataset.t;
    const mo = new MutationObserver(() => { if (s.dataset.t === tok && !s.hidden) return; mo.disconnect(); SHOWING = false; if (settled) return; settled = true;
      const t = ta.value.trim();
      if (!emptySum(t)) { save(x, { kind: 'spoke', summary: t, out, obj, cid, due: due || plus(3), nextT: $('#clnt', sh)?.value.trim(), opp: pickOpp, ctx: oNow(), live: false, lost: null }).then(r => { if (r) { jset(dkey, null); missDrop(pickOpp); done?.(r); } }); return; }
      if (x.ret && pickOpp) { missAdd({ ...x, opp: pickOpp, title: oNow()?.title || x.title }); save(x, { kind: 'dismiss', opp: pickOpp, ctx: oNow(), cid }); } });
    mo.observe(s, { attributes: true, attributeFilter: ['hidden', 'data-t'] });
  });
}

// ---------- שמירה ----------
async function call(fn, args, qk) {
  if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn, args: { ...args, ...(args.p_payload ? { p_payload: { ...args.p_payload, live: false } } : {}), ...(args.p_meta ? { p_meta: { ...args.p_meta, live: false } } : {}) }, qk }); return { queued: true }; }
  const { data, error } = await sb.rpc(fn, args);
  if (error && NET(error)) { await enqueue({ kind: 'rpc', fn, args, qk }); return { queued: true }; }
  return { data, error };
}
const bad = r => r.error || r.data?.ok === false;
const why = r => r.error ? errText(r.error, 'לא נשמר') : (r.data?.missing || []).map(m => m.label).join(' · ') || 'לא נשמר';
async function save(x, p) {
  const ck = uid(), meta = { live: !!p.live, ck, ch: x.ch || null, contact_id: p.cid || null, objection: p.obj || null };
  const lbl = p.kind === 'no_answer' ? (x.ch === 'wa' ? 'לא ענו' : 'לא ענה') : p.kind === 'left_msg' ? (x.ch === 'wa' ? 'נשלחה הודעה' : 'השארתי הודעה') : p.kind === 'wa_sent' ? 'נשלח וואטסאפ' : '';
  const note = p.kind === 'spoke' ? p.summary : [lbl, p.summary].filter(Boolean).join(' · ');
  const outcome = p.kind === 'spoke' ? (p.out || 'other') : 'no_answer';
  let r, text;
  if (p.kind === 'wa_sent') meta.ch = 'wa';
  if (p.kind === 'dismiss') {
    r = await call('opp_act', { p_opp: p.opp, p_action: 'note', p_payload: { note: `${x.ch === 'wa' ? 'וואטסאפ' : 'חיוג'} ${hm(x.at || Date.now())} · בלי תוצאה`, ck, ch: x.ch || 'tel', contact_id: p.cid || null } }, 'opp:' + p.opp);
    return null;
  }
  if (p.kind === 'spoke' && p.out === 'not_interested' && p.lost && p.ctx && !CLOSED.has(p.ctx.stage) && !p.ctx.issuer) {
    // לא מעוניין: אותה סגירה כמו היום (סיבה חובה), עם הסיכום
    return new Promise(res => p.lost({ ...p.ctx, row: {} }, async (a2, p2, t2) => {
      const rr = a2 === 'set_stage:hold' ? await call('opp_act', { p_opp: p.opp, p_action: 'called', p_payload: { outcome: 'other', note, ...meta, next: { action: 'חוזרים', due: p2.recontact_at } } }, 'opp:' + p.opp)
        : await call('opp_act', { p_opp: p.opp, p_action: 'called', p_payload: { outcome: 'not_interested', note, ...meta, ...p2 } }, 'opp:' + p.opp);
      if (bad(rr)) { toast(why(rr), 3000, 'error'); return res(null); }
      haptic('success'); toast(rr.queued ? 'נשמר · יישלח כשתחזור קליטה' : t2, 2000, 'success'); res(t2); }));
  }
  if (!p.opp) {   // כללי: על הלקוח
    r = await call('client_call_log', { p_client: x.client, p_kind: 'call', p_summary: note || lbl, p_meta: { ...meta, outcome } }, 'client:' + x.client);
    if (r.error && NOFN(r.error)) { toast('רישום על הלקוח עוד לא זמין · לבחור ליד', 3200, 'error'); return null; }
    text = p.kind === 'spoke' ? 'השיחה נשמרה בתיק הלקוח' : lbl;
  } else if (p.ctx && (CLOSED.has(p.ctx.stage) || p.ctx.issuer)) {
    // ליד סגור / בהמתנה, או נציג כשההצעה אצל מוציא ההצעות: תיעוד בלבד, השלב והמשימה לא זזים
    const open = !CLOSED.has(p.ctx.stage), nxt = open ? (p.kind === 'spoke' ? p.due : plus(1)) : null;
    const args = { p_opp: p.opp, p_kind: 'call', p_summary: note || lbl, p_next_at: nxt, p_next_text: open ? (p.nextT || p.ctx.next_action || 'מעקב') : null };
    r = await call('opp_log_activity', { ...args, p_meta: { ...meta, outcome } }, 'opp:' + p.opp);
    if (r.error && NOFN(r.error)) r = await call('opp_log_activity', args, 'opp:' + p.opp);
    text = p.kind === 'spoke' ? 'השיחה נשמרה' : lbl;
  } else if (p.kind === 'wa_sent') {
    // "שלחתי וואטסאפ" (כרטיס פשוט): הערה + הצעד הבא מהגיליון (ממולא מראש), באותה קריאה. כמו "בוצע → מה הלאה?"
    const d = p.due && p.due >= today() ? p.due : plus(3);
    r = await call('opp_act', { p_opp: p.opp, p_action: 'note', p_payload: { note, ...meta, next: { action: p.nextT || 'לחזור ללקוח', due: d } } }, 'opp:' + p.opp);
    text = `נשמר · המשך ${d === plus(1) ? 'מחר' : dm(d)}`;
  } else if (p.kind === 'spoke') {
    r = await call('opp_act', { p_opp: p.opp, p_action: 'called', p_payload: { outcome, note, ...meta, date: p.out === 'later' ? p.due : null, next: { action: p.nextT || 'לחזור ללקוח', due: p.due } } }, 'opp:' + p.opp);
    text = `נשמר · המשך ${p.due === plus(1) ? 'מחר' : dm(p.due)}`;
  } else {
    r = await call('opp_act', { p_opp: p.opp, p_action: p.kind === 'no_answer' ? 'no_answer' : 'called', p_payload: { ...(p.kind === 'left_msg' ? { outcome: 'no_answer' } : {}), note, ...meta } }, 'opp:' + p.opp);
    text = `${lbl} · ננסה מחר`;
  }
  if (bad(r)) { toast(why(r), 3200, 'error'); if (p.summary) jset(draftKey({ opp: p.opp || null, client: x.client }), { t: p.summary, at: Date.now() }); return null; }
  haptic('success'); toast(r.queued ? 'נשמר · יישלח כשתחזור קליטה' : text, 2000, 'success');
  dispatchEvent(new CustomEvent('edrone:calllog', { detail: { opp: p.opp, client: x.client } }));
  return text;
}

// ---------- השלמת סיכום לשיחה שנשמרה בלי (גרסה ישנה / תור) ----------
export function completeSheet(e, after) {
  sheet(`<h3>מה סוכם?</h3><div class="sx-subh">${esc([e.opp_title, dm(String(e.at).slice(0, 10))].filter(Boolean).join(' · '))}</div>
    <div class="cl-ta"><textarea id="clcs" class="sx-ta" rows="3" aria-label="מה סוכם?"></textarea></div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="clcok">שמירה</button></div>`, (sh, close) => {
    const ta = $('#clcs', sh); addMic(ta); setTimeout(() => ta.focus(), 80);
    $('#clcok', sh).onclick = async () => { const t = ta.value.trim(); if (emptySum(t)) { ta.focus(); return toast('מה סוכם?'); }
      if (!navigator.onLine) return toast('השלמה דורשת קליטה', 2400, 'error');
      const { data, error } = await sb.rpc('opp_log_complete', { p_event: e.id, p_summary: t });
      if (error || data?.ok === false) return toast(error ? (NOFN(error) ? 'עוד לא זמין' : errText(error, 'לא נשמר')) : why({ data }), 3000, 'error');
      close(); haptic('success'); toast('הסיכום נשמר', 1600, 'success'); after?.(); };
  });
}

// ---------- "היום": שורה שקטה לשיחות שנסגרו בלי סיכום ----------
export function missLine(box) {
  if (!box) return; const M = missList();
  if (!M.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<button type="button" class="sx-dc sx-miss"><span class="grow">${M.length === 1 ? `שיחה בלי סיכום · ${esc(String(M[0].title || '').split(' — ')[0])}` : `${M.length} שיחות בלי סיכום היום`}</span><span class="chev">${icon('chev', 16)}</span></button>`;
  $('button', box).onclick = () => { const m = missList()[0]; if (m) callSheet({ ...m, ret: false }, { done: () => missLine(box) }); };
}

// ---------- בחירת איש קשר לחיוג (ליד שאין לאיש הקשר הראשי שלו טלפון, אבל יש לאחרים) ----------
export async function dialPick(o, oid) {
  const C = (await contactsOf(o, o.client_id)).filter(c => c.phone);
  if (!C.length) return toast('אין מספר טלפון לאנשי הקשר', 2400);
  const tel = p => digits(p), intl = p => '972' + digits(p).replace(/^0/, '');
  sheet(`<h3>למי להתקשר?</h3><div class="sx-subh">${esc(o.title || '')}</div><div class="list">${C.map(c => `<div class="lrow"><span class="grow"><b>${esc(c.name)}</b><small>${esc(c.role || '')}${c.role ? ' · ' : ''}<bdi dir="ltr">${esc(tel(c.phone))}</bdi></small></span>
    <a class="ct-ib" href="tel:${esc(tel(c.phone))}" data-oid="${esc(oid)}" data-cid="${c.id}" data-close aria-label="חיוג ל${esc(c.name)}">${icon('M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', 18)}</a>
    <a class="ct-ib wa" href="https://wa.me/${esc(intl(c.phone))}" target="_blank" rel="noopener" data-oid="${esc(oid)}" data-cid="${c.id}" data-close aria-label="וואטסאפ ל${esc(c.name)}">${icon('chat', 18)}</a></div>`).join('')}</div>`);
}
export const hasOtherPhones = async o => (await contactsOf(o, o.client_id)).some(c => c.phone);
