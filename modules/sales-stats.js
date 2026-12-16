// מכירות · "מצב" (#/sales/stats/<מסננים>, 15/12) · שותפים בלבד. המצב עכשיו → משפך ואיפה נתקעים → חודש אחרי חודש → למה הפסדנו, ופילוח אחד עם מתג (אזור / שירות / מקור / אחראי).
// בלי שרת חדש: אותם לידים ואותו יומן שלבים כמו ברשימה (lib/salesfacts.js). כל מספר = קישור לרשימת הלידים המסוננת, ובה בדיוק אותו מספר שורות.
// אבני הבניין: lib/statusview.js. מסננים (תקופה, אזור, אחראי) בכתובת ומשותפים עם הרשימה. api = העזרים של sales.js (מועבר משם, בלי import הדדי).
import { $, $$, icon, replaceHash } from '../lib/core.js';
import { act as trackAct } from '../lib/track.js';
import { FUN, facts, drill, lossLabels } from '../lib/salesfacts.js';
import { PERIODS, months, n_, pct, med, mostly, nil, tiles, figures, panel, legend2, seg, pick, gapRow, funnel, bars, trendBox, trend, onResize } from '../lib/statusview.js';

const BY = [['r', 'אזור'], ['sv', 'שירות'], ['src', 'מקור'], ['o', 'אחראי']];
const nW = (n, one, many) => n === 1 ? one : `${n_(n)} ${many}`;

export async function statsView(box, qs, api) {
  const { statusData, admins, norm, stOf, svcList, SDEF, LSRC_LBL, REGIONS, first, ageLoad, regOf, regionLoad, share } = api;
  const S = { p: '6', r: '', o: '', by: 'r' }, U = new URLSearchParams(qs || ''); for (const k in S) if (U.has(k)) S[k] = U.get(k);
  if (!PERIODS.some(x => x[0] === S.p)) S.p = '6'; if (!BY.some(x => x[0] === S.by)) S.by = 'r';
  const [{ L: L0, SM }, AD, AGE, LL] = await Promise.all([statusData(), admins('lead').catch(() => []), ageLoad().catch(() => null), lossLabels().catch(() => ({})), regionLoad().catch(() => null)]);
  const L = L0.filter(o => !o.dup_of), X = await facts(L, norm); if (!box.isConnected) return;
  const reg = o => regOf(o) || '-', own = o => o.owner_id || '-', src = o => o.lead_source && o.lead_source !== 'unknown' ? o.lead_source : '-';
  const nm = id => id === '-' ? 'בלי אחראי' : first(AD.find(a => a.id === id)?.full_name || L.find(o => o.owner_id === id)?.owner?.full_name) || 'אחר';
  const OPEN = statsView.open ||= new Set(); let MO = '';

  const draw = () => {
    const B = L.filter(o => (!S.r || reg(o) === S.r) && (!S.o || own(o) === S.o));
    const sel = q => B.filter(o => drill(o, X.get(o.id), { p: S.p, ...q }));
    const href = q => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ r: S.r, o: S.o, ...q })) if (v) u.set(k, v); return '#/sales/leads/' + u.toString(); };
    const all = q => href({ g: 'all', p: S.p, ...q });
    const C = sel({}), W = sel({ ev: 'w' }), LO = sel({ ev: 'l' });

    // 1. המצב עכשיו: אותן קבוצות ואותם מספרים כמו ברשימה (statusOf). לא תלוי בתקופה
    const now = B.filter(o => SM.get(o.id).g !== 'closed'), g = f => now.filter(o => f(SM.get(o.id))).length, stk = g(s => s.stuck);
    const state = tiles([['open', 'פתוחים', now.length], ['act', 'דורש פעולה', g(s => s.g === 'act')], ['wait', 'ממתין ללקוח', g(s => s.g === 'wait')], ['stuck', 'תקוע', stk, stk ? 'bad' : '']]
      .map(([k, label, n, tone]) => ({ k, label, n, tone, href: href(k === 'open' ? {} : { g: k }) })));

    // 2. משפך: רק מי שנפתח בתקופה, ועד לאן הגיע. זכיות שנסגרו בתקופה מלידים ותיקים נאמרות מתחת, כדי שהמספר יסתדר עם "זכיות שנסגרו"
    const inC = new Set(C), old = W.filter(o => !inC.has(o)).length;
    const fnl = funnel(FUN.map(([k, label]) => ({ k, label, n: sel({ f: k }).length, won: k === 'won', href: all(k === 'new' ? { ev: 'o' } : { f: k }) })))
      + (C.length && old ? `<div class="sx-note" data-old="${old}">ועוד ${nW(old, 'זכייה אחת מליד שנפתח', 'זכיות מלידים שנפתחו')} לפני התקופה</div>` : '');
    // איפה נתקעים: הלידים הפתוחים עכשיו. אדום = המצב שבו הכי הרבה לידים עברו את הסף של השלב (sales_hygiene.stage_days, השרת)
    const days = o => AGE?.m?.get(o.id)?.days ?? Math.max(0, Math.round((Date.now() - new Date(o.stage_at || o.created_at)) / 864e5));
    const TM = Object.keys(SDEF).filter(k => SDEF[k].open).map(k => { const R = now.filter(o => stOf(o) === k); return { k, n: R.length, d: med(R.map(days)), over: R.filter(o => days(o) > (AGE?.max?.[o.stage] ?? Infinity)).length }; }).filter(x => x.n);
    const hot = TM.reduce((a, x) => x.over && x.over > (a?.over || 0) ? x : a, null);
    const time = TM.length ? bars('st', TM.map(x => ({ v: x.k, label: SDEF[x.k].label, n: x.n, big: x.d, small: x.n, cls: x === hot ? 'stuck' : '', href: href({ st: x.k }), aria: `${SDEF[x.k].label}: ${x.d} ימים, ${x.n} לידים` })), { tone: 'time' }) : nil('אין לידים פתוחים');

    // 3. חודש אחרי חודש + סיכום התקופה. סגירה בלי תאריך לא שייכת לאף חודש ונאמרת בנפרד
    const und = k => S.p === 'all' ? 0 : B.filter(o => X.get(o.id)[k] && !X.get(o.id)[k + 'At']).length, uW = und('won'), uL = und('lost'), dec = W.length + LO.length;
    // מול התקופה הקודמת: אותו אורך, עד אותו יום בחודש (החודש הנוכחי חלקי)
    const was = (() => { if (S.p === 'all') return null; const k = +S.p, sh = d => { const x = new Date(d + 'T12:00:00'), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() - k); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x.toLocaleDateString('en-CA'); };
      const a = sh(months(k)[0] + '-01'), b = sh(new Date().toLocaleDateString('en-CA')); return B.filter(o => { const d = X.get(o.id).open; return d >= a && d <= b; }).length; })();
    const sum = figures([{ k: 'new', label: 'נפתחו', n: C.length, href: all({ ev: 'o' }), note: !was ? '' : was === C.length ? 'כמו קודם' : `${n_((C.length > was ? '+' : '−') + Math.abs(C.length - was))} מהקודמת` },
      { k: 'won', label: 'זכיות שנסגרו', n: W.length, href: all({ ev: 'w' }), note: uW ? `ועוד ${n_(uW)} בלי תאריך` : '' },
      { k: 'rate', label: 'לידים שזכו', v: dec ? pct(W.length, dec) + '<i>%</i>' : '—', n: dec, href: all({ ev: 'd' }), note: dec ? `מתוך ${n_(dec)} שהוכרעו` : 'עוד לא הוכרעו' }]);
    const d0 = B.map(o => X.get(o.id).open).sort()[0] || '2026-01', T = new Date();
    const M = months(S.p === 'all' ? Math.min(12, Math.max(3, (T.getFullYear() - +d0.slice(0, 4)) * 12 + T.getMonth() + 2 - +d0.slice(5, 7))) : +S.p);
    const SER = [['o', 'נפתחו'], ['w', 'זכייה'], ['l', 'הפסד']].map(([k, label]) => ({ k, label, vals: M.map(m => B.filter(o => drill(o, X.get(o.id), { mo: m, ev: k })).length) }));
    const nod = B.filter(o => drill(o, X.get(o.id), { mo: '-', ev: 'd' })).length;

    // 4. למה הפסדנו: מי שנסגר ללא עסקה בתקופה
    const cnt = (A, f) => { const m = new Map(); for (const o of A) for (const v of f(o)) { const x = m.get(v) || [0, 0]; x[0]++; if (X.get(o.id).won) x[1]++; m.set(v, x); } return m; };
    const ord = m => [...m].sort((a, b) => (a[0] === '-') - (b[0] === '-') || b[1][0] - a[1][0]), lim = k => OPEN.has(k) ? Infinity : 6;
    const LM = cnt(LO, o => [o.lost_code && o.lost_code !== 'unknown' ? o.lost_code : '-']), lMi = mostly(LM.get('-')?.[0] || 0, LO.length) ? LM.get('-')[0] : 0; if (lMi) LM.delete('-');
    const lHref = k => all({ ev: 'l', lr: k });
    const loss = (lMi ? gapRow({ key: 'lr', n: lMi, href: lHref('-'), text: `ל${lMi === 1 ? 'הפסד אחד' : `-${n_(lMi)} הפסדים`} חסרה סיבה` }) : '')
      + (LM.size ? bars('lr', ord(LM).map(([k, [n]]) => ({ v: k, label: k === '-' ? 'לא סווג' : LL[k] || k, n, small: pct(n, LO.length) + '%', cls: k === '-' ? 'unk' : '', href: lHref(k) })), { tone: 'lost', more: lim('lr') }) : lMi ? '' : nil('אין הפסדים בתקופה'))
      + (uL ? gapRow({ key: 'und', n: uL, href: href({ g: 'all', mo: '-', ev: 'l' }), text: `ועוד ${nW(uL, 'הפסד אחד', 'הפסדים')} בלי תאריך` }) : '');

    // 5. פילוח אחד בכל פעם. גדול = נפתחו, קטן = מתוכם זכו. רוב הנתון חסר = שורה אחת שפותחת את החסרים, והעמודות רק מול מה שידוע
    const rl = v => v === '-' ? 'לא ידוע' : v;
    const DIM = { r: [o => [reg(o)], rl, 'חסר אזור'], sv: [o => svcList(o).length ? svcList(o) : ['-'], v => v === '-' ? 'בלי שירות' : v, 'חסר שירות'], src: [o => [src(o)], v => v === '-' ? 'לא ידוע' : LSRC_LBL[v] || v, 'חסר מקור'], o: [o => [own(o)], nm, 'אין אחראי'] }[S.by];
    const DM = cnt(C, DIM[0]), dMi = mostly(DM.get('-')?.[0] || 0, C.length) ? DM.get('-')[0] : 0; if (dMi) DM.delete('-');
    const split = `<div class="sx-by">${seg('by', BY, S.by, 'פילוח לפי')}</div>` + (dMi ? gapRow({ key: S.by, n: dMi, href: all({ [S.by]: '-' }), text: `ל${dMi === 1 ? 'ליד אחד' : `-${n_(dMi)} לידים`} ${DIM[2]}` }) : '')
      + (DM.size ? bars(S.by, ord(DM).map(([v, [n, w]]) => ({ v, label: DIM[1](v), n, small: w, cls: v === '-' ? 'unk' : '', href: all({ [S.by]: v }), aria: `${DIM[1](v)}: ${n} לידים, ${w} זכיות` })), { more: lim(S.by) }) : dMi ? '' : nil());

    const RO = [...REGIONS, '-'].filter(v => v === S.r || L.some(o => reg(o) === v)).map(v => [v, rl(v)]), OO = [...new Set(L.map(own))].map(v => [v, nm(v)]).sort((a, b) => a[1].localeCompare(b[1], 'he'));
    box.innerHTML = `<div class="sx-an">${state}
      <div class="sx-anf">${seg('p', PERIODS, S.p, 'תקופה')}${pick('r', 'אזור', RO, S.r)}${pick('o', 'אחראי', OO, S.o)}</div>
      <div class="sx-ang">${panel('funnel', 'משפך', fnl, { sub: S.p === 'all' ? '' : 'רק מי שנפתח בתקופה' })}
      ${panel('st', 'איפה נתקעים עכשיו', time, { sub: legend2('ימים בשלב', 'לידים') })}
      ${panel('trend', 'חודש אחרי חודש', sum + trendBox(SER), { w: 'w6' })}
      ${panel('lr', 'למה הפסדנו', loss, { sub: LO.length ? nW(LO.length, 'הפסד אחד', 'הפסדים') : '' })}
      ${panel('by', 'לידים לפי', split, { sub: legend2('נפתחו', 'זכו מהם') })}</div>
      <a class="sx-gapr" href="#/sales/health" data-health><span class="k">צפי רבעון, היגיינה והצעות ממורנינג</span><span class="go">${icon('chev', 14)}</span></a></div>`;

    if (!M.includes(MO)) MO = M[M.length - 1];
    trend($('[data-pnl=trend]', box), { M, S: SER, cur: MO, label: 'לידים לפי חודש', onPick: m => { MO = m; trackAct('sales:stats-month'); },
      tip: m => SER.map(s => ({ k: s.k, label: s.label, n: s.vals[M.indexOf(m)], href: href({ g: 'all', mo: m, ev: s.k }) })),
      extra: nod ? `<a class="sx-tpl nod" data-tip-ev="nod" data-n="${nod}" href="${href({ g: 'all', mo: '-', ev: 'd' })}">סגירות בלי תאריך ${n_(nod)}</a>` : '' });
    const set = (k, v) => { S[k] = v; const u = new URLSearchParams(); u.set('p', S.p); for (const x of ['r', 'o']) if (S[x]) u.set(x, S[x]); if (S.by !== 'r') u.set('by', S.by); share(S); replaceHash('#/sales/stats/' + u.toString(), false); draw(); trackAct('sales:stats-filter'); };
    $$('[data-p]', box).forEach(b => b.onclick = () => set('p', b.dataset.p));
    $$('[data-by]', box).forEach(b => b.onclick = () => set('by', b.dataset.by));
    $$('[data-sf]', box).forEach(s => s.onchange = () => set(s.dataset.sf, s.value));
    $$('[data-more]', box).forEach(b => b.onclick = () => { OPEN.add(b.dataset.more); draw(); });
  };
  share(S); draw(); onResize(box, draw);
}
