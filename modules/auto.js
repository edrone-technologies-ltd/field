// מסך האוטומציות (db/458, אביחי 20/12: "חייב להיות אוטומציות באפליקציה, לא להיות תלוי בניתוחים יומיים של קלוד"). שותפים בלבד.
// חוק = משפט: "כש... ← ...", אחרי כמה ימים זה מתעכב, והאם יוצאת הודעה מיד. הכול רץ בשרת. כאן רק רואים ומכוונים.
import { sb, $, $$, esc, icon, toast, sheet, skeleton, noteErr, haptic } from '../lib/core.js';
import { errText } from '../lib/audit.js';

const dW = n => n === 1 ? 'יום עבודה אחד' : n === 2 ? 'יומיים' : `${n} ימי עבודה`;
const at = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : 'עוד לא רץ';

export async function renderAuto(el) {
  el.innerHTML = `<header class="phead"><h1>מה קורה לבד</h1></header><div id="auto">${skeleton('list')}</div>`;
  const box = $('#auto', el), again = async () => {
    const { data: d, error } = await sb.rpc('auto_board').then(r => r, e => ({ error: e })); if (!box.isConnected) return;
    if (error || !d) { if (error) noteErr(error, 'auto'); box.innerHTML = `<div class="empty-line">${navigator.onLine ? 'המסך לא נטען' : 'אין קליטה כרגע'}</div>`; return; }
    const bad = (d.jobs || []).filter(j => !j.ok), ok = (d.jobs || []).filter(j => j.ok);
    box.innerHTML = `<section class="au-top ${bad.length ? 'bad' : 'ok'}" role="status">${icon(bad.length ? 'alert' : 'check', 22)}<span class="grow"><b>${bad.length ? bad.length === 1 ? 'אוטומציה אחת לא רצה' : `${bad.length} אוטומציות לא רצות` : 'הכול רץ'}</b><small>${bad.length ? esc(bad.map(j => j.n).join(', ')) : `${ok.length} עבודות רצות ברקע. אם אחת תיפול, תקבלו הודעה`}</small></span></section>
      <h2 class="sh">מי מקבל את הכדור</h2><div class="stack tight">${(d.rules || []).map(r => `<button type="button" class="lrow au-r${r.on ? '' : ' off'}" data-k="${esc(r.k)}"><span class="grow"><b>${esc(r.trig)}</b><span class="au-a">${esc(r.act)}</span><small>${r.on ? `מתעכב אחרי ${dW(r.days)}` : 'בלי הודעה מיידית, רק בהודעת הבוקר'}${r.done7 ? ` · ${r.done7} הושלמו השבוע` : ''}</small></span>${r.open ? `<span class="count" aria-label="פתוחים עכשיו">${r.open}</span>` : ''}<span class="chev">${icon('chev', 16)}</span></button>`).join('')}</div>
      <details class="fold au-j"${bad.length ? ' open' : ''}><summary><span class="sh">רץ ברקע</span><span class="count">${(d.jobs || []).length}</span></summary><div class="stack tight">${[...bad, ...ok].map(j => `<div class="lrow"><span class="grow"><b>${esc(j.n)}</b><small>הצליח לאחרונה: ${esc(at(j.at))}</small></span>${j.ok ? '' : '<span class="pill bad">לא רץ</span>'}</div>`).join('')}</div></details>`;
    $$('[data-k]', box).forEach(b => b.onclick = () => edit(d.rules.find(r => r.k === b.dataset.k), again));
  };
  await again();
}
function edit(r, again) {
  haptic('tap');
  sheet(`<h3>${esc(r.trig)}</h3><p class="muted">${esc(r.act)}</p>
    ${r.locked ? '<p>ההודעה יוצאת תמיד מיד.</p>' : `<label class="lrow au-sw"><span class="grow"><b>הודעה מיידית לטלפון</b><small>כבוי: יופיע ברשימה ובהודעת הבוקר</small></span><input type="checkbox" id="auon"${r.on ? ' checked' : ''}></label>`}
    <label class="au-d"><b>אחרי כמה ימי עבודה זה מתעכב</b><input id="audays" type="number" inputmode="numeric" min="1" max="30" value="${r.days}"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="ausave">שמירה</button></div>`, (sh, close) => {
    $('#ausave', sh).onclick = async e => { const n = Number($('#audays', sh).value); if (!Number.isInteger(n) || n < 1 || n > 30) return toast('מספר הימים: 1 עד 30', 2600, 'error');
      e.target.disabled = true; const { error } = await sb.rpc('auto_rule_set', { p_kind: r.k, p_on: r.locked ? r.on : $('#auon', sh).checked, p_days: n }).then(x => x, x => ({ error: x }));
      if (error) { e.target.disabled = false; return toast(errText(error, 'לא נשמר'), 3000, 'error'); }
      close(); toast('נשמר', 1800, 'success'); again(); };
  });
}
