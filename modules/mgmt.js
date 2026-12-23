// מסך ההנהלה (rc185, מהדורת מכירות 4): הבית של השותפים. למעלה "מחכה להחלטה שלך" (רק החלטות), מתחת שורה לכל ענף
// (מספר מפתח אחד, שורה שנייה רק בחריג, לחיצה נכנסת לענף), ולמטה השבוע מול שבוע שעבר. נתונים: mgmt_overview() (db/310), קריאה אחת.
// ליים אחד במסך: הכפתור של ההחלטה הראשונה. אדום רק לבעיה אמיתית (תקלה קריטית, יום בלי צוות, רחפן מקורקע, תוקף שפג).
// גם #/branches: לשונית "ענפים" בטלפון — כל הענפים והמסכים שבהם, מתוך lib/branches.js.
import { sb, state, seesMoney, $, esc, icon, initials, HE_DOW, dm, skeleton, noteErr, haptic, toast, isoDay } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { myBranches } from '../lib/branches.js';
import { KIND } from '../lib/trials.js';
import { bars } from '../lib/viz.js';
import { homeCard } from '../lib/cash.js';
import { waitingBlock, pushRow } from '../lib/waiting.js';

const CK = () => 'edrone-mg:' + (state.user?.id || '');
const first = n => (n || '').split(' ')[0];
// שאר המסך מקופל בטלפון, פתוח במחשב. מי שפתח / סגר: נשמר
const allOpen = () => { let v = null; try { v = localStorage.getItem('edrone-home-all'); } catch { /* */ } return v == null ? matchMedia('(min-width:900px)').matches : v === '1'; };
const N = n => `<bdi dir="ltr" class="num">${Number(n || 0).toLocaleString('he-IL')}</bdi>`;
// ₪ מקוצר: 1.3M / 44K / 256. בלי הרשאה השרת מחזיר null, ואז לא מוצג כלום
const ILS = v => { if (v == null) return ''; const x = Number(v), a = Math.abs(x);
  const s = a >= 1e6 ? (x / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? Math.round(x / 1e3) + 'K' : Math.round(x).toLocaleString('he-IL');
  return `<bdi dir="ltr" class="num">₪${s}</bdi>`; };
// 1 = "יום אחד", לא "1 ימים". one = הנוסח המלא ליחיד
const Q = (n, one, many) => Number(n) === 1 ? one : `${N(n)} ${many}`;
const greet = h => h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';

// ---------- מחכה להחלטה שלך ----------
const ORDER = { pilot: 0, close: 1, tender: 2, purchase: 3, expense: 4, morning: 5 };
function decText(d) {
  switch (d.k) {
    case 'pilot': return [esc(d.t), (KIND[d.kind] || 'פיילוט') + ' · בקשה · לאשר או לא לאשר'];   // 442: מדדים רשות, בלי "חסר"; אישור = אביחי בלבד
    case 'close': return [esc(d.t), 'סגירה בלי חתימת לקוח' + (d.s ? ' · ' + esc(d.s) : '')];
    case 'tender': return [esc(d.t), `מכרז · ניגשים? הגשה <bdi dir="ltr" class="num">${dm(d.due)}</bdi>`];
    case 'purchase': return [`${N(d.n)} ${d.n === 1 ? 'בקשת רכש' : 'בקשות רכש'}`, Number(d.amt) > 0 ? ILS(d.amt) : 'לאישור'];
    case 'expense': return [`${N(d.n)} ${d.n === 1 ? 'הוצאה' : 'הוצאות'} לאישור`, Number(d.amt) > 0 ? ILS(d.amt) : ''];
    case 'morning': return [Q(d.n, 'הצעה אחת ממורנינג לשיוך', 'הצעות ממורנינג לשיוך'), Number(d.n) === 1 ? 'לחבר אותה לליד' : 'לחבר כל הצעה לליד'];
    default: return [esc(d.t || ''), ''];
  }
}
function decisions(L) {
  const D = [...(L || [])].sort((a, b) => (ORDER[a.k] ?? 9) - (ORDER[b.k] ?? 9));
  const head = `<h2 class="sh mg-h">מחכה להחלטה שלך${D.length ? ` <span class="mg-n">${N(D.length)}</span>` : ''}</h2>`;
  if (!D.length) return `<section class="mg-dec" aria-label="מחכה להחלטה שלך">${head}<p class="mg-none">אין החלטות פתוחות</p></section>`;
  const row = (d, i) => { const [t, s] = decText(d);
    return i === 0
      ? `<div class="card mg-first"${d.k === 'morning' ? ' data-mqs' : ''}><a class="oprgo" href="${esc(d.href)}"><span class="grow"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span></a>${d.k === 'pilot' && d.trial ? `<button type="button" class="btn primary sm" data-trok="${esc(d.trial)}">לאשר</button>` : `<a class="btn primary sm" href="${esc(d.href)}">לטפל</a>`}</div>`
      : `<a class="lrow mg-d"${d.k === 'morning' ? ' data-mqs' : ''} href="${esc(d.href)}"><span class="grow"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><span class="chev">${icon('chev', 16)}</span></a>`; };
  const top = D.slice(0, 4), more = D.slice(4);
  return `<section class="mg-dec" aria-label="מחכה להחלטה שלך">${head}<div class="stack">${top.map(row).join('')}
    ${more.length ? `<details class="mg-more"><summary class="lrow"><span class="grow"><b>עוד ${N(more.length)}</b></span><span class="chev">${icon('chev', 16)}</span></summary><div class="stack">${more.map((d, i) => row(d, i + 1)).join('')}</div></details>` : ''}</div></section>`;
}

// ---------- שורה לכל ענף: מספר מפתח + חריג (לכל היותר שניים). tone: bad = בעיה אמיתית, warn = שווה מבט ----------
const ex = (n, tone, t) => n > 0 ? { tone, t, n: Number(n) } : null;
const K = (...a) => a.filter(Boolean).map(x => `<span class="nw">${x}</span>`).join('<span class="sep" aria-hidden="true"> · </span>');
const ROW = {
  sales: s => ({
    key: s.open_value != null ? K(`${ILS(s.open_value)} אצל לקוחות`, `${N(s.open_quotes)} הצעות`) : K(`${N(s.open_quotes)} הצעות אצל לקוחות`),
    ex: [ex(s.big_no_next, 'warn', Q(s.big_no_next, 'עסקה גדולה אחת בלי צעד הבא', 'עסקאות גדולות בלי צעד הבא')), ex(s.stale21, 'warn', Q(s.stale21, 'הצעה אחת מעל 21 יום', 'הצעות מעל 21 יום'))] }),
  ops: o => ({
    key: o.days_week ? K(`${N(o.days_week)} ימי שטח השבוע`, `מחר ${N(o.tomorrow)}`) : 'אין ימי שטח השבוע',
    ex: [ex(o.critical, 'bad', `${N(o.critical)} ${o.critical === 1 ? 'תקלה קריטית פתוחה' : 'תקלות קריטיות פתוחות'}`),
      ex(o.unstaffed_soon, 'bad', Q(o.unstaffed_soon, 'יום קרוב אחד בלי צוות מלא', 'ימים קרובים בלי צוות מלא')),
      ex(o.unstaffed_soon ? 0 : o.unstaffed_week, 'warn', Q(o.unstaffed_week, 'יום אחד השבוע בלי צוות מלא', 'ימים השבוע בלי צוות מלא')),
      ex(o.ended_open, 'warn', Q(o.ended_open, 'פרויקט אחד הסתיים ולא נסגר', 'פרויקטים הסתיימו ולא נסגרו'))] }),
  money: m => ({
    key: m.unbilled ? K(`בוצע ולא חויב ${ILS(m.unbilled_value)}`, `${N(m.unbilled)} ${m.unbilled === 1 ? 'פרויקט' : 'פרויקטים'}`) : 'אין עבודות שממתינות לחיוב',
    ex: [ex(m.unbilled_unknown, 'warn', Q(m.unbilled_unknown, 'אחד בלי סכום מההצעה', 'בלי סכום מההצעה'))] }),
  people: p => ({
    key: K(p.pending ? Q(p.pending, 'בקשה אחת ממתינה', 'בקשות ממתינות') : 'אין בקשות ממתינות', p.out_today ? Q(p.out_today, 'עובד אחד בחופש היום', 'בחופש היום') : ''),
    ex: [ex(p.pending_old, 'warn', Q(p.pending_old, 'אחת ממתינה יותר מ-3 ימים', 'ממתינות יותר מ-3 ימים'))] }),
  fleet: f => ({
    key: f.drones ? `<bdi dir="ltr" class="num">${f.ok}/${f.drones}</bdi> רחפנים כשירים` : 'אין רחפנים רשומים',
    ex: [ex(f.grounded, 'bad', `${N(f.grounded)} ${f.grounded === 1 ? 'מקורקע' : 'מקורקעים'}`), ex(f.service_due, 'warn', Q(f.service_due, 'אחד לטיפול השבוע', 'לטיפול השבוע'))] }),
  purchase: p => ({
    key: p.low_stock ? `מלאי נמוך: ${N(p.low_stock)} ${p.low_stock === 1 ? 'פריט' : 'פריטים'}` : 'המלאי מעל המינימום',
    ex: [] }),
  safety: s => ({
    key: s.soon ? Q(s.soon, 'מסמך אחד פג בחודש הקרוב', 'פגים בחודש הקרוב') : s.expired ? 'שאר המסמכים בתוקף לחודש הקרוב' : 'הכל בתוקף לחודש הקרוב',
    ex: [ex(s.expired, 'bad', `${N(s.expired)} ${s.expired === 1 ? 'פג תוקף' : 'פגו תוקף'}`)] }),
};
const DATA = { sales: 'sales', ops: 'ops', money: 'money_row', people: 'people', fleet: 'fleet', purchase: 'purchase', safety: 'safety' };
// כניסה = אריח: אייקון, שם, ומספר רק כשיש חריג. הפירוט (מה החריג) בתוך הענף עצמו ולקורא מסך
const tile = (href, ic, t, n = 0, tone = '', say = '') => `<a class="hg-t" href="${href}"${say ? ` aria-label="${esc(t)}: ${esc(say)}"` : ''}><span class="hg-ic">${icon(ic, 24)}${n ? `<i class="hg-n ${tone}">${n}</i>` : ''}</span><b>${esc(t)}</b></a>`;
const plain = h => String(h).replace(/<[^>]+>/g, '');
export function tiles(d) {
  const T = myBranches().map(b => { const v = d[DATA[b.k]], r = v && ROW[b.k] ? ROW[b.k](v) : null, e = (r?.ex || []).filter(Boolean), x = e.find(z => z.tone === 'bad') || e[0];
    return tile(b.k === 'money' && seesMoney() ? '#/cash' : b.home, b.ic, b.t === 'תפעול ופרויקטים' ? 'תפעול' : b.t === 'בטיחות ורגולציה' ? 'בטיחות' : b.t, x?.n, x?.tone, x ? plain(x.t) : ''); });
  return `<div class="hg">${T.join('')}${tile('#/specs', 'clipboard', 'אפיונים')}${tile('#/clients', 'folder', 'לקוחות')}</div>`;
}
function rows(d) {
  return myBranches().map(b => {
    const v = d[DATA[b.k]]; if (!v || !ROW[b.k]) return '';
    const r = ROW[b.k](v), e = r.ex.filter(Boolean).slice(0, 2);
    const extra = b.k === 'ops' ? `<a class="mg-chip" href="#/dispatch">${icon('calendar', 16)}<span>לו״ז ושיבוץ</span></a>` : '';   // טל: לחיצה אחת ללוח
    return `<div class="mg-row${e.some(x => x.tone === 'bad') ? ' has-bad' : ''}"><a class="mg-go" href="${b.home}" data-br="${b.k}">
      <span class="mic">${icon(b.ic, 20)}</span><span class="grow"><b>${b.t}</b><small class="mg-key">${r.key}</small>
      ${e.length ? `<small class="mg-ex">${e.map(x => `<span class="${x.tone}">${x.tone === 'bad' ? '<i class="dot bad" aria-hidden="true"></i>' : ''}${x.t}</span>`).join('')}</small>` : ''}</span>
      <span class="chev">${icon('chev', 16)}</span></a>${extra}</div>`;
  }).join('');
}
// ---------- השבוע מול שבוע שעבר: חץ ניטרלי (לא אדום / ירוק) ----------
function week(w) {
  const it = (t, p) => { if (!p) return ''; const [a, b] = p, d = a - b;
    return `<span class="mg-wk-it">${t} ${N(a)}${d ? ` <small class="muted">(${d > 0 ? '▲' : '▼'}\u2009${N(Math.abs(d))})</small>` : ''}</span>`; };
  const L = [it('ימי שטח', w?.field_days), it('לידים חדשים', w?.leads), it('זכיות', w?.wins)].filter(Boolean);
  return L.length ? `<section class="mg-wk"><h3 class="sh">השבוע מול שבוע שעבר</h3><p>${L.join('<span class="sep" aria-hidden="true">·</span>')}</p></section>` : '';
}

// ---------- 8 שבועות (db/366 mgmt_trend): המספר של השבוע, שינוי מהשבוע שעבר (חץ ניטרלי) ועמודות 8 שבועות. בלי ליים, בלי אדום ----------
// T = 8 שורות מהישן לחדש. לידים / זכיות = null למי שאינו שותף, ואז השורה לא מוצגת. בלי T (לפני 366): week() הישן
function trend(T) {
  const it = (k, t) => {
    const v = T.map(r => r[k]); if (v.some(x => x == null)) return '';
    const a = Number(v[7]) || 0, b = Number(v[6]) || 0, d = a - b;
    const ch = d ? `${d > 0 ? '▲' : '▼'}\u2009${N(Math.abs(d))} משבוע שעבר` : 'כמו שבוע שעבר';   // החץ קודם לקריאה מימין
    const sr = `${t}: השבוע ${a}, ${d ? (d > 0 ? `${d} יותר` : `${-d} פחות`) + ' משבוע שעבר' : 'כמו שבוע שעבר'}. 8 שבועות: ${v.join(', ')}`;
    return `<div class="mg-tr-r" role="group" aria-label="${esc(sr)}"><span class="mg-tr-t"><b>${t}</b><small aria-hidden="true">${ch}</small></span>
      <span class="mg-tr-n" aria-hidden="true">${N(a)}</span>${bars(v, { w: 96, h: 32, label: sr })}</div>`; };
  const L = [it('field_days', 'ימי שטח'), it('leads', 'לידים חדשים'), it('wins', 'זכיות')].filter(Boolean);
  return L.length ? `<section class="mg-wk mg-tr" aria-label="8 שבועות"><h3 class="sh">8 שבועות</h3><div class="mg-tr-l">${L.join('')}</div></section>` : '';
}

export async function renderMgmt(el) {
  const now = new Date(), me = state.profile || {};
  const head = `<header class="hhead"><div class="grow"><div class="eyebrow">יום ${HE_DOW[now.getDay()]}, ${now.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' })}</div><h1>${greet(now.getHours())}, ${esc(first(me.full_name))}</h1></div>
    <a class="avatar" href="#/menu" aria-label="החשבון שלי">${esc(initials(me.full_name))}</a></header><a class="hfind" href="#/find">${icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', 19)}<span>חיפוש לקוח, אפיון או פרויקט</span></a>`;
  let cached = null; try { cached = JSON.parse(localStorage.getItem(CK()) || 'null'); } catch { /* */ }
  // כרטיס הכסף נטען לבד: שאר המסך לא מחכה לו. עותק שמור מוצג עם "נכון ל-", כשל = "לנסות שוב". st: load / ok / fail / none
  const M = { v: cached?.cash || null, st: seesMoney() ? 'load' : 'none' }; let last = null;
  const when = t => { const f = x => new Date(x).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    return `<bdi dir="ltr" class="num">${new Date(t).toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', ...(f(t) === f(Date.now()) ? {} : { day: 'numeric', month: 'numeric' }), timeZone: 'Asia/Jerusalem' })}</bdi>`; };
  const paintCash = () => {
    const s = el.isConnected && el.querySelector('.mg-cash'); if (!s) return;
    const at = M.v?.as_of && M.st !== 'ok' ? 'נכון ל-' + when(M.v.as_of) : '', re = M.st === 'fail' ? '<button type="button" class="btn ghost sm" data-cashre>לנסות שוב</button>' : '';
    const h = M.st === 'none' ? '' : M.v ? homeCard(M.v) : M.st === 'load' ? '<i class="skb" aria-hidden="true"></i>' : '';
    s.innerHTML = h + (M.st === 'fail' ? `<p class="mg-stale" role="status"><span>${M.v ? 'הכסף לא התעדכן' + (at ? ' · ' + at : '') : 'הכסף לא נטען'}</span>${re}</p>` : h && at ? `<p class="mg-stale">${at}</p>` : '');
    s.hidden = !s.innerHTML;
    const b = s.querySelector('[data-cashre]'); if (b) b.onclick = () => { haptic('tap'); loadCash(); };
  };
  const keep = () => { if (last) try { localStorage.setItem(CK(), JSON.stringify(M.v ? { ...last, cash: M.v } : last)); } catch { /* */ } };
  const loadCash = async () => {
    M.st = 'load'; paintCash();
    const { data: c, error: e } = await sb.rpc('cash_home').then(r => r, x => ({ error: x }));
    if (c?.state) { M.v = c; M.st = 'ok'; keep(); }
    else if (!e || e.code === 'PGRST202' || e.code === '42501') { M.v = null; M.st = 'none'; }   // לא קיים בשרת / אין הרשאה: בלי כרטיס
    else { M.st = 'fail'; noteErr(e, 'cash_home'); }
    paintCash();
  };
  const paint = (d, stale) => {
    if (!el.isConnected) return;
    state.waitN = (d.decisions || []).length; dispatchEvent(new CustomEvent('edrone:wait', { detail: state.waitN }));   // התג באפליקציה ובסרגל = מספר ההחלטות
    el.innerHTML = `${head}<div class="mg">${decisions(d.decisions)}<details class="hm-all"${allOpen() ? ' open' : ''}><summary class="lrow"><span class="grow"><b>שאר המסך</b><small>לוח העבודה, כסף, ענפים ומספרים</small></span><span class="chev">${icon('chev', 16)}</span></summary><div class="hm-in"><div class="mg-cash" hidden></div><nav aria-label="ענפים">${tiles(d)}</nav><details class="hm-f"><summary>מספרים ומגמה</summary><section class="mg-br" aria-label="מספרי הענפים">${rows(d)}</section>${Array.isArray(d.trend) && d.trend.length === 8 ? trend(d.trend) : week(d.week)}</details></div></details>
      ${stale ? `<p class="mg-stale">אין קליטה · נכון ל-<bdi dir="ltr" class="num">${new Date(d.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}</bdi></p>` : ''}</div>`;
    paintCash();
    el.querySelector('.mg-br')?.addEventListener('click', e => { if (e.target.closest('a')) haptic('tap'); });
    // 456: רשימה אחת מכל השרשרת במקום "החלטות". מכרזים והצעות מורנינג (אין להם בעלים בשרשרת) נשארים כשורה אחת בסוף
    const wb = Object.assign(document.createElement('div'), { className: 'mg-wt' }), decS = el.querySelector('.mg-dec'); decS?.before(wb); if (decS) { decS.hidden = true; wb.innerHTML = '<div class="cs-sk"><i class="skb"></i></div>'; }   // הרשימה הישנה לא מהבהבת לפני החדשה pushRow(el.querySelector('.mg')).catch(() => {});
    const T = (d.decisions || []).filter(x => x.k === 'tender' && x.due && x.due >= isoDay()),   // מכרז ישן בלי מועד הגשה (19 כאלה) לא החלטה של הבוקר: נשאר במסך המכרזים
      mq = (d.decisions || []).find(x => x.k === 'morning');
    // כל שורה פותחת את הדבר עצמו: מכרז → הכרטיס שלו, הצעה ממורנינג → חלון השיוך כאן. לא מסך כללי
    decS?.addEventListener('click', e => { if (!e.target.closest('[data-mqs]')) return; e.preventDefault(); haptic('tap');
      import('./sales-health.js').then(m => m.morningSheet(() => { if (el.isConnected) renderMgmt(el); })).catch(() => { location.hash = '#/sales/health'; }); });
    const more = [];
    if (T.length) more.push({ k: 'tender', n: T.length, t: T.length === 1 ? 'מכרז להחלטה' : `${T.length} מכרזים להחלטה`, items: T.map(x => ({ t: x.t, url: x.href || '#/sales', sub: 'הגשה ' + dm(x.due) })) });
    if (mq) more.push({ k: 'morning', n: 1, t: 'ממורנינג', items: [{ t: Number(mq.n) === 1 ? 'הצעה אחת ממורנינג' : `${mq.n} הצעות ממורנינג`, url: '#/sales/health' }] });
    waitingBlock(wb, { more, refresh: () => { if (el.isConnected) renderMgmt(el); } }).then(ok => { if (ok) decS?.remove(); else { wb.remove(); if (decS) decS.hidden = false; } });
    import('../lib/shortcuts.js').then(m => m.shortcuts(wb)).catch(() => {});   // 493
    const fb = document.createElement('section'); fb.className = 'fl-home'; el.querySelector('.hm-all .hm-in')?.prepend(fb); import('./flow.js').then(m => m.flowBlock(fb)).catch(() => {});   // 459: לוח העבודה
    const al = el.querySelector('.hm-all'); if (al) al.ontoggle = () => { try { localStorage.setItem('edrone-home-all', al.open ? '1' : '0'); } catch { /* */ } };
    // 393: בקשות אפיון שממתינות לאישור — שורה מתחת להחלטות (לא נספרת במספר שמגיע מהשרת)
    const sr = document.createElement('div'); sr.hidden = true; el.querySelector('.mg-dec')?.append(sr);
    import('./survey-req.js').then(m => m.queueRow(sr)).catch(() => {});
    // אישור הדגמה / פיילוט מהמסך: אותו RPC כמו בכרטיס העסקה (trial_approve). "לא מאשר" וסיבה: בכרטיס. חסר משהו = הכרטיס
    const ok = el.querySelector('[data-trok]');
    // 442: אישור בקשת פיילוט = אביחי בלבד. לשותף אחר — "לטפל" (לכרטיס הליד, שם שורת המצב)
    if (ok) sb.rpc('is_pilot_approver').then(({ data: mine }) => { if (mine !== true && ok.isConnected) { const a = document.createElement('a'); a.className = 'btn primary sm'; a.href = ok.closest('.card')?.querySelector('a.oprgo')?.getAttribute('href') || '#/sales'; a.textContent = 'לטפל'; ok.replaceWith(a); } }, () => {});
    if (ok) ok.onclick = async () => { ok.disabled = true;
      const { data: r, error: er } = await sb.rpc('trial_approve', { p_trial: ok.dataset.trok });
      if (er || r?.ok === false) { ok.disabled = false; return toast(er ? errText(er, 'לא אושר') : 'חסר: ' + (r.missing || []).map(x => x.label || x.code).join(' · '), 3500, 'error'); }
      toast('אושר · נפתח פרויקט פיילוט בתפעול', 2600, 'success');
      try { localStorage.removeItem(CK()); } catch { /* */ }
      renderMgmt(el); };
  };
  if (cached) paint(cached, false); else el.innerHTML = `${head}${skeleton('home')}`;
  // 8 שבועות במקביל. נכשל / עוד לא בשרת (לפני 366) = בשקט, נשאר "השבוע מול שבוע שעבר"
  if (M.st === 'load') loadCash();
  const [{ data, error }, tr] = await Promise.all([sb.rpc('mgmt_overview').then(r => r, e => ({ error: e })), sb.rpc('mgmt_trend').then(r => r, e => ({ error: e }))]);
  if (data && !tr.error && Array.isArray(tr.data)) data.trend = tr.data;
  if (error || !data) {
    if (error) noteErr(error, 'mgmt');
    if (cached) return paint(cached, true);
    el.innerHTML = `${head}<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${navigator.onLine ? 'מסך ההנהלה לא נטען' : 'אין קליטה כרגע'}</b><button class="btn primary" data-retry>${icon('sync', 18)} לנסות שוב</button><a class="oops-home" href="#/ops">לבית התפעול</a></div>`;
    return;
  }
  last = data; keep();
  paint(data, false);
}

// ---------- לשונית "ענפים" (טלפון, שותפים): כל ענף והמסכים שבו ----------
export function renderBranches(el) {
  const B = myBranches();
  el.innerHTML = `<header class="phead"><h1>ענפים</h1></header><div class="stack lg mg-brs">${B.map(b => `<section><h3 class="sh"><span class="mic">${icon(b.ic, 18)}</span>${b.t}</h3>
    <div class="menu">${b.items.map(([h, t, ic]) => `<a class="lrow" href="${h}"><span class="mic">${icon(ic, 20)}</span><span class="grow"><b>${t}</b></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div></section>`).join('')}</div>`;
}
