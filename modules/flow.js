// לוח העבודה (db/459, אביחי 20/12): כל עבודה ככרטיס אחד, מהפנייה עד התשלום, בעמודה של המצב האמיתי שלה.
// לא גוררים: הכרטיס עובר לבד כשהצעד נעשה. נגיעה = המקום שבו עושים את הצעד. הסינון הוא "אצל מי", כי זו השאלה ששואלים בוואטסאפ.
// מחשב: עמודות (ריקה = צרה). טלפון: שמונה משבצות עם מספר, והכרטיסים של המצב שנבחר מתחתיהן.
import { sb, state, $, $$, esc, icon, isoDay, skeleton, noteErr, haptic } from '../lib/core.js';

export const COLS = [['lead', 'פנייה'], ['survey', 'סיור ואפיון'], ['pilot', 'פיילוט'], ['quote', 'להוציא הצעה'], ['client', 'אצל הלקוח'], ['plan', 'לתאם עבודה'], ['work', 'בעבודה'], ['money', 'חשבונית ותשלום']];
const TOP = 6, HTOP = 3, wide = () => innerWidth >= 900;
const days = t => Math.max(0, Math.round((new Date(isoDay() + 'T12:00') - new Date(isoDay(new Date(t)) + 'T12:00')) / 864e5));
const age = t => { if (!t) return ''; const n = days(t); return n === 0 ? 'מהיום' : n === 1 ? 'מאתמול' : `${n} ימים`; };
const LK = () => 'edrone-flow:' + (state.user?.id || '');
const recall = () => { if (!D) try { const v = JSON.parse(localStorage.getItem(LK()) || 'null'); if (v?.d?.cards && Date.now() - v.at < 3 * 864e5) D = v.d; } catch { /* */ } return D; };   // 23/12: מוצג מיד מהטלפון, ומתחדש
let D = null; const V = { who: 'all', col: null, more: new Set() };

async function load() {
  const { data, error } = await sb.rpc('flow_board').then(r => r, e => ({ error: e }));
  if (error || !Array.isArray(data?.cards)) { if (error && !['PGRST202', '42501'].includes(error.code)) noteErr(error, 'flow'); return null; }
  try { localStorage.setItem(LK(), JSON.stringify({ at: Date.now(), d: data })); } catch { /* */ }
  return (D = data);
}
const mine = (x, w) => w === 'all' || x.who.some(p => p.id === w);
const card = x => `<a class="fl-c${x.late ? ' late' : ''}" href="${esc(x.u)}"><b>${esc(x.t)}</b><span class="fl-w">${esc(x.w)}</span>
  <span class="fl-f"><span class="fl-p${x.who.some(p => p.id === state.user?.id) ? ' me' : ''}">${esc(x.who.length ? x.who.some(p => p.id === state.user?.id) ? 'אצלי' : x.who.slice(0, 2).map(p => p.n).join(', ') : 'בלי אחראי')}</span>${x.s || x.late ? `<small class="fl-age${x.late ? ' late' : ''}">${x.late ? 'מתעכב' : ''}${x.late && x.s ? ' · ' : ''}${x.s ? esc(age(x.s)) : ''}</small>` : ''}</span></a>`;
const stack = (k, L) => { const top = V.home ? HTOP : TOP, all = V.more.has(k) || L.length <= top + 1; return `${(all ? L : L.slice(0, top)).map(card).join('') || '<p class="fl-e">אין כאן כרגע</p>'}${all ? '' : `<button type="button" class="fl-m" data-more="${k}">עוד ${L.length - top}</button>`}`; };

function paint(box, home = false) {
  V.home = home;
  const me = state.user?.id, P = new Map();
  for (const x of D.cards) for (const p of x.who) P.set(p.id, { n: p.id === me ? 'אצלי' : p.n, c: (P.get(p.id)?.c || 0) + 1 });
  if (V.who !== 'all' && !P.has(V.who)) V.who = 'all';
  const ppl = [...P].sort((a, b) => (b[0] === me) - (a[0] === me) || b[1].c - a[1].c), L = D.cards.filter(x => mine(x, V.who)), by = k => L.filter(x => x.c === k);
  const used = COLS.filter(([k]) => D.cards.some(x => x.c === k)); if (!V.col || !COLS.some(c => c[0] === V.col)) V.col = (COLS.find(([k]) => by(k).some(x => x.late)) || used[0] || COLS[0])[0];
  const chips = ppl.length > 1 ? `<div class="chips fl-who" role="group" aria-label="אצל מי"><button type="button" class="chip" data-who="all" aria-pressed="${V.who === 'all'}">כולם ${D.cards.length}</button>${ppl.map(([id, p]) => `<button type="button" class="chip" data-who="${esc(id)}" aria-pressed="${V.who === id}">${esc(p.n)} ${p.c}</button>`).join('')}</div>` : '';
  if (wide()) box.innerHTML = `${chips}<div class="fl-b">${COLS.map(([k, t]) => { const C = by(k), n = C.filter(x => x.late).length; return `<section class="fl-col${C.length ? '' : ' nil'}" data-col="${k}" aria-label="${t}"><h3><span>${t}</span><b>${C.length}</b></h3>${C.length ? `${n ? `<small class="fl-l">${n === 1 ? 'אחד מתעכב' : `${n} מתעכבים`}</small>` : ''}<div class="fl-s">${stack(k, C)}</div>` : ''}</section>`; }).join('')}</div>`;
  else if (home) box.innerHTML = `<nav class="fl-t" aria-label="מצב">${COLS.map(([k, t]) => { const C = D.cards.filter(x => x.c === k); return `<a href="#/flow/${k}" class="${C.length ? '' : 'nil'}"><b>${C.length}${C.some(x => x.late) ? '<i aria-label="יש מתעכבים"></i>' : ''}</b><span>${t}</span></a>`; }).join('')}</nav>`;   // טלפון, בבית: רק המספרים. הכרטיסים במסך הלוח
  else box.innerHTML = `${chips}<div class="fl-t" role="tablist" aria-label="מצב">${COLS.map(([k, t]) => { const C = by(k); return `<button type="button" role="tab" data-tab="${k}" aria-selected="${V.col === k}" class="${C.length ? '' : 'nil'}"><b>${C.length}${C.some(x => x.late) ? '<i aria-label="יש מתעכבים"></i>' : ''}</b><span>${t}</span></button>`; }).join('')}</div><div class="fl-s" role="tabpanel">${stack(V.col, by(V.col))}</div>`;
  const again = () => { haptic('tap'); paint(box, home); };
  $$('[data-who]', box).forEach(b => b.onclick = () => { V.who = b.dataset.who; V.more.clear(); V.col = wide() ? V.col : by(V.col).some(x => mine(x, V.who)) ? V.col : null; again(); });
  $$('[data-tab]', box).forEach(b => b.onclick = () => { V.col = b.dataset.tab; again(); $(`[data-tab="${V.col}"]`, box)?.focus({ preventScroll: true }); });
  $$('[data-more]', box).forEach(b => b.onclick = () => { V.more.add(b.dataset.more); again(); });
}
// בבית: אותו לוח, תחת כותרת. אין פונקציה בשרת / אין הרשאה / אין כרטיסים = בלי כלום
export async function flowBlock(box) {
  if (!box) return; const go = () => { box.innerHTML = '<div class="sh-row"><h2 class="sh">איפה כל עבודה עומדת</h2></div><div class="fl"></div>'; paint($('.fl', box), true); };
  if (recall()?.cards.length) go();
  const d = await load(); if (box.isConnected && d?.cards.length) go();
}
export async function renderFlow(el, col) {
  if (COLS.some(c => c[0] === col)) { V.col = col; V.who = 'all'; }
  recall(); el.innerHTML = `<header class="phead"><h1>איפה כל עבודה עומדת</h1></header><div class="fl fl-page">${D ? '' : skeleton('list')}</div>`;
  const box = $('.fl', el); if (D) paint(box);
  const d = await load(); if (!box.isConnected) return;
  if (d) paint(box); else if (!D) box.innerHTML = `<div class="empty-line">${navigator.onLine ? 'הלוח לא נטען' : 'אין קליטה כרגע'}</div>`;
}
