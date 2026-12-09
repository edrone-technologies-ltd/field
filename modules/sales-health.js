// לוח בריאות מכירות (#/sales/health) והצעות ממורנינג לאישור (db/206), שבעה מספרים + צפי רבעון + שיעור מילוי שדות (db/211). שותפים בלבד — השרת אוכף (sales_health / morning_quotes_pending).
// כל מדד = מספר אחד + השוואה לשבוע שעבר. אדום רק מעל הסף (app_settings.sales_health_red). לחיצה = רשימת הלידים, ובמדדי "חסר" — שאלה אחת לכל שורה,
// שעונים עליה בשורה דרך ה-RPC הקיימים: opp_act (הערה + צעד הבא), contact_save / opp_set_contact, client_save, morning_quote_link.
// מורנינג: קריאה בלבד. הקישור כותב רק אצלנו (opp_quotes), אף פעם לא במורנינג.
import { sb, isPartner, $, $$, esc, icon, toast, sheet, dm, isoDay } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { stageLabel } from '../lib/gates.js';

// שם השלב = opp_stage_defs (lib/gates.js), אותו שם כמו בכרטיס ובצנרת. בלי מילון משלנו
const ST = new Proxy({}, { get: (_, k) => typeof k === 'string' ? stageLabel('lead', k) || k : undefined });
// [כותרת, יחידה, למטה = טוב, משפט כשהרשימה ריקה, הסבר קצר לרשימה]
const M = {
  lead_to_quote: ['ימים מליד להצעה', 'ימים', true, 'לא יצאו הצעות ב-90 הימים האחרונים', 'חציון · 90 יום'],
  win: ['הצעות שהפכו לזכייה', '%', false, 'אין תוצאות ב-90 הימים האחרונים', 'הוכרעו · 90 יום'],
  hygiene: ['לידים עם צעד הבא בתוקף', '%', false, 'לכל ליד יש צעד הבא בתוקף', 'צעד הבא חסר או שעבר מועדו'],
  amount: ['לידים עם סכום', '%', false, 'לכל ליד פתוח יש סכום', 'אין סכום להערכה'],   // 219
  repeat: ['לקוחות חוזרים', '%', false, 'עוד אין לקוח עם יותר מעבודה אחת', 'לקוחות שזכינו בהם'],
  missing: ['חסרים פרטים', '', true, 'לא חסר כלום', 'שאלה אחת לכל שורה'],
  closed_30: ['הצעות פתוחות מעל 30 יום', '', true, '', ''],
  stuck: ['לידים תקועים', '', true, 'אין לידים תקועים', 'בלי פעולה מעבר לזמן של השלב'],
  no_next: ['בלי צעד הבא', '', true, 'לכל ליד יש צעד הבא', 'מה הצעד הבא?'],
  no_contact: ['בלי איש קשר', '', true, 'לכל ליד יש איש קשר', 'מי איש הקשר?'],
  no_hp: ['לקוחות בלי ח"פ', '', true, 'לכל הלקוחות יש ח"פ', 'מה הח"פ?'],
  unlinked: ['הצעות לא במורנינג', '', true, 'כל ההצעות מקושרות למורנינג', 'הצעות בלי מסמך במורנינג'],
  quote_no_spec: ['יצאה הצעה בלי אפיון', '', true, '', 'השלב לא זז עד שיש אפיון'],
};
// בלוח 7 מספרים (הלוח נשאר 5–7). "חסרים" = ארבעה חלקים בפירוט. "הוכרעו תוך 30 יום" — בפירוט הזכייה. אדום רק לתקועים ובלי צעד הבא (tone מהשרת)
// מעבר לשבעה — בפירוט: צפי רבעון (שורה אחת מעל המשבצות), שדות (שיעור מילוי), לידים שיחזרו לבנק (בתוך "היגיינה")
// סבב הפישוט: 4 משבצות גלויות (מה תקוע, מה בלי צעד, מה חסר, כמה הצעות נסגרות), והשאר בקיפול "עוד מדדים"
// סבב ב' (219): "לידים עם סכום" אחרי היגיינה, בקיפול (מדידה, לא שער — השער 221 כבר תופס בכניסה לפיילוט / הצעה)
const ORDER = ['stuck', 'no_next', 'missing', 'win'], ORDER2 = ['hygiene', 'amount', 'lead_to_quote', 'repeat'];
const PARTS = ['quote_no_spec', 'no_contact', 'no_hp', 'unlinked'];
const ils = n => n == null ? '' : '₪' + Math.round(+n).toLocaleString('he-IL');
const nb = s => `<bdi dir="ltr">${esc(s)}</bdi>`;
const plus = n => isoDay(new Date(Date.now() + n * 864e5));
const H = { sel: null };
const CAT = { commit: 'כמעט סגור', best: 'סיכוי טוב', pipeline: 'בצנרת' };   // היו Commit / Best case / Pipeline
const ENT = { deal: 'עסקה', contact: 'איש קשר', client: 'לקוח' };
const pct = v => v == null ? '—' : v + '%';

css();

// ---------- הלוח ----------
export async function healthView(box) {
  if (!isPartner()) { box.innerHTML = `<div class="empty-line">המסך הזה לשותפים בלבד</div>`; return; }
  const [{ data, error }, P, FC0, MV0] = await Promise.all([sb.rpc('sales_health'), pending().catch(() => []), sb.rpc('sales_forecast').then(r => r.data || null, () => null), moves(false)]);
  let FC = FC0;
  if (!box.isConnected) return;
  if (error) throw error;
  const D = data, mx = Object.fromEntries((D.metrics || []).map(m => [m.k, m]));
  // 219: כמה עם סכום = n פחות הרשימה (מספר מדויק ל"X מתוך N")
  if (mx.amount?.n != null) mx.amount.x = { ...(mx.amount.x || {}), w: Math.max(0, mx.amount.n - (D.lists?.amount || []).length) };
  if (H.sel && !mx[H.sel] && !['morning', 'forecast', 'fields', 'loss', 'moves'].includes(H.sel)) H.sel = null;
  if (H.sel === 'moves' && !MV0?.ok && !(MV0?.weeks > 0)) H.sel = null;
  const tile = k => { const m = mx[k], [t, u] = M[k], v = m?.v;
    const d = v == null || m.prev == null ? null : v - m.prev;
    const dl = v == null ? (m?.n === 0 ? 'אין נתונים עדיין' : '') : m.prev == null ? 'אין השוואה עדיין' : d === 0 ? 'כמו לפני שבוע'
      : `${d > 0 ? '↑' : '↓'} ${nb(Math.abs(d) + (u === '%' ? '%' : ''))} מלפני שבוע`;
    const better = d == null || d === 0 ? '' : (M[k][2] ? d < 0 : d > 0) ? ' good' : ' worse';   // החץ צבוע לפי טוב / פחות טוב, לא לפי למעלה / למטה
    return `<button type="button" class="hl-t hl-${k}${m?.tone ? ' ' + m.tone : ''}" data-k="${k}" aria-pressed="${H.sel === k}">
      <small class="hl-l">${t}</small><b class="hl-v">${v == null ? '—' : nb(v + (u === '%' ? '%' : ''))}${u && u !== '%' && v != null ? `<i>${u}</i>` : ''}</b>
      <small class="hl-d${better}">${dl}</small>${nLine(k, m)}</button>`; };
  const fcStrip = () => !FC ? '' : `<button type="button" class="hl-fc" data-k="forecast" aria-pressed="${H.sel === 'forecast'}">
      <span class="hl-fcl">צפי רבעון</span><span class="hl-fcv">${CAT.commit} ${nb(ils(FC.cats.commit.sum))} · ${CAT.best} ${nb(ils(FC.cats.best.sum))}</span>
      ${FC.cats.unset.n ? `<small class="hl-fcn">${nb(FC.cats.unset.n)} בלי סיווג</small>` : ''}</button>`;
  // 218: "מה זז השבוע" מתחת לצפי. עד שיש שני צילומים: שורה שקטה אחת (ואם יש צילום אחד — "מאז הצילום" מול עכשיו)
  const mvStrip = () => { const M0 = MV0; if (!M0) return '';
    if (!M0.ok) return `<div class="hl-mvq"><span class="grow"><b>מה זז השבוע</b><small>${M0.reason === 'need_two' && M0.weeks > 0 ? 'ההשוואה הראשונה תופיע אחרי צילום שבועי שני (יום ראשון)' : 'הצילום הראשון ביום ראשון'}</small></span>
      ${M0.weeks > 0 ? `<button type="button" class="chip sm" data-k="moves" aria-pressed="${H.sel === 'moves'}">מאז הצילום</button>` : ''}</div>`;
    const c = mvCounts(M0), cd = mvDelta(M0, 'commit');
    return `<button type="button" class="hl-fc hl-mv" data-k="moves" aria-pressed="${H.sel === 'moves'}"><span class="hl-fcl">מה זז השבוע</span>
      <span class="hl-mvs">${c.length ? c.slice(0, 3).map(([n, l]) => `${nb(n)} ${l}`).join(' · ') : 'שבוע שקט'}</span>${cd ? `<small class="hl-fcn">${CAT.commit} ${cd}</small>` : ''}</button>`; };
  box.innerHTML = `<div class="hl">
    <p class="hl-at">נכון ל-${dm(D.at)} · השוואה ל-${dm(D.prev_at)}${D.morning_at ? ` · מורנינג עודכן ${dm(String(D.morning_at).slice(0, 10))}` : ''}</p>
    ${fcStrip()}${mvStrip()}
    <div class="hl-g" role="group" aria-label="מדדים">${ORDER.map(tile).join('')}</div>
    <details class="fold hl-x"${ORDER2.includes(H.sel) ? ' open' : ''}><summary><span class="sh">עוד מדדים</span></summary><div class="hl-g">${ORDER2.map(tile).join('')}</div></details>
    <div class="hl-more"><button type="button" class="chip sm" data-k="fields" aria-pressed="${H.sel === 'fields'}">שדות · שיעור מילוי</button><button type="button" class="chip sm" data-k="loss" aria-pressed="${H.sel === 'loss'}">סיבות הפסד · רבעון</button></div>
    <section class="hl-dr" id="hldr" aria-live="polite"></section></div>`;
  const draw = () => {
    $$('.hl-t, .hl-fc, .hl-more .chip, .hl-mvq .chip', box).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === H.sel)));
    const el = $('#hldr', box);
    if (!H.sel) { el.innerHTML = P.length ? `<p class="hl-hint">${nb(P.length)} הצעות ממורנינג מחכות לאישור · <button type="button" class="hl-a" data-go="morning">לראות</button></p>` : ''; bindGo(); return; }
    // סבב הפישוט: הצעות ממורנינג לאישור — רשימה משלהן (מהשבב ב"היום"), לא בתחתית "חסרים"
    if (H.sel === 'morning') { el.innerHTML = `<div class="hl-dh"><h3>הצעות ממורנינג לאישור</h3><small>לקשר כל הצעה לליד שלה</small><button type="button" class="chip sm" data-mref>רענון ממורנינג</button></div>${P.length ? `<div class="hl-rows">${[...P].sort((a, b) => (URG[a.v] ?? 3) - (URG[b.v] ?? 3)).map(mRow).join('')}</div>` : `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>אין הצעות שמחכות</b></span></div>`}`;
      $$('.btn.primary', el).slice(1).forEach(b => b.classList.remove('primary'));   // ליים אחד: רק בשורה הראשונה
      bindMorning(el); bindRefresh(el, box); return; }
    if (H.sel === 'forecast') return drawForecast(el);
    if (H.sel === 'fields') return drawFields(el);
    if (H.sel === 'loss') return drawLoss(el);
    if (H.sel === 'moves') return drawMoves(el);
    const k = H.sel, L = D.lists?.[k] || [], [t, , , empty, sub] = M[k];
    const ok = s => `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>${s}</b></span></div>`;
    if (k === 'missing') {   // רק החלקים שלא ריקים. הצעות ממורנינג לאישור — בתוך "לא במורנינג"
      const sec = x => { const LL = D.lists?.[x] || [], n = LL.length + (x === 'unlinked' ? P.length : 0); if (!n) return '';
        const mq = x === 'unlinked' && P.length ? `<h5 class="hl-h5">ממורנינג · לאישור</h5><div class="hl-rows">${P.map(mRow).join('')}</div>${LL.length ? '<h5 class="hl-h5">באפליקציה · בלי מסמך</h5>' : ''}` : '';
        return `<section class="hl-part" data-part="${x}"><h4 class="hl-h4">${M[x][0]} <span class="sx-c">${nb(n)}</span></h4>${mq}${LL.length ? `<div class="hl-rows">${LL.map(r => row(x, r)).join('')}</div>` : ''}</section>`; };
      const body = PARTS.map(sec).join('');
      el.innerHTML = `<div class="hl-dh"><h3>${t}</h3><small>${sub}</small></div>${body || ok(empty)}`;
      $$('.hl-part', el).forEach(s => bindRows(s, s.dataset.part)); bindMorning(el); return;
    }
    let extra = '';
    if (k === 'win') {   // "הוכרעו תוך 30 יום" עבר לכאן
      const c = D.closed_30, L3 = D.lists?.closed_30 || [];
      const w = mx.win?.x;
      if (w && mx.win.n) extra += `<p class="hl-hint">זכינו ב-${nb(w.won)} מתוך ${nb(mx.win.n)} · ${nb(ils(w.a_won))} מתוך ${nb(ils(w.a_all))}</p>`;
      if (c?.v != null) extra += `<p class="hl-hint">הוכרעו תוך 30 יום: ${nb(c.v + '%')} מתוך ${nb(c.n)} הצעות</p>`;
      if (L3.length) extra += `<h4 class="hl-h4">${M.closed_30[0]} <span class="sx-c">${nb(L3.length)}</span></h4><div class="hl-rows">${L3.map(r => row('closed_30', r)).join('')}</div><h4 class="hl-h4">תוצאות · 90 יום</h4>`;
    }
    el.innerHTML = `<div class="hl-dh"><h3>${t}</h3><small>${sub}</small></div>${extra}
      ${L.length ? `<div class="hl-rows">${L.map(r => row(k, r)).join('')}</div>` : ok(empty)}${k === 'hygiene' ? '<div id="hlbr"></div>' : ''}`;
    bindRows(el, k);
    if (k === 'hygiene') bankRet($('#hlbr', el));
  };
  // צפי רבעון: שכבה 1 — קטגוריה לעסקאות מעל הסף (נגיעה); שכבה 2 — זנב משוקלל לפי שלב, "לא מכויל" עד שיש n
  const drawForecast = el => {
    const F = FC; if (!F) { el.innerHTML = `<p class="hl-hint">הצפי לא נטען</p>`; return; }
    const c = F.cats, thr = F.threshold;
    const line = (l, o, extra = '') => `<div class="hl-fl"><span>${l}</span><b>${nb(ils(o.sum))}</b><small>${nb(o.n)} עסקאות${extra}</small></div>`;
    const stl = F.tail.map(t => `<div class="hl-fl"><span>${ST[t.k] || t.k}</span><b>${nb(ils(t.w))}</b><small>${nb(t.n)} עסקאות · ${nb(ils(t.sum))} × ${nb(Math.round(t.p * 100) + '%')}${t.cal ? '' : ' · לא מכויל'}${t.nov ? ` · ${nb(t.nov)} בלי סכום` : ''}</small></div>`).join('');
    el.innerHTML = `<div class="hl-dh"><h3>צפי רבעון ${nb(F.q + '/' + F.year)}</h3><small>${dm(F.from)} עד ${dm(F.to)}</small></div>
      <div class="hl-fls">${line('זכינו ברבעון', F.won)}${line(CAT.commit, c.commit)}${line(CAT.best, c.best)}${line(CAT.pipeline + ' (מעל הסף)', c.pipeline)}${c.unset.n ? line('לא סווג', c.unset) : ''}</div>
      <h4 class="hl-h4">עסקאות מעל ${nb(ils(thr))} · בחירת קטגוריה</h4>
      <div class="hl-rows">${F.deals.length ? F.deals.map(d => `<div class="hl-r" data-id="${d.id}"><div class="hl-rt"><a class="hl-n" href="#/opp/${d.id}">${esc(d.t)}</a>
        <small class="hl-m">${[ST[d.s] || '', d.o, nb(ils(d.v))].filter(Boolean).join(' · ')}</small></div>
        <div class="hl-cats" role="group" aria-label="קטגוריה">${Object.keys(CAT).map(x => `<button type="button" class="chip sm" data-cat="${x}" aria-pressed="${d.cat === x}">${CAT[x]}</button>`).join('')}</div></div>`).join('') : `<p class="hl-hint">אין עסקאות מעל הסף</p>`}</div>
      <h4 class="hl-h4">מתחת לסף · משוקלל לפי שלב ${F.tail_cal ? '' : '<span class="pill">לא מכויל</span>'}</h4>
      <div class="hl-fls">${stl || '<p class="hl-hint">אין עסקאות מתחת לסף</p>'}${line('סה״כ משוקלל', { sum: F.tail_w, n: F.tail.reduce((a, t) => a + t.n, 0) })}</div>
      <p class="hl-hint">ההסתברויות נשמרות בהגדרות ועוברות לשיעור שנמדד כשיש לפחות ${nb(F.min_n)} עסקאות שנסגרו בשלב</p>`;
    $$('[data-cat]', el).forEach(b => b.onclick = async () => {
      b.disabled = true;
      try {
        const r = await call('forecast_set', { p_opp: b.closest('.hl-r').dataset.id, p_cat: b.dataset.cat });
        if (r?.ok === false) return toast('לא נשמר', 2200);
        FC = await call('sales_forecast'); $('.hl-fc[data-k="forecast"]', box)?.replaceWith(Object.assign(document.createElement('div'), { innerHTML: fcStrip() }).firstElementChild);
        bindStrip(); drawForecast(el);
      } catch (e) { toast(errText(e, 'לא נשמר'), 2600); } finally { b.disabled = false; }
    });
  };
  // שיעור מילוי: ברירת מחדל — רק מועמדים להסתרה. שום שינוי בפועל
  const drawFields = async el => {
    el.innerHTML = `<p class="hl-hint">טוען…</p>`;
    let R; try { R = await call('sales_field_fill'); } catch (e) { el.innerHTML = `<p class="hl-hint">${esc(errText(e, 'לא נטען'))}</p>`; return; }
    if (H.sel !== 'fields') return;
    const all = !!H.fAll, rows = (R.rows || []).filter(x => all || x.low);
    const sec = e => { const L = rows.filter(x => x.e === e); if (!L.length) return '';
      return `<section class="hl-part"><h4 class="hl-h4">${ENT[e]} <span class="sx-c">${nb(L.length)}</span></h4><div class="hl-rows">${L.map(x => `<div class="hl-r"><div class="hl-rt"><b dir="ltr" class="hl-col">${esc(x.c)}</b>
        <small class="hl-m">${nb(pct(x.pct))} · ${nb(x.f)} מתוך ${nb(x.n)}${x.low ? ' · <span class="pill warn">מועמד להסתרה</span>' : ''}${x.flag ? ' · דגל' : ''}</small></div></div>`).join('')}</div></section>`; };
    el.innerHTML = `<div class="hl-dh"><h3>שיעור מילוי שדות</h3><small>רשומות פעילות · מתחת ל-${nb(R.low + '%')} = מועמד להסתרה</small></div>
      <p class="hl-hint">רק סימון. שום שדה לא הוסתר. ההחלטה שלך.</p>
      <div class="hl-more"><button type="button" class="chip sm" id="hlfa" aria-pressed="${all}">${all ? 'רק מועמדים' : 'הצג את כל השדות'}</button></div>
      ${['deal', 'contact', 'client'].map(sec).join('') || `<p class="hl-hint">אין שדה מתחת לסף</p>`}`;
    $('#hlfa', el).onclick = () => { H.fAll = !H.fAll; drawFields(el); };
  };
  // סבב A: סיבות הפסד ברבעון — ספירה לפי lost_code (208). מי נכנס: ליד שעבר ל"הפסד" ברבעון (opp_stage_log, 207) ועדיין שם.
  // בלי 207: לפי stage_at. "לא סווג" = נסגר לפני 208 / בלי סיבה מהרשימה. קריאה בלבד, דרך ה-RLS (שותפים רואים הכל)
  const drawLoss = async el => {
    el.innerHTML = `<p class="hl-hint">טוען…</p>`;
    let R; try { R = await lossQ(FC); } catch (e) { el.innerHTML = `<p class="hl-hint">${esc(errText(e, 'לא נטען'))}</p>`; return; }
    if (H.sel !== 'loss' || !el.isConnected) return;
    const max = Math.max(1, ...R.rows.map(x => x.n));
    el.innerHTML = `<div class="hl-dh"><h3>סיבות הפסד · רבעון ${nb(R.q + '/' + R.year)}</h3><small>${R.n ? `${nb(R.n)} לידים נסגרו ללא עסקה מ-${dm(R.from)}` : `מ-${dm(R.from)}`}</small></div>
      ${R.n ? `<div class="hl-lsr">${R.rows.map(x => `<div class="hl-ls${x.code ? '' : ' un'}"><span class="hl-lsl">${esc(x.label)}</span><span class="hl-lsb"><i style="inline-size:${Math.round(x.n / max * 100)}%"></i></span><b>${nb(x.n)}</b></div>`).join('')}</div>`
        : `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>אין הפסדים ברבעון</b></span></div>`}`;
  };
  // 218: מה זז השבוע — סיכומים מול הצילום הקודם וקבוצות (קבוצה ריקה לא מוצגת). מתג "מאז הצילום" = הצילום האחרון מול עכשיו
  const drawMoves = async el => {
    const live = !!H.live || !MV0?.ok;
    let R = live ? H.mvLive : MV0;
    if (live && !R) { el.innerHTML = `<p class="hl-hint">טוען…</p>`; R = H.mvLive = await moves(true); if (H.sel !== 'moves' || !el.isConnected) return; }
    if (!R?.ok) { el.innerHTML = `<p class="hl-hint">${R?.reason === 'no_snapshot' ? 'הצילום הראשון ביום ראשון' : 'לא נטען'}</p>`; return; }
    const LR = R.lost?.length ? await lossLabels() : {};
    if (H.sel !== 'moves' || !el.isConnected) return;
    const tt = R.totals || {}, cur = mvTot(tt.cur), prv = mvTot(tt.prev);
    const cell = (l, k, sub = '') => `<div class="hl-mvt"><small>${l}</small><b>${nb(ils(cur[k]))}</b><small class="hl-d${dcls(cur[k], prv[k])}">${dtxt(cur[k], prv[k])}</small>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const tsub = [cur.tact ? `בהכנה ${nb(ils(cur.tact))}` : '', cur.tnov ? `${nb(cur.tnov)} בלי סכום` : ''].filter(Boolean).join(' · ');
    const mr = (x, extra, v = x.v) => `<a class="lrow hl-mr" href="#/opp/${x.id}"><span class="grow"><b>${esc(x.t || '')}</b><small>${[x.type && x.type !== 'lead' ? TYP[x.type] : '', esc(x.o || ''), extra].filter(Boolean).join(' · ')}</small></span>${v != null ? `<span class="hl-mra">${nb(ils(v))}</span>` : ''}</a>`;
    const grp = (t, L, f) => L?.length ? `<h4 class="hl-h4">${t} <span class="sx-c">${nb(L.length)}</span></h4><div class="hl-rows">${L.map(f).join('')}</div>` : '';
    const body = [
      grp(`נכנסו ל${CAT.commit}`, R.commit_in, x => mr(x, x.from === 'new' ? 'חדש' : `היה ${FROM[x.from] || ''}`)),
      grp(`יצאו מ${CAT.commit}`, R.commit_out, x => mr(x, `עבר ל${TO[x.to] || 'מקום אחר'}`)),
      grp('זכייה', R.won, x => mr(x, '')),
      grp('הפסד', R.lost, x => mr(x, esc(LR[x.r] || x.r || 'בלי סיבה'))),
      grp('סכום השתנה', R.amount, x => mr(x, `${nb(ils(x.v0) || '—')} ← ${nb(ils(x.v1) || '—')}`, null).replace('</a>', `<span class="hl-mra ${x.d > 0 ? 'up' : 'down'}">${nb((x.d > 0 ? '+' : '−') + ils(Math.abs(x.d)))}</span></a>`)),
      grp('חדשים בצנרת', R.new, x => mr(x, ST[x.s] && x.type === 'lead' ? ST[x.s] : '')),
      grp('נדחו', R.slips, x => mr(x, `${SLIP[x.f] || 'מועד'} ${dm(x.from)} ← ${dm(x.to)} · דחייה ${nb(x.seq)}`, null)),
      grp('יצאו בלי החלטה', R.left, x => mr(x, WHY[x.why] || 'יצא')),
    ].join('');
    el.innerHTML = `<div class="hl-dh"><h3>מה זז השבוע</h3><small>${live ? `מאז הצילום ב-${dm(R.from)}` : `${dm(R.from)} עד ${dm(R.to)}`}</small>
        ${MV0?.ok ? `<button type="button" class="chip sm hl-mvl" id="hlmv" aria-pressed="${live}">מאז הצילום</button>` : ''}</div>
      <div class="hl-mvg">${cell(CAT.commit, 'commit')}${cell(`${CAT.commit} + ${CAT.best}`, 'cb')}${cell('מתחת לסף · משוקלל', 'tail')}${cell('מכרזים שהוגשו', 'tpend', tsub)}</div>
      ${body || `<div class="empty-card ok"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>שום עסקה לא זזה</b></span></div>`}`;
    $('#hlmv', el)?.addEventListener('click', () => { H.live = !H.live; act(H.live ? 'sales:moves-live' : 'sales:moves-week'); drawMoves(el); });
  };
  // ליד שנמשך מהבנק ועוד בלי קשר: מי חוזר ומתי
  const bankRet = async el => {
    if (!el) return;
    let B; try { B = await call('bank_auto_return_preview'); } catch { return; }
    if (!el.isConnected || !B?.on || !B.rows?.length) return;
    el.innerHTML = `<h4 class="hl-h4">נמשכו מהבנק ועוד בלי קשר <span class="sx-c">${nb(B.rows.length)}</span></h4>
      <div class="hl-rows">${B.rows.map(r => `<div class="hl-r"><div class="hl-rt"><a class="hl-n" href="#/opp/${r.id}">${esc(r.t)}</a>
        <small class="hl-m">${esc(r.o || '')} · ${r.due ? 'חוזר לבנק בריצה הקרובה' : `עוד ${nb(Math.ceil(r.left))} שעות`}</small></div></div>`).join('')}</div>
      <p class="hl-hint">אחרי ${nb(B.hours)} שעות (בלי שישי-שבת) בלי שיחה, וואטסאפ או הערה, הליד חוזר לבנק והנציג מקבל התראה</p>`;
  };
  const bindStrip = () => { const b = $('.hl-fc[data-k="forecast"]', box); if (b) b.onclick = () => { H.sel = H.sel === 'forecast' ? null : 'forecast'; draw(); }; };
  const bindGo = () => $$('[data-go]', box).forEach(b => b.onclick = () => { H.sel = b.dataset.go; draw(); $('#hldr', box)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  // אחרי תיקון: השורה הופכת ל"נשמר" והמונה יורד מקומית (הלוח המלא — ברענון)
  const done = (k, w, txt) => { w.classList.add('done'); w.innerHTML = `<span class="hl-ok">${icon('check', 16)} ${esc(txt)}</span>`;
    const kk = PARTS.includes(k) ? 'missing' : k, m = mx[kk];
    if (m && m.v > 0 && ['stuck', 'no_next', 'missing'].includes(kk)) { m.v--; const b = $(`.hl-t[data-k="${kk}"]`, box); if (b) b.outerHTML = tile(kk); bindTiles(); }
    if (kk === 'amount' && m?.n) { m.x.w = Math.min(m.n, (m.x.w || 0) + 1); m.v = Math.round(100 * m.x.w / m.n); const b = $('.hl-t[data-k="amount"]', box); if (b) b.outerHTML = tile('amount'); bindTiles(); } };
  const bindTiles = () => $$('.hl-t', box).forEach(b => b.onclick = () => { H.sel = H.sel === b.dataset.k ? null : b.dataset.k; if (H.sel === 'amount') act('sales:amount'); draw(); });
  const bindRows = (el, k) => {
    $$('[data-save]', el).forEach(btn => btn.onclick = async () => {
      const w = btn.closest('.hl-r'), id = w.dataset.id, val = n => $(`[name="${n}"]`, w)?.value.trim() || '';
      btn.disabled = true;
      try {
        if (k === 'no_next' || k === 'stuck' || k === 'hygiene') {
          const act = val('act'), due = val('due');
          if (!act || !due) { toast('צעד ומועד', 1600); return; }
          const r = await call('opp_act', { p_opp: id, p_action: 'note', p_payload: { note: 'צעד הבא: ' + act, next: { action: act, due } } });
          if (r?.ok === false) return toast(miss(r), 2600);
          done(k, w, `${act} · ${dm(due)}`);
        } else if (k === 'amount') {   // 219: הערכה בשורה. אותו שדה (est_value) כמו בכרטיס ובשער 221. לא שער, לא חובה
          const e = val('ev').replace(/[\s,₪]/g, '');
          if (!/^\d{1,10}$/.test(e) || !(+e > 0)) { toast(e ? 'סכום לא תקין' : 'חסר סכום', 1600); return; }
          const { error: ue } = await sb.from('opportunities').update({ est_value: +e }).eq('id', id);
          if (ue) throw ue;
          act('sales:amount-save'); done(k, w, ils(e));
        } else if (k === 'no_contact') {
          const name = val('cn'), phone = val('cp');
          if (!name) { toast('שם איש הקשר', 1600); return; }
          const r = await call('contact_save', { p: { opp: id, slot: 'main', name, phone: phone || null } });
          if (r?.dup) {   // כבר קיים (אותו טלפון): לקשר אותו
            const r2 = await call('opp_set_contact', { p_opp: id, p_slot: 'main', p_contact: r.dup.id });
            if (r2?.ok === false) return toast(miss(r2), 2600);
            return done(k, w, `קושר: ${r.dup.name}`);
          }
          if (r?.ok === false) return toast(miss(r), 2600);
          done(k, w, name);
        } else if (k === 'no_hp') {
          const hp = val('hp').replace(/\D/g, '');
          if (hp.length !== 9) { toast('ח"פ: 9 ספרות', 1600); return; }
          const r = await call('client_save', { p: { id: w.dataset.cid, hp } });
          if (r?.ok === false) return toast(miss(r), 2600);
          done(k, w, 'ח"פ ' + hp);
        } else if (k === 'quote_no_spec') {   // דרישה לאפיון — אותה פעולה כמו בכרטיס הליד
          const r = await call('opp_act', { p_opp: id, p_action: 'request_survey', p_payload: { ck: globalThis.crypto?.randomUUID?.() || String(Date.now()) } });
          if (r?.ok === false) return toast(miss(r), 2600);
          done(k, w, 'נשלחה דרישה לאפיון');
        } else if (k === 'unlinked') {
          const r = await call('morning_quote_link', { p_doc: btn.dataset.doc, p_opp: id, p_quote: w.dataset.q });
          if (r?.ok === false) return toast(miss(r), 2600);
          done(k, w, 'קושר למורנינג ' + btn.dataset.no);
        }
      } catch (e) { toast(errText(e, 'לא נשמר'), 2600); } finally { btn.disabled = false; }
    });
  };
  const bindMv = () => $$('[data-k="moves"]', box).forEach(b => b.onclick = () => { H.sel = H.sel === 'moves' ? null : 'moves'; if (H.sel) act('sales:moves'); draw(); });
  bindTiles(); bindStrip(); bindMv(); draw();
  if (H.sel) requestAnimationFrame(() => $('#hldr', box)?.scrollIntoView({ block: 'start' }));
  $$('.hl-more .chip', box).forEach(b => b.onclick = () => { H.sel = H.sel === b.dataset.k ? null : b.dataset.k; draw(); });
}
// n ליד כל אחוז / חציון: "X מתוך N" בהצעה←זכייה, אחרת "מתוך N"
function nLine(k, m) {
  if (!m || m.n == null || !['win', 'hygiene', 'amount', 'repeat', 'lead_to_quote'].includes(k)) return '';
  const w = k === 'win' ? m.x?.won : k === 'repeat' ? m.x?.rep : k === 'amount' ? m.x?.w : null;
  return `<small class="hl-n2">${w != null ? `${nb(w)} מתוך ${nb(m.n)}` : `מתוך ${nb(m.n)}`}${k === 'win' && m.x?.a_all ? ` · ${nb(ils(m.x.a_won))}` : ''}</small>`;
}

// שורה ברשימה: שם + פרט אחד, ובמדדי "חסר" — שאלה אחת עם תשובה בשורה
function row(k, r) {
  const name = `<a class="hl-n" href="#/opp/${r.id}">${esc(r.t)}</a>`, who = [ST[r.s] || '', r.o].filter(Boolean).join(' · ');
  const meta = s => `<small class="hl-m">${s}</small>`;
  const base = (inner, q = '') => `<div class="hl-r${q ? ' q' : ''}" data-id="${r.id}"${r.cid ? ` data-cid="${r.cid}"` : ''}${r.q ? ` data-q="${r.q}"` : ''}><div class="hl-rt">${inner}</div>${q}</div>`;
  const nextQ = `<div class="hl-q"><input name="act" type="text" placeholder="מה הצעד הבא?" aria-label="הצעד הבא" maxlength="120" value="${esc(r.na || '')}">
    <input name="due" type="date" aria-label="מועד" value="${esc(r.nd && r.nd >= isoDay() ? r.nd : plus(1))}"><button type="button" class="btn sm" data-save>שמירה</button></div>`;
  switch (k) {
    case 'lead_to_quote': return base(`${name}${meta(`${nb(r.d)} ימים · ${who}`)}`);
    case 'closed_30': return base(`${name}${meta(`נשלחה לפני ${nb(r.d)} ימים${r.a ? ' · ' + nb(ils(r.a)) : ''} · ${who}`)}`);
    case 'win': return base(`${name}${meta(`<span class="pill ${r.d === 'won' ? 'ok' : 'bad'}">${r.d === 'won' ? 'זכייה' : 'הפסד'}</span> ${r.a ? nb(ils(r.a)) + ' ' : ''}${esc(r.r || '')}`)}`);
    case 'stuck': return base(`${name}${meta(`${nb(r.d)} ימי עבודה בלי פעולה · ${who}`)}`, nextQ);
    case 'no_next': return base(`${name}${meta(who)}`, nextQ);
    case 'amount': return base(`${name}${meta(who)}`, `<div class="hl-q"><input name="ev" type="text" inputmode="numeric" placeholder="הערכה ₪" aria-label="סכום משוער" maxlength="12" dir="ltr" autocomplete="off"><button type="button" class="btn sm" data-save>שמירה</button></div>`);
    case 'hygiene': return base(`${name}${meta(`${r.why === 'late' ? 'מועד הצעד עבר ' + dm(r.nd) : 'אין צעד הבא'} · ${who}`)}`, nextQ);
    case 'repeat': return base(`${name}${meta(`${nb(r.n)} עבודות`)}`);
    case 'no_contact': return base(`${name}${meta([r.c, who].filter(Boolean).map(esc).join(' · '))}`,
      `<div class="hl-q"><input name="cn" type="text" placeholder="מי איש הקשר?" aria-label="שם איש הקשר" maxlength="120"><input name="cp" type="tel" inputmode="tel" placeholder="טלפון" aria-label="טלפון" dir="ltr"><button type="button" class="btn sm" data-save>שמירה</button></div>`);
    case 'no_hp': return `<div class="hl-r q" data-id="${r.id}" data-cid="${r.cid}"><div class="hl-rt"><a class="hl-n" href="#/opp/${r.id}">${esc(r.t)}</a>${meta(`${r.n === 1 ? 'ליד אחד' : nb(r.n) + ' לידים'}${r.hint ? ' · <span class="pill lime">ממורנינג</span>' : ''}`)}</div>
      <div class="hl-q"><input name="hp" type="text" inputmode="numeric" placeholder="ח&quot;פ (9 ספרות)" aria-label="ח&quot;פ" maxlength="11" dir="ltr" value="${esc(r.hint || '')}"><button type="button" class="btn sm" data-save>שמירה</button></div></div>`;
    case 'quote_no_spec': return base(`${name}${meta(`${r.no ? 'מורנינג ' + nb(r.no) + ' · ' : ''}${who}`)}`,
      `<div class="hl-q"><span class="hl-sug">ההצעה קושרה, השלב לא זז</span><button type="button" class="btn sm" data-save>לבקש אפיון</button></div>`);
    case 'unlinked': return base(`${name}${meta(`${r.a ? nb(ils(r.a)) : 'בלי סכום'}${r.qd ? ' · ' + dm(r.qd) : ''} · ${who}`)}`,
      r.m ? `<div class="hl-q"><span class="hl-sug">במורנינג: ${nb(r.m.no)} · ${dm(r.m.date)}</span><button type="button" class="btn sm" data-save data-doc="${esc(r.m.doc)}" data-no="${esc(r.m.no)}">לקשר</button></div>` : '');
  }
  return '';
}

// ---------- ממורנינג: לאישור בלחיצה ----------
const pending = async () => { const { data, error } = await sb.rpc('morning_quotes_pending'); if (error) throw error; return data || []; };
// "הצעה ממורנינג: 612 · 20,500 · לקשר לאחים אוזן?" / "הצעה בלי ליד, לפתוח?"
function mRow(p) {
  const head = `הצעה ${nb(p.no)} · ${nb(ils(p.amt))}`;
  const q = p.opp ? `${head} · לקשר ל<b>${esc(p.opp_title)}</b>?` : `${head} · <b>${esc(p.client || '')}</b> · בלי ליד. לפתוח?`;
  return `<div class="hl-r mq" data-doc="${esc(p.doc)}"><div class="hl-rt"><span class="hl-mq">${q}</span><small class="hl-m">${dm(p.date)}${p.desc ? ' · ' + esc(p.desc) : ''}${p.why ? ' · ' + esc(p.why) : ''}${p.conf === 'low' ? ' · לבדיקה' : ''}</small></div>
    <div class="hl-q mq3">${p.opp ? `<button type="button" class="btn primary sm" data-ml="${p.opp}"${p.quote ? ` data-mq="${p.quote}"` : ''}>לקשר</button><button type="button" class="btn ghost sm" data-mo>ליד אחר</button>`
      : `<button type="button" class="btn primary sm" data-mn data-client="${esc(p.client || '')}">לפתוח ליד</button><button type="button" class="btn ghost sm" data-mo>לליד קיים</button>`}
    <button type="button" class="btn ghost sm" data-mx aria-label="לא רלוונטי">לא</button></div></div>`;
}
function bindMorning(el, after) {
  const doneRow = (w, txt) => { w.classList.add('done'); w.innerHTML = `<span class="hl-ok">${icon('check', 16)} ${esc(txt)}</span>`; };
  const link = async (w, opp, quote, title) => {
    const r = await call('morning_quote_link', { p_doc: w.dataset.doc, p_opp: opp, ...(quote ? { p_quote: quote } : {}) });
    if (r?.ok === false) return toast(miss(r), 2600);
    doneRow(w, 'קושר' + (title ? ': ' + title : '') + (r?.stage === 'quote_sent' ? ' · הליד ב"הצעה נשלחה"' : r?.stage === 'blocked' ? ' · השלב לא זז: חסר אפיון' : ''));
  };
  $$('[data-ml]', el).forEach(b => b.onclick = async () => { b.disabled = true; try { await link(b.closest('.mq'), b.dataset.ml, b.dataset.mq); } catch (e) { toast(errText(e, 'לא קושר'), 2600); } finally { b.disabled = false; } });
  $$('[data-mx]', el).forEach(b => b.onclick = async () => { const w = b.closest('.mq'); b.disabled = true;
    try { const r = await call('morning_quote_ignore', { p_doc: w.dataset.doc }); if (r?.ok === false) return toast(miss(r), 2400); doneRow(w, 'הוסר מהרשימה'); }
    catch (e) { toast(errText(e, 'לא נשמר'), 2600); } finally { b.disabled = false; } });
  $$('[data-mo]', el).forEach(b => b.onclick = () => pickLead(b.closest('.mq'), (opp, t) => link(b.closest('.mq'), opp, null, t).catch(e => toast(errText(e, 'לא קושר'), 2600))));
  $$('[data-mn]', el).forEach(b => b.onclick = async () => {   // ליד חדש עם שם הלקוח ממורנינג. אחרי השמירה ההצעה תופיע כאן "לקשר ל…?"
    const nm = b.dataset.client;
    try { sessionStorage.setItem('mq_open', b.closest('.mq').dataset.doc); } catch { /* */ }
    await (await import('./sales.js')).newLead({ type: 'lead', types: ['lead'] });
    setTimeout(() => { const t = $('#lfti'); if (t && !t.value) { t.value = nm; t.dispatchEvent(new Event('input', { bubbles: true })); } }, 120);
  });
  void after;
}
// 228: רענון ידני ממורנינג (שותפים, לכל היותר פעם בשתי דקות; השרת מפעיל את functions/morning-quotes). אחרי כ-12 שניות הלוח נטען מחדש
function bindRefresh(el, box) {
  const b = $('[data-mref]', el); if (!b) return;
  b.onclick = async () => {
    if (!navigator.onLine) return toast('רענון דורש קליטה', 2400, 'error');
    b.disabled = true;
    try {
      const r = await call('morning_quotes_refresh', {});
      if (r?.ok === false) { b.disabled = false; return toast(r.why === 'recent' ? 'עודכן ממש עכשיו' : 'לא התאפשר כרגע', 2200); }
      b.textContent = 'מתעדכן…';
      setTimeout(() => { if (box.isConnected) healthView(box).catch(() => {}); }, 12000);
    } catch (e) { b.disabled = false; toast(errText(e, 'לא התאפשר'), 2600); }
  };
}
// בחירת ליד פתוח (חיפוש בשם)
async function pickLead(w, onPick) {
  const { data, error } = await sb.from('opportunities').select('id,title,stage').eq('type', 'lead').not('stage', 'in', '(lost,handed)').order('updated_at', { ascending: false }).limit(300);
  if (error) return toast(errText(error, 'לא נטען'), 2400);
  const L = data || [];
  sheet(`<h3 class="hl-sh">לאיזה ליד?</h3><input type="search" id="hlq" placeholder="חיפוש" aria-label="חיפוש ליד" autocomplete="off"><div class="hl-pick" id="hlp"></div>`, (s, close) => {
    const draw = q => { const t = q.trim(); const R = L.filter(o => !t || o.title.includes(t)).slice(0, 40);
      $('#hlp', s).innerHTML = R.length ? R.map(o => `<button type="button" class="hl-po" data-id="${o.id}"><b>${esc(o.title)}</b><small>${esc(ST[o.stage] || '')}</small></button>`).join('') : `<p class="hl-hint">לא נמצא ליד בשם הזה</p>`;
      $$('.hl-po', s).forEach(b => b.onclick = () => { close(); onPick(b.dataset.id, L.find(o => o.id === b.dataset.id)?.title); }); };
    $('#hlq', s).oninput = e => draw(e.target.value); draw(''); setTimeout(() => $('#hlq', s)?.focus(), 60);
  });
  void w;
}

// סדר רשימת מורנינג: מה שאפשר לקשר מיד — ראשון
const URG = { fill: 0, create: 0, suggest_fill: 1, suggest_create: 2, no_lead: 3 };
// ---------- סבב הפישוט (09/12): שורת פסק דין ושבב מורנינג בראש "היום" של השותף ----------
// במקום לשונית "בריאות": שורה אחת. תקין = נקודה ירוקה; יש מה לטפל = כמה ומה (תקועים / בלי צעד הבא), אדום רק כשהשרת סימן אדום.
// לחיצה = מסך הבריאות המלא (#/sales/health, דף ולא לשונית). אותם מספרים בדיוק כמו בלוח (sales_health), בלי חישוב כאן
export const openHealth = k => { H.sel = k || null; };
const act = n => import('../lib/track.js').then(m => m.act(n)).catch(() => {});
let VD = null;   // דקה של מטמון: חזרה ל"היום" מכרטיס לא מריצה את הלוח שוב
export async function verdictLine(box) {
  if (!isPartner() || !box?.isConnected || !navigator.onLine) return;
  if (!VD || Date.now() - VD.at > 6e4) VD = { at: Date.now(), p: Promise.all([sb.rpc('sales_health'), sb.rpc('sales_forecast').then(r => r.data || null, () => null)]) };
  const [{ data, error }, FC] = await VD.p;
  if (error) VD = null;
  if (error || !data || !box.isConnected) return;
  const mx = Object.fromEntries((data.metrics || []).map(m => [m.k, m]));
  const parts = [['stuck', 'תקועים', 'תקוע'], ['no_next', 'בלי צעד הבא', 'בלי צעד הבא']].map(([k, pl, one]) => [k, +mx[k]?.v || 0, pl, one]).filter(x => x[1] > 0);
  const n = parts.reduce((a, x) => a + x[1], 0), red = (data.metrics || []).some(m => m.tone === 'red');
  const fc = FC?.cats?.commit?.sum ? `צפי: ${CAT.commit} ${nb(ils(FC.cats.commit.sum))}` : '';
  box.innerHTML = `<a class="sx-vd" href="#/sales/health" data-vd="${parts[0]?.[0] || ''}"><i class="sx-dot ${!n ? 'ok' : red ? 'bad' : 'warn'}"></i>
    <span class="grow"><b>${n ? `מכירות: ${nb(n)} לטפל` : 'מכירות: תקין'}</b><small>${parts.map(([, v, pl, one]) => `${nb(v)} ${v === 1 ? one : pl}`).join(' · ')}</small>${fc ? `<small>${fc}</small>` : ''}</span>
    <span class="chev">${icon('chev', 18)}</span></a>`;
  box.querySelector('[data-vd]').onclick = e => { openHealth(e.currentTarget.dataset.vd); act('sales:verdict'); };
  box.hidden = false;
}
// שבב אחד במקום הפס בתחתית: "N הצעות ממורנינג לאישור ›" → מסך הבריאות, ברשימת מורנינג
export async function morningChip(box) {
  if (!isPartner() || !box?.isConnected) return 0;
  let P; try { P = await pending(); } catch { return 0; }
  if (!P.length || !box.isConnected) return 0;
  box.innerHTML = `<a class="sx-dc" href="#/sales/health" data-mq><span class="grow">${P.length === 1 ? 'הצעה אחת ממורנינג' : `${nb(P.length)} הצעות ממורנינג`} לאישור</span><span class="chev">${icon('chev', 16)}</span></a>`;
  box.querySelector('[data-mq]').onclick = () => { openHealth('morning'); act('sales:morning-chip'); };
  box.hidden = false; return P.length;
}

// ---------- 218: מה זז השבוע ----------
const moves = live => sb.rpc('sales_forecast_moves', { p_live: live }).then(r => r.error ? null : r.data || null, () => null);
const FROM = { best: CAT.best, pipeline: CAT.pipeline, none: 'בלי סיווג' };
const TO = { best: CAT.best, pipeline: CAT.pipeline, none: 'בלי סיווג', won: 'זכייה', lost: 'הפסד', left: 'מחוץ לצנרת' };
const WHY = { dup: 'כפול', bank: 'חזר לבנק', hold: 'בהמתנה', other: 'יצא מהצנרת' };
const SLIP = { next_action_at: 'צעד הבא', wanted_at: 'מועד מבוקש' };
const TYP = { tender: 'מכרז', grant: 'מענק' };
const mvTot = t => { const L = t?.lead || {}, P = t?.tender?.pending || {}, A = t?.tender?.active || {};
  return { commit: +L.commit?.sum || 0, cb: (+L.commit?.sum || 0) + (+L.best?.sum || 0), tail: +L.tail?.w || 0, tpend: +P.sum || 0, tact: +A.sum || 0, tnov: (+P.nov || 0) + (+A.nov || 0) }; };
const dtxt = (a, b) => b == null ? '' : a === b ? 'ללא שינוי' : `${a > b ? '↑' : '↓'} ${nb(ils(Math.abs(a - b)))}`;
const dcls = (a, b) => a === b ? '' : a > b ? ' good' : ' worse';
const mvDelta = (R, k) => { const a = mvTot(R.totals?.cur)[k], b = mvTot(R.totals?.prev)[k]; return a === b ? '' : `${a > b ? '↑' : '↓'} ${nb(ils(Math.abs(a - b)))}`; };
// שורת הסיכום בפס: הקבוצות שיש בהן משהו, לפי חשיבות
const mvCounts = R => [[R.won?.length, 'זכייה'], [R.commit_in?.length, `נכנסו ל${CAT.commit}`], [R.commit_out?.length, `יצאו מ${CAT.commit}`], [R.lost?.length, 'הפסד'],
  [R.slips?.length, 'נדחו'], [R.amount?.length, 'שינויי סכום'], [R.new?.length, 'חדשים']].filter(x => x[0] > 0);
let LRC = null;
const lossLabels = async () => { if (LRC) return LRC; const { data } = await sb.from('opp_loss_reasons').select('code,label'); return (LRC = Object.fromEntries((data || []).map(x => [x.code, x.label]))); };

// ---------- עזר ----------
// רבעון: מצפי הרבעון (sales_forecast) אם נטען, אחרת הרבעון הקלנדרי הנוכחי
async function lossQ(FC) {
  const now = new Date(), q = FC?.q || Math.floor(now.getMonth() / 3) + 1, year = FC?.year || now.getFullYear();
  const from = FC?.from || `${year}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`, since = new Date(from + 'T00:00:00').toISOString();
  const [lg, rs] = await Promise.all([sb.from('opp_stage_log').select('opp_id').eq('to_stage', 'lost').in('source', ['app', 'server']).gte('at', since).limit(2000),
    sb.from('opp_loss_reasons').select('code,label,sort')]);
  let O;
  if (!lg.error) { const ids = [...new Set((lg.data || []).map(x => x.opp_id))];
    O = []; for (let i = 0; i < ids.length; i += 150) { const { data, error } = await sb.from('opportunities').select('id,lost_code').eq('type', 'lead').eq('stage', 'lost').in('id', ids.slice(i, i + 150)); if (error) throw error; O.push(...(data || [])); } }
  else { const { data, error } = await sb.from('opportunities').select('id,lost_code').eq('type', 'lead').eq('stage', 'lost').gte('stage_at', since).limit(2000); if (error) throw error; O = data || []; }
  const L = new Map((rs.data || []).map(x => [x.code, x])), C = new Map();
  for (const o of O) { const k = L.has(o.lost_code) ? o.lost_code : ''; C.set(k, (C.get(k) || 0) + 1); }
  const rows = [...C].map(([code, n]) => ({ code, n, label: code ? L.get(code).label : 'לא סווג', sort: code ? L.get(code).sort ?? 0 : 999 }))
    .sort((a, b) => (!a.code) - (!b.code) || b.n - a.n || a.sort - b.sort);
  return { q, year, from, n: O.length, rows };
}
async function call(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }
const miss = r => (r?.missing || []).map(m => m.label).join(' · ') || 'לא נשמר';

function css() {
  if (document.getElementById('hl-css')) return;
  const st = document.createElement('style'); st.id = 'hl-css';
  st.textContent = `
.hl{display:flex;flex-direction:column;gap:14px}
.hl-at{margin:0;color:var(--muted);font-size:.82rem}
.hl-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media (min-width:900px){.hl-g{grid-template-columns:repeat(4,minmax(0,1fr))}}
.hl-n2{color:var(--faint);font-size:.76rem}
.hl-fc{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--ink);font:inherit;text-align:start;cursor:pointer}
.hl-fc[aria-pressed="true"]{background:var(--card2);border-color:var(--ink)}
.hl-fcl{color:var(--muted);font-size:.84rem;font-weight:600}
.hl-fcv{font-family:var(--f-display);font-size:1.15rem;font-weight:800}
.hl-fcn{color:var(--muted);font-size:.78rem;margin-inline-start:auto}
.hl-more{display:flex;gap:8px;flex-wrap:wrap}
.hl-mvs{font-size:.95rem;font-weight:700}
.hl-mvq{display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px dashed var(--line);border-radius:16px;color:var(--muted)}
.hl-mvq b{display:block;font-size:.84rem;font-weight:600}.hl-mvq small{display:block;font-size:.8rem;color:var(--faint)}
.hl-mvq .chip{min-height:44px}
.hl-mvl{margin-inline-start:auto;min-height:44px}
.hl-mvg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-block-end:4px}
@media (min-width:900px){.hl-mvg{grid-template-columns:repeat(4,minmax(0,1fr))}}
.hl-mvt{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--card);min-inline-size:0}
.hl-mvt small{color:var(--muted);font-size:.78rem}.hl-mvt b{font-family:var(--f-display);font-size:1.25rem;font-weight:800}
.hl-mvt .hl-d.good{color:var(--ok,#5ec27a)}.hl-mvt .hl-d.worse{color:var(--warn,#e8a33d)}
.hl-mr{padding-block:9px}.hl-mr b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hl-mr .grow{min-inline-size:0}
.hl-mra{flex:none;font-family:var(--f-mono);font-size:.88rem;font-weight:700;direction:ltr;unicode-bidi:isolate}
.hl-mra.up{color:var(--ok)}.hl-mra.down{color:var(--warn)}
.hl-lsr{display:flex;flex-direction:column;gap:6px}
.hl-ls{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card);font-size:.88rem}
.hl-lsl{min-inline-size:0;overflow-wrap:anywhere}
.hl-lsb{block-size:8px;border-radius:99px;background:var(--line);overflow:hidden;display:flex}
.hl-lsb i{display:block;block-size:100%;border-radius:99px;background:var(--muted)}
.hl-ls b{font-family:var(--f-mono);min-inline-size:2ch;text-align:end}
.hl-ls.un{color:var(--muted)} .hl-ls.un .hl-lsb i{background:var(--faint,var(--line))}
.hl-cats{display:flex;gap:6px;flex-wrap:wrap}
.hl-cats .chip{min-height:44px}
.hl-fls{display:flex;flex-direction:column;gap:6px}
.hl-fl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.hl-fl small{grid-column:1/-1;color:var(--muted);font-size:.78rem}
.hl-col{font-family:ui-monospace,monospace;font-size:.9rem}
.hl-t{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-block-size:104px;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--ink);font:inherit;text-align:start;cursor:pointer}
.hl-t .hl-l{color:var(--muted);font-size:.84rem;font-weight:600}
.hl-t .hl-v{font-family:var(--f-display);font-size:2rem;font-weight:800;line-height:1.05;display:flex;align-items:baseline;gap:6px}
.hl-t .hl-v i{font-style:normal;font-size:.85rem;font-weight:600;color:var(--muted)}
.hl-t .hl-d{color:var(--faint);font-size:.78rem}.hl-t .hl-d.good{color:var(--ok,#5ec27a)}.hl-t .hl-d.worse{color:var(--warn,#e8a33d)}
.hl-x>summary{padding:10px 2px}.hl-x .hl-g{margin-top:8px}
.hl-t.red{border-color:color-mix(in srgb,var(--bad) 55%,transparent)}
.hl-t.red .hl-v{color:var(--bad)}
.hl-t.warn .hl-v{color:var(--warn)}
.hl-part{display:flex;flex-direction:column;gap:6px;margin-block-end:8px}
.hl-h5{margin:4px 0 2px;font-size:.8rem;color:var(--faint);font-weight:700}
.hl-t[aria-pressed="true"]{background:var(--card2);border-color:var(--ink)}
.hl-dr:empty{display:none}
.hl-dh{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-block-end:8px}
.hl-dh h3{margin:0;font-size:1.1rem}
.hl-dh small{color:var(--muted)}
.hl-dh [data-mref]{margin-inline-start:auto}
.hl-h4{margin:10px 0 6px;font-size:.86rem;color:var(--muted);font-weight:700}
.hl-rows{display:flex;flex-direction:column;gap:8px}
.hl-r{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.hl-rt{display:flex;flex-direction:column;gap:2px;min-inline-size:0}
.hl-n{font-weight:700;color:var(--ink);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hl-m{color:var(--muted);font-size:.82rem}
.hl-q{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.hl-q input{min-inline-size:0;min-block-size:44px;width:100%}
.hl-q input[name=act],.hl-q input[name=cn]{grid-column:1/-1}
.hl-q.mq3{grid-template-columns:repeat(3,auto);justify-content:start}
.hl-q .btn.sm{min-height:44px;padding:0 14px}
.hl-sug{flex:1;color:var(--ink);font-size:.9rem}
.hl-r.done{background:var(--okbg);border-color:transparent}
.hl-ok{display:flex;align-items:center;gap:6px;color:var(--ok);font-weight:700}
.hl-mq{font-size:.95rem;line-height:1.4}
.hl-hint{margin:0;color:var(--muted);font-size:.88rem}
.hl-a{background:none;border:0;padding:0;color:var(--lime);font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
.hl-ms{display:flex;flex-direction:column;gap:8px;margin-block-end:14px}
.hl-msh{display:flex;align-items:center;gap:8px}
.hl-msh h3{margin:0;font-size:1rem}
.hl-msh .hl-a{margin-inline-start:auto}
.hl-sh{margin:0 0 10px}
.hl-pick{display:flex;flex-direction:column;gap:6px;margin-top:10px;max-height:55vh;overflow:auto}
.hl-po{display:flex;justify-content:space-between;gap:10px;align-items:center;min-block-size:48px;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font:inherit;text-align:start;cursor:pointer}
.hl-po small{color:var(--muted)}
@media (min-width:900px){.hl-r.mq{flex-direction:row;align-items:center}.hl-r.mq .hl-rt{flex:1}.hl-r.q{flex-direction:row;align-items:center}.hl-r.q .hl-rt{flex:1 1 40%}.hl-r.q .hl-q{flex:1 1 55%;display:flex;justify-content:flex-end}.hl-r.q .hl-q input{flex:1 1 auto;width:auto}.hl-r.q .hl-q input[type=date]{flex:0 0 160px}}
`;
  document.head.append(st);
}
