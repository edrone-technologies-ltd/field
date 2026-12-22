// 493: "הקיצורים שלך" בבית: עד ארבעה מסכים שהאדם הזה פותח הכי הרבה, ושאינם כבר בסרגל התחתון. נלמד לבד, אין מה להגדיר.
// מסך שאין לו כאן שם לא מוצג. ההרשאה: מי שלא היה במסך לא יקבל אליו קיצור, והשער של app.js חל כרגיל
import { sb, state, $$, esc, icon } from './core.js';
const NAME = { sales: ['לידים', 'activity'], 'sales/funnel': ['משפך', 'activity'], 'sales/quotes': ['הצעות', 'report'], 'sales/team': ['צוות מכירות', 'users'], 'sales/leads': ['כל הלידים', 'activity'], 'sales/bank': ['בנק לידים', 'folder'],
  specs: ['אפיונים', 'clipboard'], projects: ['פרויקטים', 'folder'], dispatch: ['שיבוץ', 'calendar'], schedule: ['לו״ז', 'calendar'], tasks: ['משימות', 'check'], decks: ['מצגות', 'send'], cash: ['תזרים', 'cash'], 'cash/bank': ['בנק', 'cash'], 'cash/meet': ['פגישת יום שני', 'calendar'],
  equipment: ['ציוד', 'drone'], expenses: ['הוצאות', 'receipt'], purchase: ['מלאי ורכש', 'cart'], clients: ['לקוחות', 'folder'], attendance: ['נוכחות', 'team'], compliance: ['תוקף ותעודות', 'shield'], live: ['מגדל פיקוח', 'map'], money: ['כסף להיכנס', 'cash'], bids: ['מכרזים', 'report'],
  costs: ['עלויות', 'cash'], ops: ['תפעול', 'home'], sreq: ['בקשות סיור', 'clipboard'], issues: ['תקלות', 'alert'], reports: ['דוחות', 'report'] };
const CK = () => 'edrone-short:' + (state.user?.id || '');
const pick = L => { const nav = new Set($$('#tabbar a').map(a => (a.getAttribute('href') || '').replace(/^#\/?/, ''))), got = new Set(), out = [];
  for (const x of L || []) { const k = x.r; if (!NAME[k] || nav.has(k) || got.has(NAME[k][0])) continue; got.add(NAME[k][0]); out.push(k); if (out.length === 4) break; }
  return out.length > 1 ? out : []; };
export async function shortcuts(anchor) {
  if (!anchor) return;
  const el = document.createElement('nav'); el.className = 'sc'; el.setAttribute('aria-label', 'הקיצורים שלך'); el.hidden = true; anchor.after(el);
  const paint = L => { const K = pick(L); el.hidden = !K.length; el.innerHTML = K.map(k => `<a class="sc-a" href="#/${k}">${icon(NAME[k][1], 20)}<span>${esc(NAME[k][0])}</span></a>`).join(''); };
  try { paint(JSON.parse(localStorage.getItem(CK()) || 'null')); } catch { /* */ }
  const { data, error } = await sb.rpc('my_shortcuts').then(r => r, e => ({ error: e })); if (error || !Array.isArray(data) || !el.isConnected) return;
  try { localStorage.setItem(CK(), JSON.stringify(data)); } catch { /* */ } paint(data);
}
