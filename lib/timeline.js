// ציר זמן אחד ללקוח (db/413 client_events_read + 407 client_info / lead_info): שיחות, פגישות, הערות, הצעות, אפיונים, עבודות, זכייה / הפסד,
// על פני כל הלידים והאתרים של הלקוח. רעש מערכת (אחראי, קרדיט, ייבוא, משימות, מעברי שלב פנימיים) מקופל.
// הרשאות בשרת: נציג רואה רק את הלידים שלו ובלי משפטי כסף; סכום הצעה מוצג כאן רק לשותף. שרת בלי 413: האירועים של הליד בלבד.
import { sb, $, $$, esc, icon, isPartner, isRep, dm, sheet, signedUrls } from './core.js';
import { oppEvents } from './oppev.js';

const NOFN = e => !!e && /PGRST202|42883|Could not find the function/.test(`${e.code} ${e.message}`);
const OBJ_HE = { price: 'מחיר', incumbent: 'ספק קיים', timing: 'תזמון', approval: 'צריך אישור', technical: 'חשש טכני', no_need: 'אין צורך' };
const OUT_HE = { survey: 'רוצים סיור', quote: 'שולח הצעה', thinking: 'שוקלים', later: 'חוזרים בתאריך', not_interested: 'לא מעוניין', no_answer: 'לא ענה' };
const QST = { sent: 'נשלחה', waiting: 'ממתינה', approved: 'אושרה', rejected: 'נדחתה', open: 'פתוחה', closed: 'סגורה', cancelled: 'מבוטלת' };
const day = s => String(s || '').slice(0, 10);
const short = t => String(t || '').split(' — ')[0];
const amt = v => v == null ? '' : `<bdi dir="ltr">₪${Math.round(Number(v)).toLocaleString('he-IL')}</bdi>`;
const NAMES = /^(שיחה|פגישה|וואטסאפ|חיוג)?\s*[·:]?\s*(דיברנו|לא ענה|השארתי הודעה|לא רלוונטי|רוצים סיור|שולח הצעה|שוקלים|חוזרים בתאריך|לא מעוניין)?\s*$/;
export const realSum = b => { const t = String(b || '').trim(); return t.replace(/[^0-9A-Za-zא-ת]/g, '').length >= 2 && !NAMES.test(t); };

export async function loadTimeline({ client = null, opp = null }) {
  let ev = [], partial = false;
  if (client) {
    const r = await sb.rpc('client_events_read', { p_client: client, p_limit: 400 });
    if (r.error && !NOFN(r.error)) throw r.error;
    if (r.error) partial = true; else ev = r.data || [];
  }
  if ((!client || partial) && opp) { const r = await oppEvents({ opp, limit: 200 }); if (r.error) throw r.error; ev = r.data.map(e => ({ ...e, opp_id: opp })); }
  const info = client ? await sb.rpc('client_info', { p_client: client }).then(r => r.data, () => null) : opp ? await sb.rpc('lead_info', { p_opp: opp }).then(r => r.data, () => null) : null;
  return { ev, info: info || {}, partial };
}

// בלי התווית פעמיים: "שיחה · שיחת המשך" תחת "שיחה" → "שיחת המשך". אותו כלל כמו בציר של כרטיס הליד (d0108e8): מפריד או רווח
export const dropLabel = (lb, b) => { b = String(b ?? ''); if (!lb || !b.startsWith(lb)) return b; const m = b.slice(lb.length).match(/^(?:\s*[:·\-–]\s*|\s+|$)/); return m ? b.slice(lb.length + m[0].length) : b; };
// מקופל רק מה שהמערכת רשמה. כל סוג אחר (גם חדש שעוד לא מוכר כאן) גלוי
const NOISE = { assign: 'אחראי', credit: 'קרדיט', import: 'ייבוא', source: 'מקור', system: 'מערכת', followup: 'משימה', stage: 'שלב', intake: 'קליטה' };
// שורות הציר. main = מה שמספר את הסיפור; noise = מקופל
export function build({ ev, info }, { names = {} } = {}) {
  const out = [], seenQ = new Set(), seenD = new Set(), IQ = info.quotes || [], money = !!info.money;
  for (const e of ev) {
    const d = e.data || {}, base = { at: e.at, opp: e.opp_id, opp_title: e.opp_title, who: e.who?.full_name || '', id: e.id, by: e.by };
    if (e.kind === 'call' || e.kind === 'meeting') {
      const na = d.outcome === 'no_answer';
      const t = e.kind === 'meeting' ? 'פגישה' : na ? (String(e.body || '').includes('הודעה') ? 'השאירו הודעה' : 'לא ענה') : 'שיחה', body = dropLabel(t, e.body);
      out.push({ ...base, k: e.kind, t,
        text: na ? '' : realSum(body) ? body : '', missing: !na && (d.no_summary || !realSum(body)), obj: OBJ_HE[d.objection] || '', out: na ? '' : OUT_HE[d.outcome] || '',
        cid: d.contact_id || null, ch: d.ch || '', next: d.next_at || d.next?.due || '', next_t: d.next_text || d.next?.action || '', main: true, general: !e.opp_id });
    } else if (e.kind === 'note') {
      const nores = /בלי תוצאה$/.test(String(e.body || '').trim());
      out.push({ ...base, k: 'note', t: nores ? (d.ch === 'wa' ? 'וואטסאפ בלי תוצאה' : 'חיוג בלי תוצאה') : d.src === 'monday' ? 'הערה ממאנדי' : 'הערה', text: nores ? '' : dropLabel('הערה', e.body), main: !nores, quiet: nores });
    } else if (e.kind === 'memo') out.push({ ...base, k: 'note', t: d.bg ? 'רקע' : 'הערה', text: e.body, main: true });   // 483: בלי קשר עם הלקוח
    else if (e.kind === 'outreach') out.push({ ...base, k: 'note', t: 'פנייה', text: e.body, main: true });
    else if (e.kind === 'stage' && ['won', 'handed', 'lost', 'hold'].includes(d.to)) out.push({ ...base, k: 'stage', t: { won: 'זכייה', handed: 'עבר לתפעול', lost: 'הפסד', hold: 'נדחה' }[d.to], text: d.reason || '', main: true });
    else if (e.kind === 'quote') {   // הקובץ: PDF במורנינג (קישור מהשרת לפי הרשאה) או החוברת המעוצבת באחסון
      const qid = d.quote || d.quote_id || (typeof d.designed_quote === 'string' ? d.designed_quote : null), doc = d.morning_doc || null;
      const iq = IQ.find(q => (doc && q.doc === doc) || (qid && q.quote === qid));
      if (qid) seenQ.add(qid); if (doc) seenD.add(doc);
      out.push({ ...base, k: 'quote', t: 'הצעה', text: dropLabel('הצעה', e.body), amt: iq?.amt ?? null, url: iq?.url || '', qid, path: d.designed_quote_path || '', money, main: true }); }
    else { const t = NOISE[e.kind] || 'עדכון'; out.push({ ...base, k: e.kind, t, text: dropLabel(t, e.body), main: !NOISE[e.kind] }); }
  }
  for (const q of IQ) if (!(q.doc && seenD.has(q.doc)) && !(q.quote && seenQ.has(q.quote)))
    out.push({ k: 'quote', at: q.date, t: 'הצעה' + (q.no ? ' ' + q.no : ''), text: [QST[q.st] || '', q.desc].filter(Boolean).join(' · '), amt: q.amt ?? null, url: q.url || '', qid: q.quote || null, money,   /* השרת מחליט (407): שותף, או נציג אחראי על הליד (אביחי 15/12). נציג בקרדיט: בלי */ opp: q.opp, opp_title: q.opp_title, main: true });
  const sv = new Map();   // אפיונים: אחד לכל אתר ויום
  for (const s of info.surveys || []) if (s.st === 'done' && s.at) { const k = (s.site || '') + s.at; if (!sv.has(k)) sv.set(k, { k: 'survey', at: s.at, t: 'אפיון', text: [s.site, s.b_name].filter(Boolean).join(' · '), spec: s, main: true }); }
  out.push(...sv.values());
  for (const p of info.projects || []) if (p.from) out.push({ k: 'job', at: p.from, t: p.from > day(new Date().toISOString()) ? 'עבודה מתוכננת' : 'עבודה', text: [p.name, p.days ? p.days + ' ימי שטח' : ''].filter(Boolean).join(' · '), job: p, main: true });
  for (const x of out) if (x.cid && names[x.cid]) x.with = names[x.cid];
  return out.filter(x => x.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// מצב הקשר בכמה שניות: מגע אחרון, מה סוכם, התנגדות, הצעד הבא
export function stateBlock(T, nextLn = '') {
  const calls = T.filter(x => x.k === 'call' || x.k === 'meeting'), lastC = calls.find(x => x.t !== 'לא ענה' && x.t !== 'השאירו הודעה') || calls[0], lastS = calls.find(x => x.text);
  const ob = calls.find(x => x.obj), q = T.find(x => x.k === 'quote');
  const F = [lastC && ['מגע אחרון', `${dm(day(lastC.at))} · ${esc(lastC.t)}${lastC.who ? ' · ' + esc(lastC.who.split(' ')[0]) : ''}`], ob && ['התנגדות', esc(ob.obj)], q && ['הצעה אחרונה', `${dm(day(q.at))}${q.amt != null ? ' · ' + amt(q.amt) : ''}`], nextLn && ['הצעד הבא', nextLn]].filter(Boolean);
  if (!lastC && !F.length) return '';
  return `<div class="tl-state">${lastS ? `<p class="tl-last">${esc(lastS.text)}</p>` : ''}<div class="tl-facts">${F.map(([l, v]) => `<span><small>${l}</small><b>${v}</b></span>`).join('')}</div></div>`;
}

const IC = { call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', meeting: 'users', note: 'chat', quote: 'file', survey: 'pin', job: 'folder', stage: 'check' };
const row = (x, i, self) => {
  const other = x.opp && self && x.opp !== self, gen = x.general;
  const sub = [x.with ? 'עם ' + x.with : '', x.out, x.obj ? 'התנגדות: ' + x.obj : '', x.next ? 'המשך ' + dm(day(x.next)) : '', other ? short(x.opp_title) : gen ? 'כללי' : '', !self && x.opp_title && !other ? short(x.opp_title) : '', x.who ? x.who.split(' ')[0] : ''].filter(Boolean);
  return `<button type="button" class="tl-r k-${x.k}${x.quiet ? ' quiet' : ''}" data-tl="${i}"><span class="tl-d"><bdi dir="ltr">${esc(dm(day(x.at)))}</bdi></span><span class="tl-ic">${icon(IC[x.k] || 'clock', 15)}</span>
    <span class="grow"><b>${esc(x.t)}${x.amt != null ? ' · ' + amt(x.amt) : ''}</b>${x.text ? `<span class="tl-t">${esc(x.text)}</span>` : ''}${x.missing ? '<span class="tl-miss">בלי סיכום</span>' : ''}${sub.length ? `<small>${esc(sub.join(' · '))}</small>` : ''}</span></button>`;
};

// box: מקום הציר. self = הליד שבכרטיס (שורות של לידים אחרים מסומנות). canDone(x) = אפשר להשלים סיכום. onDone = רענון
export function render(box, T, { self = null, head = '', canDone = null, onDone = null, complete = null, empty = 'עוד אין היסטוריה עם הלקוח' } = {}) {
  if (!box) return;
  const M = T.filter(x => x.main || x.quiet), N = T.filter(x => !x.main && !x.quiet), SHOW = 6;
  if (!M.length && !N.length) { box.innerHTML = `${head}<div class="empty-line">${empty}</div>`; return; }
  const idx = x => T.indexOf(x);
  box.innerHTML = `${head}<div class="tlx">${M.slice(0, SHOW).map(x => row(x, idx(x), self)).join('')}
    ${M.length > SHOW ? `<details class="sx-tlm"><summary>עוד ${M.length - SHOW}</summary>${M.slice(SHOW).map(x => row(x, idx(x), self)).join('')}</details>` : ''}
    ${N.length ? `<details class="sx-tlm tl-noise"><summary>פעולות מערכת · ${N.length}</summary>${N.map(x => row(x, idx(x), self)).join('')}</details>` : ''}</div>`;
  $$('[data-tl]', box).forEach(b => b.onclick = () => open(T[+b.dataset.tl], { self, canDone, onDone, complete }));
}

// לחיצה: המקור. שיחה / הערה של הליד הזה = הפרטים (והשלמה). של ליד אחר = הכרטיס שלו. אפיון = לקריאה. עבודה = הפרויקט (נציג: עבודות בתיק)
function open(x, { self, canDone, onDone, complete }) {
  if (x.k === 'survey' && x.spec) return import('../modules/leadinfo.js').then(m => m.openSurvey?.(x.spec));
  if (x.k === 'job' && x.job) { location.hash = isRep() ? `#/client/${x.job.client || ''}/jobs` : `#/p/${x.job.id}`; return; }
  if (x.opp && x.opp !== self) { location.hash = '#/opp/' + x.opp; return; }
  const can = x.missing && canDone?.(x), isQ = x.k === 'quote';
  sheet(`<h3>${esc(x.t)}</h3><div class="sx-subh">${esc([dm(day(x.at)), x.who, x.with ? 'עם ' + x.with : '', x.general ? 'כללי' : ''].filter(Boolean).join(' · '))}</div>
    ${x.text ? `<p class="pre tl-full">${esc(x.text)}</p>` : x.missing ? '<p class="muted">נשמר בלי סיכום</p>' : ''}
    ${[x.out && ['תוצאה', x.out], x.obj && ['התנגדות', x.obj], x.next && ['המשך', dm(day(x.next)) + (x.next_t ? ' · ' + x.next_t : '')], x.amt != null && ['סכום', amt(x.amt)]].filter(Boolean).map(([l, v]) => `<div class="sx-ln"><span class="grow">${l}</span><span class="sx-dv">${l === 'סכום' ? v : esc(v)}</span></div>`).join('')}
    ${isQ ? '<div id="tlq" class="muted">מחפש את קובץ ההצעה…</div>' : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>סגירה</button>${can ? '<button class="btn primary" id="tlc">להשלים סיכום</button>' : ''}</div>`, (sh, close) => {
    $('#tlc', sh) && ($('#tlc', sh).onclick = () => { close(); complete?.(x, onDone); });
    if (isQ) quoteLink(x).then(u => { const b = $('#tlq', sh); if (!b) return;
      b.outerHTML = u ? `<a class="btn primary wide" id="tlq" href="${esc(u)}" target="_blank" rel="noopener">לפתוח את ההצעה</a>` : '<p class="muted" id="tlq">אין קובץ מצורף להצעה הזו</p>'; });
  });
}

// קישור לקובץ ההצעה. קודם מה שהשרת החזיר (lead_info, לפי הרשאת כסף). אחרת, השורה ב-opp_quotes (RLS קובע מי רואה) — חוברת מעוצבת באחסון sales או PDF במורנינג
export async function quoteLink(x) {
  const ok = u => /^https:\/\//i.test(u || '') ? u : '';
  if (ok(x.url)) return x.url;
  // נציג: ה-RLS של opp_quotes מחזיר רק הצעות של לידים שהוא אחראי עליהם (אביחי 15/12: אחראי רואה סכום). ליד של אחר = ריק = "אין קובץ"
  let path = x.path, url = '';
  if (x.qid && !path) { const { data } = await sb.from('opp_quotes').select('url,file_path').eq('id', x.qid).maybeSingle().then(r => r, () => ({ data: null })); path = data?.file_path || ''; url = ok(data?.url); }
  if (path && !/^E-Drone\//.test(path)) { const u = (await signedUrls('sales', [path], 600).catch(() => ({})))[path]; if (u) return u; }
  return url;
}
