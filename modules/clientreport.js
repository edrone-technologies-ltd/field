// דוח ללקוח — נבנה לבד מהחתימה האחרונה; "מה נכנס" (פאנל) בוחר מכל מקורות הפרויקט ועורכים בתוך הדוח — נשמר לפרויקט (db/144) (מה שהחותם בחר: ימים, זוגות לפני/אחרי מאותו יום, משימות, כמויות, תקלות שטופלו, דירוג, חתימה). לא נשלח במייל — PDF/קישור/קולאז׳ מהמנהל.
// כללים: אחריות על משימות = "E-Drone" (לא שמות עובדים); איש קשר בפוטר = החברה; לפני/אחרי = רק זוגות שהמנהל בחר בעריכה (DR.ba, מזהי photos) — אין זיווג אוטומטי (טל, v150).
import { sb, state, isManager, signedUrls, icon, backBtn, $, $$, esc, toast, dm, coverArt, cache, isoDay, replaceHash, confirmBox, sheet, notLoadPh } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { draftSend } from '../lib/clientmsg.js';
import { shareIcon, shareFile, sharePrint, pdfFrom } from '../lib/share.js';
import { terms, serviceOf, siteCtx, fixWorks, cleanPlace, isPilot } from '../lib/service.js';
import { visitDefault, visitPhotos } from './visits.js';
import { staffNames, isStaffSigner } from '../lib/signer.js';
// מה שהצוות כתב ומעיד שמשהו השתבש: מי שמאשר חייב לראות את זה לפני שהדוח אומר ללקוח "הכול בוצע"
const TROUBLE = /נזק|נפגע|פגיע|פיגמנט|שבור|נשבר|סדק|כתם|שריט|לא התקבל|לא הצליח|תוצאה לא|יש לבצע תיקון|לתיקון/;
const ownWords = s => String(s || '').split('\n').filter(l => l.trim() && !/^(תמונות|שעות|אישור לקוח|חסר|למחר|נשאר פתוח|בתהליך|הושלם|בוצע \d)/.test(l.trim()) && !/^[^·]{2,20}( · [\d.]+ גלונים)?$/.test(l.trim())).join('\n').trim();

// עוטפים רצפים לטיניים/מספריים בטקסט הגולמי ורק אז מבריחים — אחרת ישות כמו &quot; נחתכת (בע&quot;מ)
const bdi = t => String(t ?? '').split(/([+−~≤≥]?[0-9A-Za-z][0-9A-Za-z.,%°~+−≤≥–—/ -]*[0-9A-Za-z%°])/g).map((x, i) => i % 2 ? `<bdi dir="ltr">${esc(x)}</bdi>` : esc(x)).join('');
const fmt = d => d ? new Date(d + 'T12:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const SITE_SEL = 'name,address,contact_name,service,subtitle,scope_text,access_notes';
// שירות + הקשר האתר (פנלים · "על גגות הלולים") — מהפרויקט, האתר, האפיון ודוחות הביקור
const vText = v => [...(v.findings || []).map(x => x.text), v.summary];
async function svcFor(p, visits = []) {
  const sp = p.site_id ? await sb.from('buildings').select('specs(service_type,notes,highlights)').eq('site_id', p.site_id).then(r => (r.data || []).flatMap(b => b.specs ? [].concat(b.specs) : []), () => []) : [];
  const svc = serviceOf(p, sp.find(x => x.service_type)?.service_type);
  const s = p.sites || {}, txt = [p.name, s.name, s.subtitle, s.scope_text, s.access_notes, p.scope, p.work_notes, ...sp.flatMap(x => [x.notes, x.highlights]), ...visits.flatMap(vText)];
  const t0 = terms(svc);
  return terms(svc, siteCtx(t0.key, txt));
}
// ================= מה נכנס לדוח (db/144): טיוטה לכל פרויקט / שבוע =================
// sel[k] = בחירה מפורשת (אחרת ברירת המחדל), txt[k] = טקסט שנערך בדוח. "איפוס" מוחק את הטיוטה וחוזר לברירות המחדל.
// מפתחות: d:<יום> יום · dl:<יום> שורת היום · r:<יום> דוח יומי מלא · p:<bucket>:<path> תמונה · vf:<ביקור>:<i> ממצא · vp:<ביקור>:<i>:<j> תמונת ממצא
// vs:<ביקור> סיכום ביקור · t:<משימה> · rp:<תיקון> · is:<תקלה> · so חתימה · nx שבוע הבא · work/intro/summary/title/client… נוסחים
const DRK = (pid, scope) => `rdraft:${pid}:${scope}`;
// טיוטה שנשמרה בטלפון ולא הגיעה לשרת (אין קליטה / שגיאה) — נשלחת שוב כשחוזרת קליטה ובכניסה הבאה לדוח.
// לא דורסים: נשלחת רק אם העותק המקומי חדש מזה שבשרת (updated_at). כיסוי מלא: sel · txt · ba
const PEND = new Set();
async function flushDraft(key) {
  const [pid, scope] = key.split('|'), loc = await cache.get(DRK(pid, scope)).catch(() => null);
  if (!loc?.at) return PEND.delete(key);
  const r = await sb.from('project_report_drafts').select('updated_at').eq('project_id', pid).eq('scope', scope).maybeSingle().then(x => x, e => ({ error: e }));
  if (r.error) return;   // עדיין בלי קליטה — יישלח באירוע online הבא
  const srvAt = r.data?.updated_at ? Date.parse(r.data.updated_at) : 0;
  if (loc.at <= srvAt) return PEND.delete(key);   // בשרת יש גרסה חדשה יותר (או זהה) — לא דורסים
  const data = { sel: loc.sel || {}, txt: loc.txt || {}, ba: loc.ba || [] };
  const empty = !Object.keys(data.sel).length && !Object.keys(data.txt).length && !data.ba.length;
  if (empty && !r.data) return PEND.delete(key);
  const w = await (empty ? sb.from('project_report_drafts').delete().eq('project_id', pid).eq('scope', scope)
    : sb.from('project_report_drafts').upsert({ project_id: pid, scope, data, updated_by: state.user.id, updated_at: new Date().toISOString() })).then(x => x, e => ({ error: e }));
  if (!w.error) { PEND.delete(key); toast('הדוח נשמר בשרת'); }
}
addEventListener('online', () => PEND.forEach(flushDraft));
async function loadDraft(pid, scope) {
  const [r, loc] = await Promise.all([sb.from('project_report_drafts').select('data,updated_at').eq('project_id', pid).eq('scope', scope).maybeSingle().then(x => x, e => ({ error: e })),
    cache.get(DRK(pid, scope)).catch(() => null)]);
  // החדש מבין השניים: עריכה שנשמרה בטלפון ולא הגיעה לשרת (קליטה / שגיאה) לא נדרסת בכניסה הבאה
  const srvAt = r.data?.updated_at ? Date.parse(r.data.updated_at) : 0;
  const d = r.error || (loc?.at && loc.at > srvAt) ? loc : r.data?.data;
  if (loc?.at && (r.error || loc.at > srvAt)) { const k = pid + '|' + scope; PEND.add(k); if (!r.error) flushDraft(k); }
  // ba = זוגות לפני/אחרי שהמנהל בחר בעריכה: [{ b, a }] מזהי photos (בלי בחירה — אין סעיף)
  return { sel: { ...(d?.sel || {}) }, txt: { ...(d?.txt || {}) }, ba: Array.isArray(d?.ba) ? d.ba.filter(x => x?.b && x?.a) : [] };
}
function draftSaver(pid, scope, DR) {
  let tm = null, dirty = false, warned = false;
  const now = async () => {
    clearTimeout(tm); if (!dirty) return; dirty = false;
    cache.set(DRK(pid, scope), { sel: DR.sel, txt: DR.txt, ba: DR.ba || [], at: Date.now() }).catch(() => {});
    const empty = !Object.keys(DR.sel).length && !Object.keys(DR.txt).length && !DR.ba?.length;
    const r = await (empty ? sb.from('project_report_drafts').delete().eq('project_id', pid).eq('scope', scope)
      : sb.from('project_report_drafts').upsert({ project_id: pid, scope, data: DR, updated_by: state.user.id, updated_at: new Date().toISOString() })).then(x => x, e => ({ error: e }));
    if (r.error) { PEND.add(pid + '|' + scope); if (!warned) { warned = true; toast('הבחירה נשמרה בטלפון — תישמר בשרת כשתחזור קליטה'); } }
  };
  addEventListener('hashchange', now, { once: true });
  return { soon: () => { dirty = true; clearTimeout(tm); tm = setTimeout(now, 700); }, now: () => { dirty = true; return now(); } };
}
// עמודי התיעוד: יום (התאריך + התמונות שלו) לא נחתך בין עמודים. יום גדול מהמקום שנשאר — ממשיך בעמוד הבא עם התאריך שוב ו"(המשך)".
// מידות בשורות (שורת 3 תמונות = 1, זוג לפני/אחרי = 2, פס תאריך = 0.45); עמוד = 5, העמוד הראשון (עם הכותרת) = 4.1 — נמדד בהדפסה A4
function paginate(blocks, { cap = 5, first = 4.1, band = 0.45 } = {}) {
  const pages = []; let cur = [], w8 = 0, room = first;
  const newPage = () => { if (cur.length) pages.push(cur); cur = []; w8 = 0; room = pages.length ? cap : first; };
  for (const bl of blocks) {
    const units = [...bl.pairs.map(p => ({ w: 2, pair: p })), ...Array.from({ length: Math.ceil(bl.rest.length / 3) }, (_, i) => ({ w: 1, rest: bl.rest.slice(i * 3, i * 3 + 3) }))];
    let c = null, n = 0;
    for (const u of units) {
      if (!c || w8 + u.w > room) {
        if (w8 + band + u.w > room && cur.length) newPage();
        c = { d: bl.d, work: bl.work, pairs: [], rest: [], cont: n > 0 }; cur.push(c); w8 += band; n++;
      }
      if (u.pair) c.pairs.push(u.pair); else c.rest.push(...u.rest); w8 += u.w;
    }
  }
  if (cur.length) pages.push(cur);
  return pages;
}
const pp = t => String(t || '').trim().split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p>${bdi(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const lis = t => String(t || '').split('\n').map(s => s.trim()).filter(Boolean).map(s => `<li>${bdi(s)}</li>`).join('');
const txtOf = e => e.tagName === 'UL' ? (e.querySelector('li') ? [...e.querySelectorAll('li')].map(li => li.innerText.trim()) : e.innerText.split('\n')).map(s => s.trim()).filter(Boolean).join('\n')
  : e.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
// עריכה בתוך הדוח: כל בלוק עם data-ek נשמר בטיוטה תוך כדי הקלדה
function bindEdits(root, DR, save, onTxt) {
  root.querySelectorAll('[data-ek]').forEach(e => { e.setAttribute('contenteditable', 'true');
    e.addEventListener('input', () => { DR.txt[e.dataset.ek] = txtOf(e); save.soon(); onTxt?.(e.dataset.ek); }); });
}
// "פירוט העבודה": כל שורה עם מפתח קבוע (t:<משימה> / sc:<טקסט> / sa:<חדשה>) וכל עמודה נשמרת בטיוטה (k, k:b, k:s).
// מחיקה = מהדוח בלבד (sel=false, כמו "מה נכנס"); שורה שנוספה — ברשימה 'sc+'. המשימות בפרויקט לא משתנות
const hkey = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) | 0; return (h >>> 0).toString(36); };
function scopeRows(T, works, DR, on, tx) {
  const base = T.length ? T.map(x => ({ k: x.k, t: x.t, b: x.b || '' })) : works.map(w => { const k = 'sc:' + hkey(w); return { k, t: tx(k, w), b: '' }; });
  const add = (() => { try { return JSON.parse(DR.txt['sc+'] || '[]'); } catch { return []; } })().map(id => ({ k: 'sa:' + id, t: tx('sa:' + id, ''), b: '' }));
  return [...base.filter(r => on(r.k, true)), ...add];
}
function scopeTable(R, hb, tx) {
  const row = r => `<tr><td class="el" data-ek="${r.k}">${bdi(r.t)}</td><td data-ek="${r.k}:b">${bdi(tx(r.k + ':b', hb ? r.b : 'E-Drone'))}</td><td class="st"><span class="pill" data-ek="${r.k}:s">${esc(tx(r.k + ':s', 'בוצע'))}</span></td><td class="cr-ed"><button type="button" class="cr-x" data-scx="${r.k}" aria-label="מחיקת השורה מהדוח">×</button></td></tr>`;
  return `<table class="cr-scope"><tr><th>עבודה</th><th>${hb ? 'מבנה' : 'באחריות'}</th><th>סטטוס</th><th class="cr-ed"></th></tr>${R.map(row).join('') || '<tr><td colspan="3">—</td></tr>'}</table>
    <button type="button" class="btn ghost cr-ed cr-add" data-scadd>+ שורה</button>`;
}
function bindScope(root, DR, save, draw) {
  root.querySelectorAll('[data-scx]').forEach(b => b.onclick = () => { const k = b.dataset.scx;
    if (k.startsWith('sa:')) { const id = k.slice(3); DR.txt['sc+'] = JSON.stringify(JSON.parse(DR.txt['sc+'] || '[]').filter(x => x !== id)); [k, k + ':b', k + ':s'].forEach(x => delete DR.txt[x]); }
    else DR.sel[k] = false;
    save.soon(); draw(); });
  const a = root.querySelector('[data-scadd]'); if (a) a.onclick = () => { const id = Math.random().toString(36).slice(2, 8);
    DR.txt['sc+'] = JSON.stringify([...JSON.parse(DR.txt['sc+'] || '[]'), id]); DR.txt['sa:' + id] = 'עבודה נוספת'; save.soon(); draw();
    const c = root.querySelector(`[data-ek="sa:${id}"]`); if (c) { c.focus(); getSelection()?.selectAllChildren(c); } };
}
// הפאנל: צד במחשב, גיליון בטלפון. groups: [{ t, open, grid, txt:[{k,l,v,rows}], items:[{k,l,s,img,tag,sub,on}] }]
function picker(groups, DR, save, redraw) {
  document.querySelector('.rpk')?.remove();
  const wide = matchMedia('(min-width: 1100px)').matches;
  const el = document.createElement('aside'); el.className = 'rpk ' + (wide ? 'rpk-side' : 'rpk-sheet'); el.setAttribute('aria-label', 'מה נכנס לדוח');
  const G = groups.filter(g => g.items.length || g.txt?.length);
  const IT = new Map(G.flatMap(g => g.items.map(it => [it.k, it])));
  const TX = new Map(G.flatMap(g => (g.txt || []).map(x => [x.k, x])));
  const on = it => DR.sel[it.k] ?? it.on;
  const cnt = g => g.items.filter(on).length;
  const item = (it, g) => g.grid
    ? `<label class="rpk-ph"><input type="checkbox" data-pk="${esc(it.k)}" ${on(it) ? 'checked' : ''}><img src="${esc(it.img)}" alt="" loading="lazy">${it.tag ? `<span>${esc(it.tag)}</span>` : ''}</label>`
    : `<label class="rpk-i${it.sub ? ' sub' : ''}"><input type="checkbox" data-pk="${esc(it.k)}" ${on(it) ? 'checked' : ''}>${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : ''}<span class="grow"><b>${esc(it.l)}</b>${it.s ? `<small>${esc(it.s)}</small>` : ''}</span></label>`;
  const head = (g, gi) => `<span class="grow">${esc(g.t)}</span>${g.items.length ? `<span class="rpk-n" data-n="${gi}">${cnt(g)}/${g.items.length}</span><button class="rpk-all" type="button" data-all="${gi}">${cnt(g) === g.items.length ? 'כלום' : 'הכל'}</button>` : ''}`;
  let opened = new Set(G.map((g, i) => g.open ? i : -1).filter(i => i >= 0));
  const draw = () => {
    if (el.isConnected) opened = new Set([...el.querySelectorAll('details[open]')].map(d => +d.dataset.g));
    el.innerHTML = `<div class="rpk-in"><div class="rpk-h"><b class="grow">מה נכנס לדוח</b><button class="btn ghost sm" type="button" data-rpk="reset" title="איפוס לברירת מחדל">איפוס</button><button class="rpk-x" type="button" data-rpk="x" aria-label="סגירה">${icon('x', 18)}</button></div>
      <div class="rpk-b">${G.map((g, gi) => `<details class="rpk-g" data-g="${gi}" ${opened.has(gi) ? 'open' : ''}><summary>${head(g, gi)}</summary>
        ${(g.txt || []).map(x => `<label class="rpk-t"><small>${esc(x.l)}</small><textarea data-tk="${x.k}" rows="${x.rows || 2}">${esc(DR.txt[x.k] ?? x.v)}</textarea></label>`).join('')}
        ${g.items.length ? `<div class="${g.grid ? 'rpk-grid' : 'rpk-list'}">${g.items.map(it => item(it, g)).join('')}</div>` : ''}</details>`).join('')}</div></div>`;
  };
  const counts = () => G.forEach((g, gi) => { const n = el.querySelector(`[data-n="${gi}"]`), a = el.querySelector(`[data-all="${gi}"]`); if (n) n.textContent = `${cnt(g)}/${g.items.length}`; if (a) a.textContent = cnt(g) === g.items.length ? 'כלום' : 'הכל'; });
  const set = (k, v) => { const it = IT.get(k); if (!it) return; if (v === it.on) delete DR.sel[k]; else DR.sel[k] = v; };
  let rt;
  el.addEventListener('change', e => { const k = e.target.dataset?.pk; if (!k) return; set(k, e.target.checked); save.soon(); counts(); redraw(); });
  el.addEventListener('input', e => { const k = e.target.dataset?.tk; if (!k) return; const v = e.target.value, d = TX.get(k)?.v ?? '';
    if (v.trim() === String(d).trim()) delete DR.txt[k]; else DR.txt[k] = v; save.soon(); clearTimeout(rt); rt = setTimeout(redraw, 450); });
  el.addEventListener('click', async e => {
    const all = e.target.closest('[data-all]'); if (all) { e.preventDefault(); const g = G[+all.dataset.all], v = cnt(g) !== g.items.length; g.items.forEach(it => set(it.k, v)); save.soon(); draw(); redraw(); return; }
    const b = e.target.closest('[data-rpk]'); if (!b) return;
    if (b.dataset.rpk === 'x') return close();
    if (!await confirmBox('לחזור לברירת המחדל?', { body: 'הבחירה והעריכות בדוח הזה יימחקו', ok: 'איפוס', danger: true })) return;
    for (const k of Object.keys(DR.sel)) delete DR.sel[k]; for (const k of Object.keys(DR.txt)) delete DR.txt[k]; if (DR.ba) DR.ba.length = 0;
    save.now(); draw(); redraw(); toast('חזר לברירת המחדל');
  });
  const close = () => { el.remove(); document.body.classList.remove('rpk-on'); };
  addEventListener('hashchange', close, { once: true });
  draw(); document.body.appendChild(el); if (wide) document.body.classList.add('rpk-on');
  return { close, sync: k => { const ta = el.querySelector(`textarea[data-tk="${k}"]`); if (ta && document.activeElement !== ta) ta.value = DR.txt[k] ?? ''; } };
}
// כפתור "מה נכנס" + פתיחה אוטומטית במחשב
function bindPicker(btn, groups, DR, save, redraw, ref) {
  const open = () => { ref.pk = picker(groups(), DR, save, redraw); };
  btn.onclick = () => document.querySelector('.rpk') ? ref.pk?.close() : open();
  if (matchMedia('(min-width: 1100px)').matches) open();
}
// "שמירה לתיק הפרויקט": ה-PDF שנוצר נשמר כ"דוח" בתיק (db/144) — לא נשלח לאף אחד
async function saveReport(btn, pid, name, title) {
  if (btn.disabled) return; const lbl = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="shspin"></span>';
  try {
    $('#cr').querySelectorAll('[contenteditable]').forEach(e => e.blur());
    const blob = await pdfFrom($('#cr'));
    const { saveToProject } = await import('./pfiles.js');
    await saveToProject(pid, new File([blob], name.replace(/[\\/:*?"<>|]+/g, ' ') + '.pdf', { type: 'application/pdf' }), title, 'report');
    toast('נשמר בתיק הפרויקט');
  } catch (e) { toast(e?.message === 'pdf-timeout' ? 'הדוח לקח יותר מדי זמן — נסו שוב, או "הדפסה"' : e?.message === 'lib' ? 'אין קליטה — נסו שוב' : 'לא נשמר — נסו שוב'); }
  btn.disabled = false; btn.innerHTML = lbl;
}

// ביקורים: כל ממצא — טקסט מלא (פסקאות, נערך בדוח) + כל תמונה בנפרד; הסיכום בנפרד. vDef = ברירת המחדל (מההחתמה / visitDefault)
const VLBL = { client_tour: 'סיור עם הלקוח', quality: 'בקרת איכות' };
function visitSel(visits, vDef, on, tx) {
  return visits.map(v => { const d = vDef.get(v.id), fi = new Set(d?.f || []);
    const F = (v.findings || []).map((f, i) => { const k = `vf:${v.id}:${i}`, dflt = fi.has(i), raw = (f.text || '').trim();
      const text = raw && on(k, dflt) ? tx(k, raw) : '';
      const ph = visitPhotos(f).filter((x, j) => on(`vp:${v.id}:${i}:${j}`, dflt));
      return { k, text, ph }; }).filter(f => f.text.trim() || f.ph.length);
    const sk = 'vs:' + v.id, s = (v.summary || '').trim() && on(sk, !!d?.s) ? tx(sk, v.summary.trim()) : '';
    return { v, F, s, sk }; }).filter(b => b.F.length || b.s.trim());
}
function visitItems(visits, vDef, fu) {
  return visits.flatMap(v => { const d = vDef.get(v.id), fi = new Set(d?.f || []), lbl = `${dm(v.visit_date)} · ${VLBL[v.kind] || 'ביקור'}`;
    return [...(v.findings || []).flatMap((f, i) => { const tt = (f.text || '').trim(), P = visitPhotos(f);
      return [...(tt ? [{ k: `vf:${v.id}:${i}`, l: `${lbl} · ממצא ${i + 1}`, s: tt.slice(0, 120), on: fi.has(i) }] : []),
        ...P.map((x, j) => ({ k: `vp:${v.id}:${i}:${j}`, l: `תמונה ${j + 1}${tt ? '' : ' · ' + lbl}`, img: fu[x], sub: true, on: fi.has(i) })).filter(x => x.img)]; }),
      ...((v.summary || '').trim() ? [{ k: 'vs:' + v.id, l: `${lbl} · סיכום`, s: v.summary.trim().slice(0, 120), on: !!d?.s }] : [])]; });
}
function visitPage(VB, url, pilot, foot) {
  if (!VB.length) return '';
  return `<div class="pg flow cr-visit"><div class="pad"><div class="rsec">${pilot ? 'PILOT SUMMARY' : 'SITE VISIT'}</div><h2>${pilot ? 'סיכום הפיילוט' : 'ממצאי ביקור'}</h2><div class="rule"></div>
    ${VB.map(b => `<div class="ba"><div class="band"><span class="t">${esc(fmt(b.v.visit_date))}</span><span class="d">${esc(VLBL[b.v.kind] || 'סיכום מקצועי')}</span><span class="ln"></span></div>
      ${b.F.map(f => { const ph = f.ph.map(url).filter(Boolean); return `<div class="cr-vf">${f.text.trim() ? `<div class="cr-tx" data-ek="${f.k}">${pp(f.text)}</div>` : ''}${ph.length ? `<div class="row3">${ph.map(u => `<div class="shot"><img src="${esc(u)}" alt=""></div>`).join('')}</div>` : ''}</div>`; }).join('')}
      ${b.s.trim() ? `<div class="cr-vf cr-vs"><b>סיכום</b><div class="cr-tx" data-ek="${b.sk}">${pp(b.s)}</div></div>` : ''}</div>`).join('')}
  </div>${foot()}</div>`;
}
// דוחות יומיים מלאים (מה שראש הצוות שלח) — כל יום בלוק נערך
function notesPage(RTs, foot) {
  if (!RTs.length) return '';
  return `<div class="pg flow"><div class="pad"><div class="rsec">FIELD NOTES</div><h2>יומן עבודה מפורט</h2><div class="rule"></div>
    ${RTs.map(x => `<div class="ba"><div class="band"><span class="t">${esc(fmt(x.d))}</span><span class="ln"></span></div><div class="cr-tx" data-ek="${x.k}">${pp(x.t)}</div></div>`).join('')}</div>${foot()}</div>`;
}
const listSec = (rsec, h, X, top = true) => X.length ? `<div class="rsec"${top ? ' style="margin-top:11mm"' : ''}>${rsec}</div><h2 class="cr-h3">${h}</h2><ul class="cl">${X.map(x => `<li data-ek="${x.k}">${bdi(x.t)}</li>`).join('')}</ul>` : '';
// דוח יומי מלא לכל יום: הטקסט שנשלח מהאפליקציה, אחרת ההערות מהדוח במאנדי
function dayTexts(wds, reps) {
  const RT = new Map();
  for (const w of wds) if ((w.report_text || '').trim()) RT.set(w.day, w.report_text.trim());
  for (const r of reps) if (r.report_date && !RT.has(r.report_date) && (r.notes || '').trim()) RT.set(r.report_date, [r.work, r.notes].filter(Boolean).join('\n').trim());
  return RT;
}
const phTag = x => `${dm(x.d)}${x.k === 'before' ? ' · לפני' : x.k === 'after' ? ' · אחרי' : ''}`;

export async function renderClientReport(el, pid) {
  el.innerHTML = '<div class="skel tall"></div>';
  // מנהלים · ראש צוות (תפקיד, או ראש צוות של יום בפרויקט — כמו מי שמותר לו להחתים). קישור ללקוח — מנהלים בלבד (RLS project_shares)
  const M = isManager();
  if (!M) { const lead = state.profile?.role === 'crew_lead' || (await sb.from('work_days').select('id').eq('project_id', pid).eq('crew_lead_id', state.user.id).limit(1).then(r => r.data?.length, () => 0));
    if (!lead) { el.innerHTML = `<header class="phead"><a class="back" href="#/p/${pid}" aria-label="חזרה">${icon('back', 20)}</a></header><div class="empty-card"><span class="ei">${icon('shield', 26)}</span><span><b>הדוח ללקוח — לראש הצוות ולמנהלים</b></span></div>`; return; } }
  const q = x => x.then(r => r.data || []).catch(() => []);
  const [{ data: p }, days, tasks, reps0, ph, sos, { data: me }, local, iss, DR, ST, SC0, DF0] = await Promise.all([
    sb.from('projects').select(`*, sites(${SITE_SEL})`).eq('id', pid).single(),
    q(sb.from('work_days').select('id,day,status,work_types,signoff,gallons,material,weather_stop,report_text').eq('project_id', pid).eq('status', 'done').order('day')),
    q(sb.from('tasks').select('id,title,status,phase,visit_id,buildings(name)').eq('project_id', pid).neq('status', 'dropped').order('day_no').order('seq')),
    q(sb.from('field_reports').select('report_date,work,gallons,notes,photos').eq('project_id', pid).eq('excluded', false).order('report_date')),
    q(sb.from('photos').select('id,kind,storage_path,work_day_id,created_at,caption').eq('project_id', pid).in('kind', ['before', 'after', 'general']).order('created_at')).then(L => L.filter(notLoadPh)),   // בלי תמונות ההעמסה (rc183)
    q(sb.from('project_signoffs').select('*').eq('project_id', pid).order('created_at', { ascending: false }).limit(1)),
    sb.from('app_settings').select('value').eq('key', 'company').maybeSingle(),
    cache.get('signoff-last:' + pid).catch(() => null),
    q(sb.from('issues').select('id,kind,body,resolution,closed_at').eq('project_id', pid).eq('status', 'closed').in('kind', ['site', 'other']).order('closed_at')),
    loadDraft(pid, 'final'),
    // rc189: מצב הדוח (טיוטה / אושר / נשלח), שינויי היקף שאושרו (בלי סכום), ליקויים שאומתו
    sb.rpc('client_report_state', { p: pid }).then(r => r.data || null, () => null),
    sb.rpc('scope_list', { p: pid }).then(r => (r.data?.items || []).filter(x => x.status === 'approved'), () => []),
    q(sb.from('defects').select('id,title,facade,fix_note,buildings(name)').eq('project_id', pid).eq('status', 'verified').order('verified_at')),
  ]);
  if (!p) { el.innerHTML = `<header class="phead">${backBtn('#/')}<h1>דוח ללקוח</h1></header><div class="empty-line">הפרויקט לא נמצא</div>`; return; }
  // דוחות ביקור (מנהלים — RLS) → "סיכום הפיילוט" / "ממצאי ביקור"; השירות קובע את השפה של כל הדוח
  const visits = await q(sb.from('project_visits').select('id,kind,visit_date,findings,summary,summary_client').eq('project_id', pid).order('visit_date'));
  const [t, staff] = await Promise.all([svcFor(p, visits), staffNames()]), fw = l => fixWorks(l, t).filter(w => w !== 'אחר');   // "אחר" = לא נבחר סוג עבודה. לא כותבים את זה ללקוח
  const pilot = isPilot(p, visits.flatMap(vText));
  // החתימה האחרונה קובעת את ברירת המחדל (ימים, תמונות, משימות, מקטעים). חתימה שנשמרה בטלפון ועוד לא הגיעה לשרת — משמשת מיד
  let so = sos[0] || null;
  if (local && (!so || so.id === local.id || new Date(local.created_at) > new Date(so.created_at))) so = { ...(so || {}), ...local };
  if (so?.id && sos[0]?.id === so.id && local) cache.set('signoff-last:' + pid, null).catch(() => {});
  const repBy = so?.created_by || null;   // נציג E-Drone בחתימה = מי שהחתים את הלקוח
  const repName = repBy ? (repBy === state.user.id ? state.profile.full_name : await sb.from('profiles').select('full_name').eq('id', repBy).maybeSingle().then(r => r.data?.full_name || '', () => '')) : '';
  const legacy = !so && [...days].reverse().find(d => d.signoff)?.signoff;
  const inc = so?.include || null, snap = so?.snapshot || null, sec = { works: true, photos: true, qty: false, issues: false, ...(inc?.sections || {}) };
  const reps = reps0.filter(r => r.report_date && !/^⚠/.test(r.notes || ''));
  // ---- ימים
  const D = new Map();
  for (const w of days) D.set(w.day, { d: w.day, work: fw(w.work_types).join(' · '), gal: Number(w.gallons) || 0, mat: w.material });
  for (const r of reps) if (!D.has(r.report_date)) D.set(r.report_date, { d: r.report_date, work: fw((r.work || '').split(/\s*[·,]\s*/)).join(' · '), gal: Number(r.gallons) || 0 });
  for (const x of snap?.days || []) D.set(x.d, { ...(D.get(x.d) || {}), d: x.d, work: (x.work ? fw(x.work.split(/\s*[·,]\s*/)).join(' · ') : '') || D.get(x.d)?.work || '', gal: x.gal ?? D.get(x.d)?.gal, mat: x.mat ?? D.get(x.d)?.mat });
  const allDates = [...D.keys()].sort();
  const defDays = new Set(inc?.days?.length ? inc.days : allDates);
  const RT = dayTexts(days, reps);
  // ---- תמונות: הכל (לפני/אחרי/כלליות + תמונות הדוחות). ברירת מחדל = מה שנבחר בהחתמה, אחרת לפני/אחרי + תמונות הדוחות
  const wdDay = new Map(days.map(w => [w.id, w.day]));
  const pk = x => `p:${x.b}:${x.p}`;
  const PH0 = [...ph.map(x => ({ id: x.id, b: 'field', p: x.storage_path, k: x.kind, d: wdDay.get(x.work_day_id) || isoDay(new Date(x.created_at)) })),
    ...reps.flatMap(r => (r.photos || []).filter(Boolean).map(path => ({ b: 'media', p: path, k: 'doc', d: r.report_date })))];
  for (const x of inc?.photos || []) if (!PH0.some(y => pk(y) === pk(x))) PH0.push(x);
  const defPh = new Set(inc && !sec.photos ? [] : inc?.photos?.length ? inc.photos.map(pk) : (PH0.some(x => x.k !== 'general') ? PH0.filter(x => x.k !== 'general') : PH0).map(pk));   // רק תמונות "מהעבודה": עדיף מדוח בלי אף תמונה
  const sigPath = so?.signature_path && !so.sigData ? [so.signature_path] : legacy?.signature_path ? [legacy.signature_path] : [];
  const vDef = new Map((Array.isArray(inc?.visits) ? inc.visits : visits.map(visitDefault)).map(x => [x.id, x]));
  const vphAll = visits.flatMap(v => (v.findings || []).flatMap(f => visitPhotos(f)));
  const [fu, mu] = await Promise.all([signedUrls('field', PH0.filter(x => x.b === 'field').map(x => x.p).concat(sigPath, vphAll)).catch(() => ({})),
    signedUrls('media', PH0.filter(x => x.b === 'media').map(x => x.p).concat(p.cover_path ? [p.cover_path] : [])).catch(() => ({}))]);
  const url = x => (x.b === 'field' ? fu : mu)[x.p];
  const sigUrl = so?.sigData || (sigPath[0] && fu[sigPath[0]]) || null;
  // ---- משימות (בלי פריטי תיקון) · פרוטוקול תיקונים · תקלות שטופלו
  const defT = id => inc ? (inc.tasks || []).includes(id) : true;
  const TK = tasks.filter(x => x.status === 'done' && !x.visit_id);
  const TI = TK.length || !snap?.tasks?.length ? TK.map(x => ({ k: 't:' + x.id, l: x.title, b: x.buildings?.name || null, on: defT(x.id) })) : snap.tasks.map((x, i) => ({ k: 'ts:' + i, l: x.t, b: x.b, on: true }));
  const RPI = tasks.filter(x => x.visit_id && x.status === 'done').map(x => ({ k: 'rp:' + x.id, l: x.title, b: x.buildings?.name || null, on: defT(x.id) }));
  const snapIss = snap?.issues || [];
  const ISI = iss.length ? iss.map(x => ({ k: 'is:' + x.id, l: x.body || '', r: x.resolution || '', on: sec.issues && (!snapIss.length || snapIss.some(y => y.b === x.body)) }))
    : snapIss.map((x, i) => ({ k: 'iss:' + i, l: x.b || '', r: x.r || '', on: sec.issues }));
  const hasSo = !!(so || legacy);
  // rc189: שינויי היקף שאושרו + ליקויים שאומתו — כל פעולה בשטח מופיעה בדוח (שרשרת). בלי סכומים
  const SCI = SC0.map(x => ({ k: 'sc:' + x.id, l: `${x.kind === 'remove' ? 'הורדה' : 'תוספת'}: ${x.title}${x.building ? ' · ' + x.building : ''}${x.days ? ` · ${x.days} ${Number(x.days) === 1 ? 'יום' : 'ימי'} עבודה` : ''}`, on: true }));
  // it-security: הערת התיקון של הצוות כבויה כברירת מחדל (טקסט פנימי). המנהל מדליק ב"מה נכנס" אם מתאים ללקוח
  const DFI = DF0.flatMap(x => [{ k: 'df:' + x.id, l: [x.title, x.buildings?.name, x.facade].filter(Boolean).join(' · '), on: true },
    ...(x.fix_note ? [{ k: 'dfn:' + x.id, l: 'מה תוקן: ' + x.fix_note, on: false }] : [])]);
  const on = (k, d) => DR.sel[k] ?? d, tx = (k, d) => DR.txt[k] ?? d;
  const rating = so?.rating || null, ok = so ? so.full_ok !== false : legacy ? legacy.satisfied !== false : null;
  const byStaff = isStaffSigner(so?.signer_name || legacy?.name, staff);   // חתימת עובד שלנו לא מוצגת כאישור לקוח
  const signer = so?.signer_name || legacy?.name || '', role = so?.signer_role || legacy?.role || '', signedAt = (so?.created_at || legacy?.at) ? isoDay(new Date(so?.created_at || legacy?.at)) : '';   // תאריך ישראל, לא UTC
  const place = cleanPlace(p.sites?.name || p.name.replace(/^[^—]*—\s*/, ''));
  const co = me?.value || {}, coLine = [co.phone, co.email, co.web].filter(Boolean).map(x => `<bdi dir="ltr">${esc(x)}</bdi>`).join(' · ');
  const stars = n => `<span class="cr-stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const foot = n => `<div class="cr-pf"><span><bdi dir="ltr"><b>E-Drone</b> Technologies</bdi> · ${esc(place)}</span><span>${n}</span></div>`;
  const shot = (x, tag, cls = '') => `<div class="shot ${cls}"><img src="${esc(url(x))}" alt="">${tag ? `<span class="tag ${tag === 'אחרי' ? 'a' : ''}">${tag}</span>` : ''}</div>`;
  // ---- לפני / אחרי: רק זוגות שהמנהל בחר בעריכה (DR.ba = מזהי photos). בלי בחירה — אין סעיף ואין זיווג אוטומטי
  const byId = new Map(PH0.filter(x => x.id).map(x => [x.id, x]));
  // החותם כיבה את סעיף התמונות בהחתמה → אין לפני/אחרי בדוח וב-PDF (כמו בקישור ללקוח, functions/share)
  const baOn = sec.photos !== false;
  const pairsOf = () => !baOn ? [] : (DR.ba || []).map(x => [byId.get(x.b), byId.get(x.a)]).filter(([b, a]) => b && a && url(b) && url(a));
  const baTag = (x, t) => `<span class="tag ${t === 'אחרי' ? 'a' : ''}">${t} · <bdi dir="ltr">${dm(x.d)}</bdi></span>`;
  const baShot = (x, t) => `<div class="shot"><img src="${esc(url(x))}" alt="">${baTag(x, t)}</div>`;
  const baPages = (BA, foot) => !BA.length ? '' : Array.from({ length: Math.ceil(BA.length / 2) }, (_, i) => BA.slice(i * 2, i * 2 + 2)).map((pg, i) => `<div class="pg cr-ba"><div class="pad">${i ? '' : '<div class="rsec">BEFORE / AFTER</div><h2>לפני ואחרי</h2><div class="rule"></div>'}
      ${pg.map(([b, a], j) => `<div class="cr-bap"><div class="row2 cr-pair">${baShot(b, 'לפני')}${baShot(a, 'אחרי')}</div><button type="button" class="cr-x cr-ed" data-bax="${i * 2 + j}" aria-label="הסרת הזוג מהדוח">×</button></div>`).join('')}
      ${i === Math.ceil(BA.length / 2) - 1 ? '<button type="button" class="btn ghost cr-ed cr-add" data-baadd>+ זוג לפני / אחרי</button>' : ''}</div>${foot()}</div>`).join('');
  // מה בוצע — בשפת השירות: חזיתות לפי הימים; פנלים/הצללה/סריקה — מונח השירות + הקשר האתר ("על גגות הלולים")
  const whatOf = works => ['facade', 'windows'].includes(t.key) ? (works.join(', ') || t.work) : t.key === 'other' ? works.join(', ') : [t.workFull, ...works.filter(w => w !== t.day)].join(', ');
  const whatAll = whatOf([...new Set(allDates.flatMap(d => (D.get(d).work || '').split(/\s*[·,]\s*/).filter(Boolean)))]);
  // הצוות דיווח על בעיה: לא כותבים "בוצע בהתאם לתכנית". מי שמאשר מנסח
  const field = days.map(w => ({ d: w.day, t: ownWords(w.report_text) })).filter(x => x.t), trouble = field.filter(x => TROUBLE.test(x.t));
  const sumDef = [trouble.length ? (pilot ? 'הפיילוט בוצע.' : 'העבודה בוצעה.') : pilot ? 'הפיילוט בוצע בהתאם לתכנית שתואמה' + (visits.length ? ', והמסקנות המקצועיות מפורטות בדוח.' : '.') : 'העבודה בוצעה בהתאם לתכנית ובלוח הזמנים שתואם.', t.safety, t.care].join('\n');
  const introOf = (what, dates, vb) => inc?.text && !/\n/.test(inc.text.trim()) && inc.text.length > 60 ? inc.text
    : `E-Drone ביצעה ${what ? (pilot ? 'פיילוט ל' : '') + what : pilot ? 'פיילוט' : 'עבודה'} ב${place}${dates.length ? (dates.length > 1 ? `, בין ${fmt(dates[0])} ל-${fmt(dates.at(-1))}` : `, ב-${fmt(dates[0])}`) : ''}. העבודה בוצעה באמצעות רחפן ייעודי ובצוות מוסמך, תוך שמירה על בטיחות האתר והפרעה מינימלית לשגרה.${pilot && vb ? ' ממצאי הפיילוט והמסקנות המקצועיות מפורטים בהמשך.' : ''}`;

  function build() {
    const wk = (DR.txt.work || '').trim();
    const dates = allDates.filter(d => on('d:' + d, defDays.has(d)));
    const L = dates.map(d => ({ ...D.get(d), k: 'dl:' + d, work: tx('dl:' + d, wk || D.get(d).work || '') }));
    const works = wk ? [wk] : [...new Set(dates.flatMap(d => (D.get(d).work || '').split(/\s*[·,]\s*/).filter(Boolean)))];
    const BA = pairsOf(), inBA = new Set(BA.flat().map(pk));
    const PH = PH0.filter(x => url(x) && on(pk(x), defPh.has(pk(x))) && !inBA.has(pk(x)));
    // תיעוד: התמונות שנבחרו לפי יום, בשורות — בלי זיווג אוטומטי (הזוגות רק בסעיף "לפני ואחרי")
    const blocks = dates.map(d => ({ d, work: L.find(x => x.d === d)?.work, pairs: [], rest: PH.filter(x => x.d === d) })).filter(x => x.rest.length);
    const pages = paginate(blocks);
    const afterAll = BA.length ? BA.map(x => x[1]) : PH.filter(x => x.k !== 'before');
    const hero = (p.cover_path && mu[p.cover_path]) || (afterAll.length && url(afterAll.at(-1))) || (PH[0] && url(PH[0])) || coverArt(p.name);
    const VB = visitSel(visits, vDef, on, tx);
    const T = TI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, x.l), b: x.b }));
    const RP = RPI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, [x.l, x.b].filter(Boolean).join(' · ')) }));
    const IS = ISI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, [x.l, x.r].filter(Boolean).join(' — ')) }));
    const SC = SCI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, x.l) })), DF = DFI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, x.l) }));
    const RTs = allDates.filter(d => RT.has(d) && on('r:' + d, false)).map(d => ({ d, k: 'r:' + d, t: tx('r:' + d, RT.get(d)) })).filter(x => x.t.trim());
    const qty = sec.qty ? (snap?.qty || { gallons: L.reduce((s, x) => s + (x.gal || 0), 0), material: [...new Set(L.map(x => x.mat).filter(Boolean))] }) : null;
    const showSo = signer && on('so', hasSo && !byStaff);
    const intro = tx('intro', introOf(wk || whatOf(works), dates, VB.length));
    let pn = 1;
    const html = `<div class="pg"><div class="hero"><img src="${esc(hero)}" alt=""><div class="hero-top"><div class="wordmark"><div class="w">E-DRONE</div><div class="t">TECHNOLOGIES</div></div><div class="kicker">PROJECT REPORT</div></div>
        <div class="hero-txt"><div class="lbl">${pilot ? 'דוח סיכום פיילוט' : 'דוח סיכום פרויקט'}</div><h1 data-ek="title">${bdi(tx('title', place))}</h1><div class="sub" data-ek="client">${bdi(tx('client', p.client_name || ''))}</div></div></div>
        <div class="stats"><div class="stat"><div class="n">${dates.length || '—'}</div><div class="c">ימי עבודה</div></div><div class="stat"><div class="n">${T.length || works.length || 1}</div><div class="c">${T.length ? 'משימות שבוצעו' : 'סוגי עבודה'}</div></div>
          <div class="stat"><div class="n">${PH.length + inBA.size || '—'}</div><div class="c">תמונות תיעוד</div></div><div class="stat"><div class="n">${showSo && rating ? `${rating}<em>/5</em>` : showSo && ok != null ? '✓' : '—'}</div><div class="c">${showSo && rating ? 'שביעות רצון' : 'אישור לקוח'}</div></div></div>
        <div class="intro"><div class="cr-tx" data-ek="intro">${pp(intro)}</div></div>
        <div class="meta"><div><div class="k">לקוח</div><div class="v" data-ek="mclient">${bdi(tx('mclient', p.client_name || '—'))}</div></div><div><div class="k">אתר</div><div class="v" data-ek="addr">${bdi(tx('addr', p.sites?.address || place || '—'))}</div></div><div><div class="k">מועד ביצוע</div><div class="v">${dates.length ? `<bdi dir="ltr">${dm(dates[0])}${dates.length > 1 ? '–' + dm(dates.at(-1)) : ''}</bdi>` : '—'}</div></div></div>
        <div class="foot"><span><b>E-Drone</b> Technologies</span>${coLine ? `<span>${coLine}</span>` : ''}</div></div>
      ${pilot ? visitPage(VB, x => fu[x], true, () => foot(++pn)) : ''}
      ${baPages(BA, () => foot(++pn))}
      ${baOn && !BA.length && byId.size > 1 && !pages.length ? '<button type="button" class="btn ghost cr-ed cr-add cr-baadd" data-baadd>+ לפני / אחרי</button>' : ''}
      ${pages.map((pg, i) => `<div class="pg"><div class="pad">${i ? '' : `<div class="rsec">DOCUMENTATION</div><h2>תיעוד העבודה</h2><div class="rule"></div>${baOn && !BA.length && byId.size > 1 ? '<button type="button" class="btn ghost cr-ed cr-add cr-baadd" data-baadd>+ לפני / אחרי</button>' : ''}`}
        ${pg.map(bl => `<div class="ba"><div class="band"><span class="t">${esc(fmt(bl.d))}${bl.cont ? ' <small class="cont">(המשך)</small>' : ''}</span>${bl.work && !bl.cont ? `<span class="d">${esc(bl.work)}</span>` : ''}<span class="ln"></span></div>
          ${bl.pairs.map(([b, a]) => `<div class="row2 cr-pair">${shot(b, 'לפני')}${shot(a, 'אחרי')}</div>`).join('')}
          ${bl.rest.length ? `<div class="row3">${bl.rest.map(x => shot(x, x.k === 'before' ? 'לפני' : x.k === 'after' ? 'אחרי' : '')).join('')}</div>` : ''}</div>`).join('')}
        </div>${foot(++pn)}</div>`).join('')}
      ${pilot ? '' : visitPage(VB, x => fu[x], false, () => foot(++pn))}
      ${notesPage(RTs, () => foot(++pn))}
      <div class="pg"><div class="pad"><div class="rsec">SCOPE</div><h2>פירוט העבודה</h2><div class="rule"></div>
        ${scopeTable(scopeRows(T, works.length ? works : [pilot ? 'פיילוט' : 'עבודה באתר'], DR, on, tx), T.some(x => x.b), tx)}
        ${L.length ? `<div class="rsec" style="margin-top:11mm">FIELD LOG</div><h2 class="cr-h3">יומן ימי העבודה</h2>
          <table class="cr-log"><tr><th>תאריך</th><th>עבודה</th>${qty ? '<th>כמות</th>' : ''}</tr>${L.map(x => `<tr><td class="cr-d"><bdi dir="ltr">${dm(x.d)}</bdi></td><td data-ek="${x.k}">${bdi(x.work || 'עבודה באתר')}</td>${qty ? `<td>${x.gal ? `<bdi dir="ltr">${x.gal}</bdi> גל׳` : ''}</td>` : ''}</tr>`).join('')}</table>
          ${qty && (qty.gallons || qty.material?.length) ? `<div class="cr-qty">${qty.gallons ? `<span><b><bdi dir="ltr">${qty.gallons}</bdi></b> גלונים בסה״כ</span>` : ''}${qty.material?.length ? `<span>${esc(qty.material.join(' · '))}</span>` : ''}</div>` : ''}` : ''}
        ${listSec('REPAIRS', 'נקודות שתוקנו', RP)}
        ${listSec('RESOLVED', 'נקודות שטופלו', IS)}
        ${listSec('CHANGES', 'שינויים בהיקף העבודה', SC)}
        ${listSec('CLIENT NOTES', 'הערות שטופלו', DF)}
      </div>${foot(++pn)}</div>
      <div class="pg"><div class="pad">
        ${showSo ? `<div class="rsec">CLIENT APPROVAL</div><h2>אישור הלקוח</h2><div class="rule"></div><div class="cr-sign"><div class="cr-sv"><div class="k">החותם</div><div class="v">${bdi(signer)}${role ? ` · ${esc(role)}` : ''}</div>
            <div class="k">תאריך</div><div class="v">${signedAt ? fmt(signedAt) : ''}</div>
            ${rating ? `<div class="k">שביעות רצון</div><div class="v">${stars(rating)}</div>` : ''}</div>
          <div class="cr-sig">${sigUrl ? `<img src="${esc(sigUrl)}" alt="חתימה">` : ''}<span>חתימת הלקוח</span></div></div>
          <div class="cr-sign cr-rep"><div class="cr-sv"><div class="k">נציג E-Drone</div><div class="v" data-ek="rep">${bdi(tx('rep', repName || ''))}&nbsp;</div><div class="k">חברה</div><div class="v"><bdi dir="ltr">E-Drone Technologies</bdi></div></div>
            <div class="cr-sig"><span>חתימת נציג E-Drone</span></div></div>
          <div class="note"><div class="cr-tx" data-ek="sonote">${pp(tx('sonote', `${ok === false ? 'העבודה אושרה עם הערות.' : pilot ? 'הפיילוט בוצע ואושר על ידי הלקוח.' : 'העבודה בוצעה במלואה ולשביעות רצון הלקוח.'}${so?.notes || legacy?.notes ? ` ${so?.notes || legacy?.notes}` : ''}`))}</div></div>`
        : !hasSo || byStaff ? '<div class="rsec">CLIENT APPROVAL</div><h2>אישור הלקוח</h2><div class="rule"></div><div class="note"><p>טרם נחתם על ידי הלקוח.</p></div>' : ''}
        <div class="rsec" style="margin-top:${showSo || !hasSo || byStaff ? 12 : 0}mm">SUMMARY</div><h2>סיכום</h2><div class="rule"></div>
        <ul class="cl" data-ek="summary">${lis(tx('summary', sumDef))}</ul>
        <div class="end"><div class="l"><b>E-Drone Technologies</b>${coLine ? `<br>${coLine}` : ''}</div><img src="logo.png" alt="E-Drone"></div></div>${foot(++pn)}</div>`;
    return { html, PH, afterAll, BA };
  }
  // הבחירה בפאנל: כל מקורות התוכן של הפרויקט
  const groups = () => [
    { t: 'נוסחים', open: true, items: [], txt: [{ k: 'work', l: 'שם העבודה בדוח (במקום סוג העבודה מהימים)', v: '' }, { k: 'intro', l: 'פסקת פתיחה', v: introOf(whatAll, allDates.filter(d => defDays.has(d)), visits.length), rows: 4 }, { k: 'summary', l: 'סיכום (שורה לכל נקודה)', v: sumDef, rows: 4 }] },
    { t: 'ימי עבודה', items: allDates.map(d => ({ k: 'd:' + d, l: fmt(d), s: D.get(d).work || '', on: defDays.has(d) })) },
    { t: 'דוחות יומיים', items: allDates.filter(d => RT.has(d)).map(d => ({ k: 'r:' + d, l: fmt(d), s: RT.get(d).slice(0, 120), on: false })) },
    { t: pilot ? 'סיכום הפיילוט ודוחות ביקור' : 'דוחות ביקור', open: pilot, items: visitItems(visits, vDef, fu) },
    { t: 'תמונות לפני / אחרי ונוספות', grid: true, items: PH0.filter(url).map(x => ({ k: pk(x), img: url(x), tag: phTag(x), on: defPh.has(pk(x)) })) },
    { t: 'משימות שבוצעו', items: TI.map(x => ({ k: x.k, l: x.l, s: x.b || '', on: x.on })) },
    { t: 'פרוטוקול תיקונים', items: RPI.map(x => ({ k: x.k, l: x.l, s: x.b || '', on: x.on })) },
    { t: 'תקלות שטופלו', items: ISI.map(x => ({ k: x.k, l: x.l, s: x.r, on: x.on })) },
    { t: 'שינויי היקף שאושרו', items: SCI.map(x => ({ k: x.k, l: x.l, on: x.on })) },
    { t: 'הערות שטופלו', items: DFI.map(x => ({ k: x.k, l: x.l, on: x.on })) },
    { t: 'חתימת הלקוח', items: signer ? [{ k: 'so', l: signer + (role ? ' · ' + role : ''), s: signedAt ? fmt(signedAt) : '', on: hasSo && !byStaff }] : [] },
  ];
  const save = draftSaver(pid, 'final', DR), ref = {};
  // לפני אישור: רק מה שבאמת חסר בדוח הזה, עם הפעולה בשורה. לא נכנס להדפסה, ל-PDF או לקישור
  function checks() {
    const box = $('#crq'); if (!box) return;
    const noWork = !(DR.txt.work || '').trim() && !allDates.some(d => D.get(d).work) && !TI.length, L = [];
    if (trouble.length) L.push(`<div class="crq-r"><span class="grow"><b>הצוות דיווח על בעיה</b>${trouble.map(x => `<span class="crq-t">${esc(x.t)}</span>`).join('')}</span></div>`);
    if (noWork) L.push(`<form class="crq-r" id="crqw"><label class="grow"><b>מה בוצע?</b><input id="crqi" maxlength="80" autocomplete="off" placeholder="למשל: הסרת צמנט מחזית"></label><button class="btn sm">הוספה</button></form>`);
    if (byStaff || !hasSo) L.push(`<div class="crq-r"><span class="grow"><b>${byStaff ? 'חתם עובד שלנו, לא הלקוח' : 'הלקוח עוד לא חתם'}</b><small>בדוח כתוב שטרם נחתם</small></span><a class="btn sm" href="#/signoff/${pid}">להחתים</a></div>`);
    if (baOn && !(DR.ba || []).length && PH0.some(x => x.k === 'before') && PH0.some(x => x.k === 'after')) L.push(`<div class="crq-r"><span class="grow"><b>יש תמונות לפני ואחרי</b><small>עוד לא נבחר זוג</small></span><button type="button" class="btn sm" id="crqb">לבחור</button></div>`);
    box.innerHTML = L.length ? `<section class="card crq" aria-label="לפני שליחה"><h3 class="sh">לפני שליחה</h3>${L.join('')}</section>` : '';
    const f = $('#crqw', box); if (f) f.onsubmit = e => { e.preventDefault(); const v = $('#crqi', f).value.trim(); if (!v) return $('#crqi', f).focus(); DR.txt.work = v; save.soon(); draw(); checks(); };
    const b = $('#crqb', box); if (b) b.onclick = () => pickPair([...byId.values()].filter(url), url, DR.ba, x => { DR.ba.push(x); save.soon(); draw(); checks(); });
  }
  let cur;
  const draw = () => { cur = build(); const cr = $('#cr'); if (!cr) return; const y = cr.closest('.app')?.scrollTop; cr.innerHTML = cur.html; bindEdits(cr, DR, save, k => ref.pk?.sync(k)); bindScope(cr, DR, save, draw);
    $$('[data-baadd]', cr).forEach(b => b.onclick = () => pickPair([...byId.values()].filter(url), url, DR.ba, pr => { DR.ba.push(pr); save.soon(); draw(); }));
    $$('[data-bax]', cr).forEach(b => b.onclick = () => { const pr = cur.BA[+b.dataset.bax]; if (!pr) return; DR.ba = DR.ba.filter(x => !(x.b === pr[0].id && x.a === pr[1].id)); save.soon(); draw(); });
    if (y != null) cr.closest('.app').scrollTop = y; };
  // rc189: טיוטה ← אושר ← נשלח. ליים אחד: אישור (טיוטה) / שליחה ללקוח (אושר) / PDF (נשלח, או למי שלא מאשר)
  const CAN = !!ST?.can_approve, stv = ST?.status || 'draft';
  const stPill = !ST ? '' : stv === 'sent' ? `<span class="pill ok">נשלח <bdi dir="ltr">${dm(isoDay(new Date(ST.sent_at)))}</bdi></span>` : stv === 'approved' ? '<span class="pill">אושר</span>'
    : `<span class="pill">${ST.changed ? 'נערך אחרי האישור' : 'טיוטה'}</span>`;
  const mainBtn = !CAN ? '' : stv === 'draft' ? `<button class="btn primary sm" id="crok">${icon('send', 16)} אישור ושליחה</button>`
    : stv === 'approved' ? `<button class="btn primary sm" id="crsend">${icon('send', 16)} שליחה ללקוח</button>` : `<button class="btn ghost sm" id="crsend">${icon('send', 16)}<span class="rt-l"> שליחה שוב</span></button>`;
  el.innerHTML = `<div class="rep-toolbar"><a class="back" href="#/p/${pid}/s" aria-label="חזרה">${icon('back', 20)}</a><div class="grow rt-t"><b>דוח ללקוח</b>${!hasSo || stPill ? `<span class="rt-st">${hasSo ? '' : '<span class="pill warn">לפני חתימה</span>'}${stPill}</span>` : ''}</div>
      <button class="btn ghost sm" id="rpkb">${icon('check', 16)}<span class="rt-l"> מה נכנס</span></button>
      <button class="btn ghost sm" id="collage">קולאז׳</button><button class="btn ghost sm" id="print">הדפסה</button>
      ${M ? `<button class="btn ghost sm" id="crsave" aria-label="שמירה לתיק הפרויקט">${icon('folder', 16)}<span class="rt-l"> לתיק</span></button>` : ''}<button class="btn ${mainBtn && stv !== 'sent' ? 'ghost' : 'primary'} sm" id="crsh" aria-label="שיתוף PDF">${shareIcon(16)} PDF</button>${mainBtn}</div>
    <div id="crq"></div><div class="creport" id="cr"></div>`;
  draw(); if (CAN && stv === 'draft') checks();
  document.body.classList.add('printing-report');
  addEventListener('hashchange', () => document.body.classList.remove('printing-report'), { once: true });
  $('#print').onclick = () => { const tt = document.title; document.title = `E-Drone · ${place}`; window.print(); setTimeout(() => document.title = tt, 500); };
  // קולאז׳ רק מזוג שנבחר (לא זיווג אוטומטי). אין זוג — פותחים את הבחירה
  $('#collage').onclick = e => { const pr = cur.BA[0], btn = e.currentTarget;
    if (!baOn) return toast('סעיף התמונות כבוי בהחתמה');
    if (pr) return collage([url(pr[0])], [url(pr[1])], place, btn);
    pickPair([...byId.values()].filter(url), url, DR.ba, x => { DR.ba.push(x); save.soon(); draw(); collage([url(byId.get(x.b))], [url(byId.get(x.a))], place, btn); }); };
  // PDF: אחרי השיתוף, ואם הדוח מאושר — שואלים אם נשלח ללקוח (רק לחיצה מפורשת רושמת)
  $('#crsh').onclick = async e => { await sharePrint(e.currentTarget, $('#cr'), `דוח E-Drone - ${place}`, `דוח סיכום · ${place}`);
    if (!CAN || stv === 'draft') return;
    if (!(await confirmBox('הדוח נשלח ללקוח?', { ok: 'נשלח' }))) return;
    const { error } = await sb.rpc('client_report_sent', { p: pid, p_via: 'pdf' }); if (error) return toast(errText(error, 'לא נשמר — נסו שוב'));
    toast('נרשם: הדוח נשלח'); renderClientReport(el, pid); };
  const okb = $('#crok'); if (okb) okb.onclick = async () => {
    if (okb.disabled) return; okb.disabled = true;
    try {
      await save.now();
      if (trouble.length && !(await confirmBox('הצוות דיווח על בעיה בעבודה. הדוח כבר אומר את זה ללקוח?', { ok: 'כן, לאשר' }))) return;
      if (ST?.open_defects && !(await confirmBox(ST.open_defects > 1 ? `${ST.open_defects} ליקויים עוד פתוחים` : 'ליקוי אחד עוד פתוח', { ok: 'אישור הדוח' }))) return;
      const { error } = await sb.rpc('client_report_approve', { p: pid }); if (error) return toast(errText(error, 'לא אושר — נסו שוב'));
      toast('הדוח אושר'); sendReport(p, () => renderClientReport(el, pid)); renderClientReport(el, pid);   // אותו אדם, אותו רגע: לא שני צעדים
    } finally { okb.disabled = false; } };
  const sdb = $('#crsend'); if (sdb) sdb.onclick = async () => { await save.now(); sendReport(p, () => renderClientReport(el, pid)); };
  const sv = $('#crsave'); if (sv) sv.onclick = e => saveReport(e.currentTarget, pid, `דוח E-Drone - ${place}`, `${pilot ? 'דוח סיכום פיילוט' : 'דוח סיכום'} · ${dm(isoDay())}`);
  bindPicker($('#rpkb'), groups, DR, save, draw, ref);
}

// בחירת זוג לפני/אחרי מתמונות הפרויקט (photos: לפני / אחרי / מהעבודה). שני שלבים, חץ חזרה בשלב השני
function pickPair(P, url, used, done) {
  if (P.length < 2) return toast('אין מספיק תמונות בפרויקט');
  const KL = { before: 'לפני', after: 'אחרי', general: 'מהעבודה' };
  const usedB = new Set(used.map(x => x.b)), usedA = new Set(used.map(x => x.a));
  const order = first => [...P].sort((x, y) => (x.k === first ? 0 : x.k === 'general' ? 1 : 2) - (y.k === first ? 0 : y.k === 'general' ? 1 : 2) || (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
  const tile = (x, dim) => `<button type="button" class="bap-t${dim ? ' dim' : ''}" data-ph="${esc(x.id)}"><img src="${esc(url(x))}" alt="" loading="lazy"><span><bdi dir="ltr">${dm(x.d)}</bdi> · ${KL[x.k] || ''}</span></button>`;
  const step1 = () => sheet(`<h3>תמונת לפני</h3><div class="bap-g">${order('before').map(x => tile(x, usedB.has(x.id))).join('')}</div>`, (sh, close) =>
    $$('[data-ph]', sh).forEach(b => b.onclick = () => { const bf = P.find(x => x.id === b.dataset.ph); close(); setTimeout(() => step2(bf), 180); }));
  const step2 = bf => sheet(`<div class="bap-h"><img src="${esc(url(bf))}" alt=""><h3>תמונת אחרי</h3></div><div class="bap-g">${order('after').filter(x => x.id !== bf.id).map(x => tile(x, usedA.has(x.id))).join('')}</div>`, (sh, close) =>
    $$('[data-ph]', sh).forEach(b => b.onclick = () => { close(); if (used.some(x => x.b === bf.id && x.a === b.dataset.ph)) return toast('הזוג הזה כבר בדוח'); done({ b: bf.id, a: b.dataset.ph }); }), { back: () => setTimeout(step1, 180) });
  step1();
}

// קישור ללקוח (share.html): התקדמות בזמן העבודה, ו"דוח סיום" רק אחרי שהדוח אושר (rc189, functions/share). הקישור הפעיל אם יש
async function linkUrl(pid) {
  let { data: s } = await sb.from('project_shares').select('token,expires_at').eq('project_id', pid).eq('revoked', false).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!s) ({ data: s } = await sb.from('project_shares').insert({ project_id: pid, created_by: state.user.id }).select('token').single());
  return s?.token ? location.origin + location.pathname.replace(/[^/]*$/, '') + 'share.html?t=' + s.token : null;
}
// שליחה ללקוח (rc189): רק דוח מאושר. טיוטת הודעה + קישור, האדם שולח בעצמו, ו"נשלח" נרשם רק בלחיצה. שום דבר לא יוצא לבד
export async function sendReport(p, after) {
  const { data: st, error } = await sb.rpc('client_report_state', { p: p.id });
  if (error) return toast(errText(error, 'לא נטען — נסו שוב'));
  if (!st?.can_approve) return toast('שליחה ללקוח: טל או מנהל התפעול');
  if (st.status === 'draft') { toast(st.changed ? 'הדוח נערך אחרי האישור — לאשר שוב' : 'קודם לאשר את הדוח'); if (!location.hash.startsWith('#/client-report/')) location.hash = `#/client-report/${p.id}`; else after?.(); return; }
  const u = await linkUrl(p.id); if (!u) return toast('הקישור לא נוצר — נסו שוב');
  const who = String(p.sites?.contact_name || '').trim().split(/\s+/)[0], place = cleanPlace(p.sites?.name || String(p.name || '').replace(/^[^—]*—\s*/, ''));
  const text = `שלום${who ? ' ' + who : ''},\nמצורף דוח הסיכום של העבודה ב${place}.\nתודה על שיתוף הפעולה,\n${state.profile?.full_name || ''} · E-Drone`;
  await draftSend({ title: 'הודעה ללקוח · דוח סיכום', text, url: u, onSent: async via => {
    const { error: e2 } = await sb.rpc('client_report_sent', { p: p.id, p_via: via, p_to: who || null }); if (e2) throw new Error(errText(e2, 'לא נשמר — נסו שוב'));
    toast('נרשם: הדוח נשלח'); after?.(); } });
}

// קולאז׳ לפני/אחרי לשיווק (1080×1080) — עם לוגו, בלי שם לקוח בתמונה
async function collage(before, after, name, btn) {
  if (!before.length || !after.length) return toast('צריך לפחות תמונת לפני ותמונת אחרי');
  const load = src => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  try {
    const [a, b, logo] = await Promise.all([load(before[0]), load(after[0]), load('logo.png').catch(() => null)]);
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const x = c.getContext('2d');
    const draw = (img, dx) => { const s = Math.max(540 / img.width, 1080 / img.height), w = img.width * s, h = img.height * s; x.save(); x.beginPath(); x.rect(dx, 0, 540, 1080); x.clip(); x.drawImage(img, dx + (540 - w) / 2, (1080 - h) / 2, w, h); x.restore(); };
    draw(b, 0); draw(a, 540);   // RTL: לפני מימין, אחרי משמאל
    x.fillStyle = '#C6EA5E'; x.fillRect(538, 0, 4, 1080);
    x.font = 'bold 44px Heebo, Arial'; x.textAlign = 'center';
    [['לפני', 810, 'rgba(14,16,19,.85)', '#fff'], ['אחרי', 270, '#C6EA5E', '#16181C']].forEach(([t, cx, bg, fg]) => { x.fillStyle = bg; x.fillRect(cx - 90, 40, 180, 70); x.fillStyle = fg; x.fillText(t, cx, 92); });
    if (logo) { const h = 70, w = logo.width * h / logo.height; x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(1080 - w - 60, 960, w + 40, h + 30); x.drawImage(logo, 1080 - w - 40, 975, w, h); }
    // שיתוף הקובץ (וואטסאפ / שמירה); במחשב — הורדה או וואטסאפ Web
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    await shareFile(blob, `לפני-אחרי-${name}.jpg`, 'לפני / אחרי · E-Drone', '', { btn });
  } catch { toast('התמונות לא נטענו — נסו שוב'); }
}

// ================= עדכון שבועי ללקוח (פרויקט ארוך: יותר מ-5 ימי שטח) =================
// נבנה לבד מהימים שנסגרו בשבוע: תאריכים, חזיתות שהושלמו והתקדמות %, זוגות לפני/אחרי מאותו יום, נקודות שטופלו, ומה מתוכנן לשבוע הבא.
// לא נשלח לבד ללקוח (אף פעם לא מייל אוטומטי) — המנהל משתף PDF בלחיצה. שבוע = ראשון–שבת.
const addD = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
export const weekStart = s => addD(s, -new Date(s + 'T12:00:00').getDay());
const LONG = 5;
// השבוע של העדכון: השבוע הנוכחי אם נסגר בו יום; אחרת השבוע שעבר (ראשון בבוקר עוד מראה את השבוע שהסתיים)
export function weeklyFor(days) {
  const live = (days || []).filter(d => d.status !== 'cancelled');
  if (live.length <= LONG) return null;
  for (const ws of [weekStart(isoDay()), addD(weekStart(isoDay()), -7)]) {
    const we = addD(ws, 6), wd = live.filter(d => d.status === 'done' && d.day >= ws && d.day <= we);
    if (wd.length) return { ws, we, n: wd.length };
  }
  return null;
}
const wkKey = (pid, ws) => `wkup:${pid}:${ws}`;
export const weeklyShared = (pid, ws) => { try { return !!localStorage.getItem(wkKey(pid, ws)); } catch { return false; } };
const markShared = (pid, ws) => { try { localStorage.setItem(wkKey(pid, ws), '1'); } catch { /* */ } };

// כרטיס בסיכום הפרויקט: "עדכון שבועי מוכן" — לחיצה = העדכון, "שיתוף" = PDF מיד
export function weeklyCard(box, p, days) {
  if (!box || !isManager()) return;
  const w = weeklyFor(days); if (!w) { box.innerHTML = ''; return; }
  const sent = weeklyShared(p.id, w.ws), base = `#/client-report/${p.id}/w/${w.ws}`;
  box.innerHTML = `<div class="card wkup"><a class="mic" href="${base}" aria-hidden="true">${icon('report', 20)}</a><a class="grow" href="${base}"><b>${sent ? 'עדכון שבועי שותף' : 'עדכון שבועי מוכן'}</b><small class="muted">${w.n === 1 ? 'יום אחד' : w.n + ' ימים'} · ${dm(w.ws)}–${dm(w.we)}</small></a>
    <a class="btn ${sent ? 'ghost' : 'primary'} sm" href="${base}/s">${shareIcon(16)} שיתוף</a></div>`;
}

export async function renderWeeklyUpdate(el, pid, ws0, autoShare = false) {
  el.innerHTML = '<div class="skel tall"></div>';
  if (!isManager()) { el.innerHTML = `<header class="phead"><a class="back" href="#/p/${pid}" aria-label="חזרה">${icon('back', 20)}</a></header><div class="empty-card"><span class="ei">${icon('shield', 26)}</span><span><b>העדכון השבועי — למנהלים</b></span></div>`; return; }
  const ws = /^\d{4}-\d\d-\d\d$/.test(ws0 || '') ? weekStart(ws0) : weekStart(isoDay()), we = addD(ws, 6);
  const q = x => x.then(r => r.data || []).catch(() => []);
  const [{ data: p }, all, { data: Z }, { data: me }] = await Promise.all([
    sb.from('projects').select(`*, sites(${SITE_SEL})`).eq('id', pid).single(),
    q(sb.from('work_days').select('id,day,status,work_types,zones_done,gallons,report_text').eq('project_id', pid).neq('status', 'cancelled').order('day')),
    sb.rpc('project_zones', { p: pid }).then(r => r, () => ({ data: null })),
    sb.from('app_settings').select('value').eq('key', 'company').maybeSingle()]);
  if (!p) { el.innerHTML = '<div class="empty">הפרויקט לא נמצא</div>'; return; }
  const W = all.filter(d => d.status === 'done' && d.day >= ws && d.day <= we);
  const ids = W.map(d => d.id);
  // ביקורים עד סוף השבוע (שפת השירות); בבחירה — רק מהשבועיים האחרונים, ברירת מחדל = האחרון
  const visits = await q(sb.from('project_visits').select('id,kind,visit_date,findings,summary,summary_client').lte('visit_date', we).eq('project_id', pid).order('visit_date'));
  const t = await svcFor(p, visits), pilot = isPilot(p, visits.flatMap(vText));
  const vin = visits.filter(v => v.visit_date >= addD(ws, -14));
  const vLast = [...vin].reverse().find(v => { const d = visitDefault(v); return d.f.length || d.s; });
  const vDef = new Map(vin.map(v => [v.id, v === vLast ? visitDefault(v) : { id: v.id, f: [], s: false }]));
  const [ph, iss, tk, DR] = await Promise.all([
    ids.length ? q(sb.from('photos').select('kind,storage_path,work_day_id,created_at,caption').in('work_day_id', ids).in('kind', ['before', 'after', 'general']).order('created_at')).then(L => L.filter(notLoadPh)) : [],
    q(sb.from('issues').select('id,kind,body,resolution,closed_at').eq('project_id', pid).eq('status', 'closed').in('kind', ['site', 'other']).gte('closed_at', ws + 'T00:00:00').lte('closed_at', we + 'T23:59:59')),
    q(sb.from('tasks').select('id,title,visit_id,done_at,buildings(name)').eq('project_id', pid).eq('status', 'done').gte('done_at', ws + 'T00:00:00').lte('done_at', we + 'T23:59:59').order('done_at')),
    loadDraft(pid, 'w:' + ws)]);
  const urls = await signedUrls('field', ph.map(x => x.storage_path).concat(vin.flatMap(v => (v.findings || []).flatMap(f => visitPhotos(f))))).catch(() => ({}));
  const coverU = p.cover_path ? (await signedUrls('media', [p.cover_path]).catch(() => ({})))[p.cover_path] : null;
  const place = cleanPlace(p.sites?.name || p.name.replace(/^[^—]*—\s*/, ''));
  // התקדמות: חזיתות שהושלמו עד סוף השבוע מתוך כל החזיתות של האתר
  const zones = Z?.zones || [], zd = Z?.done || [];
  const upTo = zd.filter(z => z.day <= we).length, before = zd.filter(z => z.day < ws).length;
  const prog = zones.length ? Math.round(upTo / zones.length * 100) : null, progPrev = zones.length ? Math.round(before / zones.length * 100) : null;
  const zName = z => [z.bn, t.zone(z.t)].filter(Boolean).join(' · ');
  const zOf = d => (Array.isArray(d.zones_done) ? d.zones_done : []).map(zName).filter(Boolean);
  const nextW = all.filter(d => d.status !== 'done' && d.day > we && d.day <= addD(we, 7)).map(d => d.day);
  const wdDay = new Map(W.map(d => [d.id, d.day]));
  const pk = x => 'p:field:' + x.p;
  const PH0 = ph.filter(x => urls[x.storage_path]).map(x => ({ p: x.storage_path, u: urls[x.storage_path], k: x.kind, d: wdDay.get(x.work_day_id) }));
  const RT = dayTexts(W, []);
  const TI = tk.filter(x => !x.visit_id).map(x => ({ k: 't:' + x.id, l: x.title, b: x.buildings?.name || null, on: false }));
  const RPI = tk.filter(x => x.visit_id).map(x => ({ k: 'rp:' + x.id, l: x.title, b: x.buildings?.name || null, on: false }));
  const ISI = iss.map(x => ({ k: 'is:' + x.id, l: x.body || '', r: x.resolution || '', on: true }));
  const on = (k, d) => DR.sel[k] ?? d, tx = (k, d) => DR.txt[k] ?? d;
  const co = me?.value || {}, coLine = [co.phone, co.email, co.web].filter(Boolean).map(x => `<bdi dir="ltr">${esc(x)}</bdi>`).join(' · ');
  const range = `${dm(ws)}–${dm(we)}`;
  const introOf = (Wd, nz) => Wd.length ? `השבוע (${range}) עבד צוות E-Drone ${Wd.length === 1 ? 'יום אחד' : Wd.length + ' ימים'} ב${place}${nz ? ` והשלים ${t.n(nz)}` : ''}.${prog != null ? ` הפרויקט הושלם ב-${prog}%.` : ''}${nextW.length ? ` בשבוע הבא מתוכננים ${nextW.length === 1 ? 'יום עבודה אחד' : nextW.length + ' ימי עבודה'}.` : ''}`
    : `לא נסגרו ימי עבודה בשבוע ${range}.`;
  const shot = (x, tag) => `<div class="shot"><img src="${esc(x.u)}" alt="">${tag ? `<span class="tag ${tag === 'אחרי' ? 'a' : ''}">${tag}</span>` : ''}</div>`;
  const foot = n => `<div class="cr-pf"><span><bdi dir="ltr"><b>E-Drone</b> Technologies</bdi> · ${esc(place)}</span><span>${n}</span></div>`;
  const title = `עדכון שבועי E-Drone - ${place} ${range.replace(/\./g, '-')}`;

  function build() {
    const wk = (DR.txt.work || '').trim();
    const Wd = W.filter(d => on('d:' + d.day, true));
    const L = Wd.map(d => ({ d: d.day, k: 'dl:' + d.day, zk: 'dz:' + d.day, work: tx('dl:' + d.day, wk || fixWorks(d.work_types, t).join(' · ')), zones: tx('dz:' + d.day, zOf(d).join('\n')) }));
    const zWeek = [...new Set(Wd.flatMap(zOf))];
    const PH = PH0.filter(x => on(pk(x), x.k !== 'general'));
    const blocks = Wd.map(d => { const mine = PH.filter(x => x.d === d.day), b = mine.filter(x => x.k === 'before'), a = mine.filter(x => x.k === 'after'); const pairs = []; while (b.length && a.length) pairs.push([b.shift(), a.pop()]);
      return { d: d.day, work: L.find(x => x.d === d.day)?.work, pairs, rest: [...b, ...a, ...mine.filter(x => x.k === 'general')] }; }).filter(x => x.pairs.length || x.rest.length);
    const pages = paginate(blocks);
    const hero = coverU || PH.filter(x => x.k === 'after').at(-1)?.u || PH[0]?.u || coverArt(p.name);
    const VB = visitSel(vin, vDef, on, tx);
    const T = TI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, [x.l, x.b].filter(Boolean).join(' · ')) }));
    const RP = RPI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, [x.l, x.b].filter(Boolean).join(' · ')) }));
    const IS = ISI.filter(x => on(x.k, x.on)).map(x => ({ k: x.k, t: tx(x.k, [x.l, x.r].filter(Boolean).join(' — ')) }));
    const RTs = W.filter(d => RT.has(d.day) && on('r:' + d.day, false)).map(d => ({ d: d.day, k: 'r:' + d.day, t: tx('r:' + d.day, RT.get(d.day)) })).filter(x => x.t.trim());
    const NX = nextW.length && on('nx', true) ? nextW : [];
    const intro = tx('intro', introOf(Wd, zWeek.length));
    let pn = 1;
    const html = `<div class="pg"><div class="hero wk"><img src="${esc(hero)}" alt=""><div class="hero-top"><div class="wordmark"><div class="w">E-DRONE</div><div class="t">TECHNOLOGIES</div></div><div class="kicker">WEEKLY UPDATE</div></div>
        <div class="hero-txt"><div class="lbl">עדכון שבועי · <bdi dir="ltr">${range}</bdi></div><h1 data-ek="title">${bdi(tx('title', place))}</h1><div class="sub" data-ek="client">${bdi(tx('client', p.client_name || ''))}</div></div></div>
        <div class="stats"><div class="stat"><div class="n">${Wd.length || '—'}</div><div class="c">ימי עבודה השבוע</div></div><div class="stat"><div class="n">${zWeek.length || '—'}</div><div class="c">${esc(t.units)} שהושלמו</div></div>
          <div class="stat"><div class="n">${prog != null ? `${prog}<em>%</em>` : '—'}</div><div class="c">${prog != null && progPrev != null && prog > progPrev ? `התקדמות (+${prog - progPrev}%)` : 'התקדמות'}</div></div><div class="stat"><div class="n">${PH.length || '—'}</div><div class="c">תמונות תיעוד</div></div></div>
        ${prog != null ? `<div class="wk-prog"><i style="width:${progPrev}%"></i><i class="now" style="width:${prog - progPrev}%"></i></div>` : ''}
        <div class="intro"><div class="cr-tx" data-ek="intro">${pp(intro)}</div></div>
        ${L.length ? `<div class="pad wk-log"><div class="rsec">FIELD LOG</div><table class="cr-log"><tr><th>תאריך</th><th>עבודה</th><th>הושלם</th></tr>${L.map(x => `<tr><td class="cr-d"><bdi dir="ltr">${dm(x.d)}</bdi></td><td data-ek="${x.k}">${bdi(x.work || 'עבודה באתר')}</td><td data-ek="${x.zk}">${x.zones ? x.zones.split('\n').map(bdi).join('<br>') : ''}</td></tr>`).join('')}</table></div>` : ''}
        <div class="foot"><span><b>E-Drone</b> Technologies</span>${coLine ? `<span>${coLine}</span>` : ''}</div></div>
      ${pages.map((pg, i) => `<div class="pg"><div class="pad">${i ? '' : '<div class="rsec">BEFORE / AFTER</div><h2>לפני ואחרי</h2><div class="rule"></div>'}
        ${pg.map(bl => `<div class="ba"><div class="band"><span class="t">${esc(fmt(bl.d))}${bl.cont ? ' <small class="cont">(המשך)</small>' : ''}</span>${bl.work && !bl.cont ? `<span class="d">${esc(bl.work)}</span>` : ''}<span class="ln"></span></div>
          ${bl.pairs.map(([b, a]) => `<div class="row2 cr-pair">${shot(b, 'לפני')}${shot(a, 'אחרי')}</div>`).join('')}
          ${bl.rest.length ? `<div class="row3">${bl.rest.map(x => shot(x, x.k === 'before' ? 'לפני' : x.k === 'after' ? 'אחרי' : '')).join('')}</div>` : ''}</div>`).join('')}</div>${foot(++pn)}</div>`).join('')}
      ${visitPage(VB, x => urls[x], pilot, () => foot(++pn))}
      ${notesPage(RTs, () => foot(++pn))}
      ${IS.length || NX.length || T.length || RP.length ? `<div class="pg"><div class="pad">
        ${listSec('DONE', 'מה בוצע השבוע', T, false)}
        ${listSec('REPAIRS', 'נקודות שתוקנו', RP, T.length > 0)}
        ${listSec('RESOLVED', 'נקודות שטופלו השבוע', IS, T.length + RP.length > 0)}
        ${NX.length ? `<div class="rsec" style="margin-top:${IS.length + T.length + RP.length ? 11 : 0}mm">NEXT WEEK</div><h2 class="cr-h3">מתוכנן לשבוע הבא</h2><ul class="cl" data-ek="nxl">${lis(tx('nxl', NX.map(d => fmt(d)).join('\n')))}</ul>` : ''}
        <div class="end"><div class="l"><b>E-Drone Technologies</b>${coLine ? `<br>${coLine}` : ''}</div><img src="logo.png" alt="E-Drone"></div></div>${foot(++pn)}</div>` : ''}`;
    return { html };
  }
  const groups = () => [
    { t: 'נוסחים', open: true, items: [], txt: [{ k: 'work', l: 'שם העבודה בדוח (במקום סוג העבודה מהימים)', v: '' }, { k: 'intro', l: 'פסקת פתיחה', v: introOf(W, new Set(W.flatMap(zOf)).size), rows: 4 }] },
    { t: 'ימי עבודה', items: W.map(d => ({ k: 'd:' + d.day, l: fmt(d.day), s: fixWorks(d.work_types, t).join(' · '), on: true })) },
    { t: 'דוחות יומיים', items: W.filter(d => RT.has(d.day)).map(d => ({ k: 'r:' + d.day, l: fmt(d.day), s: RT.get(d.day).slice(0, 120), on: false })) },
    { t: 'דוחות ביקור', items: visitItems(vin, vDef, urls) },
    { t: 'תמונות לפני / אחרי ונוספות', grid: true, items: PH0.map(x => ({ k: pk(x), img: x.u, tag: phTag(x), on: x.k !== 'general' })) },
    { t: 'משימות שבוצעו', items: TI.map(x => ({ k: x.k, l: x.l, s: x.b || '', on: x.on })) },
    { t: 'פרוטוקול תיקונים', items: RPI.map(x => ({ k: x.k, l: x.l, s: x.b || '', on: x.on })) },
    { t: 'תקלות שטופלו', items: ISI.map(x => ({ k: x.k, l: x.l, s: x.r, on: x.on })) },
    { t: 'השבוע הבא', items: nextW.length ? [{ k: 'nx', l: 'מתוכנן לשבוע הבא', s: nextW.map(dm).join(' · '), on: true }] : [] },
  ];
  const save = draftSaver(pid, 'w:' + ws, DR), ref = {};
  const draw = () => { const cr = $('#cr'); if (!cr) return; cr.innerHTML = build().html; bindEdits(cr, DR, save, k => ref.pk?.sync(k)); };
  el.innerHTML = `<div class="rep-toolbar"><a class="back" href="#/p/${pid}/s" aria-label="חזרה">${icon('back', 20)}</a><b class="grow">עדכון שבועי <small class="muted"><bdi dir="ltr">${range}</bdi></small></b>
      <button class="btn ghost sm" id="wkprev" aria-label="שבוע קודם">‹</button><button class="btn ghost sm" id="wknext" aria-label="שבוע הבא">›</button>
      <button class="btn ghost sm" id="rpkb">${icon('check', 16)}<span class="rt-l"> מה נכנס</span></button>
      <button class="btn ghost sm" id="crsave" aria-label="שמירה לתיק הפרויקט">${icon('folder', 16)}<span class="rt-l"> לתיק</span></button>
      <button class="btn primary sm" id="wksh" aria-label="שיתוף PDF">${shareIcon(16)} PDF</button></div>
    <div class="creport" id="cr"></div>`;
  draw();
  document.body.classList.add('printing-report');
  addEventListener('hashchange', () => document.body.classList.remove('printing-report'), { once: true });
  const go = n => { location.hash = `#/client-report/${pid}/w/${addD(ws, n * 7)}`; };
  $('#wkprev').onclick = () => go(-1); $('#wknext').onclick = () => go(1);
  const share = btn => { markShared(pid, ws); return sharePrint(btn, $('#cr'), title, `עדכון שבועי · ${place}`); };
  $('#wksh').onclick = e => share(e.currentTarget);
  $('#crsave').onclick = e => saveReport(e.currentTarget, pid, title, `עדכון שבועי · ${range}`);
  bindPicker($('#rpkb'), groups, DR, save, draw, ref);
  // הגעה מ"שיתוף" בכרטיס: ה-PDF נבנה ונפתח השיתוף מיד (אם הטלפון מבקש לחיצה נוספת — גיליון שיתוף אחד)
  if (autoShare) { replaceHash(`#/client-report/${pid}/w/${ws}`, false); if (W.length) share($('#wksh')); }
}
// לדוח הראשי (master.js): אותו מנוע — טיוטות, עריכה במקום, שמירה לתיק, ניסוח
export { loadDraft, draftSaver, bindEdits, saveReport, bdi, pp, fmt };

// "מחכה לך" (rc189): דוחות ללקוח שהשטח שלהם הסתיים ועוד לא נשלחו. רק למי שמאשר (טל / מנהל התפעול). צהוב אחרי 3 ימים
export async function dueRows() {
  if (!isManager() && state.salesAccess !== 'partner') return [];
  const { data, error } = await sb.rpc('client_reports_due');
  if (error || !data?.length) return [];
  const late = data.filter(x => x.days > 3), tone = late.length ? 'warn' : '';
  const sub = x => x.status === 'approved' ? 'אושר · לשליחה' : x.days > 0 ? `השטח הסתיים לפני ${x.days} ${x.days === 1 ? 'יום' : 'ימים'}` : 'השטח הסתיים היום';
  if (data.length === 1) return [{ k: 'crep', tone, ic: icon('send', 18), title: `דוח ללקוח · ${data[0].name}`, sub: sub(data[0]), href: `#/client-report/${data[0].id}` }];
  return [{ k: 'crep', tone, ic: icon('send', 18), title: `${data.length} דוחות ללקוח לשליחה`, sub: late.length ? `${late.length} מעל 3 ימים` : '',
    list: data.map(x => ({ href: `#/client-report/${x.id}`, t: x.name, s: sub(x) })) }];
}
