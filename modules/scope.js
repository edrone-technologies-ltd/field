// שינויי היקף (rc189, db/331): טיוטה ← נשלח ← אושר / נדחה. רק "אושר" משנה מחיר. בלי מ"ר: זמן (ימים) וסכום.
// סכום, מחיר בסיס ומחיר מעודכן — רק למי שרואה כסף (השרת מחזיר null לאחרים; גיא ומנהל התפעול לא רואים).
// "נשלח ללקוח" = טיוטת הודעה שהאדם שולח בעצמו, ואז מסמן. "אושר" = שם + תפקיד של מי שאישר אצל הלקוח.
import { sb, state, $, $$, esc, icon, toast, sheet, uid, dm, isoDay, ask } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { draftSend } from '../lib/clientmsg.js';

const ils = n => n == null ? '' : '₪' + Math.round(Number(n)).toLocaleString('he-IL');
const daysTxt = (k, n) => n ? `${k === 'remove' ? '−' : '+'}${Number(n).toLocaleString('he-IL')} ${Number(n) === 1 ? 'יום' : 'ימים'}` : '';
const ST = { draft: ['טיוטה', ''], sent: ['נשלח ללקוח', ''], approved: ['אושר', 'ok'], rejected: ['נדחה', ''] };

export async function scopeData(pid) {
  const { data, error } = await sb.rpc('scope_list', { p: pid });
  if (error) throw error;
  return data || { items: [] };
}

function editSheet(p, S, B, x, done) {
  const money = !!S.money;
  sheet(`<h3>${x ? 'שינוי היקף' : 'שינוי היקף חדש'}</h3>
    <div class="chips" id="sck"><button type="button" class="chip" data-k="add" aria-pressed="${x?.kind !== 'remove'}">תוספת</button><button type="button" class="chip" data-k="remove" aria-pressed="${x?.kind === 'remove'}">הורדה</button></div>
    <textarea id="sct" rows="2" maxlength="300" placeholder="מה משתנה? למשל: חזית צפון נוספת">${esc(x?.title || '')}</textarea>
    ${B.length ? `<select id="scb"><option value="">מבנה</option>${B.map(b => `<option value="${esc(b.id)}"${x?.building_id === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>` : ''}
    <input type="number" id="scd" inputmode="decimal" min="0" max="100" step="0.5" placeholder="ימי עבודה" value="${x?.days ?? ''}">
    ${money ? `<input type="number" id="sca" inputmode="decimal" min="0" step="100" placeholder="סכום לפני מע״מ" value="${x?.amount ?? ''}">` : ''}
    ${!money && x?.priced && x.status === 'sent' ? '<small class="muted">שינוי כאן מחזיר לטיוטה, ושותף מאשר מחדש</small>' : ''}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="scok">שמירה</button></div>`, (sh, close) => {
    let kind = x?.kind || 'add';
    $$('[data-k]', sh).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('[data-k]', sh).forEach(y => y.setAttribute('aria-pressed', y === b)); });
    $('#scok', sh).onclick = async e => {
      const t = $('#sct', sh).value.trim(); if (t.length < 2) { $('#sct', sh).focus(); return toast('מה משתנה?'); }
      const dv = $('#scd', sh).value, av = money ? $('#sca', sh).value : '';
      const b = e.currentTarget; b.disabled = true;
      const { error } = await sb.rpc('scope_change_save', { p_id: x?.id || uid(), p_project: p.id, p_kind: kind, p_title: t, p_building: $('#scb', sh)?.value || null,
        p_days: dv === '' ? null : Number(dv), p_amount: av === '' ? null : Number(av) });
      if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); }
      close(); toast('נשמר'); done();
    };
  });
}

function approveSheet(x, money, done) {
  sheet(`<h3>אושר · ${esc(x.title)}</h3>
    ${money && x.amount == null ? '<small class="muted">אין סכום לשינוי הזה: המחיר לא ישתנה</small>' : ''}
    <input type="text" id="apn" maxlength="80" placeholder="מי אישר אצל הלקוח" value="${esc(x.client_name || '')}">
    <input type="text" id="apr" maxlength="60" placeholder="תפקיד" value="${esc(x.client_role || '')}">
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="apok">אושר</button></div>`, (sh, close) => {
    $('#apok', sh).onclick = async e => {
      const n = $('#apn', sh).value.trim(), r = $('#apr', sh).value.trim();
      if (!n) { $('#apn', sh).focus(); return toast('מי אישר?'); } if (!r) { $('#apr', sh).focus(); return toast('מה התפקיד שלו?'); }
      const b = e.currentTarget; b.disabled = true;
      const { error } = await sb.rpc('scope_change_set', { p_id: x.id, p_status: 'approved', p_client_name: n, p_client_role: r });
      if (error) { b.disabled = false; return toast(errText(error, 'לא נשמר — נסו שוב')); }
      close(); toast('השינוי אושר'); done();
    };
  });
}

function sendDraft(p, x, money, done) {
  const place = p.sites?.name || p.name;
  const text = `שלום,\nלאישורכם שינוי בהיקף העבודה ב${place}:\n${x.kind === 'remove' ? 'הורדה' : 'תוספת'}: ${x.title}${x.building ? ` (${x.building})` : ''}`
    + `${x.days ? `\nזמן עבודה: ${daysTxt(x.kind, x.days)}` : ''}${money && x.amount != null ? `\nסכום: ${ils(x.amount)} לפני מע״מ` : ''}\nנשמח לאישור בתשובה להודעה.\n${state.profile?.full_name || ''} · E-Drone`;
  return draftSend({ title: 'הודעה ללקוח · שינוי היקף', text, onSent: async () => {
    const { error } = await sb.rpc('scope_change_set', { p_id: x.id, p_status: 'sent' }); if (error) throw new Error(errText(error, 'לא נשמר — נסו שוב'));
    toast('סומן: נשלח ללקוח'); done(); } });
}

export async function projectSection(box, p) {
  if (!box) return;
  const draw = async () => {
    let S; try { S = await scopeData(p.id); } catch { box.innerHTML = ''; return; }
    const B = p.site_id ? (await sb.from('buildings').select('id,name').eq('site_id', p.site_id).order('sort')).data || [] : [];
    const L = S.items || [];
    if (!L.length) {   // 475: שינוי חדש = הטופס "משהו השתנה בשטח", שפותח את הטיוטה כאן box.innerHTML = ''; return; }
    const row = x => {
      const [lbl, tone] = ST[x.status] || [x.status, ''];
      const who = x.status === 'approved' || x.status === 'rejected' ? [x.client_name, x.client_role].filter(Boolean).join(', ') : '';
      const editable = ['draft', 'sent'].includes(x.status) && (S.can_decide || x.mine);
      const acts = S.can_decide && ['draft', 'sent'].includes(x.status) ? `<div class="row-btns">${x.status === 'draft' ? `<button class="btn ghost sm" data-snd="${x.id}">${icon('send', 16)} הודעה ללקוח</button>` : ''}
        ${x.can_decide !== false ? `<button class="btn ghost sm" data-no="${x.id}">נדחה</button><button class="btn ghost sm" data-ok="${x.id}">${icon('check', 16)} אושר</button>` : '<small class="muted grow">יש סכום: שותף מאשר</small>'}</div>` : '';
      return `<div class="card stack tight"${editable ? ` data-ed="${x.id}" role="button" tabindex="0"` : ''}><div class="row"><b class="grow">${x.kind === 'remove' ? 'הורדה' : 'תוספת'} · ${esc(x.title)}</b>${S.money && x.amount != null ? `<span class="num">${x.kind === 'remove' ? '−' : '+'}${ils(x.amount)}</span>` : ''}</div>
        <small class="muted">${esc([x.building, daysTxt(x.kind, x.days), dm(isoDay(new Date(x.decided_at || x.sent_at || x.created_at)))].filter(Boolean).join(' · '))}</small>
        <div class="row"><span class="pill ${tone}">${lbl}${who ? ' · ' + esc(who) : ''}</span></div>${x.reason ? `<small>${esc(x.reason)}</small>` : ''}${acts}</div>`;
    };
    const priceLine = S.money && S.base != null && Number(S.delta) ? `<div class="row small"><span class="grow muted">מחיר מעודכן</span><span class="num">${ils(S.base)} → <b>${ils(S.price)}</b></span></div>` : '';
    box.innerHTML = `<section class="stack tight"><div class="sh-row"><h3 class="sh">שינויי היקף</h3>${Number(S.days_delta) ? `<small class="fmeta">${daysTxt(S.days_delta < 0 ? 'remove' : 'add', Math.abs(S.days_delta))}</small>` : ''}</div>
      ${L.map(row).join('')}${priceLine}
      ${S.can_add ? `<button class="btn ghost block" id="scadd">${icon('plus', 18)} שינוי היקף</button>` : ''}</section>`;
    const byId = id => L.find(x => x.id === id);
    const add = $('#scadd', box); if (add) add.onclick = () => editSheet(p, S, B, null, draw);
    $$('[data-ed]', box).forEach(c => c.onclick = e => { if (e.target.closest('button')) return; editSheet(p, S, B, byId(c.dataset.ed), draw); });
    $$('[data-snd]', box).forEach(b => b.onclick = () => sendDraft(p, byId(b.dataset.snd), S.money, draw));
    $$('[data-ok]', box).forEach(b => b.onclick = () => approveSheet(byId(b.dataset.ok), S.money, draw));
    $$('[data-no]', box).forEach(b => b.onclick = async () => {
      const r = await ask('השינוי נדחה — למה?', { optional: true, ok: 'נדחה', placeholder: 'רשות' }); if (r == null) return;
      const { error } = await sb.rpc('scope_change_set', { p_id: b.dataset.no, p_status: 'rejected', p_reason: r || null });
      if (error) return toast(errText(error, 'לא נשמר — נסו שוב')); toast('סומן: נדחה'); draw(); });
  };
  await draw();
}
