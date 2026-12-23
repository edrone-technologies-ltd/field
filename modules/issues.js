// תקלות וחוסרים פתוחים (468): מסך אחד. קודם מה שחוסם עבודה (ציוד), אחר כך אתרים פעילים, ובסוף מה שנשאר מפרויקטים שהסתיימו, עם סגירה אחת לכולם.
// הקשה על שורה = חלון התקלה (תמונות, יום, פרויקט, "טופל"). שום דבר לא נמחק: סגירה נרשמת עם מי ומתי.
import { sb, state, isManager, sheet, icon, $, $$, esc, toast, haptic, backBtn, timeAgo } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { planned, planTxt, issCat, byCat } from '../lib/issue.js';

const OVER = 'הפרויקט הסתיים';
const ended = p => !!p && (!!p.closed_summary || /^(הסתיים|פיילוט הסתיים)/.test(p.status_label || ''));
const short = n => String(n || '').replace(/^[^—]*—\s*/, '') || n || '';
export async function renderIssues(el) {
  el.innerHTML = `<header class="phead">${backBtn('#/')}<h1 class="grow">תקלות פתוחות</h1></header><div id="isb" class="stack lg"><div class="skel"></div></div>`;
  const [a, b] = await Promise.all([
    sb.from('issues').select('*,projects(name,status_label,closed_summary),equipment:equipment_id(name,kind)')   // שני קשרים לציוד (גם grounded_by_issue): חייבים לציין
      .eq('status', 'open').order('created_at', { ascending: false }),
    isManager() ? sb.from('missing_items').select('id,item,qty,created_at,work_day_id,work_days(day,projects(name,status_label,closed_summary))').eq('status', 'open').order('created_at', { ascending: false }) : { data: [] },
  ]);
  const box = $('#isb', el); if (!box) return;
  const again = () => { if (box.isConnected) renderIssues(el); };
  if (a.error || b.error) { box.innerHTML = `<div class="empty-card oops"><span class="ei">${icon('alert', 24)}</span><span><b>התקלות לא נטענו</b><small>${esc(errText(a.error || b.error, 'לנסות שוב בעוד רגע'))}</small></span></div><button class="btn primary block" id="isre">לנסות שוב</button>`; $('#isre', box).onclick = again; return; }
  const I = (a.data || []).map(i => ({ ...i, m: false, p: i.projects, sub: i.equipment?.name || short(i.projects?.name) }));
  const M = (b.data || []).map(m => ({ id: m.id, m: true, body: `חסר: ${m.item}${m.qty > 1 ? ' ×' + m.qty : ''}`, created_at: m.created_at, p: m.work_days?.projects, sub: short(m.work_days?.projects?.name), href: m.work_day_id ? '#/day/' + m.work_day_id : '' }));
  const crit = i => i.severity === 'critical' || i.severity === 'high' || i.grounds;
  const G = { eq: [], site: [], old: [], plan: [] };
  // ציוד, בטיחות, קריטי או בדיקה שמחכה להחלטה לעולם לא בסגירה המרוכזת: תקלה בכלי נשארת גם אחרי שהפרויקט נגמר
  for (const i of [...I, ...M]) (!i.m && planned(i) ? G.plan : i.kind === 'equipment' || i.equipment_id ? G.eq : ended(i.p) && !crit(i) && i.kind !== 'safety' && i.kind !== 'near_miss' && !i.prestart ? G.old : G.site).push(i);
  G.eq.sort((x, y) => crit(y) - crit(x)); G.site.sort((x, y) => crit(y) - crit(x));
  G.plan.sort((x, y) => x.plan_due < y.plan_due ? -1 : 1);
  const all = [...G.eq, ...G.site, ...G.plan, ...G.old], by = new Map(all.map(i => [i.id, i]));
  const row = i => `<div class="lrow is-r"><button type="button" class="grow is-o" data-is="${i.id}"><b>${esc(i.body || 'תקלה')}</b><small>${esc([planTxt(i), i.sub, timeAgo(i.created_at)].filter(Boolean).join(' · '))}</small></button>${crit(i) ? '<span class="pill bad">דחוף</span>' : ''}${isManager() ? `<button type="button" class="btn ghost sm" ${i.m || planned(i) ? `data-ok="${i.id}">${i.m ? 'סופק' : 'טופל'}` : `data-is="${i.id}">להחליט`}</button>` : ''}</div>`;
  const sec = (t, L, extra = '') => L.length ? `<section><div class="sh-row"><h3 class="sh">${t}</h3><span class="count">${L.length}</span></div>${extra}<div class="list">${L.map(row).join('')}</div></section>` : '';
  box.innerHTML = all.length ? byCat(G.eq, i => issCat(i, i.equipment)).map(([c, L]) => sec(c, L)).join('') + sec('באתרים', G.site) + sec('הוחלט, מחכות לתאריך', G.plan) + sec('מפרויקטים שהסתיימו', G.old, isManager() && G.old.length > 1 ? `<button type="button" class="btn block" id="isall">${icon('check', 18)} סגירת כל ה-${G.old.length}</button>` : '')
    : `<div class="empty-card"><span class="ei">${icon('check', 24)}</span><span><b>אין תקלות פתוחות</b></span></div>`;
  const closeOne = (i, res) => i.m ? sb.from('missing_items').update({ status: 'handled' }).eq('id', i.id).select('id')
    : sb.from('issues').update({ status: 'closed', resolution: res, closed_by: state.user.id, closed_at: new Date().toISOString() }).eq('id', i.id).eq('status', 'open').select('id');
  $$('[data-is]', box).forEach(x => x.onclick = () => { const i = by.get(x.dataset.is); if (i.m) { if (i.href) location.hash = i.href; return; } import('../lib/issue.js').then(m => m.openIssue(i, { after: again })); });
  $$('[data-ok]', box).forEach(x => x.onclick = async () => { const i = by.get(x.dataset.ok); if (x.disabled) return;
    if (i.prestart && !i.decision) return import('../lib/issue.js').then(m => m.openIssue(i, { after: again }));   // בדיקה לפני עבודה: צריך החלטה, לא "טופל"
    x.disabled = true; x.classList.add('busy');
    const { data, error } = await closeOne(i, 'טופל').then(r => r, e => ({ error: e }));
    if (error || !data?.length) { x.disabled = false; x.classList.remove('busy'); return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
    haptic('success'); toast('סומן', 1200, 'success'); again(); });
  const al = $('#isall', box);
  if (al) al.onclick = () => sheet(`<h3>לסגור ${G.old.length} תקלות?</h3><p class="muted">כולן מפרויקטים שהסתיימו. יירשם "${OVER}", והן יישארו בפרויקט.</p><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="isgo">סגירה</button></div>`, (s, close) => {
    $('#isgo', s).onclick = async e => { const k = e.currentTarget; if (k.disabled) return; k.disabled = true; k.classList.add('busy');
      const r = await Promise.all(G.old.map(i => closeOne(i, OVER).then(z => !z.error && !!z.data?.length, () => false))), n = r.filter(Boolean).length;
      close(); toast(n === r.length ? `נסגרו ${n}` : `נסגרו ${n} מתוך ${r.length}. לנסות שוב`, 2600, n === r.length ? 'success' : 'error'); again(); }; });
}
