// "לזרוק משימה" (rc176): הכפתור + בכל מסך פותח שדה אחד בפוקוס. Enter = נשמר. קיצורים (quick.js) הופכים לשבבים שנמחקים בנגיעה.
// ההקשר נלקח מהמסך הנוכחי (ליד / לקוח / אתר / פרויקט) כשבב נוסף. השמירה דרך התור (enqueue) — עובדת גם בלי קליטה, לפי הסדר.
// הפעולות הקודמות של + (סיכום היום, תקלה, הוצאה…) נשארות כשבבים קטנים בראש החלון — מעל המקלדת, גם כשהשדה בפוקוס.
// sheet() והפוקוס רצים סינכרונית בתוך הלחיצה — אחרת באייפון המקלדת לא נפתחת.
import { sb, state, can, isPartner, isLeanRep, enqueue, sheet, cache, $, $$, esc, icon, initials, toast, haptic, noteErr } from './core.js';
import { parseQuick, dropToken, ilToday, dueLabel } from './quick.js';
import { addMic } from './mic.js';

const ADD = { daily: ['report', 'סיכום היום'], issue: ['alert', 'תקלה'], expense: ['receipt', 'הוצאה'], spec: ['clipboard', 'אפיון'], signoff: ['pen', 'החתמת לקוח'], visit: ['users', 'ביקור'], summary: ['activity', 'סיכום פרויקט'] };
const CTX = { opp: ['activity', 'ליד'], client: ['users', 'לקוח'], site: ['pin', 'אתר'], p: ['folder', 'פרויקט'] };

let PEOPLE = null, CLIENTS = null;
async function lists() {
  const c = PEOPLE ? null : await cache.get('cap-lists').catch(() => null);
  if (c && !PEOPLE) { PEOPLE = c.p || []; CLIENTS = c.c || []; }
  try {
    const [{ data: p }, { data: k }] = await Promise.all([
      sb.from('profiles').select('id,full_name').eq('is_active', true),
      sb.from('clients').select('id,name').is('archived_at', null).limit(3000),
    ]);
    if (p) { PEOPLE = p.filter(x => x.full_name); CLIENTS = k || CLIENTS || []; cache.set('cap-lists', { p: PEOPLE, c: CLIENTS }).catch(() => {}); }
  } catch { /* בלי קליטה: מהפעם הקודמת */ }
  PEOPLE ||= []; CLIENTS ||= [];
}

// הקשר מהנתיב. השם מהכותרת של המסך מיד, ומהשרת כשמגיע
function routeCtx() {
  const h = (location.hash || '#/').replace(/^#\/?/, '').split('/'), id = h[1] || '';
  const k = h[0], ok = /^[0-9a-f-]{36}$/.test(id);
  if (!CTX[k] || (k !== 'site' && !ok) || !id) return null;
  const head = (document.querySelector('#app .phead h1, #app .phead .ttl, #app h1')?.textContent || '').trim().slice(0, 60);
  return { k, id: k === 'site' ? null : id, slug: k === 'site' ? decodeURIComponent(id) : null, name: head || CTX[k][1] };
}
async function ctxName(c) {
  try {
    if (c.k === 'opp') { const { data } = await sb.from('opportunities').select('title').eq('id', c.id).maybeSingle(); if (data?.title) c.name = data.title; }
    else if (c.k === 'client') { const { data } = await sb.from('clients').select('name').eq('id', c.id).maybeSingle(); if (data?.name) c.name = data.name; }
    else if (c.k === 'p') { const { data } = await sb.from('projects').select('name').eq('id', c.id).maybeSingle(); if (data?.name) c.name = data.name; }
    else if (c.k === 'site') { const { data } = await sb.from('sites').select('id,name').eq('slug', c.slug).maybeSingle(); if (data) { c.id = data.id; c.name = data.name || c.name; } }
  } catch { /* */ }
  return c;
}

const first = n => String(n || '').split(/\s+/)[0];
// הסמל (אייקון / ראשי תיבות / #) כפריט נפרד — בלי @ או # בתוך הטקסט העברי (bidi)
const chip = (i, ic, label, kind = '') => `<button type="button" class="chip qk-chip ${kind}" data-i="${i}" aria-label="הסרה: ${esc(label)}">${ic === '@' ? `<span class="avatar xs">${esc(initials(label))}</span>` : ic === '#' ? '<span class="qk-h" aria-hidden="true">#</span>' : ic ? icon(ic, 15) : ''}<span>${esc(ic === '@' ? first(label) : label)}</span><span class="qk-x" aria-hidden="true">×</span></button>`;

export function openCapture({ text = '' } = {}) {
  const ctx = routeCtx(), pid = ctx?.k === 'p' ? ctx.id : null;
  let P = null;
  const close = sheet(`<div class="qk-acts" id="qa" aria-label="עוד"></div>
    <form class="qk-form" id="qf" autocomplete="off"><div class="qk-row"><input type="text" id="qt" enterkeyhint="send" placeholder="משימה" aria-label="משימה" value="${esc(text)}" maxlength="300"></div>
      <div class="chips qk-chips" id="qc"></div>
      <button class="btn primary block" id="qs" type="submit">לזרוק</button></form>`, (s, cl) => {
    const t = $('#qt', s); t.focus({ preventScroll: true });   // באותה לחיצה — המקלדת נפתחת גם באייפון
    try { const L = t.value.length; t.setSelectionRange(L, L); } catch { /* */ }
    addMic(t);
    const draw = () => {
      P = parseQuick(t.value, { people: PEOPLE || [], clients: CLIENTS || [], today: ilToday() });
      const chips = [];
      if (ctx && !ctx.off) chips.push(chip('ctx', CTX[ctx.k][0], ctx.name, 'ctx'));
      P.tokens.forEach((k, i) => chips.push(k.kind === 'person' ? chip(i, '@', k.label) : k.kind === 'due' ? chip(i, 'calendar', dueLabel(k.value)) :
        k.kind === 'priority' ? chip(i, '', 'דחוף', 'urg') : k.kind === 'client' ? chip(i, 'users', k.label) : chip(i, '#', k.label, 'tag')));
      const box = $('#qc', s); box.innerHTML = chips.join(''); box.hidden = !chips.length;
      $$('[data-i]', box).forEach(b => b.onclick = () => {
        if (b.dataset.i === 'ctx') ctx.off = true; else t.value = dropToken(t.value, P.tokens[+b.dataset.i]);
        haptic('tap'); draw(); t.focus({ preventScroll: true });
      });
    };
    t.oninput = draw; draw();
    lists().then(() => s.isConnected && draw());
    if (ctx) ctxName(ctx).then(() => s.isConnected && draw());
    // הפעולות הקודמות של +: שבבים ניטרליים קטנים
    import('../modules/reports.js').then(({ newReport, TYPES }) => {
      const qa = $('#qa', s); if (!qa) return;
      const act = n => import('./track.js').then(m => m.act('add:' + n)).catch(() => {});
      // נציג מכירות (isLeanRep): אין לו דוח יום / הוצאה / בקשה / רכש (מחוץ לתחום שלו) — רק "בעיה באפליקציה"
      const fc = { p: 'project', opp: 'lead', client: 'client' }[ctx?.k] || 'none', FB = `<button type="button" class="chip qk-act" id="qafm">${icon('clipboard', 16)}טופס</button>`;
      qa.innerHTML = isLeanRep() ? FB + `<button type="button" class="chip qk-act" id="rpopen">${icon('bug', 16)}בעיה באפליקציה</button>` : [...TYPES.filter(x => x.ok() && !(pid && x.noProject)).map(x => `<button type="button" class="chip qk-act" data-k="${x.k}">${icon(ADD[x.k]?.[0] || x.ic, 16)}${ADD[x.k]?.[1] || x.t}</button>`),
        FB, `<a class="chip qk-act" href="#/requests/new" data-r="request">${icon('send', 16)}בקשה למשרד</a>`,
        can('purchase') && `<a class="chip qk-act" href="#/purchase/new" data-r="purchase">${icon('cart', 16)}רכש</a>`,
        `<button type="button" class="chip qk-act" id="rpopen">${icon('bug', 16)}בעיה באפליקציה</button>`].filter(Boolean).join('');
      $$('[data-k]', qa).forEach(b => b.onclick = () => { cl(); act(b.dataset.k); newReport(pid, [], b.dataset.k); });
      $$('[data-r]', qa).forEach(a => a.addEventListener('click', () => { act(a.dataset.r); cl(); }));
      $('#qafm', qa).onclick = () => { cl(); act('form'); setTimeout(() => import('./forms.js').then(m => m.chooseForm(fc, fc === 'none' ? '' : ctx.id)).catch(e => { noteErr(e); toast('לא נפתח — נסו שוב'); }), 200); };
      $('#rpopen', qa).onclick = () => { cl(); setTimeout(() => import('./report.js').then(m => m.openReport()).catch(e => { noteErr(e); toast('לא נפתח — נסו שוב'); }), 200); };
    }).catch(() => {});
    $('#qf', s).onsubmit = async e => {
      e.preventDefault();
      const btn = $('#qs', s); if (btn.disabled) return;
      draw(); if (!P.title) { t.focus(); return; }
      const me = state.user.id, c = ctx && !ctx.off ? ctx : null;
      const domain = c?.k === 'opp' ? 'sales' : c?.k === 'p' ? 'ops' : isPartner() ? 'mgmt' : 'ops';
      const row = { id: crypto.randomUUID(), title: P.title, assignee_id: P.assignee?.id || me, due: P.due, priority: P.priority || 2, domain,
        opp_id: c?.k === 'opp' ? c.id : null, client_id: P.client?.id || (c?.k === 'client' ? c.id : null), site_id: c?.k === 'site' ? c.id : null, project_id: c?.k === 'p' ? c.id : null,
        tags: P.tags.length ? P.tags : null, phase: 'מעקב', status: 'todo', is_extra: true, created_by: me };
      btn.disabled = true;
      try { await enqueue({ kind: 'insert', table: 'tasks', row }); }
      catch (er) { btn.disabled = false; if (!er?.quota) toast('לא נשמר — נסו שוב', 3000, 'error'); return; }   // הטקסט נשאר בשדה
      cl(); haptic('success');
      const to = P.assignee && P.assignee.id !== me ? 'נשלח ל' + first(P.assignee.name) : 'נשמר';
      toast(navigator.onLine ? to : to + ' — יישלח כשתהיה קליטה');
      dispatchEvent(new CustomEvent('edrone:task', { detail: { id: row.id } }));
    };
  });
  return close;
}
