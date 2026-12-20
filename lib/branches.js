// מפת הענפים (rc185, מהדורת מכירות 4): מקור אחד שממנו נבנים מסך ההנהלה, לשונית "ענפים" בטלפון, הסרגל במחשב ו"עוד" של השותפים.
// כל ענף: מפתח, שם, אייקון, מי רואה (נוחות בלבד, ההגנה ב-RLS / בשער של app.js), מסך הבית שלו, המסכים שבתוכו, והנתיבים ששייכים אליו.
// "לקוחות" אינו ענף: כרטיס משותף (ADR 0014). משימות, הודעות, מרכז ידע והגדרות = רוחביים. "מערכת" (הרשאות, פעילות) = בהגדרות.
import { can, isManager, isPartner, seesMoney } from './core.js';

const wide = () => innerWidth >= 768;
// [href, שם, אייקון, מי רואה]
export const BRANCHES = [
  { k: 'sales', t: 'מכירות', ic: 'activity', ok: isPartner, home: '#/sales',
    items: [['#/sales', 'לידים והצעות', 'activity'], ['#/bids', 'מכרזים ומענקים', 'report'], ['#/decks', 'מצגות', 'send']],
    routes: ['sales', 'opp', 'bids', 'decks'] },
  { k: 'ops', t: 'תפעול ופרויקטים', ic: 'folder', ok: isManager, home: '#/ops',
    items: [['#/ops', 'בית התפעול', 'home'], ['#/dispatch', 'לו״ז ושיבוץ', 'calendar'], ['#/projects', 'פרויקטים', 'folder', () => can('projects')], ['#/specs', 'אפיונים', 'clipboard', () => can('specs')],
      ['#/live', 'מגדל פיקוח', 'map'], ['#/desk', 'שולחן ניהול', 'clipboard', wide]],
    routes: ['ops', 'dispatch', 'schedule', 'today', 'wizard', 'projects', 'p', 'day', 'plan', 'visit', 'signoff', 'summary', 'reports', 'master-report', 'client-report', 'live', 'desk', 'specs', 'site', 'b'] },
  { k: 'money', t: 'כסף', ic: 'cash', ok: () => isPartner() && seesMoney(), home: '#/expenses',
    items: [['#/cash', 'תזרים', 'cash'], ['#/expenses', 'הוצאות', 'receipt'], ['#/costs', 'עלויות', 'cash'], ['#/pcost', 'שיוך עלויות', 'receipt']],
    routes: ['costs', 'cash', 'pcost'] },   // #/expenses = גם "ההוצאות שלי" של כל עובד: לא משויך לענף
  { k: 'people', t: 'אנשים', ic: 'team', ok: isManager, home: '#/attendance',
    items: [['#/attendance', 'נוכחות', 'team'], ['#/staff', 'עובדים', 'users'], ['#/requests', 'בקשות מהצוות', 'send']],
    routes: ['attendance', 'staff', 'files'] },
  { k: 'fleet', t: 'צי וציוד', ic: 'drone', ok: () => can('equipment'), home: '#/equipment',
    items: [['#/equipment', 'רחפנים וציוד', 'drone']], routes: ['equipment'] },
  { k: 'purchase', t: 'רכש ומלאי', ic: 'cart', ok: () => can('purchase'), home: '#/purchase',
    items: [['#/purchase', 'מלאי ורכש', 'cart']], routes: ['purchase'] },
  { k: 'safety', t: 'בטיחות ורגולציה', ic: 'shield', ok: isManager, home: '#/compliance',
    items: [['#/compliance', 'תוקף ותעודות', 'shield']], routes: ['compliance'] },
];
// הענפים שמותרים למשתמש, עם המסכים שמותרים לו בתוך כל אחד
export const myBranches = () => BRANCHES.filter(b => b.ok()).map(b => ({ ...b, items: b.items.filter(i => !i[3] || i[3]()) }));
// לאיזה ענף שייך נתיב (#/p/… → ops). null = רוחבי / אישי
export const branchOf = h => { const k = String(h || '').replace(/^#\/?/, '').split('/')[0]; return BRANCHES.find(b => b.routes.includes(k)) || null; };
// כל ה-href שנמצאים בתוך ענף (התפריט של השותף לא מכפיל אותם)
export const branchHrefs = () => new Set(BRANCHES.flatMap(b => b.items.map(i => i[0])));
