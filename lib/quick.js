// "לזרוק משימה": פענוח מקומי של קיצורים בטקסט (בלי LLM, בלי רשת). מודול טהור — נבדק ב-scripts/qa/quick_test.mjs
//   @טל → אחראי (שם פרטי / תחילית, מתוך המשתמשים הפעילים) · מחר / היום / מחרתיים / ראשון…שבת / 16/12 → מועד
//   ! / !! / !דחוף / דחוף! → דחוף (1) · #אסותא → לקוח לפי שם; בלי התאמה → תגית
// הטקסט נשאר כמו שהוקלד; כל קיצור מוחזר עם מיקומו (start/end), כדי שהסרת השבב תמחק אותו מהשדה. הכותרת = הטקסט בלי הקיצורים.

const TZ = 'Asia/Jerusalem';
export const DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// תאריך היום בישראל (YYYY-MM-DD), לא לפי השעון של המכשיר
export const ilToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const parts = s => s.split('-').map(Number);
const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.toISOString().slice(0, 10); };
export const addDays = (s, n) => { const [y, m, d] = parts(s); return iso(y, m, d + n); };
export const dowOf = s => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
// שעה בישראל → ISO (מתחשב בשעון קיץ): 08:00 ביום s
export function ilAt(s, hh = 8, mm = 0) {
  const [y, m, d] = parts(s);
  for (const off of [3, 2]) {
    const t = new Date(Date.UTC(y, m - 1, d, hh - off, mm));
    const h = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(t);
    if (h === hh) return t.toISOString();
  }
  return new Date(Date.UTC(y, m - 1, d, hh - 2, mm)).toISOString();
}
// היום בישראל של חותמת זמן
export const ilDay = ts => ts ? ilToday(new Date(ts)) : null;
// יום ראשון הבא (תחילת שבוע הבא)
export const nextWeek = today => addDays(today, 7 - dowOf(today) || 7);

const norm = s => String(s || '').replace(/[֑-ׇ]/g, '').replace(/["׳״'`]/g, '').trim().toLowerCase();
const PUNCT = /[,.;:)(?]+$/;

// day: "16/12", "16.12", "16/12/26", "16/12/2026" → התאריך הקרוב (שעבר → בשנה הבאה)
function numDate(tok, today) {
  const m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(tok); if (!m) return null;
  const d = +m[1], mo = +m[2]; if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  const [ty] = parts(today);
  let y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : ty;
  let r = iso(y, mo, d); if (+r.slice(8, 10) !== d) return null;   // 31/2
  if (!m[3] && r < today) r = iso(y + 1, mo, d);
  return r;
}
// מילה → מועד. תחיליות: ב / עד / יום (ביום ראשון, עד מחר, בראשון)
function wordDate(w, today) {
  const x = w.replace(/^(?:עד|ב)(?=.{3,})/, '');   // לא ל-: "לשני" = לאדם, לא ליום שני
  if (w === 'היום' || x === 'היום') return today;
  if (w === 'מחר' || x === 'מחר') return addDays(today, 1);
  if (w === 'מחרתיים' || x === 'מחרתיים') return addDays(today, 2);
  for (const cand of [w, x]) {
    const i = DOW.indexOf(cand);
    if (i >= 0) { const diff = (i - dowOf(today) + 7) % 7 || 7; return addDays(today, diff); }   // היום הוא ראשון → ראשון הבא
  }
  return null;
}

// people: [{ id, full_name }] (פעילים) · clients: [{ id, name }] · today: YYYY-MM-DD
export function parseQuick(text, { people = [], clients = [], today = ilToday() } = {}) {
  const src = String(text || '');
  const toks = [];
  const re = /\S+/g; let m;
  const words = []; while ((m = re.exec(src))) words.push({ w: m[0], start: m.index, end: m.index + m[0].length });
  const out = { title: '', assignee: null, due: null, priority: null, client: null, tags: [], tokens: toks };
  for (let i = 0; i < words.length; i++) {
    const { w, start } = words[i]; let end = words[i].end;
    const bare = w.replace(PUNCT, '');
    // דחוף
    if (/^!+$/.test(w) || /^!+דחוף!*$/.test(bare) || /^דחוף!+$/.test(bare)) { out.priority = 1; toks.push({ kind: 'priority', value: 1, raw: src.slice(start, end), start, end }); continue; }
    // אחראי
    if (bare.startsWith('@') && bare.length > 1) {
      const q = norm(bare.slice(1)), first = p => norm(String(p.full_name || '').split(/\s+/)[0]);
      let hits = people.filter(p => first(p) === q);
      if (!hits.length) hits = people.filter(p => first(p).startsWith(q));
      if (!hits.length) hits = people.filter(p => norm(p.full_name).split(/\s+/).some(x => x.startsWith(q)));
      if (hits.length > 1 && words[i + 1]) {   // "@טל ח" — שם משפחה מבחין בין שני טל
        const q2 = norm(words[i + 1].w.replace(PUNCT, ''));
        const narrowed = hits.filter(p => norm(p.full_name).split(/\s+/).slice(1).some(x => x.startsWith(q2)));
        if (narrowed.length === 1) { hits = narrowed; end = words[i + 1].end; i++; }
      }
      if (hits.length) {
        const p = hits.slice().sort((a, b) => String(a.full_name).localeCompare(String(b.full_name), 'he'))[0];
        out.assignee = { id: p.id, name: p.full_name };
        toks.push({ kind: 'person', value: p.id, label: p.full_name, raw: src.slice(start, end), start, end }); continue;
      }
      continue;   // בלי התאמה: נשאר בטקסט
    }
    // לקוח / תגית
    if (bare.startsWith('#') && bare.length > 1) {
      const name = bare.slice(1).replace(/_/g, ' '), q = norm(name);
      let c = clients.find(x => norm(x.name) === q) || clients.find(x => norm(x.name).startsWith(q)) || clients.find(x => norm(x.name).split(/\s+/).some(y => y.startsWith(q)));
      if (c) { out.client = { id: c.id, name: c.name }; toks.push({ kind: 'client', value: c.id, label: c.name, raw: bare, start, end: start + bare.length }); }
      else { if (!out.tags.includes(name)) out.tags.push(name); toks.push({ kind: 'tag', value: name, label: name, raw: bare, start, end: start + bare.length }); }
      continue;
    }
    // מועד: "יום ראשון" / "ביום ראשון" = שתי מילים
    if (/^(?:ב|עד )?יום$/.test(bare) && words[i + 1]) {
      const nx = words[i + 1].w.replace(PUNCT, ''), d = DOW.includes(nx) ? wordDate(nx, today) : null;
      if (d) { out.due = d; toks.push({ kind: 'due', value: d, raw: src.slice(start, start + (words[i + 1].start - start) + nx.length), start, end: words[i + 1].start + nx.length }); i++; continue; }
    }
    if (bare === 'עד' && words[i + 1]) {   // "עד מחר" / "עד 16/12"
      const nx = words[i + 1].w.replace(PUNCT, ''), d = numDate(nx, today) || wordDate(nx, today);
      if (d) { out.due = d; toks.push({ kind: 'due', value: d, raw: src.slice(start, words[i + 1].start + nx.length), start, end: words[i + 1].start + nx.length }); i++; continue; }
    }
    const d = numDate(bare, today) || wordDate(bare, today);
    if (d) { out.due = d; toks.push({ kind: 'due', value: d, raw: bare, start, end: start + bare.length }); continue; }
  }
  // מועד אחרון גובר — שבבים קודמים מאותו סוג מסומנים כמבוטלים (נשארים בטקסט)
  for (const k of ['due', 'person', 'priority', 'client']) {
    const same = toks.filter(t => t.kind === k); same.slice(0, -1).forEach(t => { t.dead = true; });
  }
  const live = toks.filter(t => !t.dead).sort((a, b) => b.start - a.start);
  let title = src; for (const t of live) title = title.slice(0, t.start) + title.slice(t.end);
  out.tokens = toks.filter(t => !t.dead).sort((a, b) => a.start - b.start);
  out.title = title.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '').trim();
  return out;
}

// הסרת קיצור מהטקסט (נגיעה בשבב)
export const dropToken = (text, t) => (text.slice(0, t.start) + text.slice(t.end)).replace(/\s{2,}/g, ' ').trim();

// מועד לשבב: "היום" / "מחר" / "יום שלישי" (השבוע) / "16.12"
export function dueLabel(d, today = ilToday()) {
  if (!d) return '';
  if (d === today) return 'היום';
  if (d === addDays(today, 1)) return 'מחר';
  const diff = Math.round((Date.UTC(...parts(d).map((v, i) => i === 1 ? v - 1 : v)) - Date.UTC(...parts(today).map((v, i) => i === 1 ? v - 1 : v))) / 864e5);
  if (diff > 1 && diff < 7) return 'יום ' + DOW[dowOf(d)];
  return `${+d.slice(8, 10)}.${+d.slice(5, 7)}`;
}
