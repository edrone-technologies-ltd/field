// 203: מסירה ממכירות לתפעול. כרטיס אחד בפרויקט (project_handoff_card): מה נמכר, איפה, למי מתקשרים, גישה, מקבל השירות.
// עקרונות (Resolve): במסך הפרויקט כבר יש פעולה ראשית אחת ("שיבוץ ימי שטח") — הכרטיס לא מוסיף כפתור ירוק שני.
// חיוג = אייקון בשורת "בשטח". חסר = שורה צהובה אחת (לא אדום) עם "השלם" קטן רק למי שזה אצלו (אחראי המשימה / שותף / אחראי הליד).
// מנהל התפעול לא מקבל רשימת שדות: רק "חסר: … · אצל ליאון".
// השלמה = גיליון אחד שמבקש רק את מה שחסר, ממולא מראש במה שידוע. בלי קליטה: נכנס לתור ("נשמר, יישלח כשתהיה קליטה").
// כספים (מזמין, איש כספים) — רק לשותף, והשרת לא מחזיר אותם לאחרים. אין סכומים בכרטיס בשום מצב.
import { sb, isPartner, isRep, isManager, $, $$, esc, icon, toast, sheet, enqueue, haptic, dm } from './core.js';
import { errText } from './audit.js';
import { local, intl } from './contacts.js';

const PHONE = 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2';
const first = s => String(s || '').trim().split(/\s+/)[0] || '';
const ln = (l, v) => v ? `<div class="ho-ln"><span class="muted">${l}</span><span class="grow">${v}</span></div>` : '';
const tel = p => `<bdi dir="ltr" class="num">${esc(local(p))}</bdi>`;
const missTxt = m => (m || []).map(x => x.label).join(', ');

// שלב הפרויקט בעיני מכירות / תיק הלקוח: הסתיים · ביום עבודה הבא · ממתין לתיאום ימים. p: status_label, closed_summary, work_days(day,status)
export function projPhase(p, today = new Date().toISOString().slice(0, 10)) {
  const W = (p?.work_days || []).filter(w => w.status !== 'cancelled');
  const done = W.filter(w => w.status === 'done').length;
  if (p?.closed_summary || /^הסתיים|שולם|פיילוט הסתיים/.test(p?.status_label || '')) return { t: done ? `הסתיים · ${done} ימי שטח` : 'הסתיים', tone: 'ok' };
  const nx = W.filter(w => w.status !== 'done' && w.day >= today).map(w => w.day).sort()[0];
  if (nx) return { t: `יום עבודה ${dm(nx)}${done ? ` · ${done} בוצעו` : ''}`, tone: 'lime' };
  if (done) return { t: `${done} ימי שטח בוצעו`, tone: 'lime' };
  return { t: 'ממתין לתיאום ימים', tone: 'warn' };
}

export async function handoffCard(box, pid, onChange) {
  if (!box) return;
  box.innerHTML = '<div class="skel"></div>';
  // 208: מה הובטח, הגדרת הצלחה, סיכון עזיבה, תאריך שסוכם ו"קיבלתי" — מהשורה עצמה (RLS: מנהל / שותף). לפני 208 — עמודות חסרות, ממשיכים בלי
  const [{ data: h, error }, { data: x8 }] = await Promise.all([sb.rpc('project_handoff_card', { p_project: pid }),
    sb.from('project_handoff').select('verbal,success,churn_risk,work_date,ack_required,ack_at').eq('project_id', pid).maybeSingle()]);
  if (!box.isConnected) return;
  if (error || !h) { box.innerHTML = ''; return; }
  const g8 = x8 || {}, ackWait = g8.ack_required && !g8.ack_at, canAck = ackWait && (isManager() || isPartner());
  const miss = h.missing || [], c = h.contact, s = h.site, cm = h.commercial;
  const sold = [esc(h.service || ''), h.engagement === 'פיילוט' ? 'פיילוט' : '', h.quote_no ? `הצעה <bdi dir="ltr">${esc(h.quote_no)}</bdi>` : ''].filter(Boolean).join(' · ');
  const where = s ? [esc(s.name || ''), esc(s.address || '')].filter(Boolean).join(' · ') : '';
  const field = c ? `<span class="ho-ct">${esc(c.name || '')} ${tel(c.phone)}<a class="ct-ib" href="tel:${esc(local(c.phone))}" aria-label="חיוג ל${esc(c.name || '')}">${icon(PHONE, 17)}</a></span>` : '';
  // "השלם": למי שהמשימה אצלו, לשותף, ולאחראי הליד — לא למנהל התפעול (אצלו זו לא פעולה, רק מידע)
  const fixable = miss.length && (h.fix?.mine || isPartner() || isRep() || (h.can_fix && !h.fix));
  const body = `
    ${miss.length ? `<div class="ho-miss">${icon('alert', 16)}<span class="grow">חסר: ${esc(missTxt(miss))}${h.fix?.who && !h.fix.mine ? ` · אצל ${esc(h.fix.who)}` : ''}</span>${fixable ? '<button type="button" class="btn sm" id="hofix">השלם</button>' : ''}</div>` : ''}
    <div class="ho-ls">${ln('נמכר', sold)}${ln('היקף', h.scope ? `<span class="clamp3">${esc(h.scope)}</span>` : '')}${ln('איפה', where)}${ln('בשטח', field)}
      ${ln('מקבל שירות', h.end_client ? esc(h.end_client.name || '') : '')}${ln('נוח ללקוח', esc(h.when || ''))}${ln('גישה', esc(h.access || ''))}
      ${ln('סוכם לתאריך', g8.work_date ? dm(g8.work_date) : '')}${ln('הובטח בעל פה', esc(g8.verbal || ''))}${ln('הצלחה בעיני הלקוח', esc(g8.success || ''))}${ln('עלול לעזוב אם', esc(g8.churn_risk || ''))}<div class="ho-agr"></div></div>
    ${ackWait ? `<div class="ho-ack"><span class="grow muted small">${canAck ? 'לפני שיבוץ: לקרוא ולאשר' : 'ממתין לאישור התפעול לפני שיבוץ'}</span>${canAck ? '<button type="button" class="btn sm" id="hoack">קיבלתי</button>' : ''}</div>` : ''}
    ${cm && isPartner() && (cm.orderer || cm.finance) ? `<details class="ho-fin"><summary class="muted small">לשלב הכספים (שותפים)</summary><div class="ho-ls">
      ${ln('מזמין', cm.orderer ? `<a href="#/client/${esc(cm.orderer.id)}">${esc(cm.orderer.name || '')}</a>` : '')}
      ${ln('כספים', cm.finance ? [esc(cm.finance.name || ''), cm.finance.phone ? tel(cm.finance.phone) : '', cm.finance.email ? `<bdi dir="ltr">${esc(cm.finance.email)}</bdi>` : ''].filter(Boolean).join(' · ') : '')}</div></details>` : ''}`;
  // אחרי שיש ימי עבודה: מקופל (הכרטיס עשה את שלו), חוץ מכשחסר משהו
  const fold = h.days > 0 && !miss.length && !ackWait;
  box.innerHTML = fold
    ? `<details class="fold card ho"><summary><span class="sh">מסירה ממכירות</span><small class="fmeta">${esc(h.sold_by || '')}</small></summary><div class="stack tight">${body}</div></details>`
    : `<section class="card stack tight ho${miss.length ? ' ho-warn' : ''}"><div class="sh-row"><h3 class="sh grow">מסירה ממכירות</h3>${h.sold_by ? `<small class="muted">${esc(h.sold_by)}</small>` : ''}</div>${body}</section>`;
  import('./agreements.js').then(m => m.handoffAsk($('.ho-agr', box), pid)).catch(() => {});   // 210: חוזה חוזר?
  const b = $('#hofix', box); if (b) b.onclick = () => fixSheet(pid, h, () => { handoffCard(box, pid, onChange); onChange?.(); });
  const k = $('#hoack', box); if (k) k.onclick = async () => {   // 208: לחיצה אחת. בלי קליטה — לתור
    k.disabled = true;
    if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'handoff_ack', args: { p_project: pid } }); toast('נשמר, יישלח כשתהיה קליטה', 2400); return; }
    const { error: e } = await sb.rpc('handoff_ack', { p_project: pid }); k.disabled = false;
    if (e) return toast(errText(e, 'לא נשמר'), 3000, 'error');
    haptic('success'); toast('התקבל · אפשר לשבץ', 1800, 'success'); handoffCard(box, pid, onChange); onChange?.();
  };
}

// גיליון ההשלמה: רק השדות שחסרים. איש קשר אחד שכבר קיים באתר / בלקוח — ממולא (לא שואלים שאלה עם תשובה אחת); כמה — בחירה בלחיצה
export async function fixSheet(pid, h0, done) {
  const h = h0 || (await sb.rpc('project_handoff_card', { p_project: pid })).data;
  if (!h) return toast('אין כרטיס מסירה', 2000);
  const M = new Set((h.missing || []).map(x => x.code));
  if (!M.size) { toast('לא חסר כלום', 1600, 'success'); return done?.(); }
  let C = [];
  if (M.has('site_contact') && h.site?.slug) {
    const { data: st } = await sb.from('sites').select('id,client_id').eq('slug', h.site.slug).maybeSingle();
    if (st) { const { data } = await sb.from('contacts').select('name,phone').eq('active', true).not('phone', 'is', null)
      .or(`site_id.eq.${st.id}${st.client_id ? `,and(client_id.eq.${st.client_id},site_id.is.null)` : ''}`).limit(8); C = (data || []).filter(x => x.name && x.phone); }
  }
  const one = C.length === 1 ? C[0] : null;
  sheet(`<h3>השלמה למסירה</h3><div class="muted small">${esc([h.site?.name, h.service].filter(Boolean).join(' · '))}</div>
    ${M.has('site_contact') ? `${C.length > 1 ? `<div class="chips sx-chips" id="hoc">${C.map((x, i) => `<button type="button" class="chip" data-i="${i}">${esc(first(x.name))} <bdi dir="ltr">${esc(local(x.phone))}</bdi></button>`).join('')}</div>` : ''}
      <label class="field">איש קשר באתר<input id="hon" maxlength="120" autocomplete="off" placeholder="שם" value="${esc(one?.name || '')}"></label>
      <label class="field">טלפון<input id="hop" type="tel" inputmode="tel" dir="ltr" maxlength="20" autocomplete="off" placeholder="05X-XXXXXXX" value="${esc(one ? local(one.phone) : '')}"></label>` : ''}
    ${M.has('address') ? `<label class="field">כתובת<input id="hoa" maxlength="300" autocomplete="street-address" placeholder="רחוב, מספר, עיר"></label>` : ''}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="hook">שמור</button></div>`, (sh, close) => {
    $$('#hoc [data-i]', sh).forEach(b => b.onclick = () => { const x = C[+b.dataset.i]; $('#hon', sh).value = x.name; $('#hop', sh).value = local(x.phone);
      $$('#hoc [data-i]', sh).forEach(y => y.setAttribute('aria-pressed', y === b)); });
    $('#hook', sh).onclick = async () => {
      const p = {};
      if ($('#hop', sh)) { const ph = $('#hop', sh).value.trim(), nm = $('#hon', sh).value.trim(); if (ph || nm) { if (!ph || !nm) return toast('שם וטלפון'); p.name = nm; p.phone = ph; } }
      if ($('#hoa', sh)?.value.trim()) p.address = $('#hoa', sh).value.trim();
      if (!Object.keys(p).length) return toast('לא מולא כלום');
      const args = { p_project: pid, p };
      const b = $('#hook', sh); b.disabled = true;
      if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'handoff_fix_save', args }); close(); toast('נשמר, יישלח כשתהיה קליטה', 2600); return; }
      const { data, error } = await sb.rpc('handoff_fix_save', args); b.disabled = false;
      if (error) return toast(errText(error, 'לא נשמר'), 3000, 'error');
      if (data?.ok === false) return toast(missTxt(data.missing) || 'לא נשמר', 2600, 'error');
      close(); haptic('success');
      toast(data?.missing?.length ? `נשמר · עוד חסר: ${missTxt(data.missing)}` : 'הושלם · עבר לתפעול', 2400, 'success');
      done?.();
    };
  });
}
