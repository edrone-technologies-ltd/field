// תזרים · לוח שנה (17/12, החלופה שגל בחר מ-v3): כל יום משבצת בצבע לפי היתרה בסוף היום מול הקו שהמסך מציג.
// צד לקוח בלבד: הכל מתוך C.model (אותם days / lines / low שהגרף משתמש בהם). שום מספר לא מחושב אחרת.
// הקו = רצפת השבוע ב-model (weeks[].floor): הקו האדום של המנוע, או "הקו שלי" שנגרר, או סוף המסגרת בתצוגת חשבון.
// שלושה מצבים: מתחת לקו (אדום, כהה = עמוק יותר) · מעל הקו אבל במינוס בבנק · יש כסף בבנק (ומעל הקו).
import { esc, HE_D1 } from './core.js';
import * as C from './cash.js';

const { money, D } = C;
const MON = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const wd = s => new Date(s + 'T12:00:00Z').getUTCDay();
const pad = n => String(n).padStart(2, '0');

// מצב יום: gap = נזיל פחות רצפת השבוע (כמו above_floor), bal = יתרה בבנק (נזיל פחות המסגרת)
export function zone(x, floor, lim) {
  const gap = x.liq - floor, bal = x.liq - lim;
  return { gap, bal, z: gap < 0 ? 'bad' : bal >= 0 ? 'ok' : 'mid' };
}
// מילים לפי מה שנמדד: בתצוגת חשבון הקו = סוף המסגרת
export function words(kind) {
  if (kind === 'acct') return { line: 'סוף המסגרת', ok: 'יש כסף', mid: 'בתוך המסגרת', bad: 'חורגים מהמסגרת',
    above: g => `נשארו ${money(g)} עד סוף המסגרת`, below: g => `חורגים מהמסגרת ב-${money(g)}`, back: 'חוזרים למסגרת', never: 'לא חוזרים למסגרת' };
  const line = kind === 'mine' ? 'הקו שלך' : 'הקו האדום';
  const toLine = kind === 'mine' ? 'לקו שלך' : 'לקו האדום';   // ל+ה = ל (לא "להקו")
  return { line, ok: 'יש כסף בבנק', mid: `במינוס, מעל ${line}`, bad: `מתחת ${toLine}`,
    above: g => `${money(g)} מעל ${line}`, below: g => `${money(g)} מתחת ${toLine}`, back: `חוזרים מעל ${line}`, never: `לא חוזרים מעל ${line}` };
}

// הנתונים ללוח: ימים מתחילת השבוע הנוכחי עד סוף התחזית, עם מצב ועומק
export function calDays(m, { today, lim }) {
  const fl = i => Number(m.weeks[m.days[i].wi]?.floor) || 0;
  const days = m.days.map((x, i) => ({ ...x, i, ...zone(x, fl(i), lim), past: x.d < today }));
  const deep = Math.max(1, ...days.filter(x => !x.past && x.z === 'bad').map(x => -x.gap));
  for (const x of days) x.lv = x.z !== 'bad' ? 0 : Math.min(4, 1 + Math.floor(-x.gap / deep * 4 - 1e-9));
  return days;
}

// משפט אחד: היום מול הקו · מתי הכי קשה וכמה חסר · מתי חוזרים
export function sentence(days, m, { today, w }) {
  const fut = days.filter(x => !x.past), t = fut[0], lo = days.find(x => x.d === m.low.date) || fut.reduce((a, b) => b.gap < a.gap ? b : a, t);
  if (!t) return '';
  const when = d => d === today ? 'היום' : `ב${C.dow(d) === 'שבת' ? 'שבת' : `יום ${C.dow(d)}`} ${D(d)}`;
  const s = [`היום ${t.gap < 0 ? w.below(-t.gap) : w.above(t.gap)}.`];
  if (lo.gap < 0) {
    s.push(`הכי קשה ${when(lo.d)}: <b class="bad">חסרים ${money(-lo.gap)}</b>.`);
    const back = fut.find(x => x.d > lo.d && x.gap >= 0);
    s.push(back ? `${w.back} ${when(back.d)}.` : `עד ${D(fut[fut.length - 1].d)} ${w.never}.`);
  } else s.push(`הכי צפוף ${when(lo.d)}: ${w.above(lo.gap)}.`);
  return s.join(' ');
}

const bg = x => x.past ? '' : 'z-' + x.z + (x.z === 'bad' ? ' l' + x.lv : '');
const zt = (x, w) => x.z === 'ok' ? w.ok : x.z === 'mid' ? w.mid : w.bad;

// מקרא: רק המצבים שמופיעים בטווח, והקו עם הערך שלו (כמו התווית בגרף)
export function legend(days, w, lineVal) {
  const has = z => days.some(x => !x.past && x.z === z);
  const lv = lineVal == null ? '' : ` <bdi dir="ltr" class="num">${lineVal < 0 ? '−' : ''}₪${C.K(lineVal)}</bdi>`;
  const it = [has('ok') && `<span><i class="cc-sw z-ok"></i>${w.ok}</span>`, has('mid') && `<span><i class="cc-sw z-mid"></i>${w.mid}</span>`,
    has('bad') && `<span><i class="cc-sw z-bad l1"></i><i class="cc-sw z-bad l4 cc-sw2"></i>${w.bad}${lv}<small>כהה = יותר</small></span>`].filter(Boolean).join('');
  return `<div class="cc-leg">${it}</div><div class="cc-leg"><span><i class="cc-dot in"></i>נכנס כסף</span><span><i class="cc-dot out"></i>יוצא כסף</span><span><i class="cc-sw now"></i>היום</span></div>`;
}

// חודשים: מהשבוע של היום עד סוף התחזית. שורת השבוע הראשונה מתחילה ביום ראשון של השבוע הנוכחי
export function months(days, m, { today, w, sel }) {
  const first = days[0].d, last = days[days.length - 1].d, by = new Map(days.map(x => [x.d, x]));
  const out = []; let y = +first.slice(0, 4), mo = +first.slice(5, 7);
  while (`${y}-${pad(mo)}` <= last.slice(0, 7)) {
    const k = `${y}-${pad(mo)}`, nd = new Date(Date.UTC(y, mo, 0)).getUTCDate(), m1 = `${k}-01`, mN = `${k}-${pad(nd)}`;
    const start = first > m1 ? first : m1, end = last < mN ? last : mN;
    const lowM = days.filter(x => !x.past && x.d >= start && x.d <= end).reduce((a, b) => !a || b.bal < a.bal ? b : a, null);
    let cells = HE_D1.map((t, i) => `<span class="cc-dw${i >= 5 ? ' we' : ''}" aria-hidden="true">${t}</span>`).join('');
    for (let i = 0; i < wd(start); i++) cells += '<span></span>';
    const rowEnd = C.addDays(end, 6 - wd(end)), stop = rowEnd.slice(0, 7) === k ? rowEnd : mN;
    for (let d = start; d <= stop; d = C.addDays(d, 1)) {
      const x = by.get(d), n = +d.slice(8), we = wd(d) >= 5 ? ' we' : '';
      if (!x) { cells += `<span class="cc-d off${we}" aria-hidden="true"><span class="num">${n}</span></span>`; continue; }
      const lo = d === m.low.date, tod = d === today;
      const lbl = `${C.dow(d)} ${C.D(d).replace(/<[^>]+>/g, '')}. בסוף היום ${C.K(x.bal) === '0' ? '0' : (x.bal < 0 ? 'מינוס ' : '') + '₪' + C.K(x.bal)}. ${x.past ? 'עבר' : zt(x, w)}${x.in ? '. נכנס כסף' : ''}${x.out ? '. יוצא כסף' : ''}`;
      cells += `<button type="button" class="cc-d ${bg(x)}${we}${tod ? ' now' : ''}${x.past ? ' past' : ''}${lo ? ' low' + (x.gap < 0 ? ' lneg' : '') : ''}${sel === d && !tod ? ' sel' : ''}" data-cd="${d}" data-bal="${Math.round(x.bal)}" data-z="${x.z}" aria-label="${esc(lbl)}">`
        + `<span class="num">${n}</span>${lo ? '<span class="cc-flag">הכי נמוך</span>' : ''}<span class="cc-dots">${x.in ? '<i class="in"></i>' : ''}${x.out ? '<i class="out"></i>' : ''}</span></button>`;
    }
    out.push(`<section class="cc-mon" aria-label="${MON[mo - 1]} ${y}"><h3>${MON[mo - 1]} <bdi dir="ltr" class="num">${y}</bdi>${lowM ? `<small>הכי נמוך ${money(lowM.bal)}</small>` : ''}</h3><div class="cc-grid">${cells}</div></section>`);
    if (++mo > 12) { mo = 1; y++; }
  }
  return `<div class="cc-mons">${out.join('')}</div>`;
}

// הגיליון של יום: יתרה בסוף היום, מצב מול הקו, ושורות התנועות (שם, סוג, סכום; "לא בטוח" לתקבול בהערכה)
export const unsure = l => l.dir === 'in' && (l.confidence === 'estimated' || !!l.estimate || !!l.at_risk);
export function dayRows(lines) {
  return lines.map(l => { const k = C.kindOf(l), amt = l.dir === 'in' ? Number(l.amount) : -Number(l.amount);
    const typ = [C.GLYPH_NAME[k], C.CONF[l.confidence]].filter(Boolean).join(' · ');
    return `<button type="button" class="cc-ev${amt > 0 ? ' in' : ''}${l.moved ? ' moved' : ''}" data-cl="${esc(l.id)}" data-amt="${Math.round(amt)}">`
      + `<span class="cc-ic ${k}" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24"><path d="${C.GLYPH[k]}"/></svg></span>`
      + `<span class="grow"><b>${esc(l.label)}${unsure(l) ? '<span class="cc-tag maybe">לא בטוח</span>' : ''}${l.moved ? '<span class="cc-tag moved">זז</span>' : ''}</b><small>${typ}</small></span>`
      + `<span class="cs-amt">${C.ils(amt, true)}</span></button>`; }).join('');
}
