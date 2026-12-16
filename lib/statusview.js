// מסך "מצב" לכל תחום (15/12): המצב עכשיו קודם, ואחריו מעט גרפים לפי נושא. אבני הבניין כאן, הנתונים אצל המסך. דוגמה מלאה: modules/sales-stats.js.
// כללים: כל מספר = קישור לרשימה שבה בדיוק אותו מספר שורות (data-n לבדיקה). פילוחים = כרטיס אחד עם מתג. רוב הנתון חסר = שורת gapRow אחת, לא עמודה ענקית.
// אדום רק לבעיה אמיתית. ציר הזמן משמאל לימין גם ב-RTL (כמו lib/viz.js). העיצוב ב-styles.css תחת .sx: המסך עוטף ב-<div class="sx"><div class="sx-an">…</div></div>.
// מחזירים מחרוזות HTML; תוויות (label, text) עוברות esc כאן, ושדות שמסומנים HTML (sub, note, v) מגיעים מוכנים. רק trend() נכתב לתוך אלמנט.
import { $$, esc, icon, isoDay } from './core.js';

export const PERIODS = [['3', '3 חודשים'], ['6', 'חצי שנה'], ['12', 'שנה'], ['all', 'הכל']];
export const months = n => { const d = new Date(), out = []; for (let i = n - 1; i >= 0; i--) out.push(isoDay(new Date(d.getFullYear(), d.getMonth() - i, 15)).slice(0, 7)); return out; };
export const periodFrom = p => p === 'all' || !p ? '' : months(+p)[0] + '-01';
const MON = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const monName = m => MON[+m.slice(5) - 1] + (m.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + m.slice(0, 4) : '');

export const n_ = v => `<bdi dir="ltr" class="sx-n">${esc(v)}</bdi>`;
export const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
export const med = a => { const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[k] : Math.round((s[k - 1] + s[k]) / 2); };
export const mostly = (n, tot) => tot >= 4 && n * 2 >= tot;   // רוב הנתון חסר
const GO = `<span class="go">${icon('chev', 14)}</span>`, DOWN = 'M12 5v14 M6 13l6 6 6-6';
export const nil = (t = 'אין נתונים בתקופה') => `<div class="nil">${esc(t)}</div>`;

// אריחי מצב: [{ k, label, v (HTML), n, href, note (HTML), tone: ''|'bad'|'up' }]. tone צובע את המספר (bad) או את ההערה (up)
export const tiles = T => `<div class="sx-kpis">${T.map(x => `<a class="sx-kpi${x.tone === 'bad' ? ' bad' : ''}" data-k="${esc(x.k)}" data-n="${x.n}" href="${esc(x.href)}"><small>${esc(x.label)}</small><b>${x.v ?? x.n}</b>${x.note ? `<span class="d${x.tone === 'up' ? ' up' : ''}">${x.note}</span>` : ''}</a>`).join('')}</div>`;
// שורת תוצאות קצרה (בתוך כרטיס): [{ k, label, v (HTML), n, href, note (HTML) }]
export const figures = T => `<div class="sx-figs">${T.map(x => `<a class="sx-fig" data-k="${esc(x.k)}" data-n="${x.n}" href="${esc(x.href)}"><b>${x.v ?? x.n}</b><span>${esc(x.label)}${x.note ? `<small>${x.note}</small>` : ''}</span></a>`).join('')}</div>`;
// כרטיס. w: '' (שליש) | 'w3' (חצי) | 'w6' (כל הרוחב). sub = HTML
export const panel = (k, title, body, { sub = '', w = 'w3' } = {}) => `<section class="sx-pnl ${w}" data-pnl="${esc(k)}"><header><h4>${esc(title)}</h4>${sub ? `<small>${sub}</small>` : ''}</header>${body}</section>`;
export const legend2 = (a, b) => `<span class="sx-lgd">${esc(a)}<i></i>${esc(b)}</span>`;   // "גדול · קטן", באותו סדר כמו המספרים בשורה
// מתג (תקופה, פילוח): כפתורים עם data-<attr>. opts = [[value, label]]
export const seg = (attr, opts, cur, label) => `<div class="sx-seg" role="group" aria-label="${esc(label)}">${opts.map(([v, l]) => `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${v === cur}">${esc(l)}</button>`).join('')}</div>`;
// בורר מסנן: <select data-sf="k">. opts = [[value, label]]
export const pick = (k, label, opts, cur) => `<label class="sx-fsel${cur ? ' on' : ''}"><span class="sx-fst">${esc(cur ? opts.find(o => o[0] === cur)?.[1] ?? cur : label)}</span>${icon('chev', 14)}<select data-sf="${esc(k)}" aria-label="${esc(label)}"><option value="">${esc(label)} · הכל</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
// שורה אחת למה שחסר או בלי תאריך. key / v = data-bar / data-v
export const gapRow = ({ key = '', v = '-', text, n, href }) => `<a class="sx-gapr" data-bar="${esc(key)}" data-v="${esc(v)}" data-n="${n}" href="${esc(href)}"><span class="k">${text}</span>${GO}</a>`;

// משפך: [{ k, label, n, href, won }]. אחוז = כמה מהשלב הקודם המשיכו; רק הנפילה הגדולה מודגשת (מ-3 ומעלה)
export function funnel(F) {
  if (!F.length || !F[0].n) return nil();
  const cv = F.map((x, i) => i ? pct(x.n, F[i - 1].n) : 100), worst = F.reduce((w, x, i) => i && F[i - 1].n >= 3 && (w < 0 || cv[i] < cv[w]) ? i : w, -1);
  return `<div class="sx-fnl">${F.map((x, i) => `${i && F[i - 1].n ? `<div class="sx-fnc${i === worst && cv[i] < 100 ? ' drop' : ''}">${icon(DOWN, 12)}<span>${n_(cv[i] + '%')} ממשיכים</span></div>` : ''}<a class="sx-fnr${x.won ? ' won' : ''}" style="--i:${i}" data-fn="${esc(x.k)}" data-n="${x.n}" href="${esc(x.href)}"><span class="k">${esc(x.label)}</span><span class="tk"><b style="--p:${pct(x.n, F[0].n)}%"></b></span><span class="v">${x.n}</span>${GO}</a>`).join('')}</div>`;
}
// עמודות לחיצות: [{ v, label, n, big, small, href, aria, cls }]. n = כמה שורות נפתחות · big = המספר הגדול והעמודה (ברירת מחדל n) · small = המספר הקטן
// cls: '' | 'unk' (לא ידוע) | 'stuck' (אדום). tone: '' | 'lost' | 'time'. more = כמה להציג לפני "עוד N" (data-more=key; המסך מצייר שוב עם more: Infinity)
// fmt(v) = תצוגת המספר הגדול (HTML, למשל סכום) → עמודת מספר ברוחב חופשי
export function bars(key, R, { more = 6, tone = '', fmt } = {}) {
  if (!R.length) return nil();
  const val = x => x.big ?? x.n, mx = Math.max(1, ...R.map(val)), n = R.length <= more + 1 ? R.length : more;
  return `<div class="sx-hb ${tone}${fmt ? ' wide' : ''}">${R.slice(0, n).map(x => `<a class="sx-hbr${x.cls ? ' ' + x.cls : ''}" data-bar="${esc(key)}" data-v="${esc(x.v)}" data-n="${x.n}" href="${esc(x.href)}"${x.aria ? ` aria-label="${esc(x.aria)}"` : ''}><span class="k">${esc(x.label)}</span><span class="tk"><b style="--p:${pct(val(x), mx)}%"></b></span><span class="v">${fmt ? fmt(val(x)) : val(x)}<small>${esc(x.small ?? '')}</small></span>${GO}</a>`).join('')}${n < R.length ? `<button type="button" class="sx-hbmore" data-more="${esc(key)}">עוד ${n_(R.length - n)}</button>` : ''}</div>`;
}
// מגמה חודשית. S = [{ k: 'o'|'w'|'l' (כחול / ירוק / אפור מקווקו), label, vals }]. tip(חודש) = [{ k, label, n, href, v? }] (n = כמה שורות נפתחות, v = HTML להצגה במקומו) + אפשר extra (HTML). הראשונה מקבלת מספרים מעל הנקודות
// fmt(v) = טקסט מעל הנקודות ובתיאור · name(m) = שם התקופה · xl(m) = תווית הציר. ברירת המחדל: חודשים ('2026-12'); אפשר גם שבועות
export const trendBox = S => `<div class="sx-lg2">${S.map(s => `<span class="${s.k}"><i></i>${esc(s.label)}</span>`).join('')}</div><div data-trend></div><div class="sx-trtip" data-tip></div>`;
export function trend(box, { M, S, cur, label, tip, extra = '', onPick, fmt = v => v, name = monName, xl = m => `${+m.slice(5)}.${m.slice(2, 4)}` }) {
  const el = box.querySelector('[data-trend]'), tp = box.querySelector('[data-tip]'); if (!el) return;
  const showTip = () => { tp.innerHTML = `<b>${esc(name(cur))}</b>${tip(cur).map(x => x.n ? `<a class="sx-tpl ${x.k}" data-tip-ev="${x.k}" data-n="${x.n}" href="${esc(x.href)}"><i></i>${esc(x.label)} ${x.v ?? n_(x.n)}</a>` : `<span class="sx-tpl ${x.k} z"><i></i>${esc(x.label)} ${n_(0)}</span>`).join('')}${extra}`; };
  const w = Math.max(260, el.clientWidth || 320), h = document.body.classList.contains('ws') ? 230 : 160, pb = 18, pt = 16, mx = Math.max(1, ...S.flatMap(s => s.vals)), bw = w / M.length;
  const x = i => +(bw * (i + .5)).toFixed(1), y = v => +(h - pb - v / mx * (h - pb - pt)).toFixed(1), R = [...S].reverse(), top = S[0];
  el.innerHTML = `<svg class="sx-trend" viewBox="0 0 ${w} ${h}" role="group" aria-label="${esc(label)}">${M.map((m, i) => `<rect class="hit" x="${(bw * i).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${h}" rx="8" tabindex="0" role="button" data-mo="${m}" aria-pressed="${m === cur}" aria-label="${esc(name(m))}: ${S.map(s => `${esc(s.label)} ${esc(fmt(s.vals[i]))}`).join(', ')}"/>`).join('')}
    <line class="base" x1="0" x2="${w}" y1="${h - pb}" y2="${h - pb}"/>${R.map(s => `<path class="ln ${s.k}" d="${s.vals.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('')}"/>`).join('')}
    ${R.map(s => s.vals.map((v, i) => v ? `<circle class="pt ${s.k}" cx="${x(i)}" cy="${y(v)}" r="4"/>` : '').join('')).join('')}
    ${M.map((m, i) => `<text class="xl${m === cur ? ' cur' : ''}" x="${x(i)}" y="${h - 4}" text-anchor="middle">${esc(xl(m))}</text>${top.vals[i] ? `<text class="vl" x="${x(i)}" y="${y(top.vals[i]) - 8}" text-anchor="middle">${esc(fmt(top.vals[i]))}</text>` : ''}`).join('')}</svg>`;
  const hits = $$('.hit', el), lbl = $$('.xl', el);
  hits.forEach(r => { const f = () => { cur = r.dataset.mo; hits.forEach(z => z.setAttribute('aria-pressed', z === r)); lbl.forEach((t, i) => t.classList.toggle('cur', M[i] === cur)); showTip(); onPick?.(cur); };
    r.onclick = f; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; });
  showTip();
}
// רוחב שהשתנה (סיבוב טלפון, קיפול סרגל): ציור מחדש. נעצר לבד כשהמסך הוחלף
export function onResize(box, draw) { let w0 = box.clientWidth; const ro = new ResizeObserver(() => { if (!box.isConnected) return ro.disconnect(); if (Math.abs(box.clientWidth - w0) > 8) { w0 = box.clientWidth; draw(); } }); ro.observe(box); }
