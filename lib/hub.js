// 496 (אביחי 23/12): "בלחיצת כפתור לגשת לכל מקום בפרויקט". אותה שורת קיצורים בליד, באפיון ובפרויקט, וחיפוש אחד שמכיר את כל השמות של עבודה
// (שם הליד, שם האתר, הפרויקט, הלקוח, איש הקשר, הכתובת). מקור אחד: work_index. עותק בטלפון: נפתח מיד, גם בלי קליטה.
import { sb, state, $, $$, esc, icon, dm, isoDay, cache, can, sheet, navUrls, backBtn, isManager, isPartner, isRep, hasSales } from './core.js';

const CK = () => 'work_index:' + (state.user?.id || '');
let MEM = null, AT = 0, FOR = null, BUSY = null;
export async function loadHub({ fresh = false } = {}) {
  if (FOR !== state.user?.id) { MEM = null; AT = 0; FOR = state.user?.id; BUSY = null; }
  if (!MEM) MEM = (await cache.get(CK()).catch(() => null)) || null;
  if (MEM && !fresh && Date.now() - AT < 6e4) return MEM;
  const me = FOR;
  BUSY ||= sb.rpc('work_index').then(({ data, error }) => { if (error || !Array.isArray(data)) throw error || new Error('work_index'); if (me === state.user?.id) { MEM = data; AT = Date.now(); cache.set(CK(), data).catch(() => {}); } return data; }).finally(() => { BUSY = null; });
  return MEM && !fresh ? (BUSY.catch(() => {}), MEM) : BUSY.catch(e => { if (MEM) return MEM; throw e; });
}
const nz = s => String(s || '').toLowerCase().replace(/["'׳״`]/g, '').replace(/[\-–—.,()·:/]/g, ' ').replace(/\s+/g, ' ').trim();
const short = t => String(t || '').split(':')[0].replace(/\s*\([^)]*$/, '').trim();
export const nameOf = r => short(r.t) || r.sn || '';
const hay = r => r._h ||= ' ' + nz([r.t, r.sn, r.cl, r.cn, r.addr, ...(r.pr || []).map(p => p.n)].join(' ')) + ' ' + String(r.ph || '').replace(/\D/g, '').replace(/^972/, '0');
// כל מילה חייבת להופיע, בכל סדר ומכל השמות. מספר = מילה שלמה ("7" לא מוצא 2017), אלא אם זה טלפון
export function hubFind(rows, q) {
  const W = nz(q).split(' ').filter(Boolean); if (!W.length) return [];
  const ok = (h, w) => /^\d{1,4}$/.test(w) ? h.includes(' ' + w + ' ') || h.includes(' ' + w) && w.length > 2 : h.includes(w) || (w.length > 3 && /^[והבלמש]/.test(w) && h.includes(' ' + w.slice(1)));
  const rank = r => { const n = ' ' + nz(nameOf(r) + ' ' + (r.sn || '')); return (W.every(w => n.includes(w)) ? 0 : 2) + (n.startsWith(' ' + W[0]) ? 0 : 1) + (r.stage === 'lost' ? 4 : 0); };
  return rows.filter(r => { const h = hay(r); return W.every(w => ok(h, w)); }).sort((a, b) => rank(a) - rank(b) || String(b.at || '').localeCompare(String(a.at || '')));
}
const ST = { new: 'ליד חדש', contact: 'בקשר', survey_wait: 'ממתין לסיור', spec_done: 'אופיין', sub_quote: 'הצעת קבלן משנה', pilot_wait: 'החלטה על פיילוט', pilot_ok: 'פיילוט אושר', pilot_done: 'פיילוט בוצע', quote_sent: 'הצעה נשלחה', discuss: 'במשא ומתן', hold: 'בהמתנה', won: 'נסגר', handed: 'בתפעול', lost: 'לא נסגר' };
export const specDone = r => !!r.spec && r.spec.n > 0 && r.spec.dn === r.spec.n;
const day = v => v ? dm(String(v).length > 10 ? isoDay(new Date(v)) : v) : '';
const seesOpp = r => r.opp && (hasSales() || isPartner() || isRep());
const needQuote = r => specDone(r) && !r.q?.at && !['lost', 'won', 'handed', 'hold'].includes(r.stage);
// הדברים של עבודה אחת. here = המסך שבו נמצאים, לא מקשרים אליו
export function hubLinks(r, here = '') {
  const L = [], sp = r.spec, prs = r.pr || [], p = prs[0];
  const where = r.addr || r.sn || nameOf(r);
  if (r.lat || r.addr || r.sn) L.push({ k: 'nav', ic: 'pin', t: 'ניווט', s: r.lat ? 'Waze · Maps' : 'לפי הכתובת', run: () => navSheet(r, where) });
  if (r.ph && here !== 'opp') L.push({ k: 'call', ic: 'send', t: 'ללקוח', s: String(r.cn || r.cl || '').split(' ')[0], run: () => callSheet(r) });
  if (r.slug && can('specs') && here !== 'site') L.push({ k: 'spec', ic: 'clipboard', t: 'אפיון', s: specDone(r) ? ['בוצע ' + day(sp.at), sp.days ? `${Math.ceil(sp.days - 1e-3)} ימים` : ''].filter(Boolean).join(' · ') : sp?.dr || sp?.dn ? 'בתהליך' : r.visit ? 'סיור ' + day(r.visit) : 'טרם בוצע', on: specDone(r), href: sp?.b && specDone(r) ? `#/b/${r.slug}/${sp.b}` : `#/site/${r.slug}` });
  if (seesOpp(r)) {
    if (here !== 'opp') L.push({ k: 'opp', ic: 'activity', t: 'ליד', s: ST[r.stage] || '', href: '#/opp/' + r.opp });
    if (r.q?.at || needQuote(r)) L.push({ k: 'quote', ic: 'report', t: 'הצעת מחיר', s: r.q?.at ? 'נשלחה ' + day(r.q.at) : 'עוד לא נשלחה', on: !!r.q?.at, warn: !r.q?.at, ...(here === 'opp' ? { to: 'quote' } : { href: '#/opp/' + r.opp + '/quote' }) });
  }
  if (p && can('projects') && here !== 'proj') L.push({ k: 'proj', ic: 'folder', t: p.e === 'פיילוט' ? 'פיילוט' : 'פרויקט', s: prs.length > 1 ? `${prs.length} פרויקטים` : p.s || '', ...(prs.length > 1 ? { run: () => pickProj(r) } : { href: '#/p/' + p.id }) });
  return L;
}
const go = u => window.open(u, '_blank', 'noopener');
function navSheet(r, where) { const u = navUrls(r.lat, r.lng, where); if (!u) return;
  sheet(`<h3>ניווט</h3><p class="muted">${esc([nameOf(r), where].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '))}</p>${r.lat ? '' : '<p class="muted small">המיקום המדויק עוד לא נשמר. הניווט לפי מה שכתוב.</p>'}<div class="row-btns"><a class="btn primary" href="${esc(u.waze)}" target="_blank" rel="noopener" data-close>Waze</a><a class="btn ghost" href="${esc(u.maps)}" target="_blank" rel="noopener" data-close>Google Maps</a></div>`); }
function callSheet(r) { const d = String(r.ph).replace(/\D/g, '').replace(/^972/, '0');
  sheet(`<h3>${esc(r.cn || r.cl || nameOf(r))}</h3><p class="muted"><bdi dir="ltr" class="num">${esc(d)}</bdi>${r.cn && r.cl ? ' · ' + esc(r.cl) : ''}</p><div class="row-btns"><a class="btn primary" href="tel:${esc(d)}" data-close>חיוג</a><a class="btn ghost" href="https://wa.me/${esc(d.replace(/^0/, '972'))}" target="_blank" rel="noopener" data-close>וואטסאפ</a></div>`); }
function pickProj(r) { sheet(`<h3>${esc(nameOf(r))}</h3><div class="list">${r.pr.map(p => `<a class="lrow" href="#/p/${esc(p.id)}" data-close><span class="grow"><b>${esc(p.n)}</b><small>${esc([p.e, p.s].filter(Boolean).join(' · '))}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('')}</div>`); }
const tile = (x, i) => { const b = `${icon(x.ic, 20)}<b>${esc(x.t)}</b><small>${esc(x.s || '')}</small>`, c = `hb-t${x.on ? ' on' : ''}${x.warn ? ' warn' : ''}`; return x.href ? `<a class="${c}" href="${esc(x.href)}" data-hk="${x.k}">${b}</a>` : `<button type="button" class="${c}" data-hi="${i}" data-hk="${x.k}">${b}</button>`; };
// sel: { opp } / { site } / { project }. extra: קיצורים של המסך עצמו (חלקים בתוך הפרויקט). onTo: לחיצה על חלק באותו מסך
export async function hubStrip(box, sel, { here = '', extra = [], onTo = null } = {}) {
  if (!box) return;
  const find = R => (R || []).find(r => sel.opp ? r.opp === sel.opp : sel.site ? r.site === sel.site : (r.pr || []).some(p => p.id === sel.project));
  const paint = r => { if (!box.isConnected) return; const L = [...(r ? hubLinks(r, here) : []), ...(typeof extra === 'function' ? extra(r) : extra)]; box.hidden = !L.length;
    box.innerHTML = `<nav class="hb" aria-label="כל מה ששייך לעבודה הזו">${L.map(tile).join('')}</nav>`;
    $$('[data-hi]', box).forEach(b => b.onclick = () => { const x = L[+b.dataset.hi]; x.run ? x.run() : onTo?.(x.to); }); };
  const a = await loadHub().catch(() => null); let r = find(a); paint(r);
  if (navigator.onLine && (!r || Date.now() - AT > 6e4)) { const b = await loadHub({ fresh: true }).catch(() => null); if (b) paint(find(b)); }
}
// ---------- #/find: שדה אחד לכל המערכת ----------
const row = r => { const L = hubLinks(r).filter(x => x.k !== 'call' || isManager() || isRep()), sub = [r.sn && nz(r.sn) !== nz(nameOf(r)) ? r.sn : '', r.cl && nz(r.cl) !== nz(nameOf(r)) ? r.cl : ''].filter(Boolean).join(' · ');
  return `<article class="card hb-r" data-k="${esc(r.k)}"><b>${esc(nameOf(r))}</b>${sub ? `<small class="muted">${esc(sub)}</small>` : ''}<nav class="hb">${L.map(tile).join('')}</nav></article>`; };
export async function renderFind(el) {
  const q0 = sessionStorage.getItem('edrone-find') || '';
  el.innerHTML = `<header class="phead">${backBtn('#/')}<h1>חיפוש</h1></header><input type="search" class="search" id="hq" value="${esc(q0)}" placeholder="שם, לקוח, כתובת או טלפון" autocomplete="off" aria-label="חיפוש עבודה"><div id="hl" class="stack"><div class="skel"></div></div>`;
  const box = $('#hl', el), inp = $('#hq', el); let R = null, err = false;
  const list = (t, L) => L.length ? `<section class="stack tight"><h3 class="sh">${t}</h3>${L.map(row).join('')}</section>` : '';
  const draw = () => { if (!box.isConnected) return; const q = inp.value.trim(); sessionStorage.setItem('edrone-find', q);
    if (!R) { box.innerHTML = err ? '<div class="empty-line">לא נטען. לנסות שוב כשיש קליטה</div>' : '<div class="skel"></div>'; return; }
    const F = q ? hubFind(R, q).slice(0, 25) : null, since = new Date(Date.now() - 14 * 864e5).toISOString(), rec = R.filter(r => specDone(r) && r.spec.at >= since).sort((a, b) => b.spec.at.localeCompare(a.spec.at));
    const nq = rec.filter(r => seesOpp(r) && needQuote(r));
    box.innerHTML = F ? (F.length ? `<div class="stack tight">${F.map(row).join('')}</div>` : '<div class="empty-line">לא נמצא. אפשר לנסות מילה אחת, שם לקוח או רחוב</div>')
      : list('אופיינו ומחכים להצעה', nq) + list('אופיינו בשבועיים האחרונים', rec.filter(r => !nq.includes(r)).slice(0, 10)) || '<div class="empty-line">שם, לקוח, כתובת או טלפון</div>';
    $$('.hb-r', box).forEach(c => { const r = R.find(x => x.k === c.dataset.k), L = hubLinks(r).filter(x => x.k !== 'call' || isManager() || isRep()); $$('[data-hi]', c).forEach(b => b.onclick = () => L[+b.dataset.hi].run?.()); }); };
  inp.oninput = draw; if (matchMedia('(pointer:fine)').matches) inp.focus();
  R = await loadHub().catch(() => { err = true; return null; }); draw();
  if (R && navigator.onLine && Date.now() - AT > 6e4) { const b = await loadHub({ fresh: true }).catch(() => null); if (b && b !== R) { R = b; draw(); } }
}
