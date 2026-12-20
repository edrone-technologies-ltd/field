// מסמכי רחפן (db/455, טל 20/12): פרטי זיהוי, מסמכים עם תוקף, ו"תיק לשיתוף": חלון סימון (lib/sharebox.js) → PDF אחד עם דף פרטים והמסמכים שנבחרו.
// קריאה: שותף / תפעול / צוות. העלאה והעברה לארכיון: מנהלים. השרת מכריע (RLS). מסמך ביטוח מעדכן לבד את "ביטוח עד".
import { sb, state, sheet, icon, $, $$, esc, toast, confirmBox, uid, isoDay, signedUrls } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { shareIcon } from '../lib/share.js';
import { openShare } from '../lib/sharebox.js';

export const DK = { registration: 'תעודת רישום', permit: 'הרשאה להפעלה חריגה', airworthiness: 'תעודת כושר טיסה', insurance: 'ביטוח צד ג׳', other: 'אחר' };
const NEED = ['registration', 'permit', 'airworthiness', 'insurance'], ORDER = Object.keys(DK), B = 'drone-docs';
const fmt = d => `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const left = d => Math.round((new Date(d + 'T12:00') - new Date(isoDay() + 'T12:00')) / 864e5);
const pill = d => { if (!d) return ''; const n = left(d); return `<span class="pill ${n < 0 ? 'bad' : n <= 30 ? 'warn' : 'ok'}">${n < 0 ? 'פג' : 'עד'} ${fmt(d)}</span>`; };
const ext = d => (d.storage_path.split('.').pop() || 'pdf').toLowerCase();
const ident = r => [['יצרן', r.manufacturer], ['דגם', r.model], ['רישום רת״א', r.reg_no], ['מספר סידורי', r.serial]];

export async function droneDocs(box, r, M) {
  const { data, error } = await sb.from('equipment_docs').select('*').eq('equipment_id', r.id).is('archived_at', null).order('created_at', { ascending: false });
  if (!box.isConnected) return;
  if (error) { box.innerHTML = `<h3 class="sh">מסמכים</h3><div class="empty-line">${navigator.onLine ? 'המסמכים לא נטענו' : 'המסמכים נטענים כשיש קליטה'}</div>`; return; }
  const docs = (data || []).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const urls = await signedUrls(B, docs.map(d => d.storage_path), 3600).catch(() => ({}));
  if (!box.isConnected) return;
  const miss = NEED.filter(k => !docs.some(d => d.kind === k)), again = () => droneDocs(box, r, M), id = ident(r).filter(x => x[1]);
  box.innerHTML = `<div class="sh-row"><h3 class="sh">מסמכים</h3>${M ? `<button class="more" type="button" id="ddadd">${icon('plus', 16)} מסמך</button>` : ''}</div>
    ${id.length ? `<div class="ddid">${id.map(([t, v]) => `<span><small>${t}</small><b><bdi>${esc(v)}</bdi></b></span>`).join('')}</div>` : ''}
    ${docs.length ? `<button class="btn primary block" type="button" id="ddkit">${shareIcon(18)} תיק לשיתוף</button>` : ''}
    ${docs.length || (M && miss.length) ? `<div class="list">${docs.map(d => `<div class="lrow"><span class="mic">${icon('file', 19)}</span>
      <a class="grow linkish" ${urls[d.storage_path] ? `href="${esc(urls[d.storage_path])}" target="_blank" rel="noopener"` : ''}><b>${esc(d.title)}</b>${d.number ? `<small><bdi>${esc(d.number)}</bdi></small>` : ''}</a>${pill(d.expires_on)}
      ${M ? `<button class="hbtn sm" type="button" data-arc="${d.id}" aria-label="העברה לארכיון: ${esc(d.title)}">${icon('x', 16)}</button>` : ''}</div>`).join('')}
      ${M ? miss.map(k => `<button type="button" class="lrow" data-miss="${k}"><span class="mic">${icon('plus', 18)}</span><span class="grow"><b>${DK[k]}</b><small>לא הועלה</small></span></button>`).join('') : ''}</div>` : '<div class="empty-line">אין מסמכים</div>'}`;
  const a = $('#ddadd', box); if (a) a.onclick = () => upload(r, 'other', again);
  $$('[data-miss]', box).forEach(b => b.onclick = () => upload(r, b.dataset.miss, again));
  $$('[data-arc]', box).forEach(b => b.onclick = async () => {
    const d = docs.find(x => x.id === b.dataset.arc);
    if (!await confirmBox('להעביר לארכיון?', { body: d.title, ok: 'לארכיון' }) || b.disabled) return; b.disabled = true;
    const { error } = await sb.from('equipment_docs').update({ archived_at: new Date().toISOString(), archived_by: state.user.id }).eq('id', d.id);
    if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר, נסו שוב')); } toast('הועבר לארכיון'); again();
  });
  const k = $('#ddkit', box); if (k) k.onclick = () => openShare({ title: `תיק רחפן ${r.model || r.name}`, items: items(r, docs) });
  box._share = () => items(r, docs);
}

// ברירת מחדל: פרטי הרחפן וכל מסמך בתוקף מסומנים. מסמך שפג מוצג ולא מסומן
const items = (r, docs) => [
  ...(ident(r).some(x => x[1]) ? [{ id: 'id', label: 'פרטי הרחפן', sub: [r.manufacturer, r.model].filter(Boolean).join(' · '), on: true, text: ident(r).filter(x => x[1]).map(([k, v]) => `${k}: ${v}`).join('\n') }] : []),
  ...docs.map(d => ({ id: d.id, label: d.title, sub: [d.number && 'מספר ' + d.number, d.expires_on && 'בתוקף עד ' + fmt(d.expires_on)].filter(Boolean).join(' · '), on: !d.expires_on || left(d.expires_on) >= 0,
    pill: d.expires_on && left(d.expires_on) < 0 ? '<span class="pill bad">פג</span>' : '', file: { bucket: B, path: d.storage_path, name: `${d.title}.${ext(d)}` } }))];

function upload(r, kind, done) {
  let file = null;
  sheet(`<h3>מסמך · ${esc(r.name)}</h3>
    <div class="chips">${Object.entries(DK).map(([k, t]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === kind}">${t}</button>`).join('')}</div>
    <label class="field">שם המסמך<input type="text" id="dt" maxlength="120"></label>
    <div class="row"><label class="field grow">מספר<input type="text" id="dn" maxlength="60" placeholder="לא חובה"></label><label class="field grow">בתוקף עד<input type="date" id="dx"></label></div>
    <label class="btn ghost block">${icon('plus', 18)} <span id="df">בחירת קובץ (PDF או תמונה)</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" id="dfi" hidden></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="dgo">שמירה</button></div>`, (s, close) => {
    const sync = () => { $('#dt', s).placeholder = kind === 'other' ? 'למשל: ספר רחפן' : DK[kind]; };
    $$('[data-k]', s).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('[data-k]', s).forEach(x => x.setAttribute('aria-pressed', x === b)); sync(); }); sync();
    $('#dfi', s).onchange = e => { file = e.target.files[0] || null; $('#df', s).textContent = file ? file.name : 'בחירת קובץ (PDF או תמונה)'; };
    $('#dgo', s).onclick = async () => {
      const go = $('#dgo', s), title = $('#dt', s).value.trim() || (kind === 'other' ? '' : DK[kind]), exp = $('#dx', s).value || null;
      if (!file) return toast('לא נבחר קובץ');
      if (!title) { $('#dt', s).focus(); return toast('איך קוראים למסמך?'); }
      if (kind === 'insurance' && !exp) { $('#dx', s).focus(); return toast('עד מתי הביטוח בתוקף?'); }
      if (!navigator.onLine) return toast('העלאה צריכה קליטה');
      const x = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
      if (!x) return toast('אפשר PDF או תמונה');
      if (go.disabled) return; go.disabled = true; go.textContent = 'מעלה…';
      const fail = m => { go.disabled = false; go.textContent = 'שמירה'; toast(m, 4000); };
      const id = uid(), path = `${r.id}/${id}.${x}`;
      const { error: e1 } = await sb.storage.from(B).upload(path, file, { contentType: file.type });
      if (e1) return fail(errText(e1, 'הקובץ לא עלה, נסו שוב'));
      const { error: e2 } = await sb.from('equipment_docs').insert({ id, equipment_id: r.id, kind, title, number: $('#dn', s).value.trim() || null, expires_on: exp, storage_path: path, mime: file.type, uploaded_by: state.user.id });
      if (e2) return fail(errText(e2, 'המסמך לא נשמר, נסו שוב'));
      if (kind === 'insurance') r.insurance_until = exp;
      close(); toast('המסמך נשמר', 2200, 'success'); done();
    };
  });
}
