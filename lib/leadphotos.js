// תמונות לסוקר (db/461, אביחי 20/12): מה שהלקוח שלח, ישר מהגלריה, כמה יחד. מעלים בליד / בבקשת הסיור; הסוקר רואה בבקשה ובאפיון.
// עובר דרך תור השליחה: בלי קליטה התמונות נשמרות בטלפון ונשלחות אחר כך. הסרה = ארכיון, לא מחיקה.
import { sb, state, icon, $, $$, esc, toast, uid, enqueue, flush, signedUrls, zoom, confirmBox, haptic } from './core.js';
import { errText } from './audit.js';
import { shrink } from './store.js';

const B = 'lead-photos', MAX = 30;
// בלי capture: בטלפון נפתחת הגלריה (ואפשר גם לצלם)
export const pickBtn = (t = 'תמונות מהגלריה', cls = 'btn ghost block') => `<label class="${cls} lp-add">${icon('photo', 18)} <span>${t}</span><input type="file" accept="image/*" multiple hidden></label>`;
export async function shrinkAll(files) {
  const out = []; let bad = 0;
  for (const f of [...files].slice(0, MAX)) { try { out.push(await shrink(f, 2000, 0.82)); } catch { bad++; } }
  if (bad) toast(bad === 1 ? 'תמונה אחת לא נקראה' : `${bad} תמונות לא נקראו`, 2600, 'error');
  return out;
}
export async function uploadPhotos(opp, blobs) {
  for (const blob of blobs) { const id = uid(), path = `${opp}/${id}.jpg`;
    await enqueue({ kind: 'file', bucket: B, path, blob, type: 'image/jpeg' });
    await enqueue({ kind: 'insert', table: 'opp_photos', row: { id, opp_id: opp, storage_path: path, uploaded_by: state.user.id } }); }
  await flush().catch(() => {});
}
// בטופס (הליד עוד לא קיים): בחירה ותצוגה מקדימה. מחזיר { blobs }
export function photoPick(box) {
  const S = { blobs: [] };
  const draw = () => { box.innerHTML = `${S.blobs.length ? `<div class="lpg">${S.blobs.map((b, i) => `<span class="lp-i"><img src="${URL.createObjectURL(b)}" alt="תמונה ${i + 1}"><button type="button" data-x="${i}" aria-label="הסרה">${icon('x', 14)}</button></span>`).join('')}</div>` : ''}${pickBtn(S.blobs.length ? 'עוד תמונות' : 'תמונות מהלקוח, לסוקר')}`;
    $$('[data-x]', box).forEach(b => b.onclick = () => { S.blobs.splice(+b.dataset.x, 1); draw(); });
    $('input', box).onchange = async e => { const f = [...e.target.files]; if (!f.length) return; $('.lp-add span', box).textContent = 'מכין…'; S.blobs.push(...await shrinkAll(f)); draw(); }; };
  draw(); return S;
}
// רצועה: קיימות + הוספה. opp = ליד · site = אתר (הסוקר, לקריאה)
export async function photoStrip(box, { opp = null, site = null, add = false, title = 'תמונות מהלקוח' } = {}) {
  if (!box) return;
  const { data, error } = await sb.rpc('opp_photos_list', { p_opp: opp, p_site: site }).then(r => r, e => ({ error: e }));
  if (!box.isConnected) return; const L = Array.isArray(data) ? data : [];
  if (error && !add) { box.innerHTML = ''; return; } if (!L.length && !add) { box.innerHTML = ''; return; }
  const U = L.length ? await signedUrls(B, L.map(x => x.path), 3600).catch(() => ({})) : {}; if (!box.isConnected) return;
  box.innerHTML = `<section class="lp-b" aria-label="${esc(title)}"><div class="sh-row"><h3 class="sh">${esc(title)}</h3>${L.length ? `<span class="count">${L.length}</span>` : ''}${add ? pickBtn(L.length ? 'הוספה' : 'מהגלריה', 'chip sm') : ''}</div>
    ${L.length ? `<div class="lpg">${L.map((x, i) => `<span class="lp-i"><button type="button" class="lp-o" data-o="${i}" aria-label="תמונה ${i + 1}, ${esc(x.by || '')}">${U[x.path] ? `<img src="${esc(U[x.path])}" alt="" data-full="${esc(U[x.path])}" loading="lazy">` : icon('photo', 22)}</button>${add ? `<button type="button" data-x="${i}" aria-label="הסרה">${icon('x', 14)}</button>` : ''}</span>`).join('')}</div>` : ''}</section>`;
  const again = () => photoStrip(box, { opp, site, add, title });
  $$('[data-o]', box).forEach(b => b.onclick = () => { const u = U[L[+b.dataset.o].path]; if (u) zoom(u, title); });
  $$('[data-x]', box).forEach(b => b.onclick = async () => { if (!await confirmBox('להסיר את התמונה?', { body: 'היא עוברת לארכיון', ok: 'הסרה' })) return;
    const { error: e } = await sb.from('opp_photos').update({ archived_at: new Date().toISOString(), archived_by: state.user.id }).eq('id', L[+b.dataset.x].id); if (e) return toast(errText(e, 'לא הוסר'), 2600, 'error'); again(); });
  const inp = $('input[type=file]', box);
  if (inp) inp.onchange = async () => { const f = [...inp.files]; if (!f.length) return; const s = $('.lp-add span', box); s.textContent = 'מעלה…'; inp.disabled = true;
    const bl = await shrinkAll(f); await uploadPhotos(opp, bl); haptic('success'); toast(navigator.onLine ? bl.length === 1 ? 'התמונה נשמרה' : `${bl.length} תמונות נשמרו` : 'נשמר בטלפון · יישלח כשתחזור קליטה', 2200, 'success'); again(); };
}
