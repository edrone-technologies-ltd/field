// צי וציוד (rc190): שער הכשירות האחד מהשרת (fleet_gate, db/340), שחרור לשירות בשם, ודיווח תקלה בעשר שניות (db/341).
// הכלל עצמו רק בשרת. כאן רק מציגים את מה שהשרת החזיר: אדום רק לחסימה אמיתית, כתום לאזהרה / מגבלה.
import { sb, state, enqueue, sheet, $, $$, esc, icon, toast, uid, addFieldPhoto, haptic } from './core.js';
import { errText } from './audit.js';

export async function assetGate(id, day = null) {
  if (!id || !navigator.onLine) return null;
  const { data, error } = await sb.rpc('asset_gate', { p_eid: id, p_day: day });
  return error ? null : data;
}
// כל הציוד להיום (רשימת הציוד): Map id → {blocked, block, warn}. בלי קליטה / שגיאה = null (המסך נופל למצב השמור)
export async function assetGates(day = null) {
  const { data, error } = await sb.rpc('asset_gates', { p_day: day });
  return error ? null : new Map((data || []).map(g => [g.id, g]));
}
// שורת מצב: חסום = אדום עם כל הסיבות. אזהרות = כתום. כשיר = כלום (שקט)
export function gateHtml(g, { ok = false } = {}) {
  if (!g) return '';
  const B = g.block || [], W = g.warn || [];
  if (B.length) return `<div class="arow bad eqst" role="status"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>${esc(B.map(x => x.s).join(' · '))}</b><small>${B.map(x => esc(x.why || (x.k === 'grounded' ? '' : x.t.replace(g.name, '').replace(/^[:\s]+/, '')))).filter(Boolean).join('<br>')}</small></span></div>`
    + W.filter(x => x.k.startsWith('limit:')).map(x => `<div class="arow warn eqst"><span class="aic">${icon('alert', 18)}</span><span class="grow"><small>${esc(x.t.replace(g.name + ' · ', ''))}</small></span></div>`).join('');
  if (W.length) return `<div class="arow warn eqst" role="status"><span class="aic">${icon('alert', 18)}</span><span class="grow"><b>כשיר, עם הערה</b><small>${W.map(x => esc(x.t.replace(g.name + ' · ', '').replace(g.name, '').replace(/^[:\s]+/, ''))).join('<br>')}</small></span></div>`;
  return ok ? `<div class="arow ok eqst" role="status"><span class="aic">${icon('check', 18)}</span><span class="grow"><b>כשיר</b></span></div>` : '';
}

// שחרור לשירות בשם (מנהל תפעול / שותף). השרת בודק הרשאה ורושם מי, מתי, סיבה ומה חסם
export function releaseSheet(r, after) {
  sheet(`<h3>שחרור לשירות · ${esc(r.name)}</h3>
    <div class="small muted">נרשם בשמך ביומן הכלי. ביטוח או רישום שפג לא משתחררים כאן: מעדכנים תאריך.</div>
    <label class="field">מה נבדק או תוקן?<textarea id="rlr" rows="2" maxlength="300" placeholder="למשל: הוחלף מנוע 3, טיסת ניסוי עברה"></textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="rlgo">שחרור לשירות</button></div>`, (s, close) => {
    setTimeout(() => $('#rlr', s)?.focus(), 80);
    $('#rlgo', s).onclick = async () => {
      const go = $('#rlgo', s), why = $('#rlr', s).value.trim();
      if (why.length < 2) return $('#rlr', s).focus();
      if (!navigator.onLine) return toast('שחרור לשירות צריך קליטה', 3000);
      if (go.disabled) return; go.disabled = true;
      const { data, error } = await sb.rpc('release_asset', { p_eid: r.id, p_reason: why });
      if (error) { go.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב'), 5000); }
      close(); haptic('success');
      const still = (data?.still || []).map(x => x.s).join(' · ');
      toast(still ? `שוחרר · עדיין חסום: ${still}` : `${r.name} חזר לשירות`, still ? 5000 : 2200, still ? '' : 'success');
      after?.(data);
    };
  });
}

// תגיות לפי סוג הכלי. בחירה אחת מספיקה; טקסט חופשי לא חובה
const TAGS = { drone: ['לא ממריא', 'רעידות', 'מנוע', 'סוללה', 'משאבה / ריסוס', 'צינור / דליפה', 'מצלמה', 'נזק פיזי'],
  battery: ['לא נטענת', 'מתנפחת', 'מתחממת', 'נזק פיזי'], vehicle: ['לא מתניע', 'נורת אזהרה', 'צמיגים', 'תאונה / נזק'],
  other: ['לא עובד', 'דליפה', 'רעש / רעידות', 'חסר חלק', 'נזק פיזי'] };
export const tagsFor = kind => TAGS[kind] || TAGS.other;

// טופס הדיווח (בתוך הכרטיס, בלי חלון נוסף): תגית → תמונה (לא חובה) → "שליחת דיווח". "הכלי לא כשיר" מקרקע מיד (db/341).
// נשמר בתור: עובד גם בלי קליטה ונשלח כשחוזרת
export function faultForm(r) {
  return `<section class="card stack eqf" id="eqf"><h3 class="sh">דיווח תקלה</h3>
    <div class="chips qtag">${tagsFor(r.kind).map(t => `<button type="button" class="chip" data-ft="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
    <input type="text" id="fx" maxlength="200" placeholder="עוד משהו? (לא חובה)" autocomplete="off">
    <div class="row"><label class="btn ghost grow sph">${icon('photo', 18)} <span id="fpn">תמונה</span><input type="file" accept="image/*" capture="environment" id="fph" hidden></label>
      <button type="button" class="chip eqno" id="fno" aria-pressed="false">${icon('alert', 15)} הכלי לא כשיר</button></div>
    <button class="btn primary block big" id="fgo">שליחת דיווח</button></section>`;
}
export function bindFaultForm(host, r, { after } = {}) {
  const tags = new Set(); let file = null, no = false;
  $$('[data-ft]', host).forEach(b => b.onclick = () => { const t = b.dataset.ft; tags.has(t) ? tags.delete(t) : tags.add(t); b.setAttribute('aria-pressed', tags.has(t)); haptic('tap'); });
  $('#fph', host).onchange = e => { file = e.target.files[0] || null; $('#fpn', host).textContent = file ? 'צולם ✓' : 'תמונה'; };
  $('#fno', host).onclick = e => { no = !no; e.currentTarget.setAttribute('aria-pressed', no); haptic('tap'); };
  $('#fgo', host).onclick = async () => {
    const go = $('#fgo', host), txt = [[...tags].join(', '), $('#fx', host).value.trim()].filter(Boolean).join(' · ');
    if (!txt && !file) { $$('[data-ft]', host)[0]?.focus(); return toast('מה קרה? בחרו תגית', 2200); }
    if (go.disabled) return; go.disabled = true;
    const id = uid();
    await enqueue({ kind: 'insert', table: 'issues', row: { id, equipment_id: r.id, kind: 'equipment', body: `${r.name}: ${txt || 'ראו תמונה'}`, opened_by: state.user.id, status: 'open', severity: no ? 'critical' : 'normal', grounds: no } });
    if (file) await addFieldPhoto(file, { kind: 'issue', issue_id: id }).catch(() => toast('התמונה לא נשמרה', 2500));
    haptic('success'); toast(no ? 'נרשם · הכלי סומן לא כשיר והמנהל קיבל התראה' : (navigator.onLine ? 'התקלה נרשמה' : 'נשמר · יישלח כשתחזור קליטה'), 3000, 'success');
    after?.({ id, body: txt, grounds: no });
  };
}
