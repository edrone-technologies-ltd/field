// ליקויים וחזרות (rc189, db/330): פתוח ← תוקן (צוות, עם תמונת אחרי) ← אומת (רק מי שדיווח: "מאשר").
// הליקוי חי לצד העבודה שבוצעה ולא מחזיר אותה אחורה. הכדור מוצג: פתוח = אצל הצוות, תוקן = אצל המדווח.
// דיווח ותיקון נשלחים מהתור (גם בלי קליטה): התמונה קודם, ה-RPC אחריה ותלוי בה (qk). אימות / ביטול: ישירות (צריך תשובה).
import { sb, state, isManager, isPartner, $, $$, esc, icon, toast, sheet, signedUrls, zoom, addFieldPhoto, enqueue, flush, uid, dm, isoDay, ask } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const first = n => String(n || '').split(' ')[0];
const SEL = 'id,project_id,building_id,facade,title,source,client_name,photo_id,status,reported_by,created_at,fixed_by,fixed_at,fix_note,fix_photo_id,verified_at,returns,return_note,buildings(name)';
const where = d => [d.buildings?.name, d.facade].filter(Boolean).join(' · ');
const camInput = id => `<label class="btn ghost block" id="${id}l">${icon('photo', 18)} <span id="${id}n">תמונה</span><input type="file" accept="image/*" capture="environment" id="${id}" hidden></label>`;
const bindCam = (sh, id, req) => { const inp = $('#' + id, sh); inp.onchange = () => { const f = inp.files?.[0]; $('#' + id + 'n', sh).textContent = f ? 'צולם ✓' : req; }; return () => inp.files?.[0] || null; };

async function names(ids) {
  const want = [...new Set(ids.filter(Boolean))]; if (!want.length) return {};
  const { data } = await sb.from('profiles').select('id,full_name').in('id', want);
  return Object.fromEntries((data || []).map(x => [x.id, x.full_name]));
}
async function photoUrls(L) {
  const ids = [...new Set(L.flatMap(d => [d.photo_id, d.fix_photo_id]).filter(Boolean))]; if (!ids.length) return {};
  const { data } = await sb.from('photos').select('id,storage_path').in('id', ids);
  const u = await signedUrls('field', (data || []).map(x => x.storage_path)).catch(() => ({}));
  return Object.fromEntries((data || []).map(x => [x.id, u[x.storage_path]]).filter(x => x[1]));
}
// מי יכול לסמן "תוקן": הצוות של הפרויקט (מי שרואה אותו), מנהל
const canFix = () => isManager() || ['crew_lead', 'crew'].includes(state.profile?.role);

// ---------- דיווח ----------
export function reportSheet(p, buildings = [], done) {
  sheet(`<h3>ליקוי</h3>
    <textarea id="dft" rows="2" maxlength="300" placeholder="מה לא תקין? למשל: כתמים בקומה 3, צד מערב"></textarea>
    <div class="chips" id="dfsrc"><button type="button" class="chip" data-src="quality" aria-pressed="true">ממצא בקרה</button><button type="button" class="chip" data-src="client" aria-pressed="false">הערת לקוח</button></div>
    <input type="text" id="dfcn" maxlength="80" placeholder="מי העיר אצל הלקוח" hidden>
    ${buildings.length ? `<select id="dfb"><option value="">מבנה</option>${buildings.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select>` : ''}
    <input type="text" id="dff" maxlength="80" placeholder="חזית (צפון, כניסה…)">
    ${camInput('dfp')}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="dfok">שמירה</button></div>`, (sh, close) => {
    let src = 'quality';
    $$('[data-src]', sh).forEach(b => b.onclick = () => { src = b.dataset.src; $$('[data-src]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); $('#dfcn', sh).hidden = src !== 'client'; });
    const pic = bindCam(sh, 'dfp', 'תמונה');
    $('#dfok', sh).onclick = async e => {
      const t = $('#dft', sh).value.trim(); if (t.length < 2) { $('#dft', sh).focus(); return toast('מה הליקוי?'); }
      const b = e.currentTarget; b.disabled = true;
      try {
        const id = uid(), f = pic(); let ph = null;
        if (f) ph = await addFieldPhoto(f, { kind: 'issue', project_id: p.id, ...($('#dfb', sh)?.value ? { building_id: $('#dfb', sh).value } : {}) });
        await enqueue({ kind: 'rpc', fn: 'defect_report', qk: ph ? 'photos:' + ph.id : 'defects:' + id, args: { p_id: id, p_project: p.id, p_title: t, p_building: $('#dfb', sh)?.value || null,
          p_facade: $('#dff', sh).value.trim() || null, p_source: src, p_client: src === 'client' ? $('#dfcn', sh).value.trim() || null : null, p_photo: ph?.id || null } });
        close(); toast(navigator.onLine ? 'הליקוי נרשם' : 'נשמר בטלפון · יישלח כשיש קליטה');
        await flush().catch(() => {}); done?.();
      } catch (er) { b.disabled = false; toast(errText(er, 'לא נשמר — נסו שוב')); }
    };
  });
}

// ---------- תוקן (עם תמונת אחרי) ----------
export function fixSheet(d, done) {
  sheet(`<h3>תוקן · ${esc(d.title)}</h3>${where(d) ? `<div class="small muted">${esc(where(d))}</div>` : ''}
    ${camInput('fxp')}
    <input type="text" id="fxn" maxlength="200" placeholder="מה נעשה (רשות)">
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="fxok">תוקן</button></div>`, (sh, close) => {
    const pic = bindCam(sh, 'fxp', 'תמונת אחרי');
    $('#fxpn', sh).textContent = 'תמונת אחרי';
    $('#fxok', sh).onclick = async e => {
      const f = pic(); if (!f) return toast('תיקון נסגר רק עם תמונת אחרי');
      const b = e.currentTarget; b.disabled = true;
      try {
        const today = await sb.from('work_days').select('id').eq('project_id', d.project_id).eq('day', isoDay()).neq('status', 'cancelled').limit(1).then(r => r.data?.[0]?.id || null, () => null);
        const ph = await addFieldPhoto(f, { kind: 'fix', project_id: d.project_id, ...(d.building_id ? { building_id: d.building_id } : {}) });
        await enqueue({ kind: 'rpc', fn: 'defect_fix', qk: 'photos:' + ph.id, args: { p_id: d.id, p_photo: ph.id, p_note: $('#fxn', sh).value.trim() || null, p_day: today } });
        close(); toast(navigator.onLine ? 'סומן "תוקן" · ממתין לאישור המדווח' : 'נשמר בטלפון · יישלח כשיש קליטה');
        await flush().catch(() => {}); done?.();
      } catch (er) { b.disabled = false; toast(errText(er, 'לא נשמר — נסו שוב')); }
    };
  });
}

// ---------- אימות: רק המדווח ("מאשר") ----------
export async function confirmSheet(L, done) {
  const urls = await photoUrls(L); let i = 0, changed = false;
  const pic = (id, tag) => urls[id] ? `<button type="button" class="rvph" data-z="${esc(urls[id])}"><img src="${esc(urls[id])}" alt=""><span class="q">${tag}</span></button>` : '';
  const show = () => {
    const d = L[i]; if (!d) { if (changed) done?.(); return; }
    sheet(`<div class="row"><h3 class="grow">${esc(d.title)}</h3>${L.length > 1 ? `<span class="count">${i + 1}/${L.length}</span>` : ''}</div>
      <div class="small muted">${esc([d.projects?.name || '', where(d)].filter(Boolean).join(' · '))}</div>
      <div class="rvpair">${pic(d.photo_id, 'לפני')}${pic(d.fix_photo_id, 'אחרי')}</div>
      ${d.fix_note ? `<div class="note">${esc(d.fix_note)}</div>` : ''}
      <div class="row-btns"><button class="btn ghost grow" id="dcno">לא תוקן</button><button class="btn primary grow" id="dcok">${icon('check', 18)} מאשר</button></div>`, (sh, close) => {
      $$('[data-z]', sh).forEach(b => b.onclick = () => zoom(b.dataset.z, ''));
      const go = async (ok, note, b) => {
        b.disabled = true;
        const { error } = await sb.rpc('defect_confirm', { p_id: d.id, p_ok: ok, p_note: note || null });
        if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); }
        changed = true; toast(ok ? 'אומת ✓' : 'הוחזר לצוות'); close(); i++; setTimeout(show, 180);
      };
      // שותף שמאשר במקום המדווח (תיקון עצמי / מדווח שהושבת): הערה חובה, נרשמת (db/330)
      $('#dcok', sh).onclick = async e => {
        if (d.reported_by === state.user.id && d.fixed_by !== d.reported_by) return go(true, null, e.currentTarget);
        close(); const n = await ask('מה בדקת? (נרשם)', { ok: 'מאשר' }); if (n == null || !n.trim()) return setTimeout(show, 180);
        const { error } = await sb.rpc('defect_confirm', { p_id: d.id, p_ok: true, p_note: n }); if (error) { toast(errText(error, 'לא נשמר — נסו שוב')); return setTimeout(show, 180); }
        changed = true; toast('אומת ✓'); i++; setTimeout(show, 180); };
      $('#dcno', sh).onclick = async () => { close(); const n = await ask('מה עוד לא תקין?', { ok: 'החזרה לצוות' }); if (n == null) return setTimeout(show, 180);
        const { error } = await sb.rpc('defect_confirm', { p_id: d.id, p_ok: false, p_note: n }); if (error) { toast(errText(error, 'לא נשמר — נסו שוב')); return setTimeout(show, 180); }
        changed = true; toast('הוחזר לצוות'); i++; setTimeout(show, 180); };
    });
  };
  show();
}

// ---------- בתוך הפרויקט ----------
export async function projectSection(box, p) {
  if (!box) return;
  const draw = async () => {
    const [{ data: L, error: le }, { data: B }] = await Promise.all([
      sb.from('defects').select(SEL).eq('project_id', p.id).neq('status', 'cancelled').order('created_at'),
      p.site_id ? sb.from('buildings').select('id,name').eq('site_id', p.site_id).order('sort') : Promise.resolve({ data: [] })]);
    if (le) { box.innerHTML = ''; return; }   // השרת עוד בלי 330 / בלי קליטה: לא מציגים כפתור שלא יעבוד
    if (!(L || []).length) { box.innerHTML = ''; return; }   // 475: ליקוי חדש = הטופס "לקוח לא מרוצה או צריך תיקון"
    const rows = L || [], nm = await names(rows.map(d => d.reported_by));
    const open = rows.filter(d => d.status !== 'verified'), ok = rows.filter(d => d.status === 'verified');
    const pill = d => d.status === 'open' ? `<span class="pill warn">פתוח · אצל הצוות${d.returns ? ` · הוחזר ${d.returns}×` : ''}</span>`
      : d.status === 'fixed' ? `<span class="pill">תוקן · ממתין ל${d.fixed_by === d.reported_by ? 'שותף' : esc(first(nm[d.reported_by]) || 'מדווח')}</span>` : '<span class="pill ok">אומת</span>';
    const self = d => d.fixed_by === d.reported_by;   // תיקון עצמי: שותף מאשר (לא מי שתיקן)
    const act = d => d.status === 'open' && canFix() ? `<button class="btn ghost sm" data-fx="${d.id}">תוקן</button>`
      : d.status === 'fixed' && (self(d) ? isPartner() && d.fixed_by !== state.user.id : d.reported_by === state.user.id) ? `<button class="btn ghost sm" data-cf="${d.id}">${icon('check', 16)} מאשר</button>` : '';
    const row = d => `<div class="card stack tight"><div class="row"><b class="grow">${esc(d.title)}</b>${act(d)}</div>
      <small class="muted">${esc([where(d), d.source === 'client' ? `הערת לקוח${d.client_name ? ' · ' + d.client_name : ''}` : '', dm(isoDay(new Date(d.created_at))), first(nm[d.reported_by])].filter(Boolean).join(' · '))}</small>
      <div class="row">${pill(d)}</div>${d.status === 'open' && d.return_note ? `<small>${esc(d.return_note)}</small>` : ''}</div>`;
    box.innerHTML = `<section class="stack tight"><div class="sh-row"><h3 class="sh">ליקויים</h3>${open.length ? `<span class="count">${open.length}</span>` : ''}</div>
      ${open.map(row).join('')}
      ${ok.length ? `<details class="fold"><summary><span class="sh">אומתו</span><small class="fmeta">${ok.length}</small></summary><div class="stack tight">${ok.map(row).join('')}</div></details>` : ''}
      <button class="btn ghost block" id="dfadd">${icon('plus', 18)} ליקוי</button></section>`;
    $('#dfadd', box).onclick = () => reportSheet(p, B || [], draw);
    $$('[data-fx]', box).forEach(b => b.onclick = () => fixSheet(rows.find(d => d.id === b.dataset.fx), draw));
    $$('[data-cf]', box).forEach(b => b.onclick = () => confirmSheet([rows.find(d => d.id === b.dataset.cf)], draw));
  };
  await draw().catch(() => { box.innerHTML = ''; });
}

// ---------- "מחכה לך" ----------
export async function attnRows() {
  const out = [], me = state.user.id, role = state.profile?.role;
  const { data } = await sb.from('defects').select(SEL + ',projects(name)').in('status', ['open', 'fixed']).order('created_at').limit(200);
  const L = data || [];
  // מי שדיווח ותיקן בעצמו לא מאשר לעצמו — השורה עוברת לשותף (it-security)
  const mine = L.filter(d => d.status === 'fixed' && d.reported_by === me && d.fixed_by !== me);
  const self = isPartner() ? L.filter(d => d.status === 'fixed' && d.fixed_by === d.reported_by && d.fixed_by !== me) : [];
  if (self.length) out.push({ k: 'defect-self', tone: 'warn', ic: icon('check', 18), title: self.length > 1 ? `${self.length} תיקונים עצמיים · לאשר` : 'תיקון עצמי · לאשר',
    sub: [...new Set(self.map(d => d.projects?.name).filter(Boolean))].join(' · '), act: () => confirmSheet(self, () => dispatchEvent(new HashChangeEvent('hashchange'))) });
  if (mine.length) out.push({ k: 'defect-ok', tone: 'warn', ic: icon('check', 18), title: mine.length > 1 ? `${mine.length} ליקויים תוקנו · לאשר` : `ליקוי תוקן · לאשר`,
    sub: mine.length > 1 ? [...new Set(mine.map(d => d.projects?.name).filter(Boolean))].join(' · ') : mine[0].title, act: () => confirmSheet(mine, () => dispatchEvent(new HashChangeEvent('hashchange'))) });
  // פתוחים: למנהל — כולם; לראש צוות — בפרויקטים שהוא רואה (RLS). צוות: רואה בפרויקט עצמו, בלי שורה כאן
  if (isManager() || role === 'crew_lead') {
    const open = L.filter(d => d.status === 'open'), by = new Map();
    open.forEach(d => { if (!by.has(d.project_id)) by.set(d.project_id, []); by.get(d.project_id).push(d); });
    const P = [...by.values()];
    if (P.length === 1) out.push({ k: 'defect-open', tone: '', ic: icon('alert', 18), title: P[0].length > 1 ? `${P[0].length} ליקויים פתוחים` : 'ליקוי פתוח', sub: [P[0][0].projects?.name, P[0][0].title].filter(Boolean).join(' · '), href: `#/p/${P[0][0].project_id}/s` });
    else if (P.length > 1) out.push({ k: 'defect-open', tone: '', ic: icon('alert', 18), title: `${open.length} ליקויים פתוחים`, sub: P.map(x => x[0].projects?.name).filter(Boolean).join(' · '),
      list: P.map(x => ({ href: `#/p/${x[0].project_id}/s`, t: x[0].projects?.name || 'פרויקט', s: x.length > 1 ? `${x.length} ליקויים` : x[0].title })) });
  }
  return out;
}
