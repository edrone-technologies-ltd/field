// השלמת כתובת תוך כדי הקלדה (אביחי 20/12: "שתמיד יהיה מחובר"): מאגר הרחובות הרשמי של ישראל (data.gov.il) בתוך האפליקציה.
// מיידי, עובד בלי קליטה, ושום דבר לא נשלח החוצה בזמן ההקלדה. קניונים ובניינים בשם: lib/place.js מוסיף ממפות, כשיש קליטה.
// עדכון המאגר: scripts/streets.py
let P = null;
export const norm = t => String(t || '').replace(/["״'׳`]/g, '').replace(/[-־–,./()]/g, ' ').replace(/\s+/g, ' ').trim();
// ערים גדולות קודם, כשכמה ערים מתאימות לאותו רחוב
const BIG = ['תל אביב - יפו', 'ירושלים', 'חיפה', 'באר שבע', 'ראשון לציון', 'פתח תקווה', 'אשדוד', 'נתניה', 'חולון', 'בני ברק', 'רמת גן', 'אשקלון', 'רחובות', 'בת ים', 'בית שמש', 'כפר סבא', 'הרצליה', 'חדרה', 'מודיעין-מכבים-רעות', 'רמלה', 'לוד', 'נצרת', 'רעננה', 'הוד השרון', 'גבעתיים', 'קרית גת', 'נתיבות', 'אופקים', 'עפולה', 'עכו', 'אילת', 'נהרייה', 'דימונה', 'יבנה', 'אור יהודה', 'נס ציונה', 'עומר', 'קיסריה'];
export const cityName = c => c === 'תל אביב - יפו' ? 'תל אביב' : c;
const SKIP = new Set(['רחוב', 'רח', 'שדרות', 'שד', 'דרך', 'ישראל']);
export const loadStreets = () => P ||= fetch('data/streets.json').then(r => { if (!r.ok) throw new Error('streets'); return r.json(); }).then(D => {
  const rank = new Map(BIG.map((c, i) => [c, i])), S = [], C = [];
  for (const [c, v] of Object.entries(D)) { const cw = norm(c).split(' '), r = rank.has(c) ? rank.get(c) : 99; C.push({ c, cw, r }); for (const s of v ? v.split('|') : []) S.push({ s, c, sw: norm(s).split(' '), cw, r }); }
  return { S, C };
}).catch(e => { P = null; throw e; });

// מילה תואמת = תחילית. "ה" בתחילת מילה לא חובה
const pre = (w, q) => w.startsWith(q) || (w[0] === 'ה' && w.length > 2 && w.slice(1).startsWith(q));
export function suggest(DB, text, limit = 6) {
  const T = norm(text), num = (/(?:^|\s)(\d{1,4}[א-ת]?)(?=\s|$)/.exec(T) || [])[1] || '', Q = T.split(' ').filter(w => w && w !== num && !SKIP.has(w));
  if (!Q.length || Q.join('').length < 2) return [];
  const out = [];
  for (const x of DB.S) {
    let first = -1, st = 0, ct = 0, ok = true;
    for (const q of Q) { const i = x.sw.findIndex(w => pre(w, q)); if (i >= 0) { if (first < 0) first = i; st++; } else if (x.cw.some(w => pre(w, q))) ct++; else { ok = false; break; } }
    if (!ok || !st) continue;
    const full = x.sw.filter(w => !SKIP.has(w)).length;
    out.push({ x, k: (ct ? 0 : 20) + (first === 0 || SKIP.has(x.sw[0]) ? 0 : 8) + Math.abs(full - st) * 3 + Math.min(x.r, 40) / 10 + (Q.some(q => x.sw.includes(q)) ? 0 : 4) });
  }
  out.sort((a, b) => a.k - b.k || a.x.s.length - b.x.s.length || a.x.s.localeCompare(b.x.s, 'he'));
  return out.slice(0, limit).map(({ x }) => ({ street: x.s, city: cityName(x.c), num, text: `${x.s}${num ? ' ' + num : ''}, ${cityName(x.c)}` }));
}
