// כסף · תזרים (כ-cash, ממשק): #/cash (תזרים), #/cash/bank (בנק, cashbank.js), #/cash/books (לרו"ח, מכפתור בתחתית הבנק).
// פישוט 10/12 (אביחי: "לא הבנתי את הרצפה"): שתי לשוניות, הרצפה = "קו אדום" בשורה אחת, גרף עם קו אחד + הקו האדום,
// מתג "מה אם לקוחות יאחרו" במקום שלושה תרחישים. #/cash/floor מפנה לתזרים. הנתונים (מעטפות, כרית, טווח) נשארים במנוע.
// שותפים בלבד (isPartner; השער ב-app.js מחזיר לבית בשקט, והשרת חוסם כל קריאה ב-can_see_money()). מקור: db/376, 375, 380.
// אב-טיפוס ועיצוב: ~/edrone-wt/cash-design (CONCEPT.md, DATA_CONTRACT.md). החלטות אביחי 10/12: רצפה מדורגת (אדום = החלטה 14, "כסף שלנו", יעד כרית),
// במחשב בלי לוח 13 עמודות (רק השבוע הנבחר, כמו בטלפון), הזמן משמאל לימין, יתרה יומית בתצוגה שבועית (השפל = היום הנמוך), צנרת = מתג,
// קו "אם כולם היו משלמים בזמן", פס טווח מ-P90, דיוק התחזית.
// ליים אחד במסך: "לשמור" במה-אם, אחרת "לנסות" של מה לעשות עכשיו, אחרת העלאת קובץ ראשון. אדום רק מתחת לרצפה ולקו הרצפה.
import { sb, state, $, esc, icon, toast, haptic, sheet, noteErr, replaceHash, enqueue, isPartner, backBtn, skeleton, dm } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { ring } from '../lib/viz.js';
import * as C from '../lib/cash.js';
import { notesBtn, bindNotes } from '../lib/cashnotes.js';
import * as P from '../lib/cashplan.js';
import * as CAL from '../lib/cashcal.js';

const { money, ils, D } = C;
const TABS = [['', 'תזרים'], ['bank', 'בנק'], ['all', 'הכל']];
const S = { sc: 'expected', pipe: false, rr: true, ar: false, day: null, moves: {}, v: null, key: '', acc: null, A: null, over: {}, ch: null, mine: 0 };   // נשמר בין לשוניות (לא בכתובת)
const CK = k => `edrone-cash:${state.user?.id || ''}:${k}`;
const rd = k => { try { return JSON.parse(localStorage.getItem(CK(k)) || 'null'); } catch { return null; } };
const wr = (k, v) => { try { localStorage.setItem(CK(k), JSON.stringify(v)); } catch { /* מקום */ } };
const gone = e => e?.code === '42501';
const MOOD = { ok: 'תקין', warn: 'לשים עין', bad: 'לפעול' };
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// לפני → אחרי: הכי נמוך היום, והתוספת בירוק. פס קטן, בלי צירים
function beforeAfter(a, z) {
  const mx = Math.max(Math.abs(a), Math.abs(z), 1), wa = a <= 0 ? 3 : Math.max(6, a / mx * 100), wz = Math.max(wa + 3, Math.max(0, z) / mx * 100);
  return `<span class="cs-ba"><span class="cs-bat" aria-hidden="true"><i class="b${a < 0 ? ' neg' : ''}" style="width:${wa.toFixed(1)}%"></i><i class="g" style="inset-inline-start:${wa.toFixed(1)}%;width:${(wz - wa).toFixed(1)}%"></i></span>
    <small>הכי נמוך עולה מ-${money(a)} ל-<b class="${z < 0 ? 'bad' : ''}">${money(z)}</b></small></span>`;
}
// תחזית קודמת (רוח רפאים, וואו 3): שומרים בטלפון יתרה יומית של התצוגה הרגילה, פעם ביום, 10 ימים אחורה.
// מציגים את הצילום הישן ביותר בשבוע האחרון, מיושר לפי תאריך, ורק אם הוא שונה באמת (מעל 2% בנקודה כלשהי)
function keepSnap(B, today) {
  const SK = 'snap:' + (S.rr ? 1 : 0), o = rd(SK) || {}; if (o[today]) return;
  o[today] = { d0: B.days[0].d, liq: B.days.map(x => Math.round(x.liq)) };
  for (const k of Object.keys(o)) if (C.diffDays(today, k) > 10) delete o[k];
  wr(SK, o);
}
function snapshot(B, today) {
  const o = rd('snap:' + (S.rr ? 1 : 0)) || {}, k = Object.keys(o).filter(d => d < today && C.diffDays(today, d) <= 8).sort()[0]; if (!k) return null;
  const s = o[k], liq = B.days.map(x => { const i = C.diffDays(x.d, s.d0); return x.d >= k && i >= 0 && i < s.liq.length ? s.liq[i] : null; });
  const span = Math.max(1, ...B.days.map(x => Math.abs(x.liq)));
  return liq.some((y, i) => y != null && Math.abs(y - B.days[i].liq) > span * 0.02) ? { at: k, liq } : null;
}
// ספירה קצרה של המספר הגדול, רק כשהוא משתנה (לא בכל צביעה מחדש)
function countUp(box, n) {
  const e = box?.querySelector('bdi'); if (!e) return;
  if (S.shown === n || REDUCED()) { S.shown = n; return; }
  const from = S.shown == null ? n * 0.72 : S.shown, t0 = performance.now(), dur = 650; S.shown = n;
  const f = t => { if (!e.isConnected) return; const k = Math.min(1, (t - t0) / dur), q = 1 - Math.pow(1 - k, 3), x = from + (n - from) * q;
    e.textContent = `${x < 0 ? '−' : ''}₪${C.K(x)}`; if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
// מעבר בין מצבים: אותם 91 ימים, הקו והקו האדום "זורמים" למקום החדש (420ms). בלי תנועה: מצייר מיד
function morph(dc, g, prev) {
  const end = () => C.setPaths(dc, C.chartPaths(g, g.yl, g.yf));
  const same = prev && prev.yl.every((y, i) => Math.abs(y - g.yl[i]) < 0.5) && prev.yf.every((y, i) => Math.abs(y - g.yf[i]) < 0.5);
  const n0 = prev?.nt?.length === g.nt.length ? prev.nt : g.nt;
  if (!prev || same || REDUCED()) return end();
  dc.classList.add('morph'); const t0 = performance.now(), dur = 420, mix = (a, b, q) => a.map((y, i) => y + (b[i] - y) * q);
  C.setPaths(dc, C.chartPaths(g, prev.yl, prev.yf, n0));
  const f = t => { if (!dc.isConnected) return; const k = Math.min(1, (t - t0) / dur), q = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    C.setPaths(dc, C.chartPaths(g, mix(prev.yl, g.yl, q), mix(prev.yf, g.yf, q), mix(n0, g.nt, q)));
    if (k < 1) requestAnimationFrame(f); else dc.classList.remove('morph'); };
  requestAnimationFrame(f);
}
const missing = e => e?.code === 'PGRST202' || /Could not find the function/i.test(e?.message || '');

// ---------- מעטפת: כותרת, לשוניות, הערות ----------
export function shell(el, tab, ctx) {
  const on = tab === 'books' ? 'bank' : tab || '';   // לרו"ח = תחת בנק
  el.innerHTML = `<div class="cs" data-tab="${tab || 'cash'}"><header class="phead">${backBtn(tab === 'books' ? '#/cash/bank' : '#/')}<h1 class="grow">כסף</h1><span id="csage"></span>${notesBtn()}</header>
    <div class="tabs cs-tabs" role="tablist" aria-label="כסף">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${on === k}">${t}</button>`).join('')}</div>
    <div id="csb"></div></div>`;
  el.querySelectorAll('.cs-tabs [data-tab]').forEach(b => b.onclick = () => { haptic('tap'); replaceHash('#/cash' + (b.dataset.tab ? '/' + b.dataset.tab : '')); });
  bindNotes(el, ctx);
  return el.querySelector('#csb');
}
const oops = (t, retry = true) => `<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${t}</b>${retry ? `<button class="btn" data-retry>${icon('sync', 18)} לנסות שוב</button>` : ''}</div>`;
const staleNote = (at, retry = false) => `<p class="cs-stale">${navigator.onLine ? 'לא התעדכן' : 'אין חיבור'} · המספרים נכונים ל-<bdi dir="ltr" class="num">${new Date(at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}</bdi>${retry && navigator.onLine ? ` <button type="button" class="btn ghost sm" data-retry>${icon('sync', 16)} לנסות שוב</button>` : ''}</p>`;

export async function renderCash(el, sub = '', arg = '') {
  if (!isPartner()) { replaceHash('#/', true); return; }   // לא שותף: בית, בלי הודעה
  if (sub === 'bank') return (await import('./cashbank.js')).renderBank(el, arg);
  if (sub === 'floor') { replaceHash('#/cash', true); return; }   // הלשונית הוסרה; קישור ישן → תזרים
  if (sub === 'books') return renderBooks(el);
  if (sub === 'all') return (await import('./cashexplore.js')).renderExplore(el, arg);   // 389: כל הכסף, סינון, כרטסות, ייצוא
  if (sub === 'meet') return (await import('./cashmeet.js')).renderMeet(el, shell);   // 488
  if (sub === 'if') return (await import('./cashif.js')).renderIf(el, shell);   // 491: מסגרות ומה אם
  if (sub === 'full') return renderFlow(el);
  // 488: #/cash = שלוש שורות. הפירוט המלא (גרף, שורות, מה-אם) ב-#/cash/full. שרת לפני 488 / בלי קובץ בנק: המסך הקודם
  const b = shell(el, '', () => ({ screen: 'brief' })), box = document.createElement('div'); b.append(box);
  const ok = await (await import('./cashmeet.js')).brief(box); if (!el.isConnected || !b.isConnected) return;
  if (!ok) return renderFlow(el);
  box.insertAdjacentHTML('beforeend', `<a class="btn ghost block cb-full" href="#/cash/full">${icon('chev', 16)} הפירוט המלא</a>`);
}

// =====================================================================================================
// תזרים
// =====================================================================================================
async function renderFlow(el) {
  const b = shell(el, '', () => ({ screen: 'cash', scenario: S.sc, pipeline: S.pipe || undefined, run_rate: S.rr, at_risk: S.ar || undefined, line: S.line, tab: S.acc || undefined }));
  const key = `${S.sc}:${S.pipe ? 1 : 0}:${S.rr ? 1 : 0}:${S.ar ? 1 : 0}`;
  if (S.key !== key) { S.v = rd('v:' + key); S.key = key; }
  S.A ||= rd('acc'); S.ch ||= rd('ch'); P.setServer(rd('reco'));
  if (S.v) paint(el, b, S.v); else b.innerHTML = `<div class="cs-sk"><i class="skb"></i><i class="skb tall"></i><i class="skb"></i></div>`;
  // 387: ארבעה פרמטרים (קצב רגיל, "אם ישלם"). שרת לפני 387: החתימה הישנה, בלי השכבות
  const view1 = () => sb.rpc('cash_view', { p_scenario: S.sc, p_pipeline: S.pipe, p_at_risk: S.ar, p_run_rate: S.rr })
    .then(r => missing(r.error) ? sb.rpc('cash_view', { p_scenario: S.sc, p_pipeline: S.pipe }) : r).then(r => r, e => ({ error: e }));
  // ניסיון שני לבד רק כשהבקשה לא הגיעה לשרת (תקלת רשת). השרת עצר מרוב זמן (57014) = מיד "לא נטען" + "לנסות שוב": ניסיון שקט מכפיל עומס ומשאיר שלד 16 שניות
  const netErr = e => navigator.onLine && e && !e.code && /failed to fetch|load failed|networkerror/i.test(e.message || '');
  const view = () => view1().then(r => netErr(r.error) ? view1() : r);
  const [{ data, error }, ac] = await Promise.all([view(),
    sb.rpc('cash_accounts').then(r => r, e => ({ error: e })),   // לפני 381: בלי חשבונות, בשקט
    sb.rpc('cash_reco_states').then(r => { if (!r.error) { P.setServer(r.data); wr('reco', r.data); } }, () => {}),   // לפני 382: סימונים בטלפון בלבד
    sb.rpc('cash_changes').then(r => { if (!r.error && r.data) { S.ch = r.data; wr('ch', r.data); } }, () => {})]);   // לפני 383: בלי "מאתמול"
  if (!el.isConnected || S.key !== key) return;
  if (!ac.error && ac.data?.accounts) { S.A = ac.data; wr('acc', ac.data); }
  if (error || !C.okView(data) && data?.state !== 'no_bank') {
    if (gone(error)) { replaceHash('#/', true); return; }
    if (error) noteErr(error, 'cash');
    if (S.v) { paint(el, b, S.v, true); b.querySelector('.cs-stale [data-retry]')?.addEventListener('click', () => renderFlow(el)); return; }
    b.innerHTML = oops(missing(error) ? 'התזרים עוד לא פעיל בשרת' : navigator.onLine ? 'התזרים לא נטען' : 'אין קליטה כרגע', !missing(error));
    b.querySelector('[data-retry]')?.addEventListener('click', () => renderFlow(el));
    return;
  }
  const { days, ...keep } = data; wr('v:' + key, { ...keep, _at: Date.now() });   // בלי days: המסך מחשב יומי מהשורות (C.model)
  S.v = data; paint(el, b, data);
}
const acctOf = id => S.over[id] || S.A?.lines?.[id]?.account || null;
const accs = () => (S.A?.accounts || []).filter(a => !a.restricted && a.kind === 'current');
// "עודכן היום ב-07:00" / "עודכן עכשיו" (שינוי שלי ב-10 הדקות האחרונות). מקור: cash_changes.updated_at, אחרת זמן הטעינה
const fresh = v => { const t = Date.now() - S.mine < 6e5 ? Date.now() : Date.parse(S.ch?.updated_at || v.as_of); if (!t) return '';
  const f = x => new Date(x).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
  const tday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(t)), td = C.todayIL(), yd = C.addDays(td, -1);
  const txt = Date.now() - t < 120000 ? 'עכשיו' : tday === td ? `היום <bdi dir="ltr" class="num">${f(t)}</bdi>` : tday === yd ? `אתמול <bdi dir="ltr" class="num">${f(t)}</bdi>` : D(tday);
  return `<span class="cs-age">${txt}</span>`; };
// בנק ישן מ-3 ימי עסקים (א-ה): שורה שקטה עם העלאה בלחיצה
function bankOld(v, today) {
  if (!v.bank_as_of) return ''; let n = 0;
  for (let d = C.addDays(v.bank_as_of, 1); d < today; d = C.addDays(d, 1)) { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 5 && w !== 6) n++; }
  return n > 3 ? `<p class="cs-hl cs-old">הבנק מעודכן עד ${D(v.bank_as_of)}. <a href="#/cash/bank">להעלות קובץ חדש</a></p>` : '';
}
// "מאתמול": השינוי בנקודה הכי נמוכה + הסיבה הכי גדולה
function since() {
  const c = S.ch; if (!c?.since || !Number(c.delta) || !(c.reasons || []).length) return '';
  const r = c.reasons[0], L = esc(r.label || '');
  const why = r.kind === 'bank' ? (r.dir === 'in' ? `נכנס לבנק ${money(r.amount)}${L ? ' מ' + L : ''}` : `יצא מהבנק ${money(r.amount)}${L ? ' ל' + L : ''}`)
    : r.kind === 'invoice' ? `יצאה חשבונית ל${L} (${money(r.amount)})` : r.kind === 'manual' ? `נוסף ידנית: ${L}` : r.kind === 'new' ? `נוסף ${L}`
    : r.kind === 'moved' ? `${L} עבר ל-${D(r.date)}` : r.kind === 'amount' ? `הסכום של ${L} השתנה` : `${L} ירד מהתחזית`;
  return `<p class="cs-hl cs-since">מ${c.since === C.addDays(C.todayIL(), -1) ? 'אתמול' : '-' + dm(c.since)}: הכי נמוך ${Number(c.delta) > 0 ? 'עלה' : 'ירד'} ב-${money(Math.abs(Number(c.delta)))}. ${why}</p>`;
}

function paint(el, b, v, stale = false) {
  $('#csage', el).innerHTML = v.state === 'no_bank' || !C.okView(v) ? fresh(v) : '';   // בתזרים: "עודכן" בפס המספרים
  if (v.state === 'no_bank' || !C.okView(v)) {
    b.innerHTML = `<div class="card cs-empty"><div class="cs-empty-g" aria-hidden="true"></div><h2>עוד אין תזרים</h2><p class="muted">התזרים מתחיל מיתרה אמיתית בבנק. אחרי קובץ הבנק הראשון יופיעו כאן 13 שבועות קדימה.</p>
      <a class="btn primary" href="#/cash/bank">להעלות קובץ בנק</a></div>`;
    return;
  }
  const AC = accs(); if (S.acc && !AC.some(a => a.code === S.acc)) S.acc = null;
  const acct = S.acc ? AC.find(a => a.code === S.acc) : null;
  // קו אדום שהשותף גרר (כמו הסף ב-Float): יתרה בבנק, נשמר בטלפון. ברירת מחדל = הקו של המנוע (סוף המסגרת + כרית)
  const thr = acct ? null : rd('thr'), lim0 = Number(v.credit_limit) || 0;
  const toV = x => acct ? P.acctView(x, S.A, acct.code, acctOf) : thr != null ? { ...x, weeks: x.weeks.map(w => ({ ...w, floor: thr + lim0 })) } : x;
  const V = toV(v);   // חשבון: השורות שלו, "רצפה" = סוף המסגרת
  const moved = Object.keys(S.moves).length;
  const B = C.model(V, {}), m = moved ? C.model(V, S.moves) : B;   // יומי מהשורות, אותה נוסחה כמו השרת
  const low = m.low, bad = Number(low.above_floor) < 0, lineOf = id => m.lines.find(l => l.id === id) || v.lines.find(l => l.id === id);
  // כל שורה נפתחת: בנק / קצב רגיל = כרטיס קריאה, השאר = הכרטיס המלא (383)
  const openAny = id => { const L = lineOf(id); if (!L) return; S.line = id;
    if (L.confidence === 'actual' || String(id).startsWith('b:') || L.source?.type === 'run_rate') return openBank(L, m, bal, AC);
    openCard(el, id, L); };
  const today = v.today || C.todayIL();
  if (!S.day || !m.days.some(x => x.d === S.day)) S.day = today;
  // --- כל הכסף + השפל ---
  const all = AC.reduce((s, a) => s + Number(a.balance || 0), 0), dep = (S.A?.accounts || []).filter(a => a.restricted || a.kind === 'deposit');
  const now = v.now || {};
  const topN = acct ? Number(acct.balance) : AC.length ? all : Number(now.own_cash);
  const cz = (low.causes || []).slice(0, 3), czSum = (low.causes || []).reduce((s, c) => s + Number(c.amount || 0), 0);
  const hold = low.holding_line_id && lineOf(low.holding_line_id), late = m.lines.find(l => Number(l.scenario_shift_days) > 0);
  const why = cz.length ? `באותו שבוע יוצאים <b>${cz.map(c => esc(c.label)).join(', ')}</b> (${money(czSum)})${late ? `, ו<b>${esc(late.label)}</b> עוד לא שילם` : hold ? `. מחזיק אותך: <b>${esc(hold.label)}</b> ב-${D(hold.date)}` : ''}.` : '';
  // שורה 1: כל הכסף · שורה 2: הכי נמוך (יתרה בבנק) · שורה 3: הקו האדום והמרווח. "יתרה" = נזיל פחות המסגרת
  const lim = acct ? Number(acct.credit_limit) || 0 : Number(v.credit_limit) || 0, bal = liq => Number(liq) - lim;
  const t0d = m.days[Math.max(0, m.days.findIndex(x => x.d >= today))];
  const redBal = acct ? -lim : thr != null ? thr : Number(now.floor ?? low.floor) - lim, gapNow = acct ? Number(acct.liquid) : thr != null ? bal(t0d.liq) - thr : Number(now.available ?? (Number(now.liquid) - Number(now.floor)));
  const cross = m.weeks.find(x => Number(x.min_above_floor) < 0 && (x.min_day || x.end) >= today);
  const redTxt = r => r < 0 ? `${ils(-r)} מינוס` : r > 0 ? `${ils(r)} בבנק` : 'אפס בבנק';
  // מצב רוח לכל המסך (צבע עדין בכרטיס ובנהר): תקין / לשים עין / לפעול. אותן מילים כמו בכרטיס במסך ההנהלה
  const soonAny = AC.some(a => { const lm = Number(a.credit_limit) || 0, bl = Number(a.balance) || 0; return bl < -lm || !!P.firstCross(P.acctView(v, S.A, a.code, acctOf), S.moves); });
  const mood = bad ? 'bad' : Number(low.above_floor) < Math.max(25000, Math.abs(Number(low.floor) || 0) * 0.2) || (!acct && soonAny) ? 'warn' : 'ok';
  // רוח הרפאים של התחזית הקודמת (בטלפון הזה): רק בתצוגה הרגילה של כל החברה, בלי שינוי פתוח
  const plain = !acct && S.sc === 'expected' && !S.pipe && !S.ar && !moved, sn = plain ? snapshot(B, today) : null;
  // ימי אוויר: עד היום הראשון מתחת לקו האדום (בחשבון: עד סוף המסגרת). סוללה של 13 תאים = 13 שבועות
  const t0 = Math.max(0, m.days.findIndex(x => x.d >= today));
  const xi = m.days.findIndex((x, i) => i >= t0 && x.liq - (Number(m.weeks[x.wi]?.floor) || 0) < 0), xd = xi < 0 ? null : m.days[xi].d;
  const air = xd ? C.diffDays(xd, today) : null;
  const cells = m.weeks.map(w => `<i class="${!xd || C.addDays(w.start, 6) < xd ? 'on' : 'off'}"></i>`).join('');   // הזמן משמאל לימין, כמו בגרף
  const warnAcc = !acct && AC.map(a => { const lm = Number(a.credit_limit) || 0, bl = Number(a.balance) || 0; return { a, over: bl < -lm, xd: P.firstCross(P.acctView(v, S.A, a.code, acctOf), S.moves) }; }).find(x => x.over || x.xd);
  const why1 = bad ? `המרווח נגמר ב-${D(xd || low.date)}` : warnAcc ? `${esc(P.accName(warnAcc.a))} ${warnAcc.over ? 'חרג מהמסגרת' : `יעבור את המסגרת ב-${D(warnAcc.xd)}`}`
    : mood === 'warn' ? `המרווח קטן ב-${D(low.date)}` : acct ? 'לא עובר את המסגרת ב-13 השבועות' : 'יש אוויר לכל 13 השבועות';
  const fr = fresh(v);
  const hero = `<div class="cs-hero3"><div class="cs-lbl">${acct ? esc(P.accName(acct)) + ' היום' : 'כל הכסף היום'}${!acct && dep.length ? ` <span class="muted">(בלי ${dep.map(a => money(a.balance)).join(' ו')} בפיקדון)</span>` : ''}</div>
    <div class="cs-top">${money(topN)}</div>
    <div class="cs-sub"><span class="cs-subl">הכי נמוך</span> <b class="${bad ? 'bad' : ''}">${money(bal(low.liquid))}</b> <span class="cs-subd">${C.dow(low.date)} ${D(low.date)}</span></div>
    <div class="cs-moodrow"><p class="cs-mood" role="status"><span class="cs-mtag"><i aria-hidden="true"></i>${MOOD[mood]}</span><span class="cs-mwhy">${why1}</span></p>
      <div class="cs-bat2" role="img" aria-label="${xd ? `${air} ימי אוויר עד הקו האדום` : '13 שבועות של אוויר'}"><span class="cs-cells" aria-hidden="true">${cells}</span>
        <span class="cs-air">${xd ? `<b class="num">${air}</b> ימי אוויר` : '<b class="num">13</b> שבועות'}</span></div></div>
    <p class="cs-meta">${fr ? `עודכן ${fr}` : ''}${v.bank_as_of ? ` · בנק עד ${D(v.bank_as_of)}` : ''}${!acct ? ` · עד הקו האדום ${money(gapNow)}` : ''}</p>
    ${!acct ? bankOld(v, today) : ''}</div>`;   // "מאתמול" עבר לכפתור התחזית הקודמת (סבב UX 3: הכי נמוך הופיע 4 פעמים)
  const whyP = why && !acct ? `<p class="cs-why cs-whyb">${why}</p>` : '';
  // --- חשבונות: שני "מכלים" קטנים. המילוי = כמה מקום נשאר עד סוף המסגרת. לחיצה מסננת, לחיצה נוספת חוזרת להכל ---
  const chips = AC.length > 1 ? `<div class="cs-tanks" role="group" aria-label="חשבון">${AC.map(a => {
      const av = P.acctView(v, S.A, a.code, acctOf), xd = P.firstCross(av, S.moves), lim = Number(a.credit_limit) || 0, bal = Number(a.balance) || 0;
      const over = bal < -lim, soon = !over && !!xd, room = lim + bal, fill = lim ? Math.max(0, Math.min(1, room / lim)) : 1, on = S.acc === a.code;
      const sub = over ? 'חרגת מהמסגרת' : soon ? `${lim ? 'יעבור את המסגרת' : 'ייכנס למינוס'} ב-${D(xd)}` : lim ? (bal < 0 ? `נשאר ${money(room)} במסגרת` : 'המסגרת פנויה') : bal >= 0 ? 'בפלוס' : 'במינוס';
      return `<button type="button" class="cs-tank2${over || soon ? ' bad' : fill < 0.35 ? ' low' : ''}" data-acc="${esc(a.code)}" aria-pressed="${on}">
        <span class="cs-tk" aria-hidden="true"><i style="--f:${fill.toFixed(3)}"></i></span>
        <span class="grow"><b>${esc(P.accName(a))}</b><span class="num cs-tkv">${money(bal)}</span><small class="${over || soon ? 'cs-accw' : ''}">${sub}</small></span>
        ${on ? `<span class="cs-tkx" aria-hidden="true">${icon('x', 14)}</span>` : ''}</button>`; }).join('')}</div>` : '';
  // --- שני מתגים: מה אם לקוחות יאחרו (= התרחיש הזהיר) · עם הצעות פתוחות ---
  // קצב רגיל (387): בבסיס לפי P50; עם "אם לקוחות יאחרו" לפי P90. הטקסט מהשרת: "בלי עבודות חדשות" / "עם קצב רגיל של X ₪ בחודש"
  const chipSw = (id, on, t, title = '') => `<label class="cs-chipsw"${title ? ` title="${esc(title)}"` : ''}><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${t}</span></label>`;
  const seg = `<div class="cs-chips" role="group" aria-label="מה להראות">${acct ? `<button type="button" class="cs-fchip" data-acc="${esc(acct.code)}">מציג: ${esc(P.accName(acct))} ${icon('x', 13)}</button>` : ''}
    ${chipSw('cslate', S.sc === 'pessimistic', 'לקוחות מאחרים')}${v.run_rate ? chipSw('csrr', S.rr, 'קצב רגיל', v.run_rate.text || '') : ''}${chipSw('cspipe', S.pipe, '+ הצעות')}</div>`;
  // --- איזון: עד 3 המלצות ---
  const recs = P.plan(v, S.A, acctOf, S.moves);
  const recT = r => r.kind === 'transfer' ? `להעביר ${C.ils(r.amount)} מ${esc(r.from)} ל${esc(r.to)} עד ${D(r.by)}${r.before.length ? `, לפני ${r.before.map(esc).join(' ו')}` : ''}`
    : r.kind === 'bill' ? `להוציא עכשיו חשבוניות על מה שבוצע (${money(r.amount)})`
    : r.kind === 'late' ? `לטלפן ל${esc(r.label)}: מאחר <bdi dir="ltr" class="num">${r.days}</bdi> ימים מעבר לרגיל`
    : r.kind === 'move' ? `לדחות את ${esc(r.label)} ל-${D(r.to)}, עד ${D(r.by)}`
    : `לקבל מהבנק עכשיו את הכסף של החשבונית של ${esc(r.label)} (${money(r.amount)})`;
  const recS = r => [r.kind === 'transfer' ? `${esc(r.to)} לא עובר את המסגרת${r.partial ? ' (חלקי)' : ''}` : r.kind === 'late' ? `שומר ${money(r.gain)} במרווח` : `המרווח גדל ב-${money(r.gain)}`,
    r.kind === 'transfer' || r.kind === 'move' ? '' : `עד ${D(r.by)}`, r.cost ? `עלות כ-${C.ils(r.cost)}` : 'בלי עלות'].filter(Boolean).join(' · ');
  const lowBal = bal(low.liquid), lead = k => k === 0 && !moved ? 'primary' : 'ghost';
  const ba = r => r.gain > 0 && (r.kind === 'bill' || r.kind === 'move' || r.kind === 'discount') ? beforeAfter(lowBal, lowBal + Number(r.gain)) : `<small>${recS(r)}</small>`;
  const recH = recs.length ? `<h2 class="sh cs-h">מה לעשות</h2><div class="card cs-levs cs-recs">${recs.map((r, k) => `<div class="cs-rec" data-rk="${esc(r.key)}">
      <span class="cs-ok" aria-hidden="true">${icon('check', 18)}</span>
      <div class="grow"><b>${recT(r)}</b>${ba(r)}</div>
      <div class="cs-rec-a">${r.kind === 'move' ? `<button type="button" class="btn sm ${lead(k)}" data-try="${esc(r.line)}" data-to="${esc(r.to)}">לנסות</button>`
        : `<button type="button" class="btn sm ${lead(k)}" data-done="done">בוצע</button>`}<button type="button" class="btn sm ghost" data-done="na">לא רלוונטי</button></div></div>`).join('')}</div>` : '';
  // --- זום על ציר הזמן ---
  const t0i = Math.max(0, m.days.findIndex(x => x.d >= today)), N0 = m.days.length - 1, yEnd = m.days.findIndex(x => x.d === today.slice(0, 4) + '-12-31');
  const ZR = { d: [Math.max(0, t0i - 1), Math.min(N0, t0i + 4)], w: [t0i, Math.min(N0, t0i + 6)], m: [t0i, Math.min(N0, t0i + 30)], q: [0, N0], y: [t0i, yEnd > t0i + 3 ? yEnd : N0] };
  const zm = ZR[S.zm] ? S.zm : 'q', range = ZR[zm];
  const zoom = `<div class="cs-zoom" role="tablist" aria-label="טווח">${[['d', 'היום'], ['w', 'השבוע'], ['m', 'החודש'], ['q', '13 שבועות'], ['y', 'עד סוף השנה']].map(([k, t]) => `<button type="button" role="tab" data-zm="${k}" aria-selected="${zm === k}">${t}</button>`).join('')}</div>`;
  // --- האירועים שמזיזים את הקו הכי הרבה (תגיות על הגרף) + "הסיפור ב-3 שורות" ---
  const short = l => { const t = String(l.label || '').replace(/\s*[·(].*$/, '').trim(), w = t.split(/\s+/); return w.slice(0, t.length > 14 ? 2 : 3).join(' ').slice(0, 16); };
  const evOf = l => ({ id: l.id, i: m.days.findIndex(x => x.d === l.date), text: short(l), amt: l.dir === 'in' ? Number(l.amount) : -Number(l.amount), k: C.kindOf(l), mv: C.movable(l) });
  const inRange = l => l.date >= m.days[range[0]].d && l.date <= m.days[range[1]].d;
  const cz0 = (low.causes || [])[0], upL = m.lines.filter(l => l.dir === 'in' && l.date >= today && l.confidence !== 'actual').sort((p, q) => q.amount - p.amount)[0], r0 = recs[0];
  const r0line = r0 && (r0.kind === 'move' ? r0.line : r0.kind === 'late' ? r0.key.slice(5) : null);
  const must = [cz0?.line_id, upL?.id, r0line].filter(Boolean);
  const evN = 6;
  const evL = [...new Set([...must, ...m.lines.filter(inRange).sort((p, q) => q.amount - p.amount).map(l => l.id)])].map(id => m.lines.find(l => l.id === id)).filter(l => l && inRange(l)).slice(0, evN * 3);
  const seenT = new Set(), events = evL.map(evOf).filter(e => e.i >= 0 && !seenT.has(e.text) && seenT.add(e.text)).slice(0, evN).sort((p, q) => p.i - q.i);   // ממוספרים לפי הזמן, משמאל לימין   // שכר חודשי = תגית אחת
  const czS = (low.causes || []).slice(0, 2), czT = (low.causes || []).reduce((t, c) => t + Number(c.amount || 0), 0);
  const story = [
    czS.length ? ['dn', cz0.line_id, `<b>יורד:</b> עד ${D(low.date)} יוצאים ${czS.map(c => esc(c.label)).join(' ו')}${(low.causes || []).length > 2 ? ' ועוד' : ''}, יחד ${money(Math.abs(czT))}`] : null,
    upL ? ['up', upL.id, `<b>מרים:</b> ${esc(upL.label)} ${money(upL.amount, true)} ב-${D(upL.date)}${upL.date > low.date ? ', אחרי הנקודה הכי נמוכה' : ''}`] : null,
    ['do', r0line || '', r0 ? `<b>לעשות:</b> ${recT(r0)}` : `<b>לעשות:</b> כלום כרגע. הקו מעל הקו האדום`]].filter(Boolean);
  const storyH = acct ? '' : `<ol class="cs-story">${story.map(([k, id, t]) => `<li><button type="button" class="cs-st ${k}" data-hl="${esc(id)}">${icon(k === 'dn' ? 'M12 5v14 M6 13l6 6 6-6' : k === 'up' ? 'M12 19V5 M6 11l6-6 6 6' : 'check', 16)}<span>${t}</span></button></li>`).join('')}</ol>`;
  const canDrag = m.lines.some(l => l.date >= today && C.movable(l)), hint = canDrag && !rd('dragged');
  const leg = [moved ? '<span><i class="gh"></i>לפני השינוי</span>' : '', sn ? `<button type="button" class="cs-legb" data-snap aria-expanded="${!!S.snapOpen}"><i class="sn"></i>התחזית מ-${D(sn.at)}</button>` : ''].filter(Boolean).join('');
  const evList = innerWidth < 1024 && events.length ? `<ol class="cs-evl">${events.map((e, n) => `<li><button type="button" class="cs-evi" data-open="${esc(e.id)}"><i class="num">${n + 1}</i><span>${esc(e.text)}</span><b class="num${e.amt > 0 ? ' in' : ''}">${e.amt < 0 ? '−' : '+'}₪${C.K(e.amt)}</b><small>${D(m.days[e.i].d)}</small></button></li>`).join('')}</ol>` : '';
  const thrChip = thr != null ? `<button type="button" class="cs-fchip" data-thr0>הקו האדום שלי: ${money(thr)} ${icon('x', 13)}</button>` : '';
  const chart = `<div class="cs-chart3"><div class="cs-strip">${zoom}${seg}${thrChip}</div><div class="cs-hz" id="cshz"></div>${evList}<span class="sr" aria-live="polite" id="cslive"></span>
    ${leg ? `<div class="cs-leg" id="csleg">${leg}</div>` : ''}${sn && S.snapOpen ? `<div class="cs-snapw">${since() || '<p class="cs-hl cs-since">אין שינוי גדול מאז</p>'}</div>` : ''}
    ${hint ? `<p class="cs-hint">${icon('M8 13V5.5a1.5 1.5 0 0 1 3 0V12 M11 11.5v-2a1.5 1.5 0 0 1 3 0V12 M14 10.5a1.5 1.5 0 0 1 3 0V12 M17 11.5a1.5 1.5 0 0 1 3 0V16a5 5 0 0 1-5 5h-2a5 5 0 0 1-4.2-2.3L5.5 15a1.5 1.5 0 0 1 2.5-1.6L8 13', 15)}${matchMedia('(pointer:fine)').matches ? 'לוחצים על תשלום לפרטים, גוררים אותו ליום אחר, וגם את הקו האדום' : 'נגיעה בתשלום לפרטים. החזקה וגרירה מזיזה אותו, וגם את הקו האדום'}</p>` : ''}</div>`;
  // --- מה עלול להחמיר (כל החברה) ---
  const inRecs = new Set(recs.filter(r => r.kind === 'late').map(r => r.key.slice(5)));   // לא כופלים את מה שכבר בהמלצות
  const risks = acct ? [] : (v.levers || []).filter(x => x.kind === 'risk' && !x.at_risk && !inRecs.has(x.line_id)).map(x => ({ ...x, line: lineOf(x.line_id) })).filter(x => x.line);
  // תקבול בסיכון (387): בחוץ מהבסיס; מנוף "אם X ישלם" כאן, לא מתג. לחיצה מכניסה / מוציאה אותו (p_at_risk)
  const ars = acct ? [] : (v.levers || []).filter(x => x.at_risk);
  const arT = x => { const d = Number(x.delta_low) || 0, dep = Number(v.at_risk?.total_dependent_out) || 0;
    return `${money(Number(v.at_risk?.total_in) || Math.abs(Number(x.amount)))}${dep ? ` (ותשלום של ${money(dep)} שתלוי בו)` : ''} · המרווח ${d >= 0 ? 'גדל' : 'קטן'} ב-<span class="cs-d${d < 0 ? ' bad' : ' ok'}">${money(Math.abs(d))}</span>`; };
  const risk = risks.length || ars.length ? `<h2 class="sh cs-h">מה עלול להשתנות</h2><div class="card cs-levs">${ars.map(x => `<button type="button" class="cs-lev" data-ar aria-pressed="${S.ar}"><div class="grow"><b>${esc(x.label)}</b>
      <small>${arT(x)}</small></div><span class="btn sm ghost">${S.ar ? 'להוציא' : 'לנסות'}</span></button>`).join('')}${risks.map(x => `<button type="button" class="cs-lev" data-card="${esc(x.line.id)}"><div class="grow"><b>${esc(x.line.label)} משלם ב-${D(x.line.date)}</b>
      <small>${money(x.amount)} · אם יאחר בחודש, המרווח קטן ב-<span class="cs-d${Number(x.delta_low) < 0 ? ' bad' : ''}">${money(Math.abs(Number(x.delta_low)))}</span></small></div></button>`).join('')}</div>` : '';
  // חוב פתוח בלי תאריך (385): לא בגרף. "תן לזה תאריך" מכניס לתחזית (cash_debt_date). "לידיעה" = בלי מועד החזר
  const od = acct ? null : v.open_debts, odI = od?.items || [];
  const debts = odI.length ? `<h2 class="sh cs-h">חוב פתוח בלי תאריך</h2><div class="card cs-levs cs-debts">${odI.map(x => `<div class="cs-lev"><div class="grow"><b>${esc(x.label)}</b>
      <small>${money(x.amount)}${x.kind === 'info' ? ' · לידיעה, בלי מועד החזר' : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></div>
      ${x.kind === 'debt' ? `<button type="button" class="btn sm ghost" data-debt="${esc(x.line_id)}" data-dl="${esc(x.label)}">תן לזה תאריך</button>` : ''}</div>`).join('')}
      ${Number(od.total) ? `<p class="muted small cs-dsum">סה״כ חוב בלי תאריך: ${money(od.total)}. לא נכלל בגרף עד שיש לו תאריך.</p>` : ''}</div>` : '';
  // --- מה אם ("לנסות" מההמלצות) ---
  const one = moved === 1 ? Object.entries(S.moves)[0] : null, oneL = one && m.lines.find(l => l.id === one[0]);
  const b0 = bal(B.low.liquid), b1 = bal(low.liquid);
  const wi = moved ? `<div class="cs-wi" role="status"><div class="grow">${oneL ? `<b>להזיז את ${esc(oneL.label)} ל-${D(one[1])}?</b>` : `מה אם · <bdi dir="ltr" class="num">${moved}</bdi> שינויים`}<br><span class="muted">הכי נמוך: ${money(b0)} ←</span> <b class="${bad ? 'bad' : b1 > b0 ? 'up' : ''}">${money(b1)}</b></div>
    <button type="button" class="btn sm ghost" data-undo>לבטל</button><button type="button" class="btn sm primary" data-save>לשמור</button></div>` : '';
  // --- מה קורה ביום שנבחר (במקום השבוע) ---
  const di = Math.max(0, m.days.findIndex(x => x.d === S.day)), dd = m.days[di], dl = m.lines.filter(l => l.date === dd.d).sort((a, c) => c.amount - a.amount);
  const day = `<div class="card cs-dp" id="csdp">
    <div class="cs-wk-h"><button type="button" class="cs-wk-nav" data-dd="1" aria-label="יום הבא" ${di >= m.days.length - 1 ? 'disabled' : ''}>${icon('chev', 18)}</button>
      <div class="grow"><b>${C.dow(dd.d)} ${D(dd.d)}${dd.d === today ? ' · היום' : ''}</b><small><span class="nw">בסוף היום ${money(bal(dd.liq))}</span>${dd.in ? ` · <span class="nw">נכנס ${money(dd.in)}</span>` : ''}${dd.out ? ` · <span class="nw">יוצא ${money(dd.out)}</span>` : ''}</small></div>
      ${dd.d !== today ? '<button type="button" class="btn sm ghost" data-dtoday>השבוע</button>' : ''}
      <button type="button" class="cs-wk-nav next" data-dd="-1" aria-label="יום קודם" ${di === 0 ? 'disabled' : ''}>${icon('chev', 18)}</button></div>
    ${stepNote(v, dd.d, acct)}<div class="cs-lns">${dl.map(l => lineRow(l, acct, AC, today)).join('') || '<p class="muted cs-none">אין תנועות ביום הזה</p>'}</div>
    <div class="cs-add"><button type="button" class="btn sm ghost" data-add="out">+ תשלום</button><button type="button" class="btn sm ghost" data-add="in">+ תקבול</button></div></div>`;
  // --- לוח שנה (17/12): התצוגה הראשית. הגרף נשאר בכפתור "גרף" ---
  const view = S.view || (S.view = rd('view') || 'cal');
  const viewSeg = `<div class="seg cc-view" role="group" aria-label="תצוגה"><button type="button" data-view="cal" aria-pressed="${view === 'cal'}">לוח</button><button type="button" data-view="chart" aria-pressed="${view === 'chart'}">גרף</button></div>`;
  let stage;
  if (view === 'cal') {
    const w = CAL.words(acct ? 'acct' : thr != null ? 'mine' : 'red'), cd = CAL.calDays(m, { today, lim });
    // מה אם: אותם מתגים של המסך (תרחיש, קצב רגיל, הצעות, "אם X ישלם"). ההשוואה מול התצוגה הרגילה מהעותק השמור, באותו חישוב
    const baseKey = 'expected:0:1:0', bv = S.key !== baseKey ? rd('v:' + baseKey) : null;
    const bm = bv && C.okView(bv) ? C.model(toV(bv), {}) : null, b0w = bm ? bal(bm.low.liquid) : null;
    const arChip = ars.map(x => `<button type="button" class="cs-fchip cc-ar" data-ar aria-pressed="${S.ar}">${esc(x.label)}</button>`).join('');
    const cmp = moved ? `<span class="muted">הכי נמוך: ${money(b0)} ←</span> <b class="${bad ? 'bad' : b1 > b0 ? 'up' : ''}">${money(b1)}</b>`
      : b0w != null ? `<span class="muted">בלי השינויים הכי נמוך ${money(b0w)}. עכשיו</span> <b class="${bad ? 'bad' : bal(low.liquid) > b0w ? 'up' : ''}">${money(bal(low.liquid))}</b>` : '';
    stage = `<div class="cc-top"><p class="cc-sum" role="status">${CAL.sentence(cd, m, { today, w })}</p>${viewSeg}</div>
      <p class="cs-meta">${fr ? `עודכן ${fr}` : ''}${v.bank_as_of ? ` · בנק עד ${D(v.bank_as_of)}` : ''}</p>${!acct ? bankOld(v, today) : ''}
      ${CAL.legend(cd, w, acct ? null : redBal)}${CAL.months(cd, m, { today, w, sel: S.day })}
      <div class="cc-wif"><h3 class="sh">מה אם</h3>${seg.replace('</div>', `${arChip}${thrChip}</div>`)}${cmp ? `<p class="cc-cmp" role="status">${cmp}</p>` : ''}</div>`;
  } else stage = `<div class="cc-top cc-top-c">${viewSeg}</div>${hero}${chart}${storyH}`;
  b.innerHTML = `${stale ? staleNote(v._at || v.as_of, true) : ''}${wi}<div class="cs-grid cs-g3 mood-${mood}${view === 'cal' ? ' cc-on' : ''}"><section class="cs-stage" aria-label="תזרים">${stage}</section><div class="cs-a">${chips}${recH}${whyP}</div><div class="cs-c">${day}</div><div class="cs-l">${risk}${debts}</div></div>`;
  const hz = $('#cshz', b);
  const draw = () => { if (!hz?.isConnected) return;
    const W = Math.max(260, hz.clientWidth), H = innerWidth >= 1024 ? 360 : 300;
    const g = C.dayChart(m, { W, h: H, lim, ghost: moved ? B.days.map(x => x.liq) : null, snap: sn?.liq, today, range, events,
      redLbl: acct ? 'סוף המסגרת' : `${thr != null ? 'הקו שלי' : 'קו אדום'} ${Math.abs(redBal) >= 1000 ? `${redBal < 0 ? '−' : ''}₪${C.K(redBal)}` : '0'}`, marks: innerWidth < 1024, thr: !acct });
    hz.innerHTML = g.html; const dc = hz.firstElementChild;
    const rk = range.join(':'), prev = S.geo && S.geo.W === W && S.geo.h === H && S.geo.rk === rk && S.geo.yl.length === g.N ? S.geo : null;
    S.geo = { W, h: H, rk, yl: g.yl, yf: g.yf, nt: g.nt };
    C.placeTags(dc, g);
    if (hint) dc.querySelector('.cs-ev.mv.on')?.classList.add('wig');
    morph(dc, g, prev);
    scrub(dc, g, m, bal, di, i => { S.day = m.days[i].d; again(true); }, {
      V, moves: S.moves, linesOn: d => m.lines.filter(l => l.date === d), lim,
      open: openAny,
      openDay: j => { const ls = m.lines.filter(l => l.date === m.days[j].d);
        if (ls.length === 1) return openAny(ls[0].id);
        S.day = m.days[j].d; again(true); document.getElementById('csdp')?.scrollIntoView({ block: 'nearest', behavior: REDUCED() ? 'auto' : 'smooth' }); },
      drop: (id, d) => {
        const orig = V.lines.find(l => l.id === id)?.date;
        if (d === orig) delete S.moves[id]; else S.moves[id] = d;
        S.day = d; wr('dragged', 1);
        const m2 = C.model(V, S.moves), dl = bal(m2.low.liquid) - bal(m.low.liquid);
        if (Math.abs(dl) >= 500) toast(`הכי נמוך ${dl > 0 ? 'עלה' : 'ירד'} ב-\u2066₪${C.K(dl)}\u2069`, 2200, dl > 0 ? 'success' : 'warn');
        again(true);
      } });
    if (!acct && !rd('thrSeen')) dc.querySelector('.cs-thr')?.classList.add('wig');
    if (!acct) thrDrag(dc, g, lim, val => { wr('thr', val); wr('thrSeen', 1); haptic('success'); toast(`הקו האדום עכשיו \u2066${val < 0 ? '−' : ''}₪${C.K(val)}\u2069. הכל מחושב מולו`, 2400); again(true); }); };
  draw();
  countUp($('.cs-top', b), topN);
  if (!paint.rz) { paint.rz = true; let t, w0 = innerWidth; addEventListener('resize', () => { if (innerWidth === w0) return; w0 = innerWidth; clearTimeout(t); t = setTimeout(() => { const root = document.querySelector('.cs[data-tab="cash"]'); if (root && S.v) paint(root.parentElement, root.querySelector('#csb'), S.v); }, 150); }); }
  const again = (keepScroll) => { const y = keepScroll ? document.querySelector('.app')?.scrollTop : null; paint(el, b, v, stale); if (y != null) document.querySelector('.app').scrollTop = y; };
  b.querySelectorAll('[data-open]').forEach(x => x.onclick = () => { haptic('tap'); openAny(x.dataset.open); });
  b.querySelector('[data-thr0]')?.addEventListener('click', () => { wr('thr', null); haptic('tap'); toast('הקו האדום חזר לסוף המסגרת', 2000); again(true); });
  b.querySelectorAll('[data-zm]').forEach(x => x.onclick = () => { S.zm = x.dataset.zm; haptic('tap'); again(true); });
  b.querySelectorAll('[data-hl]').forEach(x => x.onclick = () => { const id = x.dataset.hl; haptic('tap');
    if (!id) return b.querySelector('.cs-recs')?.scrollIntoView({ block: 'center', behavior: REDUCED() ? 'auto' : 'smooth' });
    const go = () => { const t = b.querySelector(`.cs-ev[data-line="${CSS.escape(id)}"]`); b.querySelectorAll('.cs-ev.hl').forEach(e => e.classList.remove('hl'));
      if (t && !t.hidden) { t.classList.add('hl'); setTimeout(() => t.classList.remove('hl'), 2400); b.querySelector('.cs-hz')?.scrollIntoView({ block: 'nearest', behavior: REDUCED() ? 'auto' : 'smooth' }); }
      else openAny(id); };
    if (!b.querySelector(`.cs-ev[data-line="${CSS.escape(id)}"]`) && S.zm && S.zm !== 'q') { S.zm = 'q'; again(true); requestAnimationFrame(() => { const nb = document.getElementById('csb'); nb?.querySelector(`[data-hl="${CSS.escape(id)}"]`)?.click(); }); return; }
    go(); });
  b.querySelector('[data-snap]')?.addEventListener('click', () => { S.snapOpen = !S.snapOpen; haptic('tap'); again(true); });
  if (plain) keepSnap(B, today);
  b.querySelectorAll('[data-acc]').forEach(x => x.onclick = () => { const c = x.dataset.acc || null; S.acc = S.acc === c ? null : c; haptic('tap'); again(); });
  $('#cslate', b).onchange = e => { S.sc = e.target.checked ? 'pessimistic' : 'expected'; S.moves = {}; haptic('tap'); renderFlow(el); };
  $('#cspipe', b).onchange = e => { S.pipe = e.target.checked; S.moves = {}; renderFlow(el); };
  $('#csrr', b)?.addEventListener('change', e => { S.rr = e.target.checked; S.moves = {}; haptic('tap'); renderFlow(el); });
  b.querySelectorAll('[data-ar]').forEach(x => x.onclick = () => { S.ar = !S.ar; S.moves = {}; haptic('tap'); renderFlow(el); });
  b.querySelectorAll('[data-view]').forEach(x => x.onclick = () => { S.view = x.dataset.view; wr('view', S.view); haptic('tap'); again(true); });
  b.querySelectorAll('[data-cd]').forEach(x => x.onclick = () => { haptic('tap'); S.day = x.dataset.cd; again(true); calDay(m, v, S.day, { today, lim, acct, w: CAL.words(acct ? 'acct' : thr != null ? 'mine' : 'red'), open: openAny }); });
  b.querySelectorAll('[data-debt]').forEach(x => x.onclick = () => debtDate(el, x.dataset.debt, x.dataset.dl, today));
  b.querySelectorAll('[data-dd]').forEach(x => x.onclick = () => { S.day = m.days[Math.max(0, Math.min(m.days.length - 1, di + +x.dataset.dd))].d; again(true); });
  b.querySelector('[data-dtoday]')?.addEventListener('click', () => { S.day = today; again(true); });
  b.querySelectorAll('[data-try]').forEach(x => x.onclick = () => { S.moves[x.dataset.try] = x.dataset.to; S.day = x.dataset.to; haptic('tap'); again(); });
  // בוצע / לא רלוונטי: משותף לשותפים (cash_reco_set, 382). בלי קליטה: לתור. לפני 382: נשאר בטלפון
  b.querySelectorAll('[data-done]').forEach(x => x.onclick = async () => {
    const key = x.closest('[data-rk]').dataset.rk, st = x.dataset.done, args = { p_key: key, p_state: st };
    P.dismiss(key, st); const row = x.closest('.cs-rec');
    if (st === 'done' && !REDUCED()) { row.classList.add('done'); haptic('success'); toast('סומן כבוצע', 1600, 'tap'); setTimeout(() => el.isConnected && again(true), 760); }
    else { haptic('tap'); toast(st === 'done' ? 'סומן כבוצע' : 'הוסר מהרשימה', 1600); again(true); }
    if (!navigator.onLine) return enqueue({ kind: 'rpc', fn: 'cash_reco_set', qk: 'cash_reco:' + key, args });
    const { error } = await sb.rpc('cash_reco_set', args);
    if (error && !missing(error)) toast(errText(error, 'הסימון לא נשמר לשותפים'), 3000, 'error');
  });
  b.querySelector('[data-undo]')?.addEventListener('click', () => { S.moves = {}; again(); });
  b.querySelector('[data-save]')?.addEventListener('click', e => save(el, v, e.currentTarget));
  b.querySelectorAll('[data-card]').forEach(x => x.onclick = () => openAny(x.dataset.card));
  b.querySelectorAll('[data-add]').forEach(x => x.onclick = () => openCard(el, null, null, { dir: x.dataset.add, date: dd.d < today ? today : dd.d }));
}

// שורה ברשימה: שם, סימן מקור קטן (בנק / מורנינג / אפליקציה / ידני / שונה), "באיחור", חשבון, סכום
const ORIGIN = { bank_line: 'בנק', morning_doc: 'מורנינג', to_bill: 'אפליקציה', manual: 'ידני', run_rate: 'קצב רגיל' };
function lineRow(l, acct, AC, today) {
  const t = l.source?.type, late = l.overdue || (l.dir === 'in' && t === 'morning_doc' && l.due_date && l.due_date < today);
  const a = !acct && AC.length > 1 ? AC.find(x => x.code === acctOf(l.id)) : null;
  const tags = [l.expected_basis === 'user_override' ? 'שונה ידנית' : ORIGIN[t], l.depends_on && 'תלוי בתקבול', a && P.accName(a)].filter(Boolean);
  const est = l.tag === 'cpa' ? '<span class="cs-est">לפי דוחות רו"ח</span>' : l.estimate || t === 'run_rate' ? '<span class="cs-est">הערכה</span>' : '',   // 391: tag
    ar = l.at_risk ? '<span class="cs-late">בסיכון</span>' : '';
  return `<button type="button" class="cs-ln${l.moved ? ' moved' : ''}" data-card="${esc(l.id)}"${t === 'run_rate' ? ' data-ro' : ''}>
    <span class="grow"><b>${esc(l.label)}</b><small>${ar}${late ? '<span class="cs-late">באיחור</span>' : ''}${est}${tags.map(x => `<span class="cs-at">${esc(x)}</span>`).join('')}</small></span>
    <span class="cs-amt">${ils(l.dir === 'in' ? l.amount : -l.amount, true)}</span></button>`;
}

// שינוי מסגרת ביום (384): ירידה / חידוש מונח באותו סכום
function stepNote(v, d, acct) {
  const st = (v.credit_steps || []).filter(x => x.date === d && (!acct || !x.account || x.account === acct.code)); if (!st.length) return '';
  return st.map(x => x.assumed_renewal ? `<p class="cs-step">מניחים שמסגרת האשראי מתחדשת היום באותו סכום, ${money(x.renewed_amount ?? x.limit)}. כדאי לוודא מול הבנק</p>`
    : `<p class="cs-step">מסגרת האשראי ${Number(x.delta) < 0 ? 'יורדת' : 'עולה'} היום ב-${money(Math.abs(Number(x.delta)))}${x.limit != null ? ` ומגיעה ל-${money(x.limit)}` : ''}</p>`).join('');
}
// "תן לזה תאריך": חוב בלי תאריך נכנס לתחזית ביום שנבחר
function debtDate(el, id, label, today) {
  drawer(`<div class="cs-card"><div class="cs-np-h"><div class="grow"><h2>${esc(label)}</h2><small class="muted">מתי זה ישולם? מהיום זה ייכנס לגרף</small></div>
      ${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <form class="cs-cf" id="csdd"><label>תאריך<input type="date" id="cfdd" min="${today}" required></label><div class="cs-ls-act"><button type="submit" class="btn primary">לשמור</button></div></form></div>`, (s, close) => {
    s.querySelectorAll('[data-close]').forEach(x => x.onclick = close);
    s.querySelector('#csdd').addEventListener('submit', async e => { e.preventDefault();
      const d = s.querySelector('#cfdd').value; if (!d) return toast('תאריך', 2000, 'error');
      const args = { p_line_id: id, p_date: d }; s.querySelectorAll('button,input').forEach(x => x.disabled = true);
      if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'cash_debt_date', qk: 'cash_debt:' + id, args }); close(); return toast('נשמר בטלפון. יישלח כשיש קליטה', 2400); }
      const { error } = await sb.rpc('cash_debt_date', args);
      if (error) { s.querySelectorAll('button,input').forEach(x => x.disabled = false); return toast(errText(error, 'לא נשמר'), 3500, 'error'); }
      close(); haptic('success'); refresh(el, true); });
  });
}

// סמן: SVG מצויר פעם אחת; הקו, הנקודה והבועה זזים ב-transform. touch-action: pan-y (גלילה אנכית נשארת)
// גרירה: לחיצה ארוכה (אצבע) או לחיצה וגרירה על סימן (עכבר) מרימה את התשלום הגדול שאפשר להזיז באותו יום.
// בזמן הגרירה מחשבים מחדש את הקו מהשורות (C.model) ומעדכנים רק את ה-d של הנתיבים. שחרור = "להזיז ל-D?" (cash_move_line ב"לשמור")
// גרירת הקו האדום למעלה/למטה (עכבר, מגע, חצים). קפיצות של 5K, נשמר בטלפון
function thrDrag(dc, g, lim, save) {
  const h = dc.querySelector('.cs-thr'), fl = dc.querySelector('.cs-floor'), lbl = h?.querySelector('span'); if (!h) return;
  const snap = y => Math.round((g.vY(y) - lim) / 5000) * 5000, yOf = val => g.Yv(val + lim);
  let on = false, val = null, top = 0;
  const set = v => { val = v; const y = Math.max(g.padT - 10, Math.min(g.bot, yOf(v)));
    fl.setAttribute('d', `M${g.px} ${y.toFixed(1)}H${g.W - g.px}`); h.style.top = `${Math.min(g.bot - 14, y + 4).toFixed(1)}px`;
    lbl.textContent = `קו אדום ${v < 0 ? '−' : ''}₪${C.K(v)}`; };
  h.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); on = true; top = dc.getBoundingClientRect().top; h.setPointerCapture(e.pointerId); dc.classList.add('thr'); haptic('tap'); });
  h.addEventListener('pointermove', e => { if (!on) return; e.stopPropagation(); const v = snap(e.clientY - top); if (v !== val) { set(v); haptic('tap'); } });
  const end = e => { if (!on) return; e.stopPropagation(); on = false; dc.classList.remove('thr'); if (val != null) save(val); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  h.addEventListener('touchmove', e => { if (on) e.preventDefault(); }, { passive: false });
  h.addEventListener('keydown', e => { const k = { ArrowUp: 5000, ArrowDown: -5000 }[e.key]; if (k == null) { if (e.key === 'Enter') { e.stopPropagation(); if (val != null) save(val); } return; }
    e.preventDefault(); e.stopPropagation(); set((val ?? snap(parseFloat(h.style.top) - 4)) + k); });
}
function scrub(dc, g, m, bal, sel, pick, dk) {
  const cur = dc.querySelector('.cs-cur'), dot = dc.querySelector('.cs-cdot'), bub = dc.querySelector('.cs-bub'), live = document.getElementById('cslive');
  const tag = dc.querySelector('.cs-drag'), lowM = dc.querySelector('.cs-low'), ann = dc.querySelector('.cs-ann');
  let i0 = -1, rect = null, down = null, raf = 0, want = -1, lp = 0, drag = null;
  const bubTxt = i => { const x = m.days[i]; return `<b>${C.dow(x.d)} ${D(x.d)}</b><span>${money(bal(x.liq))}</span>${x.in || x.out ? `<small>${[x.in ? `+${money(x.in)}` : '', x.out ? money(-x.out) : ''].filter(Boolean).join(' ')}</small>` : ''}`; };
  const show = i => { if (i === i0) return; i0 = i; const x = g.X(i), y = g.Y(i);
    cur.style.transform = `translateX(${x.toFixed(1)}px)`; dot.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    bub.innerHTML = bubTxt(i); const bw = bub.offsetWidth || 120; bub.style.transform = `translateX(${Math.max(4, Math.min(g.W - bw - 4, x - bw / 2)).toFixed(1)}px)`;
    dc.classList.add('on'); dc.setAttribute('aria-valuenow', i); dc.setAttribute('aria-valuetext', bub.textContent);
    if (down?.touch && m.days[i].n) haptic('tap'); };
  const at = cx => Math.max(g.a, Math.min(g.b, Math.round((cx - rect.left - g.X(0)) / (g.X(1) - g.X(0)))));
  const queue = i => { want = i; if (!raf) raf = requestAnimationFrame(() => { raf = 0; show(want); }); };
  const say = i => { if (live) live.textContent = bub.textContent; };
  // היום הקרוב (בטווח של אצבע) שיש בו תשלום שאפשר להזיז. strict = עכבר: צריך להיות על הסימן עצמו
  const near = (cx, cy, strict) => { const i = at(cx); let best = null, lock = null;
    for (let j = Math.max(g.ti, g.a, i - 5); j <= Math.min(g.b, i + 5); j++) {
      const dpx = Math.abs(g.X(j) - (cx - rect.left)); if (dpx > (strict ? 10 : 18)) continue;
      if (strict && Math.abs(g.Y(j) - (cy - rect.top)) > 16) continue;
      const ls = dk.linesOn(m.days[j].d); if (!ls.length) continue;
      const mv = ls.filter(C.movable).sort((a, b) => b.amount - a.amount)[0];
      if (mv && (!best || dpx < best.dpx)) best = { j, dpx, l: mv }; else if (!mv && (!lock || dpx < lock.dpx)) lock = { j, dpx, l: ls[0] };
    }
    return best || (lock ? { lock } : null); };
  const tagAt = (j, html) => { tag.innerHTML = html; const w = tag.offsetWidth || 160; tag.style.transform = `translateX(${Math.max(4, Math.min(g.W - w - 4, g.X(j) - w / 2)).toFixed(1)}px)`; };
  const low0 = bal(m.low.liquid);
  const start = c => {
    drag = { id: c.l.id, label: c.l.label, k: C.kindOf(c.l), from: c.j, j: -1, wi: m.days[c.j].wi };
    dc.classList.add('drag'); dc.classList.remove('on'); haptic('medium'); to(c.j); };
  const to = j => {
    j = Math.max(Math.max(g.ti, g.a), Math.min(g.b, j)); if (j === drag.j) return; drag.j = j;
    const mv = { ...dk.moves, [drag.id]: m.days[j].d }, m2 = j === drag.from ? m : C.model(dk.V, mv);
    const yl = m2.days.map(x => g.Yv(x.liq)), nt = C.nets(m2); C.setPaths(dc, C.chartPaths(g, yl, g.yf, nt)); if (S.geo) { S.geo.yl = yl; S.geo.nt = nt; }
    const li = Math.max(0, m2.days.findIndex(x => x.d === m2.low.date)), lv = bal(m2.low.liquid), up = lv - low0;
    lowM.style.transform = `translate(${g.X(li).toFixed(1)}px,${yl[li].toFixed(1)}px)`;
    ann.style.transform = `translate(${Math.min(g.W - 62, Math.max(62, g.X(li))).toFixed(1)}px,${yl[li].toFixed(1)}px)`;
    ann.innerHTML = `<small>הכי נמוך</small> ${money(lv)}`; ann.classList.toggle('up', up > 0); ann.classList.toggle('bad', Number(m2.low.above_floor) < 0);
    cur.style.transform = `translateX(${g.X(j).toFixed(1)}px)`;
    tagAt(j, `<i class="cs-gl ${drag.k}"><svg width="12" height="12" viewBox="0 0 24 24"><path d="${C.GLYPH[drag.k]}"/></svg></i><b>${esc(drag.label)}</b> ${C.dow(m.days[j].d)} ${D(m.days[j].d)}${j !== drag.from && Math.abs(up) >= 500 ? ` <span class="cs-dl${up > 0 ? ' up' : ' dn'}">${up > 0 ? '+' : '−'}₪${C.K(up)}</span>` : ''}`);
    if (m.days[j].wi !== drag.wi) { drag.wi = m.days[j].wi; haptic('tap'); } };
  const stop = commit => { if (!drag) return; const d = drag; drag = null; dc.classList.remove('drag');
    if (commit && d.j !== d.from) return dk.drop(d.id, m.days[d.j].d);
    C.setPaths(dc, C.chartPaths(g, g.yl, g.yf)); if (S.geo) { S.geo.yl = g.yl; S.geo.nt = g.nt; }
    lowM.style.transform = `translate(${g.X(g.li).toFixed(1)}px,${g.yl[g.li].toFixed(1)}px)`;
    ann.style.transform = `translate(${Math.min(g.W - 62, Math.max(62, g.X(g.li))).toFixed(1)}px,${g.yl[g.li].toFixed(1)}px)`;
    ann.innerHTML = `<small>הכי נמוך</small> ${money(low0)}`; ann.classList.remove('up'); show(sel); };
  const locked = () => { haptic('warn'); toast('זה כבר בבנק או הערכה כללית. לא זז מהגרף', 2400, 'warn'); };
  sel = Math.max(g.a, Math.min(g.b, sel)); show(sel); say(sel); dc.classList.remove('on');   // הבועה רק כשנוגעים, לא מכסה תגיות
  dc.addEventListener('contextmenu', e => e.preventDefault());
  dc.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });   // בזמן גרירה הדף לא נגלל
  dc.addEventListener('pointerenter', () => { rect = dc.getBoundingClientRect(); });
  // תגית של תשלום שזז = ידית גרירה בעצמה
  const onTag = t => { const ev = t?.closest?.('.cs-ev'); if (!ev) return null; const j = +ev.dataset.di, l = dk.linesOn(m.days[j].d).find(x => x.id === ev.dataset.line);
    return l && C.movable(l) && j >= g.ti ? { j, dpx: 0, l } : l ? { lock: { j, l } } : null; };
  dc.addEventListener('pointerdown', e => { rect = dc.getBoundingClientRect(); down = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', tg: onTag(e.target) };
    if (down.touch) { clearTimeout(lp); lp = setTimeout(() => { if (!down || down.moved) return; const c = down.tg || near(down.x, down.y, false); if (c?.l) { start(c); try { dc.setPointerCapture(e.pointerId); } catch { /* */ } } else if (c?.lock) { locked(c.lock); down.moved = true; } }, 420); }
    else { const c = down.tg || near(e.clientX, e.clientY, true); if (c?.l) down.cand = c; queue(at(e.clientX)); } });
  dc.addEventListener('pointermove', e => { if (!rect) rect = dc.getBoundingClientRect();
    if (drag) { to(at(e.clientX)); return; }
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
    if (down?.cand && Math.abs(e.clientX - down.x) > 4) { const c = down.cand; down.cand = null; start(c); try { dc.setPointerCapture(e.pointerId); } catch { /* */ } to(at(e.clientX)); return; }
    if (e.pointerType === 'mouse' && !down) { const c = onTag(e.target) || near(e.clientX, e.clientY, true); dc.classList.toggle('grab', !!c?.l); }
    if (e.pointerType === 'mouse' || down) queue(at(e.clientX)); });
  // נגיעה: על תגית = הכרטיס של התשלום; ליד נקודה = התשלום של היום (או רשימת היום); אחרת בוחרים יום
  const tapAt = (cx, cy) => { const i = at(cx); let best = null;
    for (let j = Math.max(g.a, i - 3); j <= Math.min(g.b, i + 3); j++) { if (!m.days[j].n) continue;
      const d = Math.hypot(g.X(j) - (cx - rect.left), (g.Y(j) - (cy - rect.top)) * 0.5); if (d < 22 && (!best || d < best.d)) best = { j, d }; }
    return best?.j ?? null; };
  dc.addEventListener('pointerup', e => { clearTimeout(lp); if (drag) { down = null; return stop(true); } if (!down) return; const i = at(e.clientX), dn = down; down = null;
    if (dn.moved) { show(i); say(i); return; }
    // הגיליון נפתח ב-pointerup; ה-click שבא אחריו היה נוחת על הרקע שלו וסוגר אותו מיד
    const eat = () => { const f = x => { x.stopPropagation(); x.preventDefault(); }; addEventListener('click', f, { capture: true, once: true }); setTimeout(() => removeEventListener('click', f, { capture: true }), 450); };
    const ev = e.target.closest?.('.cs-ev'); if (ev) { haptic('tap'); eat(); return dk.open(ev.dataset.line); }
    const j = tapAt(e.clientX, e.clientY); if (j != null) { show(j); haptic('tap'); eat(); return dk.openDay(j); }
    show(i); say(i); pick(i); });
  dc.addEventListener('pointercancel', () => { clearTimeout(lp); down = null; if (drag) return stop(false); show(sel); });   // גלילה אנכית לקחה את המגע
  dc.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag) { dc.classList.remove('grab'); show(sel); } });
  dc.addEventListener('keydown', e => {
    if (drag && e.key === 'Escape') { e.preventDefault(); return stop(false); }
    const k = { ArrowRight: 1, ArrowLeft: -1, PageDown: 7, PageUp: -7 }[e.key];
    if (k != null) { e.preventDefault(); const i = Math.max(g.a, Math.min(g.b, (i0 < 0 ? sel : i0) + k)); show(i); say(i); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const i = e.key === 'Home' ? Math.max(g.a, g.ti) : g.b; show(i); say(i); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const i = i0 < 0 ? sel : i0; if (m.days[i].n) dk.openDay(i); else pick(i); }
  });
}

// ---------- הכרטיס: כל תשלום / תקבול. גיליון בטלפון, מגירה במחשב. עריכה משותפת (cash_line_edit, 383) ----------
const STATUS = { expected: 'צפוי', paid: 'שולם', late: 'באיחור', cancelled: 'בוטל' };
const FIELD = { date: 'תאריך', amount: 'סכום', status: 'מצב', note: 'הערה', add: 'נוסף', account: 'חשבון' };
function drawer(html, mount) {
  if (innerWidth < 1024) return sheet(html, (s, close) => mount(s, close));
  document.querySelector('.cs-drawer')?.remove();
  const d = document.createElement('div'); d.className = 'cs-drawer'; d.innerHTML = `<div class="cs-drawer-s" data-x></div><aside class="cs-drawer-p" role="dialog" aria-modal="true">${html}</aside>`;
  document.body.appendChild(d); const close = () => d.remove();
  d.querySelector('[data-x]').onclick = close; d.onkeydown = e => { if (e.key === 'Escape') close(); };
  mount(d, close); d.querySelector('input,button,textarea')?.focus(); return close;
}
// שורת בנק שכבר קרתה (או הערכת קצב רגיל): כרטיס קריאה בלבד. בלי קריאה לשרת, הכל כבר בתחזית
function openBank(L, m, bal, AC) {
  const rr = L.source?.type === 'run_rate', i = m.days.findIndex(x => x.d === L.date), a = AC.find(x => x.code === acctOf(L.id));
  const ref = L.source?.ref || L.ref || '';
  const row = (k, v) => v ? `<div class="cs-kv"><small>${k}</small><b>${v}</b></div>` : '';
  drawer(`<div class="cs-card cs-bank"><div class="cs-np-h"><div class="grow"><h2>${esc(L.label)}</h2><small class="muted">${rr ? 'הערכה לפי הקצב הרגיל' : 'תנועה בבנק'}</small></div>
      <span class="pill">${rr ? 'הערכה' : 'בבנק'}</span>${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <b class="cs-ls-a">${ils(L.dir === 'in' ? L.amount : -L.amount, true)}</b>
    <div class="cs-kvs">${row('תאריך', `${C.dow(L.date)} ${D(L.date)}`)}${row('תיאור', esc(L.source_text || L.label))}${row('אסמכתא', ref && !rr ? `<bdi class="num">${esc(ref)}</bdi>` : '')}
      ${row('חשבון', a ? esc(P.accName(a)) : '')}${row(rr ? 'יתרה צפויה בסוף היום' : 'יתרה בסוף היום', i >= 0 ? money(bal(m.days[i].liq)) : '')}</div>
    <p class="muted cs-ro">${rr ? 'הערכה כללית. משתנה לבד כשנכנסות תנועות בנק' : 'כבר קרה בבנק. לא משנים מכאן'}</p></div>`,
    (s, close) => s.querySelectorAll('[data-close]').forEach(x => x.onclick = close));
}
// לוח שנה: הגיליון של יום. היתרה מ-model (אותה יתרה כמו בגרף ובפאנל היום), השורות = m.lines של התאריך. שורה נפתחת לכרטיס שלה
function calDay(m, v, d, { today, lim, acct, w, open }) {
  const i = m.days.findIndex(x => x.d === d); if (i < 0) return;
  const x = m.days[i], z = CAL.zone(x, Number(m.weeks[x.wi]?.floor) || 0, lim), ls = m.lines.filter(l => l.date === d).sort((a, c) => c.amount - a.amount);
  const st = x.d < today ? 'כבר עבר' : z.gap < 0 ? w.below(-z.gap) : w.above(z.gap);
  drawer(`<div class="cs-card cc-sheet"><div class="cs-np-h"><div class="grow"><h2>${C.dow(d)} ${D(d)}${d === today ? ' · היום' : ''}</h2><small class="muted">בסוף היום</small></div>
      ${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <b class="cc-big z-${x.d < today ? 'past' : z.z}" data-v="${Math.round(z.bal)}">${ils(z.bal)}</b>
    <p class="cc-st">${st}${x.in || x.out ? ` · ${[x.in ? `נכנס ${money(x.in)}` : '', x.out ? `יוצא ${money(x.out)}` : ''].filter(Boolean).join(' · ')}` : ''}</p>
    ${stepNote(v, d, acct)}<div class="cc-evs">${CAL.dayRows(ls) || '<p class="muted cs-none">אין תנועות ביום הזה</p>'}</div></div>`, (s, close) => {
    s.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
    s.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { haptic('tap'); if (innerWidth >= 1024) close(); open(b.dataset.cl); });
  });
}
async function openCard(el, id, L, add = null, after = null) {
  const AC = accs(), today = S.v?.today || C.todayIL();
  let c = add ? { dir: add.dir, date: add.date, amount: '', label: '', account: S.acc || (AC.length === 1 ? AC[0].code : null), history: [], status: 'expected' }
    : L ? { id, label: L.label, dir: L.dir, amount: L.amount, date: L.date, account: acctOf(id), status: 'expected', source_text: '', history: null, readonly: L.confidence === 'actual' } : null;
  const body = () => {
    const ro = c.readonly, vals = c.history == null ? '<div class="sk-list"><span class="sk-row"></span></div>' : '';
    return `<div class="cs-card"><div class="cs-np-h"><div class="grow"><h2>${add ? (add.dir === 'in' ? 'תקבול חדש' : 'תשלום חדש') : esc(c.label)}</h2>
        ${add ? '' : `<small class="muted">${esc(c.source_text || '')}</small>`}</div>${add ? '' : `<span class="pill ${c.status === 'late' ? 'warn' : ''}">${STATUS[c.status] || ''}</span>`}
        ${innerWidth >= 1024 ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
      ${!add ? `<b class="cs-ls-a">${ils(c.dir === 'in' ? c.amount : -c.amount, true)}</b>` : ''}
      <form class="cs-cf" id="cscf">
        ${add ? `<label>שם<input id="cfl" maxlength="120" required autocomplete="off" placeholder="${add.dir === 'in' ? 'ממי' : 'למי'}"></label>` : ''}
        <div class="cs-cf2"><label>תאריך<input type="date" id="cfd" value="${esc(c.date)}" min="${today}" ${ro ? 'disabled' : ''}></label>
          <label>סכום<input id="cfa" inputmode="decimal" value="${c.amount === '' ? '' : Math.round(c.amount)}" ${ro ? 'disabled' : ''} required></label></div>
        ${AC.length > 1 && !String(id || '').startsWith('b:') ? `<div class="seg cs-lacc" role="group" aria-label="חשבון">${AC.map(a => `<button type="button" data-cacc="${esc(a.code)}" aria-pressed="${c.account === a.code}" ${ro ? 'disabled' : ''}>${esc(P.accName(a))}</button>`).join('')}</div>` : ''}
        <label>הערה<textarea id="cfn" rows="2" maxlength="2000" ${ro ? 'disabled' : ''}>${esc(c.note || '')}</textarea></label>
        ${c.series && !ro ? `<div class="seg" role="group" aria-label="על מה"><button type="button" data-ser="0" aria-pressed="true">רק הפעם</button><button type="button" data-ser="1" aria-pressed="false">מעכשיו והלאה</button></div>` : ''}
        ${ro ? '' : `<div class="cs-ls-act">${add ? '' : c.status === 'paid' || c.status === 'cancelled' ? '<button type="button" class="btn ghost" data-st="open">להחזיר לתזרים</button>'
          : '<button type="button" class="btn ghost" data-st="paid">זה כבר שולם</button><button type="button" class="btn ghost" data-st="cancelled">בוטל</button>'}<button type="submit" class="btn primary">לשמור</button></div>`}
      </form>
      ${add || !after ? '' : `<a class="btn ghost block" href="#/cash/all/l:${encodeURIComponent(id)}" data-allof>כל התנועות של ${esc(c.label)}</a>`}
      ${add ? '' : `<div class="cs-hist">${vals}${(c.history || []).map(h => `<div class="cs-env"><div class="grow"><b>${esc(FIELD[h.field] || h.field)}${histVal(h)}</b><small>${esc(h.by_name || '')} · ${when(h.at)}</small></div></div>`).join('')}</div>`}</div>`;
  };
  let ser = false;
  drawer(body(), (s, close) => {
    const bind = () => {
      s.querySelectorAll('[data-close]').forEach(x => x.onclick = close);
      s.querySelector('[data-allof]')?.addEventListener('click', close);
      s.querySelectorAll('[data-ser]').forEach(x => x.onclick = () => { ser = x.dataset.ser === '1'; s.querySelectorAll('[data-ser]').forEach(y => y.setAttribute('aria-pressed', y === x)); });
      s.querySelectorAll('[data-cacc]').forEach(x => x.onclick = () => { c.account = x.dataset.cacc; s.querySelectorAll('[data-cacc]').forEach(y => y.setAttribute('aria-pressed', y === x)); });
      s.querySelectorAll('[data-st]').forEach(x => x.onclick = () => submit(x.dataset.st));
      s.querySelector('#cscf')?.addEventListener('submit', e => { e.preventDefault(); submit(null); });
    };
    const submit = async st => {
      const d = s.querySelector('#cfd')?.value, a = Number(String(s.querySelector('#cfa')?.value || '').replace(/[^\d.]/g, '')), note = s.querySelector('#cfn')?.value ?? '';
      if (!st && (!d || !(a >= 1))) return toast('תאריך וסכום', 2000, 'error');
      const calls = [];
      if (add) {
        const lbl = s.querySelector('#cfl').value.trim(); if (!lbl) return toast('שם', 2000, 'error');
        calls.push(['cash_line_add', { p: { dir: add.dir, date: d, amount: a, label: lbl, ...(c.account ? { account: c.account } : {}), ...(note.trim() ? { note } : {}) } }]);
      } else {
        const p = {}; if (st) p.status = st; else { if (d !== c.date) p.date = d; if (Math.round(a) !== Math.round(c.amount)) p.amount = a; if (ser && c.series && (p.date || p.amount)) p.series = true; }
        if (note !== (c.note || '')) p.note = note;
        if (Object.keys(p).length) calls.push(['cash_line_edit', { p_line_id: id, p }]);
        if (c.account && c.account !== acctOf(id) && !st) calls.push(['cash_line_account_set', { p_line_id: id, p_account: c.account }]);
      }
      if (!calls.length) return close();
      s.querySelectorAll('button,input,textarea').forEach(x => x.disabled = true);
      if (!navigator.onLine) {
        for (const [fn, args] of calls) await enqueue({ kind: 'rpc', fn, qk: fn + ':' + (id || Date.now()), args });
        close(); return toast('נשמר בטלפון. יישלח כשיש קליטה', 2400);
      }
      for (const [fn, args] of calls) { const { error } = await sb.rpc(fn, args);
        if (error) { s.querySelectorAll('button,input,textarea').forEach(x => x.disabled = false); return toast(errText(error, 'לא נשמר'), 3500, 'error'); } }
      if (c.account && id) S.over[id] = c.account;
      close(); haptic('success'); if (after) after(); else refresh(el, true);
    };
    bind();
    if (!add && id) sb.rpc('cash_line_card', { p_line_id: id }).then(({ data, error }) => {
      if (!s.isConnected) return;
      if (error) { c.history = []; if (missing(error)) c.readonly = c.readonly || false; else toast(errText(error, 'הפרטים לא נטענו'), 3000, 'error'); }
      else c = { ...c, ...data, history: data.history || [] };
      const box = s.querySelector('.cs-card'); if (box) { box.outerHTML = body(); bind(); }
    });
  });
}
// 389: הכרטיס נפתח גם מ"הכל" (שם S לא נטען): אחרי שמירה המסך הקורא מתרענן
export function openLineCard(el, id, L, after) { S.A ||= rd('acc'); return openCard(el, id, L, null, after); }
const when = t => { const d = new Date(t); return isNaN(d) ? '' : `<bdi dir="ltr" class="num">${d.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}</bdi>`; };
const histVal = h => { const a = h.after || {};
  return a.date ? `: ${D(a.date)}` : a.amount != null ? `: ${ils(a.amount)}` : a.status ? `: ${STATUS[a.status] || 'חזר לתזרים'}` : a.account ? `: ${esc(P.accName((S.A?.accounts || []).find(x => x.code === a.account)) || a.account)}`
    : a.note !== undefined ? `: ${esc(a.note || 'נמחקה')}` : a.label ? `: ${esc(a.label)}` : ''; };
// אחרי שינוי: נטען מחדש בלי רענון דף, ומודיעים לאן זז הכי נמוך
async function refresh(el, mine) {
  const before = S.v?.low_point; forget(); if (mine) S.mine = Date.now();
  await renderFlow(el);
  const lo = S.v?.low_point; if (!lo || !before) return;
  if (lo.date !== before.date || Number(lo.liquid) !== Number(before.liquid)) toast(`הכי נמוך עכשיו: \u2066${Number(lo.liquid) - (Number(S.v.credit_limit) || 0) < 0 ? '−' : ''}₪${C.K(Number(lo.liquid) - (Number(S.v.credit_limit) || 0))}\u2069 ב-\u2066${dm(lo.date)}\u2069`, 3200, 'success');
  else toast('נשמר', 1400, 'success');
}
export function forget() { S.key = ''; try { Object.keys(localStorage).filter(k => k.startsWith(CK('v:'))).forEach(k => localStorage.removeItem(k)); } catch { /* */ } }

// לשמור: כל הזזה = cash_move_line (משותף, override; לא נוגע במקור). בלי קליטה: לתור, לפי סדר
async function save(el, v, btn) {
  btn.disabled = true;
  const list = Object.entries(S.moves);
  try {
    if (!navigator.onLine) {
      for (const [id, d] of list) await enqueue({ kind: 'rpc', fn: 'cash_move_line', qk: 'cash_move:' + id, args: { p_line_id: id, p_date: d, p_reason: null } });
      toast('נשמר בטלפון. יישלח כשיש קליטה', 2600);
    } else {
      const bad = [];
      for (const [id, d] of list) { const { error } = await sb.rpc('cash_move_line', { p_line_id: id, p_date: d, p_reason: null }); if (error) bad.push([id, error]); }
      if (bad.length) { btn.disabled = false; return toast(bad[0][1].message === 'not_movable' ? 'אחת השורות לא ניתנת להזזה' : errText(bad[0][1], 'לא נשמר'), 3500, 'error'); }
      toast('נשמר כתאריך צפוי חדש. התחזית של כולם מתעדכנת', 2600, 'success');
    }
    S.moves = {}; refresh(el, true);
  } catch (e) { btn.disabled = false; toast(errText(e, 'לא נשמר'), 3500, 'error'); }
}

// =====================================================================================================
// לרו"ח: חבילת החודש הקודם. "להכין טיוטה" = close_pack (גרסה חדשה, טיוטה בתוך המערכת). שום דבר לא נשלח
// =====================================================================================================
const prevMonth = () => { const t = C.todayIL(); const y = +t.slice(0, 4), mo = +t.slice(5, 7); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 10); };
const monthHe = s => new Date(s + 'T12:00:00Z').toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
async function renderBooks(el, made = null) {
  const month = prevMonth();
  const b = shell(el, 'books', () => ({ screen: 'books', month: month.slice(0, 7) }));
  const c = rd('books:' + month); if (c) paintBooks(el, b, c, month, made); else b.innerHTML = skeleton('list', 6);
  const { data, error } = await sb.rpc('close_package', { p_month: month }).then(r => r, e => ({ error: e }));
  if (!el.isConnected) return;
  if (error || !data) { if (gone(error)) return replaceHash('#/', true); if (error) noteErr(error, 'close_package');
    if (c) return paintBooks(el, b, c, month, made, true); b.innerHTML = oops(missing(error) ? 'החבילה לרו״ח עוד לא פעילה בשרת' : 'החבילה לא נטענה', !missing(error)); b.querySelector('[data-retry]')?.addEventListener('click', () => renderBooks(el)); return; }
  wr('books:' + month, { ...data, _at: Date.now() }); paintBooks(el, b, data, month, made);
}
function paintBooks(el, b, p, month, made, stale = false) {
  const it = p.items || [], ok = it.filter(x => x.ok).length, left = it.length - ok;
  const cnt = x => x.total != null ? `<bdi dir="ltr" class="num">${Number(x.done) || 0}/${Number(x.total)}</bdi>` : '';
  const sub = x => x.missing?.length ? 'חסרות: ' + x.missing.slice(0, 3).map(m => `${esc(m.label)} ${D(m.date)}`).join(', ') + (x.missing.length > 3 ? ` ועוד ${x.missing.length - 3}` : '') : x.note ? esc(x.note) : '';
  const last = (p.history || []).find(h => h.month === month);
  b.innerHTML = `${stale ? staleNote(p._at || p.as_of) : ''}<div class="cs-grid2"><div class="cs-stack">
    <div class="card cs-ringw">${ring(it.length ? ok / it.length * 100 : 0, { size: 64, label: `${ok} מתוך ${it.length}` })}<div class="grow"><small class="muted">חבילת ${monthHe(month)} · עד ${D(p.due)}</small><h2>${left ? `כמעט מוכנה: עוד <bdi dir="ltr" class="num">${left}</bdi>` : 'מוכנה'}</h2></div></div>
    <div class="card cs-levs">${it.map(x => `<div class="cs-chk"><span class="cs-mk${x.ok ? ' ok' : ' warn'}">${icon(x.ok ? 'check' : 'alert', 16)}</span><div class="grow"><b>${esc(x.label)}</b>${sub(x) ? `<small>${sub(x)}</small>` : ''}</div>${cnt(x)}</div>`).join('')}</div></div>
    <div class="cs-stack"><div class="card"><h3 class="sh">${(p.files || []).length} קבצים בטיוטה</h3><div class="cs-files">${(p.files || []).map(f => `<button type="button" class="cs-file" data-part="${esc(f.part)}" ${made || last ? '' : 'disabled'}>${icon('file', 18)}<span class="grow"><bdi dir="ltr">${esc(f.name)}</bdi><small class="muted">${esc(f.desc || '')}</small></span></button>`).join('')}</div>
      ${made ? `<p class="cs-note"><b>טיוטה גרסה <bdi dir="ltr" class="num">${Number(made.version)}</bdi> נשמרה במערכת. שום דבר לא נשלח.</b>${left ? ` החוסרים מסומנים בקובץ missing.` : ''} אפשר להוריד את הקבצים.</p>`
        : `<button type="button" class="btn primary lg block" id="csdraft">להכין טיוטה לרו״ח</button><p class="muted small cs-c">טיוטה בלבד, בתוך המערכת. לא נשלח מייל.</p>`}</div>
    ${(p.history || []).length ? `<div class="card cs-levs">${p.history.slice(0, 6).map(h => `<div class="cs-env"><div class="grow"><b>${monthHe(h.month)}</b><small>טיוטה <bdi dir="ltr" class="num">${Number(h.version)}</bdi> · ${D(String(h.draft_at).slice(0, 10))}</small></div></div>`).join('')}</div>` : ''}</div></div>`;
  $('#csdraft', b)?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;   // נלכד לפני ה-await: אחריו currentTarget = null והשגיאה נבלעת
    const { data, error } = await sb.rpc('close_pack', { p_month: month });
    if (error) { btn.disabled = false; return toast(errText(error, 'הטיוטה לא נוצרה'), 3500, 'error'); }
    toast('הטיוטה נשמרה. לא נשלח כלום', 2400, 'success'); renderBooks(el, data);
  });
  b.querySelectorAll('[data-part]').forEach(x => x.onclick = async () => {
    const { data, error } = await sb.rpc('close_pack_export', { p_month: month, p_part: x.dataset.part });
    if (error) return toast(errText(error, 'הקובץ לא ירד'), 3000, 'error');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + (data || '')], { type: 'text/csv;charset=utf-8' }));
    a.download = x.querySelector('bdi').textContent; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
}
