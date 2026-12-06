// מכירות ופיתוח עסקי (db/180, אביחי 26/11): הנהלה בלבד. ליד / מכרז / מענק, משפך, ציר זמן, הצעות, ומעבר לתפעול.
// הסריקה מעדכנת רק שדות מהפרסום; אחראי, שלב, פעולה הבאה והערות — של הצוות. שום דבר לא נשלח החוצה מכאן.
import { sb, state, $, $$, esc, icon, toast, ask, confirmBox, sheet, dm, isoDay, backBtn, haptic, timeAgo, replaceHash } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const TYPE = { lead: 'ליד', tender: 'מכרז', grant: 'מענק' };
const STAGES = {
  lead: [['new', 'ליד'], ['spec', 'אפיון'], ['pilot', 'פיילוט'], ['quote', 'הצעה'], ['won', 'נסגר'], ['lost', 'הפסד']],
  tender: [['new', 'לבחינה'], ['quote', 'בהכנה'], ['submitted', 'הוגש'], ['won', 'זכייה'], ['lost', 'הפסד']],
  grant: [['new', 'לבחינה'], ['quote', 'בהכנה'], ['submitted', 'הוגש'], ['won', 'אושר'], ['lost', 'נדחה']],
};
const LOST = ['לא ענו / נעלמו', 'מחיר גבוה', 'לוח זמנים', 'הפרויקט בוטל', 'בחרו מתחרה', 'מגבלה טכנית', 'לא מתאים', 'אחר'];
const SERVICES = ['שטיפת חזיתות', 'ניקוי חלונות', 'ניקוי פנלים סולאריים', 'מידול ומיפוי', 'אחר'];
const QST = { draft: 'בהכנה', sent: 'נשלחה', waiting: 'ממתין לתשובה', approved: 'אושרה', rejected: 'נדחתה', cancelled: 'בוטלה' };
const OPEN = o => !['won', 'lost'].includes(o.stage);
const stLabel = o => (STAGES[o.type] || STAGES.lead).find(s => s[0] === o.stage)?.[1] || o.stage;
const stCls = o => o.stage === 'won' ? 'ok' : o.stage === 'lost' ? 'bad' : o.stage === 'new' ? '' : 'lime';
const today = () => isoDay();
const plus = n => isoDay(new Date(Date.now() + n * 864e5));
const daysTo = d => Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const nis = v => v == null || v === '' ? '' : '₪' + Math.round(Number(v)).toLocaleString('he-IL');
const short = t => String(t || '').split(':')[0].trim();
const local = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? '0' + d.slice(3) : d; };
const intl = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? d : d.replace(/^0/, '972'); };
const first = n => String(n || '').split(' ')[0];
const isAdmin = () => state.profile?.role === 'admin';
const SEL = 'id,type,title,stage,stage_at,client_id,site_id,project_id,owner_id,next_action,next_action_at,deadline,deadline_text,questions_deadline,verified_at,source,seen_at,urgent,lost_reason,recontact_at,est_value,service,src,created_at,clients(name),owner:owner_id(full_name)';

let ADMINS = null;
async function admins() {
  if (!ADMINS) { const { data } = await sb.from('profiles').select('id,full_name').eq('role', 'admin').eq('is_active', true).order('full_name'); ADMINS = (data || []).filter(a => !/^zz/i.test(a.full_name || '') || /^zz/i.test(state.profile?.full_name || '')); }
  return ADMINS;
}
const deny = el => { el.innerHTML = `<header class="phead">${backBtn('#/')}</header><div class="empty-line">המסך הזה להנהלה בלבד</div>`; };

// ---------- רשימה ----------
const TABS = [['today', 'לטיפול היום'], ['funnel', 'משפך'], ['tenders', 'מכרזים'], ['grants', 'מענקים'], ['orgs', 'לקוחות']];

export async function renderSales(el, tab = 'today') {
  if (!isAdmin()) return deny(el);
  if (tab === 'new') { replaceHash('#/sales'); tab = 'today'; setTimeout(() => newLead(), 0); }
  if (!TABS.some(t => t[0] === tab)) tab = 'today';
  el.innerHTML = `<header class="phead">${backBtn('#/menu')}<h1 class="grow">מכירות</h1><button class="btn primary sm" id="snew">${icon('M12 5v14M5 12h14', 16)} ליד חדש</button></header>
    <div class="stack lg"><div class="tabs scroll-x" id="stabs">${TABS.map(([k, l]) => `<button data-t="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div><div id="sbody"><div class="skel tall"></div></div></div>`;
  $('#snew').onclick = () => newLead();
  $$('#stabs [data-t]').forEach(b => b.onclick = () => { replaceHash('#/sales/' + b.dataset.t); renderSales(el, b.dataset.t); });
  const { data, error } = await sb.from('opportunities').select(SEL).order('created_at', { ascending: false }).limit(1000);
  const box = $('#sbody'); if (!box) return;
  if (error) { box.innerHTML = `<div class="empty-line">${esc(errText(error, 'לא נטען'))}</div>`; return; }
  const O = data || [];
  if (tab === 'today') return todayView(box, O);
  if (tab === 'funnel') return funnelView(box, O.filter(o => o.type === 'lead'));
  if (tab === 'tenders') return deadlineView(box, O.filter(o => o.type === 'tender'), 'מכרזים');
  if (tab === 'grants') return deadlineView(box, O.filter(o => o.type === 'grant'), 'מענקים');
  if (tab === 'orgs') return orgsView(box, O);
}

const meta = (o, extra = []) => [TYPE[o.type] !== 'ליד' ? TYPE[o.type] : '', o.clients?.name && short(o.clients.name) !== short(o.title) ? o.clients.name : '', first(o.owner?.full_name), ...extra].filter(Boolean).map(esc).join(' · ');
const row = (o, right = '', extra = []) => `<a class="lrow" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${meta(o, extra)}</small></span>${right || `<span class="pill ${stCls(o)}">${esc(stLabel(o))}</span>`}</a>`;
const when = d => { const n = daysTo(d); return n < 0 ? `באיחור ${-n === 1 ? 'יום' : -n + ' ימים'}` : n === 0 ? 'היום' : n === 1 ? 'מחר' : `בעוד ${n} ימים`; };
const sect = (title, rows, more = '', cap = 8) => rows.length ? `<section class="stack"><div class="sh-row"><h3 class="sh">${title}</h3><span class="count">${rows.length}</span>${more}</div><div class="list">${rows.slice(0, cap).join('')}</div>${rows.length > cap ? `<details class="fold"><summary><span class="small muted">ועוד ${rows.length - cap}</span></summary><div class="list">${rows.slice(cap).join('')}</div></details>` : ''}</section>` : '';

async function todayView(box, O) {
  const t = today(), in14 = plus(14), open = O.filter(OPEN);
  const fresh = open.filter(o => o.source === 'scan' && !o.seen_at);
  const due = open.filter(o => o.next_action_at && o.next_action_at <= t).sort((a, b) => a.next_action_at < b.next_action_at ? -1 : 1);
  const dl = open.filter(o => o.deadline && o.deadline >= t && o.deadline <= in14).sort((a, b) => a.deadline < b.deadline ? -1 : 1);
  const back = O.filter(o => o.stage === 'lost' && o.recontact_at && o.recontact_at <= t);
  const { data: fu } = await sb.from('opp_events').select('id,opp_id,body,due').eq('kind', 'followup').is('done_at', null).lte('due', t).order('due');
  const byId = new Map(O.map(o => [o.id, o]));
  const fus = (fu || []).filter(f => byId.has(f.opp_id));
  const noNext = open.filter(o => !o.next_action_at && o.source !== 'scan');
  const mine = o => o.owner_id === state.user?.id;
  const k = [[due.length + fus.length, 'פעולות להיום'], [dl.length, 'מועדי הגשה ב-14 יום'], [fresh.length, 'חדש מהסריקה']];
  const ripe = o => o.src?.scan_status === 'ripe';
  box.innerHTML = `<div class="stack lg">
    <div class="kpis">${k.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    ${sect('פעולות שהגיע מועדן', [...due.map(o => row(o, `<span class="pill ${daysTo(o.next_action_at) < 0 ? 'bad' : 'warn'}">${when(o.next_action_at)}</span>`, [o.next_action ? o.next_action.slice(0, 60) : ''])),
      ...fus.map(f => row(byId.get(f.opp_id), `<span class="pill ${daysTo(f.due) < 0 ? 'bad' : 'warn'}">${when(f.due)}</span>`, ['פולואפ: ' + (f.body || '').slice(0, 50)]))])}
    ${sect('מועדי הגשה קרובים', dl.map(o => row(o, `<span class="pill ${daysTo(o.deadline) <= 2 ? 'bad' : daysTo(o.deadline) <= 7 ? 'warn' : ''}">${dm(o.deadline)} · ${when(o.deadline)}</span>`)))}
    ${sect('חדש מהסריקה — לבדיקה', fresh.sort((a, b) => (ripe(b) - ripe(a))).map(o => row(o, `<span class="pill ${ripe(o) ? 'lime' : ''}">${ripe(o) ? 'בשל' : 'לבחינה'}</span>`)))}
    ${sect('לחזור אליהם', back.map(o => row(o, `<span class="pill warn">${dm(o.recontact_at)}</span>`, [o.lost_reason || ''])))}
    ${noNext.length ? `<details class="fold"><summary><span class="sh">פתוחים בלי פעולה הבאה</span><span class="count">${noNext.length}</span></summary><div class="list">${noNext.sort((a, b) => mine(b) - mine(a)).map(o => row(o)).join('')}</div></details>` : ''}
    ${!due.length && !fus.length && !dl.length && !fresh.length && !back.length ? `<div class="empty-card ok"><span class="ei">${icon('check', 26)}</span><span><b>אין מה לטפל היום</b></span></div>` : ''}
  </div>`;
}

function funnelView(box, O) {
  const cols = STAGES.lead, wide = innerWidth >= 1100;
  const by = k => O.filter(o => o.stage === k).sort((a, b) => (a.next_action_at || '9') < (b.next_action_at || '9') ? -1 : 1);
  const val = k => by(k).reduce((t, o) => t + Number(o.est_value || 0), 0);
  const card = o => `<a class="lrow" draggable="${wide}" data-o="${o.id}" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${meta(o, [o.next_action_at ? 'פעולה ' + dm(o.next_action_at) : '', o.est_value ? nis(o.est_value) : ''])}</small></span></a>`;
  if (wide) {
    box.innerHTML = `<div class="sfunnel">${cols.map(([k, l]) => { const L = by(k), cut = ['won', 'lost'].includes(k) ? 12 : 200;
      return `<section class="scol" data-st="${k}"><div class="sh-row"><h3 class="sh">${l}</h3><span class="count">${L.length}</span>${val(k) ? `<small class="muted">${nis(val(k))}</small>` : ''}</div><div class="list">${L.slice(0, cut).map(card).join('')}${L.length > cut ? `<small class="muted">ועוד ${L.length - cut}</small>` : ''}</div></section>`; }).join('')}</div>`;
    let drag = null;
    $$('[data-o]', box).forEach(a => a.ondragstart = e => { drag = a.dataset.o; e.dataTransfer.effectAllowed = 'move'; });
    $$('.scol', box).forEach(c => { c.ondragover = e => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
      c.ondrop = async e => { e.preventDefault(); c.classList.remove('over'); const o = O.find(x => x.id === drag); if (!o || o.stage === c.dataset.st) return;
        if (await setStage(o, c.dataset.st)) renderSales($('#app'), 'funnel'); }; });
    return;
  }
  box.innerHTML = `<div class="stack lg">${cols.map(([k, l]) => { const L = by(k); if (!L.length) return '';
    const closed = ['won', 'lost'].includes(k);
    return closed ? `<details class="fold"><summary><span class="sh">${l}</span><span class="count">${L.length}</span></summary><div class="list">${L.map(card).join('')}</div></details>`
      : `<section class="stack"><div class="sh-row"><h3 class="sh">${l}</h3><span class="count">${L.length}</span>${val(k) ? `<small class="muted">${nis(val(k))}</small>` : ''}</div><div class="list">${L.map(card).join('')}</div></section>`; }).join('')}</div>`;
}

function deadlineView(box, O, what) {
  const open = O.filter(OPEN).sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1), done = O.filter(o => !OPEN(o));
  const r = o => row(o, o.deadline ? `<span class="pill ${daysTo(o.deadline) < 0 ? '' : daysTo(o.deadline) <= 2 ? 'bad' : daysTo(o.deadline) <= 7 ? 'warn' : ''}">${daysTo(o.deadline) < 0 ? 'המועד עבר' : dm(o.deadline)}</span>` : `<span class="pill ${stCls(o)}">${esc(stLabel(o))}</span>`,
    [o.deadline ? '' : (o.deadline_text ? o.deadline_text.slice(0, 50) : 'בלי מועד'), (o.src?.missing || []).length ? `חסר: ${o.src.missing.slice(0, 2).join(', ')}` : '']);
  box.innerHTML = `<div class="stack lg">${sect(what + ' פתוחים', open.map(r)) || `<div class="empty-line">אין ${what} פתוחים</div>`}
    ${done.length ? `<details class="fold"><summary><span class="sh">סגורים</span><span class="count">${done.length}</span></summary><div class="list">${done.map(o => row(o)).join('')}</div></details>` : ''}</div>`;
}

function orgsView(box, O) {
  const m = new Map();
  O.forEach(o => { if (!o.client_id) return; const c = m.get(o.client_id) || { id: o.client_id, name: o.clients?.name || '', all: 0, open: 0, won: 0 }; c.all++; if (OPEN(o)) c.open++; if (o.stage === 'won') c.won++; m.set(o.client_id, c); });
  const C = [...m.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'he'));
  box.innerHTML = `<div class="stack lg"><input type="search" class="search" id="soq" placeholder="חיפוש ארגון">
    <div class="list">${C.map(c => `<a class="lrow" href="#/client/${c.id}" data-n="${esc(c.name)}"><span class="grow"><b>${esc(c.name)}</b><small>${[c.open ? `${c.open} פתוחות` : '', c.won ? `${c.won} נסגרו` : '', `${c.all} הזדמנויות`].filter(Boolean).join(' · ')}</small></span><span class="chev">${icon('chev', 18)}</span></a>`).join('')}</div></div>`;
  $('#soq').oninput = e => { const q = e.target.value.trim(); $$('[data-n]', box).forEach(a => a.hidden = q && !a.dataset.n.includes(q)); };
}

// ---------- שינוי שלב ----------
async function setStage(o, st) {
  const patch = { stage: st };
  if (st === 'lost') { const r = await pickOne('סיבת ההפסד', LOST); if (!r) return false; patch.lost_reason = r; }
  if (st === 'won' && o.type === 'lead' && !o.project_id) {
    const go = await confirmBox('נסגר — לפתוח פרויקט בתפעול?', { body: 'הפרויקט נכנס לשיבוץ, ונפתח גם בלוח הפרויקטים במאנדי (בשביל החשבוניות)', ok: 'צור פרויקט' });
    if (!go) return false;
    return createProject(o, 'פרויקט');
  }
  const { error } = await sb.from('opportunities').update(patch).eq('id', o.id);
  if (error) { toast(errText(error, 'לא נשמר')); return false; }
  haptic('success'); toast('עבר ל' + (STAGES[o.type] || STAGES.lead).find(s => s[0] === st)?.[1], 1600, 'success'); return true;
}
async function createProject(o, eng) {
  const { data, error } = await sb.rpc('opp_create_project', { o: o.id, engagement: eng });
  if (error) { toast(errText(error, 'הפרויקט לא נפתח')); return false; }
  toast(eng === 'פיילוט' ? 'נפתח פרויקט פיילוט' : 'נפתח פרויקט בתפעול', 2200, 'success');
  location.hash = '#/p/' + data; return true;
}
function pickOne(title, opts) {
  return new Promise(res => { let done = false;
    const close = sheet(`<h3>${esc(title)}</h3><div class="chips">${opts.map(x => `<button type="button" class="chip" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div><div class="row-btns"><button class="btn ghost" data-close>ביטול</button></div>`,
      sh => { $$('[data-v]', sh).forEach(b => b.onclick = () => { done = true; close(); res(b.dataset.v); }); $$('[data-close]', sh).forEach(b => b.addEventListener('click', () => { if (!done) res(null); })); });
    void close; });
}

// ---------- ליד חדש ----------
export async function newLead(prefill = {}) {
  if (!isAdmin()) return;
  const [{ data: cl }, A] = await Promise.all([sb.from('clients').select('id,name').order('name').limit(1000), admins()]);
  let typ = prefill.type || 'lead', svc = '', own = state.user?.id;
  const close = sheet(`<h3>ליד חדש</h3>
    <div class="chips" id="nlt">${Object.entries(TYPE).map(([k, l]) => `<button type="button" class="chip" data-t="${k}" aria-pressed="${k === typ}">${l}</button>`).join('')}</div>
    <label class="field">ארגון<input id="nlo" list="nlol" autocomplete="off" placeholder="שם החברה / הגוף"><datalist id="nlol">${(cl || []).map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label>
    <label class="field">איש קשר<input id="nlc" autocomplete="off"></label>
    <label class="field">טלפון<input id="nlp" type="tel" dir="ltr" autocomplete="off"></label>
    <div class="field">שירות<div class="chips" id="nls">${SERVICES.map(s => `<button type="button" class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>
    <div class="field">אחראי<div class="chips" id="nla">${A.map(a => `<button type="button" class="chip" data-a="${a.id}" aria-pressed="${a.id === own}">${esc(first(a.full_name))}</button>`).join('')}</div></div>
    <details class="fold"><summary><span class="small muted">עוד פרטים</span></summary><div class="stack">
      <label class="field">כותרת<input id="nlti" placeholder="ברירת מחדל: שם הארגון"></label>
      <label class="field">קישור / מקור<input id="nlu" dir="ltr" autocomplete="off"></label>
      <label class="field">הערה<textarea id="nln" rows="2"></textarea></label></div></details>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="nlok">פתיחה</button></div>`, sh => {
    const press = (sel, attr, set) => $$(sel, sh).forEach(b => b.onclick = () => { $$(sel, sh).forEach(x => x.setAttribute('aria-pressed', x === b && b.getAttribute('aria-pressed') !== 'true')); set(b.getAttribute('aria-pressed') === 'true' ? b.dataset[attr] : ''); });
    press('#nlt [data-t]', 't', v => typ = v || 'lead'); press('#nls [data-s]', 's', v => svc = v); press('#nla [data-a]', 'a', v => own = v || null);
    setTimeout(() => $('#nlo', sh).focus(), 60);
    $('#nlok', sh).onclick = async e => {
      const org = $('#nlo', sh).value.trim(); if (!org) { toast('חסר ארגון'); return; }
      e.target.disabled = true;
      try {
        let c = (cl || []).find(x => x.name.trim() === org);
        if (!c) { const { data, error } = await sb.from('clients').insert({ name: org }).select('id,name').single(); if (error) throw error; c = data; }
        let contact = null; const cn = $('#nlc', sh).value.trim(), cp = $('#nlp', sh).value.trim();
        if (cn || cp) { const { data, error } = await sb.from('contacts').insert({ client_id: c.id, name: cn || 'איש קשר', phone: cp || null }).select('id').single(); if (error) throw error; contact = data.id; }
        const title = $('#nlti', sh).value.trim() || org;
        const { data: o, error } = await sb.from('opportunities').insert({ type: typ, title, client_id: c.id, contact_id: contact, service: svc || null, owner_id: own, source: 'manual',
          url: $('#nlu', sh).value.trim() || null, next_action: typ === 'lead' ? 'יצירת קשר' : 'בדיקת תנאי סף ומועדים', next_action_at: plus(1) }).select('id').single();
        if (error) throw error;
        const note = $('#nln', sh).value.trim();
        await sb.from('opp_events').insert({ opp_id: o.id, kind: 'note', body: note || 'נפתח ידנית' });
        close(); toast('נפתח', 1400, 'success'); location.hash = '#/opp/' + o.id;
      } catch (err) { e.target.disabled = false; toast(errText(err, 'לא נשמר')); }
    };
  });
}

// ---------- כרטיס הזדמנות ----------
const SRC_LBL = { threshold_requirements: 'תנאי סף', missing: 'חסר לבדוק', funding: 'מימון', eligibility_fit: 'התאמה לתנאים', proposal_idea: 'רעיון להגשה',
  partner_needed: 'שותף נדרש', asset: 'הנכס', location: 'מיקום', relevant_date: 'תאריך רלוונטי', scope: 'היקף', published_at: 'פורסם', domain: 'תחום', existing_account: 'חשבון קיים' };
const EV_IC = { note: 'chat', call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', followup: 'clock', stage: 'activity', source: 'sync', import: 'sync', quote: 'receipt', system: 'settings' };
const F_HE = { url: 'קישור', evidence: 'ראיה', deadline: 'מועד הגשה', deadline_text: 'מועד', questions_deadline: 'מועד שאלות', why_us: 'למה מתאים', disqualifiers: 'מה עלול לפסול', src: 'פרטי המקור' };
const val = v => Array.isArray(v) ? v.join(' · ') : typeof v === 'object' && v ? Object.values(v).filter(Boolean).join(' · ') : String(v ?? '');

export async function renderOpp(el, id) {
  if (!isAdmin()) return deny(el);
  el.innerHTML = `<header class="phead">${backBtn('#/sales')}<h1>הזדמנות</h1></header><div class="skel tall"></div>`;
  const [{ data: o }, { data: ev }, { data: q }, A] = await Promise.all([
    sb.from('opportunities').select('*,clients(id,name),contact:contact_id(id,name,role,phone,email),owner:owner_id(full_name),sites(slug,name),projects(id,name,status_label)').eq('id', id).maybeSingle(),
    sb.from('opp_events').select('*,who:by(full_name)').eq('opp_id', id).order('at', { ascending: false }).limit(200),
    sb.from('opp_quotes').select('*').eq('opp_id', id).order('created_at', { ascending: false }),
    admins()]);
  if (!o) { el.innerHTML = `<header class="phead">${backBtn('#/sales')}<h1>הזדמנות</h1></header><div class="empty-line">לא נמצא</div>`; return; }
  if (!o.seen_at) sb.from('opportunities').update({ seen_at: new Date().toISOString() }).eq('id', id).then(() => {});
  const back = o.type === 'tender' ? '#/sales/tenders' : o.type === 'grant' ? '#/sales/grants' : '#/sales';
  const ct = o.contact || (o.src?.contact && (o.src.contact.phone || o.src.contact.email || o.src.contact.name) ? { ...o.src.contact, fromSrc: true } : null);
  const S = o.src || {}, srcRows = Object.entries(SRC_LBL).filter(([k]) => S[k] != null && val(S[k]).trim());
  const evLine = e => { let b = e.body || '';
    if (e.kind === 'stage') { const L = STAGES[o.type] || STAGES.lead, nm = k => L.find(s => s[0] === k)?.[1] || k; b = `${nm(e.data?.from)} ← ${nm(e.data?.to)}` + (e.data?.reason ? ` · ${e.data.reason}` : ''); }
    if (e.kind === 'source' && e.data) b = 'עודכן מהמקור: ' + Object.keys(e.data).map(k => F_HE[k] || k).join(', ');
    if (e.kind === 'followup') b = `פולואפ ${e.due ? dm(e.due) : ''}${e.done_at ? ' · בוצע' : ''} · ${b}`;
    if (e.kind === 'system' && e.data?.owner_to) { const a = A.find(x => x.id === e.data.owner_to); b = 'אחראי: ' + (a ? first(a.full_name) : ''); }
    return `<div class="lrow sev${e.kind === 'source' ? ' muted' : ''}"><span class="mic">${icon(EV_IC[e.kind] || 'chat', 16)}</span><span class="grow"><span class="small pre">${esc(b)}</span><small>${[first(e.who?.full_name), timeAgo(e.at)].filter(Boolean).join(' · ')}</small></span>${e.kind === 'followup' && !e.done_at ? `<button class="chip sm" data-fud="${e.id}">בוצע</button>` : ''}</div>`; };
  const stages = STAGES[o.type] || STAGES.lead;
  const lead = o.type === 'lead';
  el.innerHTML = `<header class="phead">${backBtn(back)}<h1 class="grow">${esc(short(o.title))}</h1><span class="pill ${stCls(o)}">${esc(stLabel(o))}</span></header>
  <div class="stack lg">
    <div class="card stack tight"><small class="muted">${esc([TYPE[o.type], o.service, o.source === 'scan' ? 'מהסריקה' : o.source === 'monday' ? 'ממאנדי' : ''].filter(Boolean).join(' · '))}</small>
      ${o.title !== short(o.title) ? `<span class="small">${esc(o.title)}</span>` : ''}
      <div class="row"><span class="grow">${o.clients ? `<a href="#/client/${o.clients.id}"><b>${esc(o.clients.name)}</b></a>` : '<span class="muted">בלי ארגון</span>'}</span><button class="chip sm" id="oorg">${o.clients ? 'החלפה' : 'שיוך ארגון'}</button></div></div>

    <div class="chips scroll" id="ostg">${stages.map(([k, l]) => `<button type="button" class="chip" data-st="${k}" aria-pressed="${o.stage === k}">${l}</button>`).join('')}</div>
    ${o.stage === 'lost' ? `<div class="note">${esc(o.lost_reason || '')}${o.recontact_at ? ` · לחזור ב-${dm(o.recontact_at)}` : ''}</div>` : ''}

    <div class="card stack">
      <div class="row"><b class="grow">פעולה הבאה</b>${o.next_action_at ? `<span class="pill ${daysTo(o.next_action_at) < 0 ? 'bad' : daysTo(o.next_action_at) === 0 ? 'warn' : ''}">${dm(o.next_action_at)}</span>` : ''}<button class="chip sm" id="onext">עריכה</button></div>
      ${o.next_action ? `<span class="pre">${esc(o.next_action)}</span>` : '<span class="muted small">לא נקבעה</span>'}
      <div class="row"><span class="small muted grow">אחראי</span><div class="chips" id="oown">${A.map(a => `<button type="button" class="chip sm" data-a="${a.id}" aria-pressed="${a.id === o.owner_id}">${esc(first(a.full_name))}</button>`).join('')}</div></div>
    </div>

    ${lead && o.stage !== 'lost' ? `<div class="card stack tight" id="oops"><b>תפעול</b>
      ${o.sites ? `<a class="lrow" href="#/site/${esc(o.sites.slug)}"><span class="grow"><b>אפיון</b><small>${esc(o.sites.name)}</small></span><span class="chev">${icon('chev', 18)}</span></a>` : `<button class="btn ghost" id="ospec">לאפיון</button>`}
      ${o.projects ? `<a class="lrow" href="#/p/${o.projects.id}"><span class="grow"><b>${esc(o.projects.name)}</b><small>${esc(o.projects.status_label || '')}</small></span><span class="chev">${icon('chev', 18)}</span></a>` : ''}
      ${!o.project_id && o.stage === 'pilot' ? `<button class="btn ghost" id="opilot">פיילוט מאושר: פתח פרויקט פיילוט</button>` : ''}
      ${o.project_id && o.stage === 'pilot' ? `<button class="btn ghost" id="opdone">פיילוט בוצע: להצעה</button>` : ''}
      ${!o.project_id && o.stage !== 'lost' ? `<button class="btn primary" id="owon">נסגר: צור פרויקט בתפעול</button>` : ''}</div>` : ''}

    ${ct ? `<div class="card stack tight"><small class="muted">${esc(ct.fromSrc ? 'איש קשר מהפרסום' : 'איש קשר')}</small>${ct.name ? `<b>${esc(ct.name)}</b>` : ''}${ct.role ? `<span class="small pre">${esc(ct.role)}</span>` : ''}
      ${ct.phone || ct.email ? `<small dir="ltr" class="muted">${esc([ct.phone ? local(ct.phone) : '', ct.email || ''].filter(Boolean).join(' · '))}</small>` : ''}
      <div class="chips">${ct.phone ? `<a class="chip sm" href="tel:${local(ct.phone)}">חיוג</a><a class="chip sm" href="https://wa.me/${intl(ct.phone)}" target="_blank" rel="noopener">וואטסאפ</a>` : ''}${ct.email ? `<a class="chip sm" href="mailto:${esc(ct.email)}">מייל</a>` : ''}${ct.fromSrc && o.client_id ? `<button class="chip sm" id="ocsave">לאנשי הקשר</button>` : ''}</div></div>` : ''}

    <div class="card stack" id="oquotes"><div class="row"><b class="grow">הצעות מחיר</b>${o.est_value ? `<small class="muted">ערך משוער ${nis(o.est_value)}</small>` : ''}<button class="chip sm" id="oest">ערך משוער</button><button class="chip sm" id="oq">+ הצעה</button></div>
      ${(q || []).length ? `<div class="list">${q.map(x => `<button class="lrow" data-q="${x.id}"><span class="grow"><b>${nis(x.amount_net) || 'בלי סכום'}</b><small>${[x.sent_at ? 'נשלחה ' + dm(x.sent_at) : '', x.valid_until ? 'בתוקף עד ' + dm(x.valid_until) : '', x.doc_no, x.note].filter(Boolean).map(esc).join(' · ')}</small></span><span class="pill ${x.status === 'approved' ? 'ok' : x.status === 'rejected' ? 'bad' : ''}">${QST[x.status]}</span></button>`).join('')}</div>` : '<span class="muted small">אין הצעות</span>'}
      <small class="muted">ההצעה עצמה יוצאת מחשבונית ירוקה. שליחה ללקוח — רק באישור אביחי.</small></div>

    ${o.url || o.evidence || o.deadline || o.deadline_text || o.why_us || o.disqualifiers || srcRows.length ? `<details class="fold"${o.source === 'scan' || o.type !== 'lead' ? ' open' : ''}><summary><span class="sh">מקור וראיה</span>${o.verified_at ? `<small class="muted">אומת ${dm(o.verified_at)}</small>` : ''}</summary><div class="card stack tight">
      ${o.url ? `<a class="small" href="${esc(o.url)}" target="_blank" rel="noopener" dir="ltr">${esc(o.url.replace(/^https?:\/\//, '').slice(0, 60))}</a>` : ''}
      ${o.deadline || o.deadline_text ? `<div class="small"><b>מועד הגשה:</b> ${o.deadline ? dm(o.deadline) + ' · ' + when(o.deadline) : ''} ${o.deadline_text ? esc(o.deadline_text) : ''}</div>` : ''}
      ${o.questions_deadline ? `<div class="small"><b>מועד שאלות:</b> ${dm(o.questions_deadline)}</div>` : ''}
      ${o.evidence ? `<div class="small pre"><b>ראיה:</b> ${esc(o.evidence)}</div>` : ''}
      ${o.why_us ? `<div class="small pre"><b>למה מתאים:</b> ${esc(o.why_us)}</div>` : ''}
      ${o.disqualifiers ? `<div class="small pre"><b>מה עלול לפסול:</b> ${esc(o.disqualifiers)}</div>` : ''}
      ${srcRows.map(([k, l]) => `<div class="small pre"><b>${l}:</b> ${esc(val(S[k]))}</div>`).join('')}
      ${(S.sources_extra || []).length ? `<div class="small">${S.sources_extra.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener" dir="ltr">${esc(String(u).replace(/^https?:\/\//, '').slice(0, 40))}</a>`).join(' · ')}</div>` : ''}
    </div></details>` : ''}
    ${S.outreach_draft ? `<details class="fold"><summary><span class="sh">טיוטת פנייה</span></summary><div class="card stack tight"><span class="small pre">${esc(S.outreach_draft)}</span><button class="chip sm" id="ocopy">העתקה</button><small class="muted">לא נשלח מהאפליקציה. שליחה — רק באישור אביחי.</small></div></details>` : ''}

    <section class="stack"><div class="sh-row"><h3 class="sh">ציר זמן</h3><span class="count">${(ev || []).length}</span></div>
      <div class="row-btns"><button class="btn ghost sm" data-add="note">+ הערה</button><button class="btn ghost sm" data-add="call">+ שיחה</button><button class="btn ghost sm" data-add="followup">+ פולואפ</button></div>
      <div class="list">${(ev || []).map(evLine).join('')}</div></section>
  </div>`;
  const re = () => renderOpp(el, id);
  const upd = async (patch, msg = 'נשמר') => { const { error } = await sb.from('opportunities').update(patch).eq('id', id); if (error) { toast(errText(error, 'לא נשמר')); return false; } toast(msg, 1200, 'success'); re(); return true; };
  $$('#ostg [data-st]').forEach(b => b.onclick = async () => { if (b.dataset.st === o.stage) return; if (await setStage(o, b.dataset.st)) re(); });
  $$('#oown [data-a]').forEach(b => b.onclick = () => b.dataset.a !== o.owner_id && upd({ owner_id: b.dataset.a }, 'האחראי עודכן'));
  $('#onext').onclick = () => editNext(o, upd);
  $('#oorg').onclick = () => pickOrg(o, upd);
  // ליד ממאנדי שכבר יש לו אתר — opp_to_spec לא יוצר טופס, ו-monday-sync כבר לא יוצר טופס ריק לכל ליד (db/183): ensure_spec משלים
  $('#ospec') && ($('#ospec').onclick = async () => { const { data: s, error } = await sb.rpc('opp_to_spec', { o: id }); if (error) return toast(errText(error, 'לא נפתח'));
    if (s) await sb.rpc('ensure_spec', { site: s }).then(() => {}, () => {}); toast('נפתח אפיון', 1400, 'success'); re(); });
  $('#owon') && ($('#owon').onclick = async () => { if (await confirmBox('נסגר — לפתוח פרויקט בתפעול?', { body: 'הפרויקט נכנס לשיבוץ, ונפתח גם בלוח הפרויקטים במאנדי (בשביל החשבוניות)', ok: 'צור פרויקט' })) createProject(o, 'פרויקט'); });
  $('#opilot') && ($('#opilot').onclick = async () => { if (await confirmBox('פיילוט מאושר — לפתוח פרויקט פיילוט?', { body: 'סוג התקשרות: פיילוט', ok: 'פתח פיילוט' })) createProject(o, 'פיילוט'); });
  $('#opdone') && ($('#opdone').onclick = async () => { const { error } = await sb.rpc('opp_pilot_done', { o: id }); if (error) return toast(errText(error, 'לא נשמר')); re(); });
  $('#ocsave') && ($('#ocsave').onclick = async () => { const c = o.src.contact; const { data, error } = await sb.from('contacts').insert({ client_id: o.client_id, name: c.name || c.role?.slice(0, 40) || 'איש קשר', role: c.name ? c.role : null, phone: c.phone || null, email: c.email || null, source_url: c.source_url || o.url || null }).select('id').single();
    if (error) return toast(errText(error, 'לא נשמר')); upd({ contact_id: data.id }, 'נשמר באנשי הקשר'); });
  $('#ocopy') && ($('#ocopy').onclick = () => navigator.clipboard?.writeText(S.outreach_draft).then(() => toast('הועתק', 1200, 'success')));
  $('#oest').onclick = async () => { const v = await ask('ערך משוער (₪, לפני מע״מ)', { value: o.est_value ?? '', optional: true }); if (v === null) return; const n = Number(String(v).replace(/[^\d.]/g, '')); upd({ est_value: v.trim() ? n : null }); };
  $('#oq').onclick = () => quoteSheet(o, null, re);
  $$('[data-q]').forEach(b => b.onclick = () => quoteSheet(o, q.find(x => x.id === b.dataset.q), re));
  $$('[data-add]').forEach(b => b.onclick = () => addEvent(o, b.dataset.add, re));
  $$('[data-fud]').forEach(b => b.onclick = async () => { const { error } = await sb.from('opp_events').update({ done_at: new Date().toISOString() }).eq('id', b.dataset.fud); if (error) return toast(errText(error, 'לא נשמר')); re(); });
}

function editNext(o, upd) {
  sheet(`<h3>פעולה הבאה</h3><textarea id="nxa" rows="3">${esc(o.next_action || '')}</textarea>
    <div class="chips">${[['היום', 0], ['מחר', 1], ['בעוד 3 ימים', 3], ['בעוד שבוע', 7]].map(([l, n]) => `<button type="button" class="chip" data-n="${n}">${l}</button>`).join('')}</div>
    <label class="field">תאריך<input type="date" id="nxd" value="${o.next_action_at || ''}"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="nxo">שמירה</button></div>`, (sh, close) => {
    $$('[data-n]', sh).forEach(b => b.onclick = () => { $('#nxd', sh).value = plus(+b.dataset.n); });
    $('#nxo', sh).onclick = async () => { close(); upd({ next_action: $('#nxa', sh).value.trim() || null, next_action_at: $('#nxd', sh).value || null }); };
  });
}

async function pickOrg(o, upd) {
  const { data: cl } = await sb.from('clients').select('id,name').order('name').limit(1000);
  sheet(`<h3>ארגון</h3><label class="field">שם<input id="pgo" list="pgol" autocomplete="off" value="${esc(o.clients?.name || '')}"><datalist id="pgol">${(cl || []).map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label>
    <small class="muted">שם שלא קיים — נפתח ארגון חדש</small><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pgok">שמירה</button></div>`, (sh, close) => {
    $('#pgok', sh).onclick = async () => { const n = $('#pgo', sh).value.trim(); if (!n) return;
      let c = (cl || []).find(x => x.name.trim() === n);
      if (!c) { const { data, error } = await sb.from('clients').insert({ name: n }).select('id').single(); if (error) return toast(errText(error, 'לא נשמר')); c = data; }
      close(); upd({ client_id: c.id }, 'הארגון עודכן'); };
  });
}

function addEvent(o, kind, re) {
  const T = { note: 'הערה', call: 'שיחה', followup: 'פולואפ' }[kind];
  sheet(`<h3>${T}</h3><textarea id="aeb" rows="3" placeholder="${kind === 'call' ? 'עם מי ומה סוכם' : kind === 'followup' ? 'מה לבדוק' : ''}"></textarea>
    ${kind === 'followup' ? `<div class="chips">${[['מחר', 1], ['בעוד 3 ימים', 3], ['בעוד שבוע', 7], ['בעוד שבועיים', 14]].map(([l, n]) => `<button type="button" class="chip" data-n="${n}">${l}</button>`).join('')}</div><label class="field">מתי<input type="date" id="aed" value="${plus(3)}"></label>` : ''}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="aeo">שמירה</button></div>`, (sh, close) => {
    setTimeout(() => $('#aeb', sh).focus(), 60);
    $$('[data-n]', sh).forEach(b => b.onclick = () => { $('#aed', sh).value = plus(+b.dataset.n); });
    $('#aeo', sh).onclick = async () => { const body = $('#aeb', sh).value.trim(); if (!body) return toast('חסר תוכן');
      const due = kind === 'followup' ? ($('#aed', sh).value || plus(3)) : null;
      const { error } = await sb.from('opp_events').insert({ opp_id: o.id, kind, body, due });
      if (error) return toast(errText(error, 'לא נשמר'));
      close(); re(); };
  });
}

function quoteSheet(o, x, re) {
  x = x || { status: 'sent', sent_at: today() };
  sheet(`<h3>${x.id ? 'הצעת מחיר' : 'הצעה חדשה'}</h3>
    <label class="field">סכום לפני מע״מ<input id="qa" inputmode="decimal" value="${x.amount_net ?? ''}"></label>
    <div class="row"><label class="field grow">נשלחה<input type="date" id="qs" value="${x.sent_at || ''}"></label><label class="field grow">בתוקף עד<input type="date" id="qv" value="${x.valid_until || ''}"></label></div>
    <div class="chips" id="qst">${Object.entries(QST).map(([k, l]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="${x.status === k}">${l}</button>`).join('')}</div>
    <label class="field">מס׳ מסמך<input id="qn" value="${esc(x.doc_no || '')}" dir="ltr"></label>
    <label class="field">קישור (חשבונית ירוקה)<input id="qu" value="${esc(x.url || '')}" dir="ltr"></label>
    <label class="field">הערה<input id="qno" value="${esc(x.note || '')}"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="qok">שמירה</button></div>`, (sh, close) => {
    let st = x.status;
    $$('#qst [data-s]', sh).forEach(b => b.onclick = () => { st = b.dataset.s; $$('#qst [data-s]', sh).forEach(y => y.setAttribute('aria-pressed', y === b)); });
    $('#qok', sh).onclick = async () => {
      const a = $('#qa', sh).value.replace(/[^\d.]/g, '');
      const row = { opp_id: o.id, amount_net: a ? Number(a) : null, sent_at: $('#qs', sh).value || null, valid_until: $('#qv', sh).value || null, status: st, doc_no: $('#qn', sh).value.trim() || null, url: $('#qu', sh).value.trim() || null, note: $('#qno', sh).value.trim() || null, updated_at: new Date().toISOString() };
      const { error } = x.id ? await sb.from('opp_quotes').update(row).eq('id', x.id) : await sb.from('opp_quotes').insert(row);
      if (error) return toast(errText(error, 'לא נשמר'));
      await sb.from('opp_events').insert({ opp_id: o.id, kind: 'quote', body: `${x.id ? 'הצעה עודכנה' : 'הצעה נרשמה'}: ${a ? nis(a) : ''} · ${QST[st]}` });
      if (!x.id && o.type === 'lead' && ['new', 'spec'].includes(o.stage)) await sb.from('opportunities').update({ stage: 'quote' }).eq('id', o.id);
      close(); re(); };
  });
}

// בתיק הלקוח (הנהלה): ההזדמנויות של הארגון
export async function clientOpps(box, clientId) {
  if (!isAdmin() || !box) return;
  const { data } = await sb.from('opportunities').select(SEL).eq('client_id', clientId).order('created_at', { ascending: false });
  if (!(data || []).length) { box.innerHTML = ''; return; }
  box.innerHTML = `<section class="stack"><div class="sh-row"><h3 class="sh">מכירות</h3><span class="count">${data.length}</span><a class="more" href="#/sales/orgs">למכירות</a></div><div class="list">${data.map(o => row(o)).join('')}</div></section>`;
}
