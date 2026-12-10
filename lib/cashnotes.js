// הערות על מודל התזרים (db/380): כפתור "הערות" שקט בכל מסך #/cash. פאנל צד במחשב, חלון תחתון בטלפון.
// מקום אחד לכל ההערות: טקסט חופשי + צילום מסך (לא חובה). ההקשר נשמר לבד: מסך, שבוע, שורה, תרחיש (רק המפתחות ש-380 מקבל).
// שותפים רואים הכל, עם סטטוס (פתוח / בטיפול / טופל) ותשובה של מערכות מידע. שותף משנה סטטוס; התשובה מגיעה מאיתנו (service role).
// הכל טקסט (esc / textContent): גוף, תשובה, שם, הקשר.
import { sb, state, $, esc, icon, toast, sheet, haptic, noteErr, enqueue, uid } from './core.js';
import { errText } from './audit.js';

const ST = { open: 'פתוח', doing: 'בטיפול', done: 'טופל' };
const SCR = { cash: 'תזרים', bank: 'בנק', review: 'סקירת בנק', floor: 'קו אדום', books: 'לרו״ח' };
const CK = () => 'edrone-cashnotes:' + (state.user?.id || '');
const KEYS = ['week', 'line', 'scenario', 'pipeline', 'month', 'tab'];
let last = null;   // התשובה האחרונה (מונה מיידי בכפתור)
try { last = JSON.parse(localStorage.getItem(CK()) || 'null'); } catch { /* */ }

export const openCount = () => last ? (Number(last.open) || 0) + (Number(last.doing) || 0) : null;
export async function loadNotes() {
  const { data, error } = await sb.rpc('cash_notes', { p_limit: 200 });
  if (error) { if (error.code !== 'PGRST202') noteErr(error, 'cashnotes'); return last; }
  last = data; try { localStorage.setItem(CK(), JSON.stringify(data)); } catch { /* */ }
  return data;
}
// הכפתור לכותרת. המונה = פתוחות + בטיפול ("הרשימה זזה")
export const notesBtn = () => { const n = openCount();
  return `<button type="button" class="btn sm ghost cs-nb" data-notes aria-label="הערות${n ? `: ${n} פתוחות` : ''}">${icon('chat', 16)}<span>הערות</span>${n ? `<span class="cs-nbn num">${n}</span>` : ''}</button>`; };
export function bindNotes(root, ctx) {
  root.querySelectorAll('[data-notes]').forEach(b => b.onclick = () => { haptic('tap'); openNotes(ctx()); });
  loadNotes().then(() => root.querySelectorAll('[data-notes]').forEach(b => { if (b.isConnected) b.outerHTML = notesBtn(); }))
    .then(() => root.querySelectorAll('[data-notes]').forEach(b => b.onclick = () => { haptic('tap'); openNotes(ctx()); })).catch(() => {});
}

const cleanCtx = c => Object.fromEntries(Object.entries(c || {}).filter(([k, v]) => KEYS.includes(k) && v != null && v !== '' && ['string', 'number', 'boolean'].includes(typeof v)));
const ctxText = (screen, c) => [SCR[screen] || screen, c.scenario && ({ pessimistic: 'לקוחות מאחרים', expected: 'רגיל', optimistic: 'כולם בזמן' }[c.scenario] || c.scenario),
  c.week != null && (Number(c.week) === 0 ? 'השבוע' : 'שבוע ' + (Number(c.week) + 1)), c.month, c.pipeline ? 'עם הצעות פתוחות' : ''].filter(Boolean).join(' · ');
const when = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

function item(n) {
  const c = n.context || {};
  return `<article class="cs-nitem" data-id="${Number(n.id)}">
    <header><span class="pill ${n.status === 'done' ? '' : n.status === 'doing' ? 'warn' : ''}">${ST[n.status] || ''}</span><small class="muted">${esc(n.by_name || '')} · <bdi dir="ltr" class="num">${when(n.at)}</bdi></small></header>
    <p class="cs-note-b">${esc(n.body)}</p>
    <small class="muted cs-note-c">${esc(ctxText(n.screen, c))}${c.line ? ` · <bdi dir="ltr" class="num">${esc(c.line)}</bdi>` : ''}</small>
    ${n.shot_path ? `<button type="button" class="link cs-shot" data-shot="${esc(n.shot_path)}">${icon('photo', 16)} צילום</button>` : ''}
    ${n.reply ? `<div class="cs-reply"><small class="muted">מערכות מידע · <bdi dir="ltr" class="num">${when(n.reply_at)}</bdi></small><p>${esc(n.reply)}</p></div>` : ''}
    <div class="seg cs-nst" role="group" aria-label="סטטוס">${Object.entries(ST).map(([k, t]) => `<button type="button" data-st="${k}" aria-pressed="${n.status === k}">${t}</button>`).join('')}</div>
  </article>`;
}

export function openNotes(ctx) {
  const screen = ctx?.screen || 'cash', c = cleanCtx(ctx);
  const wide = innerWidth >= 1024;
  const body = `<div class="cs-np"><div class="cs-np-h"><h2 class="grow">הערות</h2>${wide ? `<button type="button" class="back" data-close aria-label="סגירה">${icon('x', 18)}</button>` : ''}</div>
    <form class="cs-nf" id="csnf"><label class="sr" for="csnt">הערה חדשה</label><textarea id="csnt" rows="3" maxlength="4000" placeholder="מה לא נכון, מה חסר, מה מבלבל"></textarea>
      <div class="cs-nf-r"><small class="muted grow" id="csnctx">${esc(ctxText(screen, c))}</small>
        <label class="btn sm ghost cs-nf-ph">${icon('photo', 16)}<span id="csnphl">צילום</span><input type="file" accept="image/*" id="csnph" hidden></label>
        <button type="submit" class="btn sm" id="csns">לשמור</button></div></form>
    <div class="cs-nl" id="csnl">${last?.items ? list(last) : '<div class="sk-list"><span class="sk-row"></span></div>'}</div></div>`;
  let close;
  if (wide) {
    document.querySelector('.cs-drawer')?.remove();
    const d = document.createElement('div'); d.className = 'cs-drawer'; d.innerHTML = `<div class="cs-drawer-s" data-close></div><aside class="cs-drawer-p" role="dialog" aria-label="הערות">${body}</aside>`;
    document.body.appendChild(d); close = () => d.remove();
    d.querySelectorAll('[data-close]').forEach(x => x.onclick = close);
    d.onkeydown = e => { if (e.key === 'Escape') close(); };
    mount(d, close);
  } else close = sheet(body, (s, cl) => mount(s, cl));
  function list(r) {
    const it = r.items || [];
    return `<p class="muted small cs-nsum"><bdi dir="ltr" class="num">${Number(r.open) || 0}</bdi> פתוחות · <bdi dir="ltr" class="num">${Number(r.doing) || 0}</bdi> בטיפול · <bdi dir="ltr" class="num">${Number(r.done) || 0}</bdi> טופלו</p>`
      + (it.length ? it.map(item).join('') : '<p class="muted cs-nempty">עוד אין הערות</p>');
  }
  function mount(root) {
    const L = root.querySelector('#csnl'), ta = root.querySelector('#csnt'), ph = root.querySelector('#csnph');
    let shot = null;
    setTimeout(() => ta?.focus(), wide ? 50 : 350);
    const paint = r => { if (r && L.isConnected) { L.innerHTML = list(r); bind(); } };
    const bind = () => {
      L.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
        const id = +b.closest('[data-id]').dataset.id, st = b.dataset.st;
        b.closest('.seg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
        const { error } = await sb.rpc('cash_note_set', { p_id: id, p_status: st });
        if (error) { toast(errText(error, 'הסטטוס לא נשמר'), 3000, 'error'); }
        paint(await loadNotes()); refreshBtn();
      });
      L.querySelectorAll('[data-shot]').forEach(b => b.onclick = async () => {
        const { data, error } = await sb.storage.from('fin-feedback').createSignedUrl(b.dataset.shot, 300);
        if (error || !data?.signedUrl) return toast('הצילום לא נפתח', 2500, 'error');
        (await import('./core.js')).zoom(data.signedUrl, 'צילום מההערה');
      });
    };
    bind();
    loadNotes().then(paint);
    ph.onchange = () => { shot = ph.files?.[0] || null; root.querySelector('#csnphl').textContent = shot ? 'צילום מצורף' : 'צילום'; };
    root.querySelector('#csnf').onsubmit = async e => {
      e.preventDefault();
      const text = ta.value.trim(); if (!text) { ta.focus(); return; }
      const btn = root.querySelector('#csns'); btn.disabled = true;
      try {
        let path = null;
        if (shot) {
          if (!navigator.onLine) throw new Error('אין קליטה: הצילום יעלה כשיש חיבור. אפשר לשמור בלי הצילום');
          const { shrink } = await import('./store.js');
          const blob = await shrink(shot, 1600, 0.82).catch(() => shot);
          path = `${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
          const up = await sb.storage.from('fin-feedback').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
          if (up.error) throw up.error;
        }
        const args = { p_screen: screen, p_context: c, p_body: text, p_shot: path };
        if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'cash_note_add', args }); toast('נשמר בטלפון. יישלח כשיש קליטה', 2600); }
        else { const { error } = await sb.rpc('cash_note_add', args); if (error) throw error; toast('ההערה נשמרה', 2000, 'success'); }
        ta.value = ''; shot = null; ph.value = ''; root.querySelector('#csnphl').textContent = 'צילום';
        paint(await loadNotes()); refreshBtn();
      } catch (er) { toast(errText(er, 'ההערה לא נשמרה'), 3500, 'error'); }
      btn.disabled = false;
    };
  }
  return close;
}
function refreshBtn() { document.querySelectorAll('[data-notes]').forEach(b => { const n = openCount(); const x = b.querySelector('.cs-nbn');
  if (n && x) x.textContent = n; else if (n) b.insertAdjacentHTML('beforeend', `<span class="cs-nbn num">${n}</span>`); else x?.remove(); }); }
