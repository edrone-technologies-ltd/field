// 208: שלבים לפי פעולת לקוח + שערים בשרת (db/208_sales_gates.sql). הקובץ הזה הוא כל הממשק של 208, כדי ש-sales.js ייגע בשתי שורות בלבד.
// 1. installGates(T): מקבל את המילונים של sales.js (ST, COLS, DROPS, TRACK, TRACK_AT, LOST_R, NEED, MISS_TOAST, CALM) ומעדכן אותם במקום
//    מטבלאות ההגדרה (opp_stage_defs, opp_loss_reasons). מפתחות השלב לא משתנים — רק תוויות, עמודה אחת ל"סיור", ורשימת סיבות ההפסד.
//    ההגדרות נשמרות ב-localStorage: בכניסה הבאה התוויות החדשות כבר בציור הראשון. אין כאן ברירת מחדל קשיחה — בלי שרת נשאר מה שהיה.
// 2. שער שחסר בו מידע (quote_doc_no / est_value / loss_* / ho_*) → גיליון אחד שמבקש רק את מה שחסר, ואז אותה קריאה נשלחת שוב.
//    עוטף את sb.rpc רק ל-opp_set_stage / opp_act, ורק כשהמשתמש נגע במסך ב-20 השניות האחרונות (לא בזמן ריקון תור השליחה).
//    ביטול → "gate_cancel" (הודעה רגועה). מה שמולא בכרטיס המסירה נשמר גם בלי מעבר.
import { sb, $, $$, esc, toast, sheet, uid, haptic, isoDay, dm } from './core.js';
import { onLists } from './lists.js';
import { oppMoney } from './oppmoney.js';   // 393: est_value לא מהטבלה

const LS = 'sx-gates-v1';
const FILL = new Set(['quote_doc_no', 'est_value', 'loss_reason', 'loss_text', 'ho_work_date', 'ho_contact', 'ho_address', 'ho_verbal', 'ho_success']);   // rc182: ho_churn יצא מהשער (החלטת אביחי)
let D = null, T0 = null, lastTap = 0;

export function installGates(T) {
  T0 = T;
  T.MISS_TOAST.gate_cancel = 'לא עבר שלב · מה שמולא נשמר';
  T.CALM.add('gate_cancel');
  try { const c = JSON.parse(localStorage.getItem(LS) || 'null'); if (c) apply(c); } catch { /* */ }
  load();
  onLists(load);   // 410: סיבות ההפסד נערכו ב-#/lists
  wrap();
}

// שם שלב לכל מסך (גם sales-health): מהטבלה שנטענה, או מהעותק השמור במכשיר. בלי שניהם — המפתח (המסך מציג fallback משלו)
export function stageLabel(type, stage) {
  if (!D) try { D = JSON.parse(localStorage.getItem(LS) || 'null'); } catch { /* */ }
  return D?.stages?.find(x => x.type === (type || 'lead') && x.stage === stage)?.label || '';
}
// תוויות הפריטים הרכים (209) בשפת מוכר. הקוד מהשרת, המילים כאן
const SOFT = { role_decision: 'חסר חותם', role_champion: 'חסר תומך אצל הלקוח' };

async function load() {
  if (!navigator.onLine) return;
  const [s, l, z, m, mv] = await Promise.all([
    sb.from('opp_stage_defs').select('type,stage,label,short,grp,sort,entry,weighted').order('sort'),
    sb.from('opp_loss_reasons').select('code,label,applies,needs_text,sort').eq('active', true).order('sort'),
    // rc188 (db/320): שבעת המצבים, המיפוי מקוד מפורט למצב, והמעברים. בנפרד: שרת בלי 320 מחזיר שגיאה כאן, והשאר ממשיך כמו קודם
    sb.from('opp_state_defs').select('type,state,label,short,sort,open,manual,entry_stage,entry').order('sort'),
    sb.from('opp_stage_defs').select('type,stage,state,sub_label'),
    sb.from('opp_stage_moves').select('type,from_stage,to_stage')]);
  if (s.error || l.error || !s.data?.length) return;   // לפני המיגרציה / בלי הרשאה: נשאר מה שהיה
  const d = { stages: s.data, loss: l.data || [], ...(z.error || m.error || mv.error || !z.data?.length ? {} : { states: z.data, smap: m.data || [], moves: mv.data || [] }) };
  try { localStorage.setItem(LS, JSON.stringify(d)); } catch { /* */ }
  apply(d);
}

function apply(d) {
  D = d; const T = T0; if (!T) return;
  const by = (ty, st) => d.stages.find(x => x.type === ty && x.stage === st);
  for (const x of d.stages) if (T.ST[x.type]) T.ST[x.type][x.stage] = x.label;
  // עמודות: שלבים מאותה קבוצה (סיור = survey_wait + spec_done + sub_quote) בעמודה אחת, בשם הקבוצה
  for (const ty of Object.keys(T.COLS)) {
    const out = [];
    for (const c of T.COLS[ty]) {
      const g = by(ty, c[0])?.grp, prev = out[out.length - 1];
      if (g && prev && by(ty, prev[0])?.grp === g) { prev[2] = [...new Set([...prev[2], ...c[2]])]; continue; }
      out.push([c[0], c[2].length > 1 ? c[1] : by(ty, c[0])?.label || c[1], [...c[2]]]);   // עמודה של כמה שלבים שונים (פיילוט) — השם נשאר
    }
    T.COLS[ty].splice(0, T.COLS[ty].length, ...out);
  }
  // פס ההתקדמות: אותה קבוצה = נקודה אחת (האפיון הוא סימון בתוך הסיור). שלבים שהיו ממופים לנקודה שנעלמה — לנקודה שנשארה
  const gone = {};
  for (const ty of Object.keys(T.TRACK)) {
    const out = [];
    for (const t of T.TRACK[ty]) {
      const x = by(ty, t[0]), prev = out[out.length - 1];
      if (x?.grp && prev && by(ty, prev[0])?.grp === x.grp) { gone[t[0]] = prev[0]; continue; }
      out.push([t[0], x?.short || t[1]]);
    }
    T.TRACK[ty].splice(0, T.TRACK[ty].length, ...out);
  }
  Object.assign(T.TRACK_AT, gone);
  for (const k of Object.keys(T.TRACK_AT)) if (gone[T.TRACK_AT[k]]) T.TRACK_AT[k] = gone[T.TRACK_AT[k]];
  for (const x of d.stages) if (x.type === 'lead' && !T.TRACK.lead.some(t => t[0] === x.stage) && !T.TRACK_AT[x.stage]) {
    const head = T.TRACK.lead.find(t => by('lead', t[0])?.grp === x.grp); if (head) T.TRACK_AT[x.stage] = head[0];   // sub_quote → סיור
  }
  for (const ty of Object.keys(T.DROPS)) for (const x of T.DROPS[ty]) { const s = by(ty, x[0]); if (s) { x[1] = s.label; if (s.entry) x[2] = s.entry; } }
  const q = by('lead', 'quote_sent'); if (q?.entry) T.NEED.quote_sent = q.entry;
  const L = d.loss.filter(x => (x.applies || []).includes('lead')).map(x => x.label);
  if (L.length) T.LOST_R.splice(0, T.LOST_R.length, ...L);
  states(d, T);
}

// rc188 (db/320): ליד = שבעה מצבים מהמסד (4 פתוחים + 3 סגירות). הקוד המפורט נשאר בשורה, ומוצג רק כתווית קטנה (sub_label).
// הצנרת, אזורי הסגירה, הפס והמעברים נבנים מכאן. המילונים ב-sales.js הם רק עותק לציור הראשון
function states(d, T) {
  if (!d.states?.length || !T.SDEF) return;
  const S = d.states.filter(x => x.type === 'lead').sort((a, b) => a.sort - b.sort); if (!S.length) return;
  const clear = o => { for (const k of Object.keys(o)) delete o[k]; };
  clear(T.SDEF); clear(T.STATE); clear(T.SUB);
  for (const x of S) T.SDEF[x.state] = x;
  for (const x of d.smap || []) if (x.type === 'lead' && x.state) { T.STATE[x.stage] = x.state; if (x.sub_label) T.SUB[x.stage] = x.sub_label; }
  const of = st => Object.keys(T.STATE).filter(k => T.STATE[k] === st);
  T.COLS.lead.splice(0, T.COLS.lead.length, ...S.filter(x => x.open).map(x => [x.entry_stage, x.label, of(x.state)]));
  T.DROPS.lead.splice(0, T.DROPS.lead.length, ...S.filter(x => !x.open).map(x => [x.entry_stage, x.label, x.entry || '']));
  T.TRACK.lead.splice(0, T.TRACK.lead.length, ...S.filter(x => x.open || x.state === 'won').map(x => [x.entry_stage, x.short || x.label]));
  for (const k of Object.keys(T.STATE)) { const e = T.SDEF[T.STATE[k]]?.entry_stage; if (e && e !== k) T.TRACK_AT[k] = e; else delete T.TRACK_AT[k]; }
  if (T.MOVES && d.moves?.length) { clear(T.MOVES); for (const m of d.moves) ((T.MOVES[m.type] ||= {})[m.from_stage] ||= []).push(m.to_stage); }
}

// ---------- עטיפת הקריאה: שער שחסר בו מידע שאפשר להשלים כאן ----------
function wrap() {
  if (sb.__gates208) return; sb.__gates208 = true;
  addEventListener('pointerdown', () => { lastTap = Date.now(); }, { capture: true, passive: true });
  const orig = sb.rpc.bind(sb);
  sb.rpc = (fn, args, opts) => (fn === 'opp_set_stage' || fn === 'opp_act') ? gated(orig, fn, args, opts) : orig(fn, args, opts);
}
async function gated(orig, fn, args, opts, round = 0) {
  // 209 (רך): opp_set_stage מחזיר "חסר חותם" / "חסר אלוף" רק כשמצהירים שיודעים להציג פריט רך (soft_ok). קורא בלי העטיפה — לא נעצר
  if (fn === 'opp_set_stage' && args?.p_opp && !args.p_payload?.soft_ok) args = { ...args, p_payload: { ...(args.p_payload || {}), soft_ok: true } };
  const r = await orig(fn, args, opts);
  const M0 = Array.isArray(r?.data?.missing) ? r.data.missing : null;
  if (r?.error || !M0?.length || !args?.p_opp || round > 3) return r;
  const S = M0.filter(m => m?.soft === true), M = M0.filter(m => m?.soft !== true);
  const skip = () => gated(orig, fn, { ...args, p_payload: { ...(args.p_payload || {}), soft_skip: true } }, opts, round + 1);
  const hardOnly = () => (S.length ? { ...r, data: { ...r.data, missing: M } } : r);   // פריט רך לא מגיע להודעה של sales.js
  // רק כשכל החסרים (הקשיחים) ניתנים להשלמה כאן ("reason" הישן מגיע יחד עם loss_reason)
  if (!M.every(m => FILL.has(m?.code) || (m?.code === 'reason' && M.some(x => x?.code === 'loss_reason')))) return M.length ? hardOnly() : skip();
  if (Date.now() - lastTap > 20000 || document.visibilityState === 'hidden') return M.length ? hardOnly() : skip();   // בלי משתמש מול המסך: רך לא עוצר
  const to = fn === 'opp_set_stage' ? args.p_stage : null;
  let extra; try { extra = await fillSheet(args.p_opp, M.filter(m => FILL.has(m.code)), to, S); } catch { return M.length ? hardOnly() : skip(); }   // תקלה בגיליון: רך לא עוצר
  if (!extra) return { data: { ok: false, missing: [{ code: 'gate_cancel', label: 'לא עבר שלב · מה שמולא נשמר' }] }, error: null };
  const pl = { ...(args.p_payload || {}), ...extra, ...(S.length ? { soft_skip: true } : {}) };
  if (pl.ck) pl.ck = uid();   // opp_act: מפתח חדש לניסיון החוזר
  return gated(orig, fn, { ...args, p_payload: pl }, opts, round + 1);
}

// ---------- הגיליון ----------
const plus = n => isoDay(new Date(Date.now() + n * 864e5));
const qh = t => `<div class="sx-q">${t}</div>`;
const chips = (name, opts, sel) => `<div class="sx-pick" data-pk="${name}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${v === sel}">${esc(l)}</button>`).join('')}</div>`;
const bindChips = (sh, name, on) => $$(`[data-pk="${name}"] [data-v]`, sh).forEach(b => b.onclick = () => { $$(`[data-pk="${name}"] [data-v]`, sh).forEach(x => x.setAttribute('aria-pressed', x === b)); on(b.dataset.v); });
const ta = (id, ph, v = '') => `<textarea id="${id}" class="sx-ta" rows="2" maxlength="1000" placeholder="${esc(ph)}">${esc(v || '')}</textarea>`;
// תשובות מהירות: נגיעה ממלאת את השדה, ואפשר לערוך. בלי סכומים (השרת חוסם)
const QUICK = {
  ho_verbal: ['רק מה שכתוב בהצעה', 'הגעה לפני 07:00', 'בלי לחסום כניסה'],
  ho_success: ['חזית נקייה בלי פסים', 'מוכן לפני חג / אירוע', 'בלי הפרעה לשגרה'],
};
const HO = { ho_verbal: ['verbal', 'מה הובטח בעל פה'], ho_success: ['success', 'איך הלקוח מגדיר הצלחה'] };

async function fillSheet(opp, M, to, S = []) {
  const C = new Set(M.map(m => m.code)), lbl = c => M.find(m => m.code === c)?.label || '';
  const ho = [...C].some(c => c.startsWith('ho_'));
  const [{ data: o }, g] = await Promise.all([sb.from('opportunities').select('id,title,type').eq('id', opp).maybeSingle().then(async r => (r.data && await oppMoney(r.data), r)),
    ho ? sb.rpc('opp_handoff_get', { p_opp: opp }) : Promise.resolve({ data: null })]);
  const H = g?.data || {}, card = H.card || {};
  const stName = to && D ? D.stages.find(x => x.type === (o?.type || 'lead') && x.stage === to)?.label : '';
  const opts = (M.find(m => m.code === 'loss_reason')?.options) || (D?.loss || []).filter(x => (x.applies || []).includes('lead'));
  const K = H.contacts || [], one = K.length === 1 ? K[0] : null;
  const wd = [['7', 'בשבוע הבא'], ['14', 'בעוד שבועיים'], ...(H.wanted_at ? [[H.wanted_at, `שביקשו · ${dm(H.wanted_at)}`]] : []), ['pick', 'תאריך']];
  let reason = M.find(m => m.code === 'loss_text')?.reason_code || '', work = card.work_date || '';
  return new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const close = sheet(`<h3>${stName ? `לפני "${esc(stName)}"` : 'עוד פרט אחד'}</h3><div class="sx-subh">${esc(o?.title || '')}</div>
      ${S.length ? `<div class="sx-soft">${esc(S.map(x => SOFT[x.code] || x.label).join(' · '))}<small class="muted">אפשר להוסיף בכרטיס הליד, תחת אנשי קשר</small></div>` : ''}
      ${C.has('quote_doc_no') ? `${qh(esc(lbl('quote_doc_no')))}<input id="gdoc" class="sx-in" inputmode="numeric" dir="ltr" maxlength="20" autocomplete="off" placeholder="מספר המסמך במורנינג">` : ''}
      ${C.has('est_value') ? `${qh(esc(GL.est_value))}${lbl('est_value') && lbl('est_value') !== GL.est_value ? `<p class="err" role="alert">${esc(lbl('est_value'))}</p>` : ''}<input id="gest" class="sx-in" inputmode="numeric" dir="ltr" maxlength="12" autocomplete="off" placeholder="₪" value="${o?.est_value > 0 ? esc(String(o.est_value)) : ''}">` : ''}
      ${C.has('loss_reason') ? `${qh('למה לא יצא')}${chips('glr', opts.map(x => [x.code, x.label]), reason)}` : ''}
      ${C.has('loss_reason') || C.has('loss_text') ? `<div id="glt"${C.has('loss_text') || opts.find(x => x.code === reason)?.needs_text ? '' : ' hidden'}>${qh('מה קרה, במילים של הלקוח')}${ta('gltx', 'מה הלקוח אמר')}</div>` : ''}
      ${C.has('ho_work_date') ? `${qh(esc(lbl('ho_work_date')))}${chips('gwd', wd, '')}<input type="date" class="sx-in" id="gwdd" value="${esc(work)}" hidden>` : ''}
      ${C.has('ho_contact') ? `${qh('איש קשר באתר')}${K.length > 1 ? chips('gct', K.map((x, i) => [String(i), `${x.name} · ${x.phone}`]), '') : ''}
        <input id="gcn" class="sx-in" maxlength="120" autocomplete="off" placeholder="שם" value="${esc(one?.name || card.contact_name || '')}">
        <input id="gcp" class="sx-in" type="tel" inputmode="tel" dir="ltr" maxlength="20" autocomplete="off" placeholder="05X-XXXXXXX" value="${esc(one?.phone || card.contact_phone || '')}">` : ''}
      ${C.has('ho_address') ? `${qh('כתובת')}<input id="gad" class="sx-in" maxlength="300" autocomplete="street-address" placeholder="רחוב, מספר, עיר" value="${esc(card.address || '')}">` : ''}
      ${Object.entries(HO).filter(([c]) => C.has(c)).map(([c, [f, l]]) => `${qh(l)}${chips('gq' + f, QUICK[c].map(x => [x, x]), '')}${ta('g' + f, 'או כתבו', card[f])}`).join('')}
      ${ho ? '<small class="muted">הכרטיס עובר לתפעול. בלי סכומים.</small>' : ''}
      <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="gok">${M.length ? 'שמור והמשך' : 'המשך בכל זאת'}</button></div>`, (sh, cl) => {
      bindChips(sh, 'glr', v => { reason = v; $('#glt', sh).hidden = !opts.find(x => x.code === v)?.needs_text; });
      bindChips(sh, 'gwd', v => { const d = $('#gwdd', sh); d.hidden = v !== 'pick'; if (v === 'pick') { d.focus(); try { d.showPicker?.(); } catch { /* */ } } else work = /^\d+$/.test(v) ? plus(+v) : v; });
      $('#gwdd', sh) && ($('#gwdd', sh).onchange = e => { work = e.target.value; });
      bindChips(sh, 'gct', v => { const x = K[+v]; $('#gcn', sh).value = x.name; $('#gcp', sh).value = x.phone; });
      for (const [, [f]] of Object.entries(HO)) bindChips(sh, 'gq' + f, v => { const t = $('#g' + f, sh); if (t) t.value = v; });
      $('#gok', sh).onclick = async () => {
        const out = {}, p = {}, v = id => $(id, sh)?.value.trim() || '';
        if (C.has('quote_doc_no')) { if (!v('#gdoc')) return toast('חסר מספר הצעה'); out.quote_doc_no = v('#gdoc'); }
        if (C.has('est_value')) { const e = v('#gest').replace(/[\s,₪]/g, ''); if (!e) return toast('חסר סכום'); if (!/^\d{1,10}(\.\d{1,2})?$/.test(e) || !(+e > 0)) return toast('סכום לא תקין'); out.est_value = e; }   // 221: נשמר בליד במעבר עצמו
        if (C.has('loss_reason')) { if (!reason) return toast('בחרו סיבה'); out.reason_code = reason; out.reason = opts.find(x => x.code === reason)?.label; }
        if (!$('#glt', sh)?.hidden && $('#gltx', sh)) { if (!v('#gltx')) return toast('כמה מילים על מה שקרה'); out.reason_text = v('#gltx'); if (reason) out.reason_code = reason; }
        if (C.has('ho_work_date')) { if (!work) return toast('בחרו תאריך עבודה'); p.work_date = work; }
        if (C.has('ho_contact')) { if (!v('#gcn') || !v('#gcp')) return toast('שם וטלפון'); p.contact_name = v('#gcn'); p.contact_phone = v('#gcp'); }
        if (C.has('ho_address')) { if (!v('#gad')) return toast('חסרה כתובת'); p.address = v('#gad'); }
        for (const [c, [f, l]] of Object.entries(HO)) if (C.has(c)) { if (!v('#g' + f)) return toast(l); p[f] = v('#g' + f); }
        if (Object.keys(p).length) {
          const b = $('#gok', sh); b.disabled = true;
          const { data, error } = await sb.rpc('opp_handoff_save', { p_opp: opp, p }); b.disabled = false;
          if (error) return toast(error.hint === 'card_locked' || /נעול/.test(error.message || '') ? error.message : 'לא נשמר', 2600, 'error');
          if (data?.ok === false) return toast((data.missing || []).map(x => x.label).join(', ') || 'לא נשמר', 2800, 'error');
        }
        haptic('success'); fin(out); cl();
      };
    });
    // סגירה בלי שמירה (משיכה למטה / Esc / ביטול) → ביטול
    const s = $('#sheet'), mo = new MutationObserver(() => { if (s.hidden) { mo.disconnect(); fin(null); } });
    mo.observe(s, { attributes: true, attributeFilter: ['hidden'] });
    void close;
  });
}

// ---------- סבב A: "כדי לעבור ל…" בכרטיס הליד ----------
// ההכרעה מה חסר — רק מהשרת: opp_gate_preview (217a: opp_gate_check בלי כתיבה) אם קיימת, אחרת מה שהשרת כבר חושף:
// opp_handoff_get().missing (שער הזכייה, אותה opp_handoff_missing) ו-opp_roles_missing (209, רך). כאן רק תוויות וסדר תצוגה.
// בלי 217a אין דרך לדעת את שער "מספר הצעה" בלי לשכפל את הבדיקה — הפריט פשוט לא מוצג.
const NEXT_L = { new: 'contact', contact: 'survey_wait', survey_wait: 'spec_done', spec_done: 'quote_sent', sub_quote: 'quote_sent', pilot_done: 'quote_sent', quote_sent: 'discuss', discuss: 'won' };
const GL = { quote_doc_no: 'מספר הצעה במורנינג', est_value: 'סכום משוער (₪)', ho_site: 'אתר מקושר', ho_work_date: 'תאריך עבודה', ho_contact: 'איש קשר באתר', ho_address: 'כתובת', ho_verbal: 'מה הובטח בעל פה',
  ho_success: 'הגדרת הצלחה', role_decision: 'חותם', role_champion: 'תומך אצל הלקוח' };
const SHOW = { pilot_wait: ['est_value'], pilot_ok: ['est_value'], pilot_done: ['est_value'],   // 221: סכום בסקר
  quote_sent: ['est_value', 'quote_doc_no', 'role_decision', 'role_champion'], discuss: ['est_value', 'role_decision', 'role_champion'],
  won: ['ho_site', 'ho_work_date', 'ho_contact', 'ho_address', 'ho_verbal', 'ho_success', 'role_decision', 'role_champion'] };
let NOPV = false;
export async function gateGuide(o) {
  if (!o?.id || (o.type || 'lead') !== 'lead' || !navigator.onLine) return null;
  const st = o.stage === 'hold' ? null : o.stage, to = NEXT_L[st]; if (!to || !SHOW[to]) return null;
  let miss = null, known = SHOW[to];
  const pv = NOPV ? { error: true } : await sb.rpc('opp_gate_preview', { p_opp: o.id, p_stage: to });
  if (pv.error?.code === 'PGRST202' || pv.error?.code === '42883') NOPV = true;   // לפני 217a: לא לשאול שוב בכל כרטיס
  if (!pv.error && Array.isArray(pv.data?.missing)) miss = pv.data.missing;
  else {
    const [h, r] = await Promise.all([to === 'won' ? sb.rpc('opp_handoff_get', { p_opp: o.id }) : Promise.resolve({ data: { missing: [] } }), sb.rpc('opp_roles_missing', { p_opp: o.id, p_to: to })]);
    if (h.error && r.error) return null;
    miss = [...(h.data?.missing || []), ...(Array.isArray(r.data) ? r.data : [])];
    known = known.filter(k => k !== 'quote_doc_no' && k !== 'est_value' && (to === 'won' || !k.startsWith('ho_')) && (!h.error || !k.startsWith('ho_')) && (!r.error || !k.startsWith('role_')));
  }
  const M = new Map(miss.filter(m => m?.code).map(m => [m.code, m]));
  const items = [...known.map(k => ({ code: k, ok: !M.has(k), soft: M.get(k)?.soft === true || k.startsWith('role_'), label: GL[k] || M.get(k)?.label || k })),
    ...[...M.values()].filter(m => !known.includes(m.code)).map(m => ({ code: m.code, ok: false, soft: m.soft === true, label: GL[m.code] || m.label }))];
  if (!items.length) return null;
  const label = D?.stages?.find(x => x.type === 'lead' && x.stage === to)?.label || T0?.ST?.lead?.[to] || to;
  return { to, label, items };
}
