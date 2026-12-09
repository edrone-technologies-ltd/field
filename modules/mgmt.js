// מסך ההנהלה (rc185, מהדורת מכירות 4): הבית של השותפים. למעלה "מחכה להחלטה שלך" (רק החלטות), מתחת שורה לכל ענף
// (מספר מפתח אחד, שורה שנייה רק בחריג, לחיצה נכנסת לענף), ולמטה השבוע מול שבוע שעבר. נתונים: mgmt_overview() (db/310), קריאה אחת.
// ליים אחד במסך: הכפתור של ההחלטה הראשונה. אדום רק לבעיה אמיתית (תקלה קריטית, יום בלי צוות, רחפן מקורקע, תוקף שפג).
// גם #/branches: לשונית "ענפים" בטלפון — כל הענפים והמסכים שבהם, מתוך lib/branches.js.
import { sb, state, $, esc, icon, initials, HE_DOW, dm, skeleton, noteErr, haptic, toast } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { myBranches } from '../lib/branches.js';
import { KIND } from '../lib/trials.js';

const CK = () => 'edrone-mg:' + (state.user?.id || '');
const first = n => (n || '').split(' ')[0];
const N = n => `<bdi dir="ltr" class="num">${Number(n || 0).toLocaleString('he-IL')}</bdi>`;
// ₪ מקוצר: 1.3M / 44K / 256. בלי הרשאה השרת מחזיר null, ואז לא מוצג כלום
const ILS = v => { if (v == null) return ''; const x = Number(v), a = Math.abs(x);
  const s = a >= 1e6 ? (x / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? Math.round(x / 1e3) + 'K' : Math.round(x).toLocaleString('he-IL');
  return `<bdi dir="ltr" class="num">₪${s}</bdi>`; };
const greet = h => h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';

// ---------- מחכה להחלטה שלך ----------
const ORDER = { pilot: 0, close: 1, tender: 2, purchase: 3, expense: 4, morning: 5 };
function decText(d) {
  switch (d.k) {
    case 'pilot': { const mi = (Array.isArray(d.miss) ? d.miss : []).map(x => x.label || x.code).join(' · ');   // v181: מחובר לניסיון (trials, rc184)
      return [esc(d.t), [KIND[d.kind] || 'פיילוט', mi ? 'חסר: ' + esc(mi) : 'לאשר או לדחות'].join(' · ')]; }
    case 'close': return [esc(d.t), 'סגירה בלי חתימת לקוח' + (d.s ? ' · ' + esc(d.s) : '')];
    case 'tender': return [esc(d.t), `מכרז · ניגשים? הגשה <bdi dir="ltr" class="num">${dm(d.due)}</bdi>`];
    case 'purchase': return [`${N(d.n)} ${d.n === 1 ? 'בקשת רכש' : 'בקשות רכש'}`, Number(d.amt) > 0 ? ILS(d.amt) : 'לאישור'];
    case 'expense': return [`${N(d.n)} ${d.n === 1 ? 'הוצאה' : 'הוצאות'} לאישור`, Number(d.amt) > 0 ? ILS(d.amt) : ''];
    case 'morning': return [`${N(d.n)} הצעות מורנינג לשיוך`, 'לחבר כל הצעה לעסקה'];
    default: return [esc(d.t || ''), ''];
  }
}
function decisions(L) {
  const D = [...(L || [])].sort((a, b) => (ORDER[a.k] ?? 9) - (ORDER[b.k] ?? 9));
  const head = `<h2 class="sh mg-h">מחכה להחלטה שלך${D.length ? ` <span class="mg-n">${N(D.length)}</span>` : ''}</h2>`;
  if (!D.length) return `<section class="mg-dec" aria-label="מחכה להחלטה שלך">${head}<p class="mg-none">אין החלטות פתוחות</p></section>`;
  const row = (d, i) => { const [t, s] = decText(d);
    return i === 0
      ? `<div class="card mg-first"><a class="oprgo" href="${esc(d.href)}"><span class="grow"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span></a>${d.k === 'pilot' && d.trial && !(d.miss || []).length ? `<button type="button" class="btn primary sm" data-trok="${esc(d.trial)}">לאשר</button>` : `<a class="btn primary sm" href="${esc(d.href)}">לטפל</a>`}</div>`
      : `<a class="lrow mg-d" href="${esc(d.href)}"><span class="grow"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><span class="chev">${icon('chev', 16)}</span></a>`; };
  const top = D.slice(0, 4), more = D.slice(4);
  return `<section class="mg-dec" aria-label="מחכה להחלטה שלך">${head}<div class="stack">${top.map(row).join('')}
    ${more.length ? `<details class="mg-more"><summary class="lrow"><span class="grow"><b>עוד ${N(more.length)}</b></span><span class="chev">${icon('chev', 16)}</span></summary><div class="stack">${more.map((d, i) => row(d, i + 1)).join('')}</div></details>` : ''}</div></section>`;
}

// ---------- שורה לכל ענף: מספר מפתח + חריג (לכל היותר שניים). tone: bad = בעיה אמיתית, warn = שווה מבט ----------
const ex = (n, tone, t) => n > 0 ? { tone, t } : null;
const K = (...a) => a.filter(Boolean).map(x => `<span class="nw">${x}</span>`).join('<span class="sep" aria-hidden="true"> · </span>');
const ROW = {
  sales: s => ({
    key: s.open_value != null ? K(`${ILS(s.open_value)} אצל לקוחות`, `${N(s.open_quotes)} הצעות`) : K(`${N(s.open_quotes)} הצעות אצל לקוחות`),
    ex: [ex(s.big_no_next, 'warn', `${N(s.big_no_next)} עסקאות גדולות בלי צעד הבא`), ex(s.stale21, 'warn', `${N(s.stale21)} הצעות מעל 21 יום`)] }),
  ops: o => ({
    key: o.days_week ? K(`${N(o.days_week)} ימי שטח השבוע`, `מחר ${N(o.tomorrow)}`) : 'אין ימי שטח השבוע',
    ex: [ex(o.critical, 'bad', `${N(o.critical)} ${o.critical === 1 ? 'תקלה קריטית פתוחה' : 'תקלות קריטיות פתוחות'}`),
      ex(o.unstaffed_soon, 'bad', `${N(o.unstaffed_soon)} ימים קרובים בלי צוות מלא`),
      ex(o.unstaffed_soon ? 0 : o.unstaffed_week, 'warn', `${N(o.unstaffed_week)} ימים השבוע בלי צוות מלא`),
      ex(o.ended_open, 'warn', `${N(o.ended_open)} הסתיימו ולא נסגרו`)] }),
  money: m => ({
    key: m.unbilled ? K(`בוצע ולא חויב ${ILS(m.unbilled_value)}`, `${N(m.unbilled)} ${m.unbilled === 1 ? 'פרויקט' : 'פרויקטים'}`) : 'אין עבודות שממתינות לחיוב',
    ex: [ex(m.unbilled_unknown, 'warn', `${N(m.unbilled_unknown)} בלי סכום מההצעה`)] }),
  people: p => ({
    key: K(p.pending ? `${N(p.pending)} בקשות ממתינות` : 'אין בקשות ממתינות', p.out_today ? `${N(p.out_today)} בחופש היום` : ''),
    ex: [ex(p.pending_old, 'warn', `${N(p.pending_old)} ממתינות יותר מ-3 ימים`)] }),
  fleet: f => ({
    key: f.drones ? `<bdi dir="ltr" class="num">${f.ok}/${f.drones}</bdi> רחפנים כשירים` : 'אין רחפנים רשומים',
    ex: [ex(f.grounded, 'bad', `${N(f.grounded)} ${f.grounded === 1 ? 'מקורקע' : 'מקורקעים'}`), ex(f.service_due, 'warn', `${N(f.service_due)} לטיפול השבוע`)] }),
  purchase: p => ({
    key: p.low_stock ? `מלאי נמוך: ${N(p.low_stock)} ${p.low_stock === 1 ? 'פריט' : 'פריטים'}` : 'המלאי מעל המינימום',
    ex: [] }),
  safety: s => ({
    key: s.soon ? `${N(s.soon)} פגים בחודש הקרוב` : s.expired ? 'שאר המסמכים בתוקף לחודש הקרוב' : 'הכל בתוקף לחודש הקרוב',
    ex: [ex(s.expired, 'bad', `${N(s.expired)} ${s.expired === 1 ? 'פג תוקף' : 'פגו תוקף'}`)] }),
};
const DATA = { sales: 'sales', ops: 'ops', money: 'money_row', people: 'people', fleet: 'fleet', purchase: 'purchase', safety: 'safety' };
function rows(d) {
  return myBranches().map(b => {
    const v = d[DATA[b.k]]; if (!v || !ROW[b.k]) return '';
    const r = ROW[b.k](v), e = r.ex.filter(Boolean).slice(0, 2);
    const extra = b.k === 'ops' ? `<a class="mg-chip" href="#/dispatch">${icon('calendar', 16)}<span>לוח שיבוץ</span></a>` : '';   // טל: לחיצה אחת ללוח
    return `<div class="mg-row${e.some(x => x.tone === 'bad') ? ' has-bad' : ''}"><a class="mg-go" href="${b.home}" data-br="${b.k}">
      <span class="mic">${icon(b.ic, 20)}</span><span class="grow"><b>${b.t}</b><small class="mg-key">${r.key}</small>
      ${e.length ? `<small class="mg-ex">${e.map(x => `<span class="${x.tone}">${x.tone === 'bad' ? '<i class="dot bad" aria-hidden="true"></i>' : ''}${x.t}</span>`).join('<span class="sep" aria-hidden="true">·</span>')}</small>` : ''}</span>
      <span class="chev">${icon('chev', 16)}</span></a>${extra}</div>`;
  }).join('');
}
// ---------- השבוע מול שבוע שעבר: חץ ניטרלי (לא אדום / ירוק) ----------
function week(w) {
  const it = (t, p) => { if (!p) return ''; const [a, b] = p, d = a - b;
    return `<span class="mg-wk-it">${t} ${N(a)}${d ? ` <small class="muted">(<bdi dir="ltr">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</bdi>)</small>` : ''}</span>`; };
  const L = [it('ימי שטח', w?.field_days), it('לידים חדשים', w?.leads), it('זכיות', w?.wins)].filter(Boolean);
  return L.length ? `<section class="mg-wk"><h3 class="sh">השבוע מול שבוע שעבר</h3><p>${L.join('<span class="sep" aria-hidden="true">·</span>')}</p></section>` : '';
}

export async function renderMgmt(el) {
  const now = new Date(), me = state.profile || {};
  const head = `<header class="hhead"><div class="grow"><div class="eyebrow">יום ${HE_DOW[now.getDay()]}, ${now.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' })}</div><h1>${greet(now.getHours())}, ${esc(first(me.full_name))}</h1></div>
    <a class="avatar" href="#/menu" aria-label="החשבון שלי">${esc(initials(me.full_name))}</a></header>`;
  let cached = null; try { cached = JSON.parse(localStorage.getItem(CK()) || 'null'); } catch { /* */ }
  const paint = (d, stale) => {
    if (!el.isConnected) return;
    state.waitN = (d.decisions || []).length; dispatchEvent(new CustomEvent('edrone:wait', { detail: state.waitN }));   // התג באפליקציה ובסרגל = מספר ההחלטות
    el.innerHTML = `${head}<div class="mg">${decisions(d.decisions)}<section class="mg-br" aria-label="ענפים">${rows(d)}</section>${week(d.week)}
      ${stale ? `<p class="mg-stale">אין קליטה · נכון ל-<bdi dir="ltr" class="num">${new Date(d.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}</bdi></p>` : ''}</div>`;
    el.querySelector('.mg-br')?.addEventListener('click', e => { if (e.target.closest('a')) haptic('tap'); });
    // אישור הדגמה / פיילוט מהמסך: אותו RPC כמו בכרטיס העסקה (trial_approve). "לא מאשר" וסיבה: בכרטיס. חסר משהו = הכרטיס
    const ok = el.querySelector('[data-trok]');
    if (ok) ok.onclick = async () => { ok.disabled = true;
      const { data: r, error: er } = await sb.rpc('trial_approve', { p_trial: ok.dataset.trok });
      if (er || r?.ok === false) { ok.disabled = false; return toast(er ? errText(er, 'לא אושר') : 'חסר: ' + (r.missing || []).map(x => x.label || x.code).join(' · '), 3500, 'error'); }
      toast(r.project_id ? 'אושר · נפתח פרויקט לתפעול' : 'אושר · הפרויקט לא נפתח (חסר לקוח משלם)', 2600, 'success');
      try { localStorage.removeItem(CK()); } catch { /* */ }
      renderMgmt(el); };
  };
  if (cached) paint(cached, false); else el.innerHTML = `${head}${skeleton('home')}`;
  const { data, error } = await sb.rpc('mgmt_overview').then(r => r, e => ({ error: e }));
  if (error || !data) {
    if (error) noteErr(error, 'mgmt');
    if (cached) return paint(cached, true);
    el.innerHTML = `${head}<div class="oops" role="alert"><span class="oops-ic">${icon(navigator.onLine ? 'alert' : 'sync', 28)}</span><b>${navigator.onLine ? 'מסך ההנהלה לא נטען' : 'אין קליטה כרגע'}</b><button class="btn primary" data-retry>${icon('sync', 18)} לנסות שוב</button><a class="oops-home" href="#/ops">לבית התפעול</a></div>`;
    return;
  }
  try { localStorage.setItem(CK(), JSON.stringify(data)); } catch { /* */ }
  paint(data, false);
}

// ---------- לשונית "ענפים" (טלפון, שותפים): כל ענף והמסכים שבו ----------
export function renderBranches(el) {
  const B = myBranches();
  el.innerHTML = `<header class="phead"><h1>ענפים</h1></header><div class="stack lg mg-brs">${B.map(b => `<section><h3 class="sh"><span class="mic">${icon(b.ic, 18)}</span>${b.t}</h3>
    <div class="menu">${b.items.map(([h, t, ic]) => `<a class="lrow" href="${h}"><span class="mic">${icon(ic, 20)}</span><span class="grow"><b>${t}</b></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div></section>`).join('')}</div>`;
}
