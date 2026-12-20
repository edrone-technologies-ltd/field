// חלון שיתוף אחד לכל האפליקציה (אביחי 20/12): מסמנים מה לשתף ומה לא, רואים את הנוסח, ושולחים לוואטסאפ / מייל / כל אפליקציה, או מורידים.
// הפריטים נאספים מהמסך הפתוח, ולכן כל אחד משתף רק מה שהוא עצמו רואה. שום דבר לא מסומן מראש (חוץ ממסמכי "תיק לשיתוף"), וכלום לא נשלח לבד.
// מסך יכול להוסיף קבצים: el._share = () => [{ id, label, sub, on, file: { bucket, path, name } }]. החלק הזה לא נסרק כטקסט.
import { sb, sheet, icon, $, $$, esc, toast, isoDay } from './core.js';
import { shareIcon } from './share.js';

const OFF = new Set(['', 'ops', 'c', 'inbox', 'alerts', 'menu', 'me', 'myfile', 'files', 'staff', 'admin', 'logs', 'onboarding', 'fill', 'tour', 'desk', 'wizard', 'reports', 'myreports', 'expenses', 'attendance', 'hours']);   // צ׳אט, תיקים אישיים והגדרות: לא מכאן
const OWN = '#crsh,#plsh,#vsh,#mrpdf,#kbsh';   // מסכים שכבר מפיקים מסמך מעוצב לשיתוף
const SKIP = 'button.btn,a.btn,.chip,.more,.hbtn,.back,.ct-ib,.sx-ib,.count,.chev,.tabs,.seg,input,textarea,select,label,script,style,svg,.skel,.sk,[hidden],.noshare,#shall';
const HEAD = 'h2.sh,h3.sh,h4.sh,summary .sh,.sx-blk h5,h2,h3';
const fmt = d => `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const clean = n => (n || 'קובץ').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
const desktop = () => matchMedia('(pointer:fine)').matches && !navigator.maxTouchPoints;

// ---------- איסוף מהמסך ----------
const act = p => p.closest('a[href^="tel:"],a[href*="wa.me/"],a[href^="mailto:"]') || (b => b && !b.querySelector('b,small,h1,h2,h3'))(p.closest('button'));   // כפתור פעולה ("חייג", "עדכון") אינו מידע. שורה לחיצה כן
const INT = /פנימי|רקע|מה היה|היסטורי|הערות|פעילות|יומן/;
const seen = el => { const r = el.getClientRects(); return r.length > 0 && getComputedStyle(el).visibility !== 'hidden'; };
// שורה = בלוק על המסך. טקסט בתוך אותה שורה מתחבר ב"·"
function lines(nodes) {
  const out = []; let row = null, cur = [];
  const push = () => { const t = cur.join(' · ').replace(/\s+/g, ' ').replace(/·(\s*·)+/g, '·').trim(); if (t.length > 1 && t !== out[out.length - 1]) out.push(t); cur = []; };
  for (const n of nodes) {
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const p = t.parentElement, s = t.textContent.replace(/\s+/g, ' ').trim();
      if (!s || !p || p.closest(SKIP) || p.closest('[data-shared]') || act(p) || !seen(p) || (s.length === 1 && /[א-ת]/.test(s))) continue;
      let r = p.closest('.lrow,.arow,.kpi,.row,li,tr,p,.kv');
      if (!r) { r = p; while (r.parentElement && (getComputedStyle(r).display === 'inline' || (/flex/.test(getComputedStyle(r.parentElement).display) && getComputedStyle(r.parentElement).flexDirection === 'row' && r.parentElement.textContent.length < 120))) r = r.parentElement; }
      if (r !== row) { push(); row = r; }
      let b = p; while (b !== r && getComputedStyle(b).display === 'inline') b = b.parentElement;
      if (cur.length && cur.b === b) cur[cur.length - 1] += ' ' + s; else cur.push(s);
      cur.b = b;
    }
  }
  push(); return out;
}
export function fromScreen(app) {
  const title = (app.querySelector('.phead h1,.phead .ttl,h1,.phero b')?.textContent || 'E-Drone').replace(/\s+/g, ' ').trim(), items = [];
  const marked = [...app.querySelectorAll('*')].filter(e => typeof e._share === 'function');
  marked.forEach(e => e.setAttribute('data-shared', ''));
  const heads = [...app.querySelectorAll(HEAD)].filter(h => !h.closest('.phead,[data-shared],.lrow,.modal') && seen(h) && (h.closest('summary') || !h.closest('details')));   // קיפול = פריט אחד, גם אם יש בו כותרות
  const taken = new Set();
  const add = (label, nodes) => { const L = lines(nodes); if (L[0] === label) L.shift(); else if (L[0]?.startsWith(label + ' · ')) L[0] = L[0].slice(label.length + 3); 
    // סכומים תמיד בפריט נפרד: אי אפשר לשלוח מחיר בלי לסמן אותו במפורש
    const put = (l, A, money) => A.length && items.push({ id: 't' + items.length, label: l, sub: A[0].slice(0, 70), text: A.join('\n'), money, pill: !money && INT.test(l) ? '<span class="pill">פנימי</span>' : '' });
    if (/₪/.test(label)) return put(label, L, true);
    put(label, L.filter(x => !/₪/.test(x))); put(`${label} · סכומים`, L.filter(x => /₪/.test(x)), true); };
  const parts = heads.map(h => {
    const label = [...h.childNodes].filter(n => n.nodeType === 3 || !n.classList?.contains('count')).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const box = (h.closest('summary') ? h.closest('details') : h.closest('section,.card')) || h.parentElement;
    if (box === app || (!h.closest('summary') && box.querySelectorAll(HEAD).length > 1)) {   // כמה כותרות באותה מסגרת: עד הכותרת הבאה
      let n = h; while (n.parentElement !== box && n.parentElement) n = n.parentElement; const a = []; for (n = n.nextElementSibling; n && !n.matches(HEAD) && !n.querySelector(HEAD); n = n.nextElementSibling) a.push(n);
      return { label, nodes: a };
    }
    return { label, nodes: [box] };
  });
  parts.forEach(p => p.nodes.forEach(n => taken.add(n)));
  // מה שלפני / בין החלקים (כרטיס עליון, פרטי קשר): "פרטים"
  const rest = []; const walk = e => { for (const c of e.children) { if (c.matches('.phead,nav,[data-shared],.tabs') || taken.has(c) || c.matches(HEAD)) continue; if ([...taken].some(x => c.contains(x)) || c.querySelector('[data-shared]')) walk(c); else rest.push(c); } };
  walk(app); if (rest.length) add('פרטים', rest);
  parts.forEach(p => add(p.label, p.nodes));
  marked.forEach(e => { e.removeAttribute('data-shared'); (e._share() || []).forEach(x => items.push({ ...x, id: 'f' + items.length, on: false })); });
  // תמונות שמוצגות במסך
  const pics = [...new Set([...app.querySelectorAll('img')].filter(i => /\/storage\/v1\//.test(i.src) && i.naturalWidth > 60 && seen(i)).map(i => i.src))].slice(0, 30);
  pics.forEach((u, i) => items.push({ id: 'p' + i, label: `תמונה ${i + 1}`, pic: u, file: { url: u, name: `תמונה ${i + 1}.jpg` } }));
  return { title, items, to: people(app) };
}
// אנשי קשר שעל המסך: שולחים ישר אליהם
function people(app) {
  const M = new Map(), get = n => M.get(n) || M.set(n, { name: n }).get(n);
  app.querySelectorAll('a[href^="tel:"],a[href*="wa.me/"],a[href^="mailto:"]').forEach(a => {
    const h = a.getAttribute('href'), name = (a.getAttribute('aria-label') || '').replace(/^(חיוג|וואטסאפ|מייל)\s*(ל|אל)?-?\s*/, '').trim() || a.closest('.lrow')?.querySelector('b')?.textContent.trim() || '';
    let no = /^mailto:/.test(h) ? '' : h.replace(/^tel:|^https:\/\/wa\.me\//, '').split('?')[0].replace(/\D/g, ''); if (/^0\d{8,9}$/.test(no)) no = '972' + no.slice(1);
    const key = name || no || h.slice(7); if (!key) return; const p = get(key); if (no) p.phone = no; else if (/^mailto:/.test(h)) p.email = decodeURIComponent(h.slice(7).split('?')[0]);
  });
  return [...M.values()].filter(p => p.phone || p.email).map(p => ({ ...p, name: p.name === p.phone ? '' : p.name })).filter((p, i, a) => p.name || a.length === 1).slice(0, 8);
}

// ---------- קבצים ----------
let libP;
const pdfLib = () => libP ||= new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.integrity = 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI'; s.crossOrigin = 'anonymous';
  s.onload = () => ok(window.PDFLib); s.onerror = () => { libP = null; s.remove(); bad(new Error('lib')); }; document.head.appendChild(s); });
async function blobOf(f) {
  let u = f.url; if (f.bucket) { const { data, error } = await sb.storage.from(f.bucket).createSignedUrl(f.path, 120); if (error || !data?.signedUrl) throw new Error('access'); u = data.signedUrl; }
  const q = await fetch(u); if (!q.ok) throw new Error('fetch'); return q.blob();
}
async function toJpg(b) { const im = await createImageBitmap(b), k = Math.min(1, 2000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return (await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88))).arrayBuffer(); }
// דפי הטקסט מצוירים כתמונה: כך העברית יוצאת נכון בכל קורא PDF
async function pages(title, texts, files) {
  await Promise.all([document.fonts.load('700 60px Rubik'), document.fonts.load('400 34px Heebo')]).catch(() => {});
  const out = [], R = 1130, W = 1020; let c, g, y;
  const page = () => { c = document.createElement('canvas'); c.width = 1240; c.height = 1754; g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754); g.fillStyle = '#C6EA5E'; g.fillRect(0, 0, 1240, 26); g.direction = 'rtl'; g.textAlign = 'right';
    g.font = '400 26px Heebo, sans-serif'; g.fillStyle = '#5B6470'; g.fillText('E-Drone Technologies · ' + fmt(isoDay()), R, 1700); out.push(c); y = 130; };
  const t = (s, font, col, lh, gap = 0) => { g.font = font; let l = ''; const put = x => { if (y > 1620) { page(); g.font = font; } g.fillStyle = col; g.fillText(x, R, y, W); y += lh; };
    for (const w of s.split(' ')) { if (l && g.measureText(l + ' ' + w).width > W) { put(l); l = w; } else l = l ? l + ' ' + w : w; } if (l) put(l); y += gap; };
  page(); y = 170; t(title, '700 64px Rubik, sans-serif', '#0D1116', 76, 40);
  texts.forEach(x => { if (x.label !== 'פרטים') t(x.label, '700 38px Rubik, sans-serif', '#0D1116', 56, 4); x.text.split('\n').forEach(l => t(l, '400 30px Heebo, sans-serif', '#0D1116', 44, 4)); y += 34; });
  if (files.length) { t('מסמכים מצורפים', '700 38px Rubik, sans-serif', '#0D1116', 56, 4); files.forEach((f, i) => t(`${i + 1}. ${f.label}${f.sub ? ' · ' + f.sub : ''}`, '400 30px Heebo, sans-serif', '#0D1116', 44, 4)); }
  return Promise.all(out.map(x => new Promise(ok => x.toBlob(b => ok(b.arrayBuffer()), 'image/jpeg', 0.92))));
}
// PDF אחד: דף פתיחה, הטקסט שסומן, וכל מסמכי ה-PDF והתמונות. סוג אחר (Word, אקסל, DWG) מצורף לידו
export async function pack(title, picked) {
  const texts = picked.filter(x => x.text), files = picked.filter(x => x.file), blobs = await Promise.all(files.map(x => blobOf(x.file)));   // קובץ אחד שלא נטען = אין חבילה חלקית בשקט
  const pdf = b => b.type === 'application/pdf', img = b => /^image\/(jpeg|png|webp|heic|heif)/.test(b.type);
  const L = await pdfLib(), out = await L.PDFDocument.create(), A = 595.28, H = 841.89, other = [];
  const pic = async buf => { const im = await out.embedJpg(buf), p = out.addPage([A, H]), k = Math.min(A / im.width, H / im.height); p.drawImage(im, { x: (A - im.width * k) / 2, y: (H - im.height * k) / 2, width: im.width * k, height: im.height * k }); };
  for (const b of await pages(title, texts, files.filter(f => !f.pic))) await pic(b);
  for (const [i, f] of files.entries()) { const b = blobs[i];
    try { if (pdf(b)) { const src = await L.PDFDocument.load(await b.arrayBuffer()); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); continue; } if (img(b)) { await pic(await toJpg(b)); continue; } } catch { /* PDF נעול / תמונה לא נתמכת: מצורף כמו שהוא */ }
    other.push(new File([b], clean(f.file.name || f.label), { type: b.type || 'application/octet-stream' })); }
  return [new File([await out.save()], clean(title) + '.pdf', { type: 'application/pdf' }), ...other];
}
const msgOf = (title, texts) => [title, ...texts.map(x => (x.label === 'פרטים' ? '' : `*${x.label}*\n`) + x.text)].join('\n\n');

// ---------- החלון ----------
export function openShare({ title, items, to = [], text = '' }) {
  if (!items.length) return toast('אין כאן מה לשתף');
  sheet(`<div class="shp"><div class="row"><h3 class="grow">שיתוף · ${esc(title)}</h3><button class="chip sm" type="button" id="shpall"></button></div>
    <div class="list shp-l">${items.map((x, i) => `<label class="lrow shp-i"><input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''}><span class="shp-c" aria-hidden="true">${icon('check', 16)}</span>${x.pic ? `<img src="${esc(x.pic)}" alt="">` : ''}
      <span class="grow"><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.money ? '<span class="pill warn">כולל סכומים</span>' : ''}${x.pill || ''}</label>`).join('')}</div>
    <button class="btn primary block big" type="button" id="shpgo"></button></div>`, (s, close) => {
    const C = $$('[data-i]', s), go = $('#shpgo', s), all = $('#shpall', s), n = () => C.filter(c => c.checked).length;
    const sync = () => { const k = n(); go.disabled = !k; go.textContent = k ? `המשך · ${k} ${k === 1 ? 'פריט' : 'פריטים'}` : 'מה לשתף?'; all.textContent = k === C.length ? 'ניקוי' : 'סימון הכול'; };
    C.forEach(c => c.onchange = sync); all.onclick = () => { const v = n() !== C.length; C.forEach(c => c.checked = v); sync(); }; sync();
    go.onclick = async () => {
      const P = C.filter(c => c.checked).map(c => items[+c.dataset.i]), hasF = P.some(x => x.file);
      if (hasF && !navigator.onLine) return toast('שיתוף קבצים צריך קליטה');
      let F = []; go.disabled = true;
      if (hasF) { go.innerHTML = '<span class="shspin"></span> מכין…'; try { F = await pack(title, P); } catch (e) { sync(); return toast(e?.message === 'access' ? 'אין גישה לאחד הקבצים' : 'לא הצלחנו להכין. נסו שוב', 4000); } }
      if (!s.contains(go)) return;   // נסגר בזמן ההכנה
      close(); setTimeout(() => send({ title, P, F, to, text, back: () => openShare({ title, items: items.map(x => ({ ...x, on: P.includes(x) })), to, text }) }), 190);
    };
  });
}
function send({ title, P, F, to, text, back }) {
  let who = null; const texts = P.filter(x => x.text), t0 = F.length ? text || title : msgOf(title, texts), mob = F.length && !desktop() && navigator.canShare?.({ files: F });
  sheet(`<div class="shp"><h3>שליחה · ${esc(title)}</h3>
    ${F.map(f => `<div class="shs-h"><span class="shs-ic">${icon('file', 22)}</span><span class="grow"><b><bdi>${esc(f.name)}</bdi></b><small dir="ltr">${f.size < 1048576 ? Math.max(1, Math.round(f.size / 1024)) + 'KB' : (f.size / 1048576).toFixed(1) + 'MB'}</small></span></div>`).join('')}
    <label class="field">הודעה<textarea id="shpt" rows="${F.length ? 2 : 7}">${esc(t0)}</textarea></label>
    ${to.length && !mob ? `<div class="field">אל<div class="chips">${to.map((p, i) => `<button type="button" class="chip" data-to="${i}" aria-pressed="false">${esc(p.name || p.phone || p.email)}</button>`).join('')}</div></div>` : ''}
    ${mob ? `<button class="btn primary block big" type="button" data-v="native">${shareIcon(18)} וואטסאפ, מייל ועוד</button>` : ''}
    <div class="shs-g">${mob ? '' : `<button class="shs-b wa" type="button" data-v="wa"><span>${icon('chat', 22)}</span>וואטסאפ</button><button class="shs-b" type="button" data-v="mail"><span>${icon('send', 22)}</span>מייל</button>`}
      ${F.length ? `<button class="shs-b" type="button" data-v="dl"><span>${icon('file', 22)}</span>הורדה</button>` : `<button class="shs-b" type="button" data-v="copy"><span>${icon('clipboard', 22)}</span>העתקה</button><button class="shs-b" type="button" data-v="pdf"><span>${icon('file', 22)}</span>PDF</button>`}</div>
    ${F.length && !mob ? '<div class="shs-n">הקובץ יורד למכשיר, ומצרפים אותו בחלון שנפתח</div>' : ''}</div>`, (s, close) => {
    const msg = () => $('#shpt', s).value.trim(), dl = () => F.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }, i * 400));
    $$('[data-to]', s).forEach(b => b.onclick = () => { who = who === to[+b.dataset.to] ? null : to[+b.dataset.to]; $$('[data-to]', s).forEach(x => x.setAttribute('aria-pressed', who === to[+x.dataset.to])); });
    $$('[data-v]', s).forEach(b => b.onclick = async () => {
      const v = b.dataset.v;
      if (v === 'native') { try { await navigator.share({ files: F, title, text: msg() }); close(); } catch (e) { if (e?.name !== 'AbortError') { dl(); toast('הקובץ ירד למכשיר'); } } return; }
      if (v === 'wa') { if (who && !who.phone) return toast('אין טלפון לאיש הקשר'); if (F.length) dl(); window.open(`https://wa.me/${who?.phone || ''}?text=${encodeURIComponent(msg())}`, '_blank', 'noopener'); }
      if (v === 'mail') { if (who && !who.email) return toast('אין מייל לאיש הקשר'); if (F.length) dl(); const a = document.createElement('a'); a.href = `mailto:${who?.email || ''}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(msg().replace(/\*/g, '').replace(/\n/g, '\r\n'))}`; a.click(); }
      if (v === 'dl') { dl(); toast('הקובץ ירד'); }
      if (v === 'copy') { try { await navigator.clipboard.writeText(msg()); toast('הועתק'); } catch { $('#shpt', s).select(); return toast('לא הועתק. הטקסט מסומן להעתקה'); } }
      if (v === 'pdf') { if (b.disabled) return; b.disabled = true; try { F = await pack(title, [{ label: 'פרטים', text: msg().replace(/\*/g, '') }]); } catch { b.disabled = false; return toast('ה-PDF לא הוכן. נסו שוב'); } close(); return setTimeout(() => send({ title, P, F, to, text: title, back }), 190); }
    });
  }, { back });
}

// ---------- כפתור אחד בראש כל מסך ----------
export function mountShare(app) {
  let q = 0;
  const put = () => { q = 0; const h = location.hash.replace(/^#\/?/, '').split('/')[0], hd = app.querySelector('.phead,.phero');
    const b0 = app.querySelector('#shall'); if (!hd || OFF.has(h) || app.querySelector(OWN) || app.querySelector('.oops')) { b0?.remove(); return; }
    if (b0 && hd.contains(b0)) return; b0?.remove();
    const b = document.createElement('button'); b.type = 'button'; b.id = 'shall'; b.className = 'hbtn'; b.setAttribute('aria-label', 'שיתוף מהמסך'); b.innerHTML = shareIcon(19);
    b.onclick = () => openShare(fromScreen(app)); hd.appendChild(b);
    if (hd.matches('.phero')) b.classList.add('glass'); else if (!hd.querySelector(':scope>.grow,:scope>.btn.sm,:scope>.count,:scope>.more')) b.style.marginInlineStart = 'auto'; };
  new MutationObserver(() => { if (!q) q = setTimeout(put, 120); }).observe(app, { childList: true, subtree: true }); put();
}
