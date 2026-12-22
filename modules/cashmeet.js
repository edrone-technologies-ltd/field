// 488: תזרים בשלוש שורות (#/cash) ופגישת יום שני (#/cash/meet). לפי נוהל התזרים. שותפים בלבד; השרת אוכף (cash_brief / cash_meeting_*).
// הכלל: מי שאין לו רקע בכספים מבין תוך כמה שניות מה המצב, מתי השבוע הכי קשה, ומה עושים. 23/12: גם "קו הביטחון" ו"קיר הבנק" ירדו. אומרים "המינימום שלנו" (עם הסבר בכרטיס) ו"סוף המסגרת".
import { sb, state, $, $$, esc, icon, toast, haptic, sheet, isoDay, noteErr, replaceHash } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import * as C from '../lib/cash.js';

const N = n => `<bdi dir="ltr" class="num">${n}</bdi>`, ils = n => C.ils(Math.abs(Number(n) || 0));
const ST = { red: ['אדום', 'צריך להחליט היום'], yellow: ['צהוב', 'להביא פעולות לפגישה'], green: ['ירוק', 'ממשיכים כרגיל'], grey: ['אפור', 'המספר לא אמין'] };
const when = d => { const n = Math.round((new Date(d + 'T12:00') - new Date(isoDay() + 'T12:00')) / 864e5); return n <= 0 ? 'כבר עכשיו' : n === 1 ? 'מחר' : n < 14 ? `בעוד ${N(n)} ימים` : `בעוד ${N(Math.round(n / 7))} שבועות`; };
const line1 = b => b.state === 'grey' ? `קובץ הבנק עודכן עד ${C.D(b.bank_as_of)}. לא מחליטים לפי המספר עד שעולה קובץ חדש`
  : b.state === 'green' ? 'בחודשיים הקרובים נשארים מעל המינימום שלנו' : `יורדים מתחת למינימום שלנו ${when(b.cross)}${b.days > 0 ? `, ב-${C.D(b.cross)}` : ''}`;
const line2 = l => Number(l.room) >= 0 ? `נשארים ${ils(l.room)} מעל המינימום שלנו` : `חסרים ${ils(l.room)} למינימום שלנו${l.wall ? ', וגם עוברים את מסגרות הבנק' : ''}`;
const acts = A => A.length ? A.map(a => `<a class="lrow" href="${esc(a.url)}"><span class="grow"><b>${esc(a.t)}</b><small>${ils(a.amount)} · ${esc([a.sub, a.who].filter(Boolean).join(' · '))}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('') : '<p class="muted">אין פעולה דחופה השבוע</p>';
const card = b => `<section class="card cb cb-${b.state}" aria-label="מצב התזרים"><div class="cb-1"><i class="cb-dot" aria-hidden="true"></i><span><b>${ST[b.state][0]} · ${ST[b.state][1]}</b><small>${line1(b)}</small></span></div>
    ${b.state === 'grey' ? `<a class="btn primary block" href="#/cash/bank">להעלות קובץ בנק</a>` : ''}
    <div class="cb-2${b.state === 'grey' ? ' dim' : ''}"><small>השבוע הכי קשה</small><b>${C.D(b.low.date)} · ${line2(b.low)}</b>${b.low.why ? `<small>באותו שבוע יוצאים: ${esc(b.low.why)}</small>` : ''}${diff(b)}<small>המינימום שלנו: הסכום שלא רוצים לרדת ממנו. מספיק לשכר, למיסים ולהלוואות של חודש, בשני הבנקים יחד</small></div>
    ${b.banks?.length ? `<a class="cb-b" href="#/cash/if" aria-label="מסגרות הבנק">${b.banks.map(k => `<div class="${Number(k.room) < 0 ? 'neg' : ''}"><b>${esc(k.label)}</b><small>${Number(k.room) < 0 ? `עברנו את המסגרת ב-${ils(k.room)}` : `נשארו ${ils(k.room)} עד סוף המסגרת`}</small>${k.next?.date ? `<small class="warn">ב-${C.D(k.next.date)} נגמרת מסגרת: ${Number(k.next.room) < 0 ? `יחסרו ${ils(k.next.room)}` : `יישארו ${ils(k.next.room)}`}</small>` : ''}</div>`).join('')}</a>` : ''}</section>`;
const diff = b => { if (!b.prev?.room) return ''; const d = Number(b.low.room) - Number(b.prev.room); return Math.abs(d) < 1000 ? '<small>כמו בפגישה הקודמת</small>' : `<small>מאז הפגישה הקודמת: ${d > 0 ? 'השתפר' : 'ירד'} ב-${ils(d)}</small>`; };
const wk = b => `<details class="fold"><summary><span class="sh">שישה שבועות קדימה</span></summary><div class="list">${(b.weeks || []).map(w => `<div class="lrow"><span class="grow"><b>שבוע ${C.D(w.start)}</b><small>נכנס ${ils(w.in)} · יוצא ${ils(w.out)}</small></span><span class="pill ${Number(w.low) < 0 ? 'bad' : 'ok'}">${Number(w.low) < 0 ? 'חסרים ' : 'מעל '}${ils(w.low)}</span></div>`).join('')}</div></details>`;
// מה שהמערכת הוציאה מהחישוב כי כנראה כבר קרה (486). גלוי תמיד, עם מה שצריך לעשות
async function heldSheet() {
  const { data, error } = await sb.rpc('cash_held').then(r => r, e => ({ error: e })); if (error) return toast(errText(error, 'לא נטען'), 2600, 'error');
  sheet(`<h3>לא נספר, כי כנראה כבר קרה</h3><p class="muted">השורות האלה מחכות לאישור. עד אז הן לא נכנסות לחישוב.</p><div class="list">${(data || []).map(x => x.held === 'partial' ? `<div class="card cm-m"><b>${esc(x.label)}</b><small>${ils(x.amount)} · ${esc(x.why)}</small><div class="wt-btns"><button type="button" class="btn sm primary" data-rest="${x.id}" data-ra="bill">עוד נחייב</button><button type="button" class="btn sm ghost" data-rest="${x.id}" data-ra="closed">לא, נסגר</button></div></div>` : `<a class="lrow" href="${esc(x.url)}"><span class="grow"><b>${esc(x.label)}</b><small>${ils(x.amount)} · ${esc(x.why)}</small></span><span class="chev">${icon('chev', 16)}</span></a>`).join('') || '<p>אין</p>'}</div>`, (s, close) => { $$('a', s).forEach(a => a.addEventListener('click', close));
    const go = async (id, act, why) => { const { error: e } = await sb.rpc('cash_rest_decide', { p_project: id, p_act: act, p_reason: why || null }); if (e) return toast(errText(e, 'לא נשמר'), 3000, 'error'); toast('נרשם', 1600, 'success'); heldSheet(); };
    $$('[data-rest]', s).forEach(x => x.onclick = () => { if (x.dataset.ra === 'bill') { x.disabled = true; return go(x.dataset.rest, 'bill'); }
      sheet(`<h3>למה לא נחייב?</h3><div class="chips big">${['הנחה', 'בוטל', 'הסכום שסוכם שגוי'].map(z => `<button type="button" class="chip" data-z="${z}">${z}</button>`).join('')}</div><label class="field">או במילים<input id="crr" maxlength="200"></label><button type="button" class="btn primary block" id="crk">שמירה</button>`, (s2, c2) => {
        $$('[data-z]', s2).forEach(z => z.onclick = () => { $('#crr', s2).value = z.dataset.z; }); $('#crk', s2).onclick = () => { const v = $('#crr', s2).value.trim(); if (v.length < 2) return toast('לכתוב למה', 2000, 'error'); c2(); go(x.dataset.rest, 'closed', v); }; }); }); });
}
const heldRow = b => b.held ? `<button type="button" class="btn ghost block" data-held>${b.held === 1 ? 'שורה אחת לא נספרה' : `${N(b.held)} שורות לא נספרו`}, לאישור</button>` : '';
const bindHeld = el => $$('[data-held]', el).forEach(x => x.onclick = heldSheet);

export async function brief(box) {
  box.innerHTML = '<div class="cs-sk"><i class="skb"></i></div>';
  const { data: b, error } = await sb.rpc('cash_brief').then(r => r, e => ({ error: e })); if (!box.isConnected) return false;
  if (error || !b) { if (error) noteErr(error, 'cash_brief'); box.innerHTML = ''; return false; }
  if (!ST[b.state] || !b.low?.date || !Array.isArray(b.actions)) { box.innerHTML = ''; return false; }   // אין קובץ בנק, או תשובה חלקית: המסך הקודם
  box.innerHTML = `<div class="stack">${card(b)}<section><h3 class="sh">מה עושים השבוע</h3><div class="list">${acts(b.actions)}</div></section>
    <div class="cb-go"><a class="btn" href="#/cash/meet">${icon('calendar', 18)} פגישת יום שני</a><a class="btn" href="#/cash/if">מה יקרה אם…</a></div>${heldRow(b)}${wk(b)}<p class="muted small cb-as">מעודכן לקובץ בנק מ-${C.D(b.bank_as_of)}</p></div>`;
  bindHeld(box); return true;
}

// ---------- פגישת יום שני ----------
const LEV = ['לגבות: להתקשר למי שמאחר', 'לחייב: חשבונית על עבודה שהסתיימה', 'לדחות מה שאפשר: ציוד, רכש, משיכות', 'לבקש מקדמה בעבודה חדשה', 'לתאם תשלום מאוחר עם ספק, בהסכמה', 'להעביר בין הבנקים', 'מימון חשבונית מול הבנק', 'לבקש הגדלה זמנית, לוקח כשבועיים'];
export async function renderMeet(el, shell) {
  const b = shell(el, '', () => ({ screen: 'meet' })); b.innerHTML = '<div class="cs-sk"><i class="skb"></i><i class="skb tall"></i></div>';
  const load = async () => {
    const { data: m, error } = await sb.rpc('cash_meeting_get').then(r => r, e => ({ error: e })); if (!b.isConnected) return;
    if (error?.code === '42501') return replaceHash('#/', true);
    if (error || !ST[m?.brief?.state] || !Array.isArray(m.prep)) { if (error) noteErr(error, 'cash_meeting_get'); b.innerHTML = `<div class="oops" role="alert"><b>${navigator.onLine ? 'הפגישה לא נטענה' : 'אין קליטה כרגע'}</b><button class="btn" data-retry>לנסות שוב</button></div>`; $('[data-retry]', b).onclick = load; return; }
    paint(m);
  };
  const doIt = async (act, p, ok) => { if (!navigator.onLine) { toast('הפגישה דורשת קליטה', 2600, 'error'); return null; }
    const { data, error } = await sb.rpc('cash_meeting_do', { p_act: act, p: p || {} }).then(r => r, e => ({ error: e }));
    if (error) { toast(errText(error, 'לא נשמר'), 3200, 'error'); return null; } if (ok) toast(ok, 1600, 'success'); await load(); return data; };
  const paint = m => {
    const M = m.meeting, B = m.brief, prepOk = m.prep.filter(x => x.ok).length, prev = m.tasks.filter(t => !t.now), now = m.tasks.filter(t => t.now), openQ = m.decisions.filter(d => d.status === 'open'), doneQ = m.decisions.filter(d => d.status !== 'open');
    const task = t => `<a class="lrow" href="#/task/${t.id}"><span class="grow"><b>${esc(t.t)}</b><small>${esc(t.who || '')} · עד ${C.D(t.due)}</small></span><span class="pill ${t.done ? 'ok' : t.due < isoDay() ? 'bad' : ''}">${t.done ? 'בוצע' : t.due < isoDay() ? 'באיחור' : 'פתוח'}</span></a>`;
    const prep = `<details class="fold"${prepOk < m.prep.length && !M ? ' open' : ''}><summary><span class="sh">הכנה</span><span class="count">${prepOk}/${m.prep.length}</span></summary><div class="list">${m.prep.map(x => `<a class="lrow" href="${esc(x.url)}"><span class="cm-ok${x.ok ? ' on' : ''}" aria-hidden="true">${x.ok ? icon('check', 16) : ''}</span><span class="grow"><b>${esc(x.t)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.ok ? '' : `<span class="chev">${icon('chev', 16)}</span>`}</a>`).join('')}</div></details>`;
    if (!M) { b.innerHTML = `<div class="stack"><div class="sh-row"><h2 class="sh">פגישת יום שני</h2></div>${card(B)}${prep}
        ${prev.length ? `<section><h3 class="sh">פעולות מהפגישה הקודמת</h3><div class="list">${prev.map(task).join('')}</div></section>` : ''}${openQ.length ? `<section><h3 class="sh">החלטות פתוחות</h3><div class="list">${openQ.map(q).join('')}</div></section>` : ''}
        <button type="button" class="btn primary block lg" data-open="weekly">לפתוח את הפגישה</button><button type="button" class="btn ghost block" data-open="urgent">פגישה דחופה</button></div>`;
      $$('[data-open]', b).forEach(x => x.onclick = () => { x.disabled = true; haptic('tap'); doIt('open', { kind: x.dataset.open }).then(r => { if (!r) x.disabled = false; }); }); bindQ(m); return; }
    const miss = M.notes?.miss || {}, sec = (n, min, t, h) => `<section class="cm-s"><div class="sh-row"><h3 class="sh">${n}. ${t}</h3><span class="muted small">${min} דק׳</span></div>${h}</section>`;
    b.innerHTML = `<div class="stack cm"><div class="sh-row"><h2 class="sh">${M.kind === 'urgent' ? 'פגישה דחופה' : 'פגישת יום שני'}</h2></div>
      ${prev.length ? `<section><h3 class="sh">קודם: מה סיכמנו בפעם הקודמת</h3><div class="list">${prev.map(task).join('')}</div></section>` : ''}
      ${sec(1, 3, 'מה המצב', card(B) + heldRow(B))}
      ${M.kind === 'urgent' ? '' : sec(2, 5, 'מה פספסנו', m.missed.length ? `<div class="list">${m.missed.map(x => { const v = miss[x.key]?.v; return `<div class="card cm-m"><b>${esc(x.t)}</b><small>${ils(x.amount)} · ${x.dir === 'in' ? 'היה אמור להיכנס' : 'היה אמור לצאת'} ב-${C.D(x.date)}</small>${miss[x.key]?.lesson ? `<small>לקח: ${esc(miss[x.key].lesson)}</small>` : ''}<div class="wt-btns"><button type="button" class="btn sm ${v === 'late' ? 'primary' : 'ghost'}" data-miss="${esc(x.key)}" data-v="late">רק התעכב</button><button type="button" class="btn sm ${v === 'never' ? 'primary' : 'ghost'}" data-miss="${esc(x.key)}" data-v="never">לא יגיע</button></div></div>`; }).join('')}</div>` : `<p class="muted">${m.last ? 'אין פערים מהפגישה הקודמת' : 'ההשוואה מתחילה מהפגישה הבאה'}</p>`)}
      ${sec(3, 5, 'השבוע הכי קשה', `${wk(B)}<a class="btn ghost block" href="#/cash/if">מה יקרה אם… לנסות לפני שמחליטים</a><details class="fold"><summary><span class="sh">מה אפשר לעשות, מהזול ליקר</span></summary><ol class="cm-lev">${LEV.map(x => `<li>${x}</li>`).join('')}</ol></details>`)}
      ${sec(4, 5, 'כסף שצריך להגיע', m.late.length ? `<div class="list">${m.late.map(x => `<div class="lrow"><a class="grow wt-go" href="#/money/${x.doc}"><b>${esc(x.t)}</b><small>${ils(x.amount)} · חשבונית ${N(x.no)} · מועד ${C.D(x.due)}${x.risk ? ' · במחלוקת, לא נספר' : ''}</small></a><button type="button" class="btn ghost sm" data-call="${esc(x.t)}" data-no="${esc(x.no)}">פעולה</button></div>`).join('')}</div>` : '<p class="muted">אף אחד לא מאחר</p>')}
      ${sec(5, 2, 'החלטות ופעולות', `${[...openQ, ...doneQ.filter(d => d.now)].length ? `<div class="list">${[...openQ, ...doneQ.filter(d => d.now)].map(q).join('')}</div>` : ''}<button type="button" class="btn ghost block" data-newq>+ החלטה</button>
        ${now.length ? `<div class="list">${now.map(task).join('')}</div>` : ''}${now.length < 3 ? `<button type="button" class="btn block" data-newt>+ פעולה (${N(now.length)} מתוך 3)</button>` : '<p class="muted">שלוש פעולות, מספיק לשבוע</p>'}`)}
      <button type="button" class="btn primary block lg" data-close-m>לסיים ולשמור</button></div>`;
    bindHeld(b); bindQ(m);
    $$('[data-miss]', b).forEach(x => x.onclick = () => { const p = { key: x.dataset.miss, v: x.dataset.v }; if (p.v === 'late') return doIt('miss', p);
      sheet(`<h3>מה לומדים מזה?</h3><label class="field">שורה אחת, לא חובה<input id="cml" maxlength="200"></label><button type="button" class="btn primary block" id="cmk">שמירה</button>`, (s, close) => { $('#cmk', s).onclick = () => { const l = $('#cml', s).value; close(); doIt('miss', { ...p, lesson: l }); }; }); });
    $$('[data-call]', b).forEach(x => x.onclick = () => newTask(m, `להתקשר ל${x.dataset.call} ולקבל תאריך תשלום, חשבונית ${x.dataset.no}`));
    const nt = $('[data-newt]', b); if (nt) nt.onclick = () => newTask(m, ''); $('[data-newq]', b).onclick = newQ;
    $('[data-close-m]', b).onclick = () => sheet(`<h3>לסיים את הפגישה?</h3><p>${now.length ? `${now.length === 1 ? 'פעולה אחת' : now.length + ' פעולות'} נשמרו כמשימות.` : 'לא נרשמו פעולות.'}${openQ.length ? ` ${openQ.length === 1 ? 'החלטה אחת נשארת פתוחה' : openQ.length + ' החלטות נשארות פתוחות'} ותעלה שוב.` : ''} המספר של היום נשמר, ובפגישה הבאה משווים אליו.</p><div class="row-btns"><button class="btn ghost" data-close>עוד לא</button><button class="btn primary" id="cmc">לסיים</button></div>`,
      (s, close) => { $('#cmc', s).onclick = async e => { e.currentTarget.disabled = true; const r = await doIt('close', {}, 'הפגישה נשמרה'); close(); if (r) scrollTo(0, 0); }; });
  };
  const q = d => `<div class="card cm-q"><b>${esc(d.q)}</b>${d.options?.length ? `<small>${d.options.map(esc).join(' / ')}</small>` : ''}${d.impact ? `<small>השפעה: ${esc(d.impact)}</small>` : ''}${d.status === 'open' ? `<button type="button" class="btn sm" data-q="${d.id}">מה הוחלט?</button>` : `<small><b>${d.status === 'decided' ? 'הוחלט' : 'נדחה'}</b>${d.outcome ? ': ' + esc(d.outcome) : ''}</small>`}</div>`;
  const bindQ = m => $$('[data-q]', b).forEach(x => x.onclick = () => { const d = m.decisions.find(z => z.id === x.dataset.q);
    sheet(`<h3>${esc(d.q)}</h3>${d.options.length ? `<div class="chips big">${d.options.map(o => `<button type="button" class="chip" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : ''}<label class="field">מה הוחלט<textarea id="cqo" rows="2" maxlength="500"></textarea></label><div class="row-btns"><button class="btn ghost" id="cqn">לא מאשרים</button><button class="btn primary" id="cqy">הוחלט</button></div>`, (s, close) => {
      $$('[data-o]', s).forEach(o => o.onclick = () => { $('#cqo', s).value = o.dataset.o; });
      const go = st => { const o = $('#cqo', s).value.trim(); if (st === 'decided' && !o) return toast('לכתוב מה הוחלט', 2200, 'error'); close(); doIt('decide', { id: d.id, status: st, outcome: o }, 'נרשם'); }; $('#cqy', s).onclick = () => go('decided'); $('#cqn', s).onclick = () => go('rejected'); }); });
  const newQ = () => sheet(`<h3>החלטה</h3><label class="field">מה השאלה<input id="nqq" maxlength="300"></label><label class="field">אפשרות א<input id="nqa" maxlength="200"></label><label class="field">אפשרות ב<input id="nqb" maxlength="200"></label><label class="field">מה זה עושה לשבוע הכי קשה<input id="nqi" maxlength="300"></label><button type="button" class="btn primary block" id="nqk">הוספה</button>`, (s, close) => {
    $('#nqk', s).onclick = () => { const v = i => $('#' + i, s).value.trim(); if (v('nqq').length < 3) return toast('לכתוב את השאלה', 2200, 'error'); close(); doIt('question', { q: v('nqq'), options: [v('nqa'), v('nqb')].filter(Boolean), impact: v('nqi') }); }; });
  const newTask = (m, t) => sheet(`<h3>פעולה לשבוע</h3><label class="field">מה עושים<input id="ntt" maxlength="200" value="${esc(t)}"></label><div class="field"><span>מי</span><div class="chips big" id="ntw">${(m.people || []).map(p => `<button type="button" class="chip" data-w="${p.id}" aria-pressed="false">${esc(p.name)}</button>`).join('')}</div></div><label class="field">עד מתי<input type="date" id="ntd" min="${isoDay()}" value="${isoDay(new Date(Date.now() + 4 * 864e5))}"></label><button type="button" class="btn primary block" id="ntk">הוספה</button>`, (s, close) => {
    let w = null; $$('[data-w]', s).forEach(x => x.onclick = () => { w = x.dataset.w; $$('[data-w]', s).forEach(y => y.setAttribute('aria-pressed', String(y === x))); });
    $('#ntk', s).onclick = () => { const v = $('#ntt', s).value.trim(); if (!v) return toast('לכתוב מה עושים', 2200, 'error'); if (!w) return toast('לבחור מי אחראי', 2200, 'error'); close(); doIt('task', { t: v, who: w, due: $('#ntd', s).value }, 'נשמר כמשימה'); }; });
  await load();
}
void state;
