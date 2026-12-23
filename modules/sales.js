// מנוע המכירות (ADR 0009, db/180+, אביחי 06/12): שותפים ואיש מכירות (db/188 my_sales_access).
// איש מכירות (rep): לידים בלבד, בלי מכרזים/מענקים, פתיחת פרויקט, פיילוט ואפיון. ליד חדש רק דרך rep_new_lead. השרת אוכף; כאן רק מסתירים
// שני אזורים (אביחי 06/12): "מכירות" (#/sales) = לידים בלבד, לאיש מכירות. "מכרזים ומענקים" (#/bids) = ברמת מנכ"ל.
// "מה מקדמים היום" = sales_today() מהשרת: לכל שורה למה עכשיו, מועד, אחראי ו-2–4 אפשרויות בלחיצה. כל פעולה = opp_act / opp_set_stage
// (רישום ביומן + משימת המשך אחת, בשרת). סכומים מגיעים רק מהשרת — לא מחושבים כאן. המערכת לא שולחת ללקוח כלום בעצמה: נוסח = העתקה,
// או "שלח בוואטסאפ" (203) שפותח wa.me עם הנוסח הממולא, והשליחה עצמה בלחיצה של המשתמש בוואטסאפ. בחזרה: "נשלח?" כן = כמו "סמנתי שנשלח".
// פונקציה שעוד לא קיימת בשרת → "לא זמין עדיין" (לא קריסה). בלי קליטה: opp_act נכנס לתור השליחה; שינוי שלב דורש קליטה (בדיקות השער).
import { facts, drill, drillText, lossLabels } from '../lib/salesfacts.js';
import { oppMoney } from '../lib/oppmoney.js';
import { oppEvents } from '../lib/oppev.js';   // 402: ציר הזמן דרך opp_events_read (בלי כסף לנציג בקרדיט)
import { hideMoneyText, sb, state, can, isPartner, isRep, hasSales, isAssigner, $, $$, esc, icon, toast, ask, confirmBox, sheet, dm, isoDay, backBtn, haptic, replaceHash, enqueue, cache, uid, timeAgo, pendingItems, signedUrls } from '../lib/core.js';
import { errText } from '../lib/audit.js';
import { projPhase } from '../lib/handoff.js';
import { addMic } from '../lib/mic.js';
import { liveList, liveLabels, defaults, onLists, loadLists, svcName } from '../lib/lists.js';   // 410
import * as CL from './calllog.js';   // 15/12: סיכומי שיחות
import * as TL from '../lib/timeline.js';
import { installGates, gateGuide } from '../lib/gates.js';   // 208: תוויות ושערים מטבלאות ההגדרה + גיליון "רק מה שחסר"

// ---------- מילון ----------
const TYPE = { lead: 'ליד', tender: 'מכרז', grant: 'מענק' };
const TYPES_PL = [['all', 'הכל'], ['lead', 'לידים'], ['tender', 'מכרזים'], ['grant', 'מענקים']];
// קודי השלב של ADR 0009 ה2 (db/185) + הקודים הישנים (db/180) עד שהמיגרציה רצה
const ALIAS = { lead: { spec: 'spec_done', pilot: 'pilot_wait', quote: 'quote_sent', submitted: 'quote_sent' }, tender: { quote: 'go', prep: 'go', hold: 'new' }, grant: { quote: 'preparing', prep: 'preparing', hold: 'new' } };
const norm = o => (ALIAS[o?.type || 'lead'] || {})[o?.stage] || o?.stage || 'new';
// אוצר מילים אחד לשלבים (סבב פישוט, 09/12): מקור האמת = opp_stage_defs במסד (lib/gates.js טוען ומעדכן את המילונים כאן במקום).
// הערכים למטה = עותק של המסד, רק לציור הראשון לפני שהטבלה נטענה. אין כאן מילים משלנו לשלב — לא בתגיות, לא בגיליונות ולא בלוח הבריאות
const ST = {
  lead: { new: 'ליד חדש', contact: 'בירור', survey_wait: 'סיור', spec_done: 'סיור · אפיון ✓', sub_quote: 'סיור · קבלן משנה',
    pilot_wait: 'פיילוט ממתין לאישור', pilot_ok: 'פיילוט מאושר', pilot_done: 'פיילוט בוצע', quote_sent: 'הצעה נשלחה', discuss: 'אישור / מו"מ',
    won: 'זכייה', handed: 'בתפעול', hold: 'בהמתנה', lost: 'הפסד / אין החלטה' },
  tender: { new: 'זוהה', verified: 'נבדק · Go/No-Go', go: 'Go · מגישים', no_go: 'No-Go', questions: 'Go · שאלות הבהרה', visit: 'Go · סיור קבלנים', submitted: 'הוגש', won: 'זכייה', handed: 'בתפעול', lost: 'לא זכינו' },
  grant: { new: 'לבחינה', preparing: 'בהכנה', submitted: 'הוגש', won: 'אושר', lost: 'נדחה / לא הוגש' },
};
// rc188 (db/320): ליד מוצג בשבעה מצבים (SDEF / STATE מהמסד, דרך lib/gates.js). הקוד המפורט נשאר בשורה ומוצג רק כתווית קטנה (SUBL) וביומן
const stDetail = (o, s = norm(o)) => (ST[o?.type] || ST.lead)[s] || s;
const stOf = (o, s = norm(o)) => (o?.type || 'lead') === 'lead' ? STATE[s] || '' : '';
const stName = (o, s = norm(o)) => SDEF[stOf(o, s)]?.label || stDetail(o, s);
const CLOSED = ['won', 'handed', 'lost', 'no_go'];
const isOpen = o => !CLOSED.includes(norm(o)) && norm(o) !== 'hold';
const stTone = o => { const s = norm(o); return ['won', 'handed'].includes(s) ? 'ok' : s === 'lost' || s === 'no_go' ? 'bad' : s === 'hold' ? 'warn' : s === 'new' ? '' : 'lime'; };
// עמודות הצנרת לפי סוג; אזורי שחרור בתחתית
const COLS = {
  lead: [['new', 'חדש', ['new']], ['contact', 'בבירור', ['contact', 'survey_wait', 'spec_done', 'sub_quote']], ['pilot_wait', 'בניסיון', ['pilot_wait', 'pilot_ok', 'pilot_done']],
    ['quote_sent', 'הצעה אצל הלקוח', ['quote_sent', 'discuss']]],   // rc188: עותק לציור ראשון. המקור: opp_state_defs (gates.js מחליף)
  tender: [['new', ST.tender.new, ['new']], ['verified', ST.tender.verified, ['verified']], ['go', ST.tender.go, ['go', 'questions']], ['visit', ST.tender.visit, ['visit']], ['submitted', ST.tender.submitted, ['submitted']]],
  grant: [['new', 'לבחינה', ['new']], ['preparing', 'בהכנה', ['preparing']], ['submitted', 'הוגש', ['submitted']]],
};
const DROPS = {
  lead: [['won', 'זכייה', 'חובה ראיה'], ['hold', 'נדחה', 'סיבה ותאריך חזרה'], ['lost', 'הפסד', 'סיבה מהרשימה']],
  tender: [['won', ST.tender.won, 'תוצאה רשמית'], ['no_go', ST.tender.no_go, 'חובה נימוק'], ['lost', ST.tender.lost, 'חובה זוכה בפועל']],
  grant: [['won', 'אושר', 'תוצאה רשמית'], ['lost', 'נדחה / לא הוגש', 'חובה סיבה']],
};
// rc188 (db/320): המעברים המותרים = opp_stage_moves במסד (אותה טבלה ש-opp_next_ok קורא). נטען ב-gates.js. בלי טבלה = בלי "העבר שלב" (מעבר דורש קליטה ממילא)
const MOVES = {};
// שבעת המצבים: SDEF = opp_state_defs · STATE = קוד מפורט → מצב · SUBL = תווית קטנה בתוך המצב. עותק לציור ראשון; gates.js מחליף מהמסד
const SDEF = { new: { label: 'חדש', short: 'חדש', open: true, manual: true, entry_stage: 'new' }, qualify: { label: 'בבירור', short: 'בירור', open: true, manual: true, entry_stage: 'contact' },
  trial: { label: 'בניסיון', short: 'ניסיון', open: true, manual: false, entry_stage: 'pilot_wait' }, quote: { label: 'הצעה אצל הלקוח', short: 'הצעה', open: true, manual: true, entry_stage: 'quote_sent' },
  won: { label: 'זכייה', short: 'זכייה', open: false, manual: true, entry_stage: 'won' }, hold: { label: 'נדחה', short: 'נדחה', open: false, manual: true, entry_stage: 'hold' },
  lost: { label: 'הפסד', short: 'הפסד', open: false, manual: true, entry_stage: 'lost' } };
const STATE = { new: 'new', contact: 'qualify', survey_wait: 'qualify', spec_done: 'qualify', sub_quote: 'qualify', pilot_wait: 'trial', pilot_ok: 'trial', pilot_done: 'trial',
  quote_sent: 'quote', discuss: 'quote', won: 'won', handed: 'won', hold: 'hold', lost: 'lost' };
const SUBL = { survey_wait: 'ממתין לסיור', spec_done: 'אפיון ✓', sub_quote: 'קבלן משנה', pilot_wait: 'ממתין לאישור', pilot_ok: 'מאושר', pilot_done: 'בוצע', discuss: 'מו"מ', handed: 'בתפעול' };
// ליד: יעד אחד לכל מצב (שלב הכניסה שלו, או היעד הראשון שנמצא בו). לא לאותו מצב, לא למצב שלא בוחרים ידנית (ניסיון: רק מכרטיס הניסיון)
const leadTargets = (from, list) => { const by = new Map();
  for (const t of list) { const st = STATE[t]; if (!st || st === STATE[from] || SDEF[st]?.manual === false) continue;
    if (!by.has(st) || t === SDEF[st]?.entry_stage) by.set(st, t); }
  return [...by.entries()].sort((a, b) => (SDEF[a[0]]?.sort ?? 0) - (SDEF[b[0]]?.sort ?? 0)).map(x => x[1]); };
const BOX_OK = ['new', 'contact', 'hold', 'lost'];   // 406: אב עם נכסים זז רק לשלבים האלה (השרת: a_opp_family)
const allowed = o => o?.box406 ? allowed0(o).filter(x => BOX_OK.includes(x)) : allowed0(o);
const allowed0 = o => { const s = norm(o), lead = (o.type || 'lead') === 'lead', raw = [...((MOVES[o.type || 'lead'] || {})[s] || [])], n = lead ? leadTargets(s, raw) : raw; if (s === 'hold' && o.hold_from && !n.includes(o.hold_from)) n.unshift(o.hold_from); return isRep() ? (['won', 'handed'].includes(s) ? [] : n.filter(x => x !== 'pilot_ok' && x !== 'spec_done' && (!REP_STG.has(x) || (s === 'hold' && x === o.hold_from)))) : n; };
// db/190: הצעות מחיר מוציא אביחי — איש מכירות לא מעביר לשלבי ההצעה ולא מזיז ליד שאושר (חזרה מהמתנה לשלב שממנו יצא — מותרת)
const REP_STG = new Set(['quote_sent', 'discuss', 'won', 'handed']);
const TRACK = {
  lead: [['new', 'חדש'], ['contact', 'בירור'], ['pilot_wait', 'ניסיון'], ['quote_sent', 'הצעה'], ['won', 'זכייה']],   // rc188: = opp_state_defs.short (gates.js מחליף)
  tender: [['new', 'זוהה'], ['verified', 'Go/No-Go'], ['go', 'מגישים'], ['visit', 'סיור'], ['submitted', 'הוגש'], ['won', 'זכייה']],
  grant: [['new', 'לבחינה'], ['preparing', 'בהכנה'], ['submitted', 'הוגש'], ['won', 'אושר']],
};
const TRACK_AT = { survey_wait: 'contact', spec_done: 'contact', sub_quote: 'contact', pilot_ok: 'pilot_wait', pilot_done: 'pilot_wait', discuss: 'quote_sent', handed: 'won', questions: 'go' };
const LOST_R = ['תזמון', 'תקציב', 'לא חזר', 'ספק אחר', 'לא מתאים'];
const SERVICES0 = ['שטיפת חזיתות', 'שטיפת חלונות', 'שטיפת גגות', 'שטיפת מתקנים', 'שילוט ושלטי חוצות', 'ניקוי בגובה', 'ניקוי אחרי בנייה', 'E-Vision'];
const QST = { draft: 'בהכנה', sent: 'נשלחה', waiting: 'ממתין לתשובה', approved: 'אושרה', rejected: 'נדחתה', cancelled: 'בוטלה' };
// rc188 (db/321): מצב הצעה מחושב (opp_quote_states). אף אחד לא מקליד אותו. בלי אדום: הוחלפה / נדחתה הן עובדה, לא תקלה
const QS7 = { draft: ['טיוטה', 'warn'], sent: ['נשלחה', ''], replaced: ['הוחלפה', 'muted'], approved: ['אושרה', 'ok'], rejected: ['נדחתה', ''] };
const qPill = x => { const [l, t] = QS7[x.qstate] || [QST[x.status] || x.status, x.status === 'approved' ? 'ok' : '']; return `<span class="pill ${t}">${esc(l)}</span>`; };
// תגית שלב = שם השלב מהמסד (ST). בלי קבוצות תצוגה נפרדות ("בטיפול" / "לא עכשיו" / "נסגר בזכייה" — הוסרו בסבב הפישוט)
const subOf = o => (o?.type || 'lead') === 'lead' ? SUBL[norm(o)] || '' : '';
const stTag = o => { const sub = subOf(o); return tag(stName(o) + (sub ? ' · ' + sub : '')); };   // 14/12: תג שלב נייטרלי (צבע = רק בעיה אמיתית)
// קודי המקור = חוזה 191 (rep_new_lead p_lead_source, check על opportunities.lead_source)
// 403: + טלפון. "לא ידוע · להשלמה" = רק השרת (ליד שהגיע ממאנדי / סריקה בלי מקור), לא בחירה
const LSRC = liveList('lead_source');   // 410: נערך ב-#/lists (lib/lists.js; הקבועים שם = בלי קליטה)
const LSRC_LBL = liveLabels('lead_source');
const srcMissing = o => !o.lead_source || o.lead_source === 'unknown';
const ORIGIN = [['self_sourced', 'הבאתי בעצמי'], ['pool', 'מהמאגר'], ['inbound', 'פנייה נכנסת']];
const ORIGIN_LBL = { self_sourced: 'הביא בעצמו', pool: 'מהמאגר', assigned_from_pool: 'מהמאגר', inbound: 'פנייה נכנסת' };
// טלפון ישראלי: +972 / 972 → 0, בלי רווחים ומקפים. מספר זר נשאר כמו שהוא
const telNorm = p => { const raw = String(p || '').trim(); if (!raw) return ''; const d = raw.replace(/[^\d+]/g, '');
  return /^\+?972/.test(d) ? '0' + d.replace(/^\+?972/, '').replace(/^0/, '') : d.startsWith('+') ? d : d.replace(/\D/g, ''); };
const LOG_K = [['call', 'שיחה'], ['meeting', 'פגישה'], ['note', 'הערה']];
// אירוע credit (191/191b): בהכנסה {insert, origin, credit_to, source} → "קרדיט: <שם> · <מקור>"; בשינוי {credit|origin|source: {from,to}}
const nmA = (A, u) => first((A || []).find(x => x.id === u)?.full_name);
const creditTxt = (d, body, nm) => {
  const was = (f, l) => f ? ` (היה ${l(f) || 'אחר'})` : '';
  const oL = x => ORIGIN_LBL[x] || x, sL = x => LSRC_LBL[x] || x;
  const who = u => nm(u) || (String(body || '').match(/^קרדיט:\s*([^·]+?)\s*(·|$)/) || [])[1] || 'אחר';
  if (d.insert) return [d.credit_to ? who(d.credit_to) : 'בלי קרדיט', d.origin ? oL(d.origin) : '', d.source ? 'מקור: ' + sL(d.source) : ''].filter(Boolean).join(' · ');
  const x = [d.credit ? `${d.credit.to ? nm(d.credit.to) || 'אחר' : 'בלי קרדיט'}${was(d.credit.from, nm)}` : '',
    d.origin && typeof d.origin === 'object' ? `${oL(d.origin.to) || 'ללא'}${was(d.origin.from, oL)}` : '',
    d.source && typeof d.source === 'object' ? `${d.credit || d.origin ? 'מקור הליד: ' : ''}${sL(d.source.to) || 'ללא'}${was(d.source.from, sL)}` : ''].filter(Boolean);
  return x.length ? x.join(' · ') : String(body || '').replace(/\s*→\s*/g, ' ← ');
};
const MON_HE = { 'Avihai Swisa': 'אביחי סויסה', 'Tal Hadar': 'טל חדר', 'Gal Hadar': 'גל חדר', 'Dima Soloduhin': 'דימה סולודוחין' };   // כותבי עדכונים שיובאו ב-26.11
const EV_K = { call: 'שיחה', meeting: 'פגישה', note: 'הערה', assign: 'אחראי', credit: 'קרדיט', stage: 'שלב', quote: 'הצעה', followup: 'משימה', outreach: 'פנייה' };

// ---------- עזרים ----------
const today = () => isoDay();
const plus = n => isoDay(new Date(Date.now() + n * 864e5));
const plusM = n => { const d = new Date(); d.setMonth(d.getMonth() + n); return isoDay(d); };
// rc182 (260): קצב מעקב הצעה — 7 / 14 / 21 יום מהשליחה, אחרי זה כל שבוע (כמו opp_quote_cadence בשרת, בלי התאמה ליום עבודה)
const QSTG = new Set(['quote_sent', 'discuss']);
const qCad = sent => { const t = today(), s0 = sent ? day10(sent) : ''; if (!s0) return plus(7);
  const add = (d, n) => isoDay(new Date(new Date(d + 'T12:00:00').getTime() + n * 864e5));
  return [7, 14, 21].map(n => add(s0, n)).find(d => d > t) || plus(7); };
// rc182 (261): "נדחה" — סיבה ותאריך חזרה (ינואר = תחילת השנה הבאה, למשל "תקציב 2027")
const HOLD_R = [['תקציב', 'תקציב'], ['תזמון', 'תזמון'], ['לא עכשיו', 'לא עכשיו']];
const HOLD_D = [['1', 'בעוד חודש'], ['3', 'בעוד 3 חודשים'], ['jan', 'ינואר']];
const holdDay = v => v === 'jan' ? `${new Date().getFullYear() + 1}-01-04` : /^\d+$/.test(v) ? plusM(+v) : v;
const day10 = d => String(d || '').slice(0, 10);
const daysTo = d => Math.round((new Date(day10(d) + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return isoDay(d); };
const nis = v => v == null || v === '' ? '' : '₪' + Math.round(Number(v)).toLocaleString('he-IL');
const amt = v => v == null || v === '' ? '' : `<bdi dir="ltr" class="sx-n">${nis(v)}</bdi>`;
const num = s => `<bdi dir="ltr" class="sx-n">${esc(s)}</bdi>`;
const dmn = d => d ? num(dm(day10(d))) : '';
const short = t => String(t || '').split(':')[0].trim();
const local = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? '0' + d.slice(3) : d; };
const intl = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('972') ? d : d.replace(/^0/, '972'); };
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const letter = n => first(n).slice(0, 1) || '?';
const isAdmin = () => hasSales();   // שותף או איש מכירות (my_sales_access), לא כל admin
// מה שנשאר לשותפים (db/188): פתיחת פרויקט, אישור/דחיית פיילוט, סיור אפיון ואפיון
const REP_NO = new Set(['approve_pilot', 'reject_pilot', 'open_spec', 'set_stage:handed', 'set_stage:pilot_ok', 'stage:handed', 'stage:pilot_ok',
  'quote_draft', 'set_stage:quote_sent', 'set_stage:discuss', 'set_stage:won', 'stage:quote_sent', 'stage:discuss', 'stage:won']);   // db/190: הצעות — אביחי
const repCut = O => isRep() ? O.filter(x => !REP_NO.has(String(x.code))) : O;
const me = () => state.user?.id;
// מדידת שימוש (14 יום, ביקורת UX): שם פעולה קצר ל-app_events דרך lib/track.js. הלשוניות עצמן כבר נמדדות כ-view (replaceHash → hashchange)
const trackAct = n => import('../lib/track.js').then(m => m.act(n)).catch(() => {});
const wide = () => document.body.classList.contains('ws');   // רשימה+פירוט רק במעטפת המחשב (שותפים). בלי מעטפת התוכן ברוחב 760: רשימה מלאה
// מועד יחסי: "באיחור יומיים" / "היום" / "מחר" / "בעוד 3 ימים"
const rel = d => { if (!d) return ''; const n = daysTo(d); return n < -1 ? `באיחור ${-n} ימים` : n === -1 ? 'באיחור יום' : n === 0 ? 'היום' : n === 1 ? 'מחר' : `בעוד ${n} ימים`; };
const relTone = d => { if (!d) return ''; const n = daysTo(d); return n < 0 ? 'bad' : n === 0 ? 'warn' : ''; };
const NOFN = e => !!e && (/^(PGRST202|PGRST205|42883|42P01)$/.test(String(e.code || '')) || /could not find the (function|table)|does not exist|schema cache/i.test(String(e.message || '')));
const NA = 'לא זמין עדיין · השרת עוד לא עודכן';
const PEN = 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4';
const av = (name, cls = '') => name ? `<span class="sx-av ${cls}" title="${esc(name)}">${esc(letter(name))}</span>` : `<span class="sx-av none ${cls}" title="בלי אחראי">?</span>`;
const tag = (t, cls = '') => `<span class="sx-tag ${cls}">${esc(t)}</span>`;
// קישור מנתונים (url מקליטה / מקור): רק http(s). javascript: וכל סכמה אחרת ← '#'
const safeHref = u => /^https?:\/\//i.test(String(u ?? '').trim()) ? esc(String(u).trim()) : '#';
// "לא ליצור קשר" (db/186 opp_dnc): בלי נוסחים להעתקה
const noTpl = (O, dnc) => dnc ? O.filter(x => !String(x.code).startsWith('copy_template')) : O;
const DNC_CHIP = () => tag('לא ליצור קשר', 'bad');
const typeTag = t => tag(TYPE[t] || 'ליד', t === 'tender' ? 'blue' : t === 'grant' ? 'vio' : '');

// אחראים: sales_owners() (db/188) = שותפים ואנשי מכירות. איש מכירות רק לליד. שרת בלי 188: admin פעילים כמו קודם
let ADMINS = null;
async function admins(type = null) {
  if (!ADMINS) {
    const r = await sb.rpc('sales_owners');
    if (!r.error && Array.isArray(r.data)) ADMINS = r.data.map(x => ({ id: x.user_id, full_name: x.full_name, kind: x.kind }));
    else { const { data } = await sb.from('profiles').select('id,full_name').eq('role', 'admin').eq('is_active', true).order('full_name');
      ADMINS = (data || []).filter(a => !/^zz/i.test(a.full_name || '') || /^zz/i.test(state.profile?.full_name || '')).map(a => ({ ...a, kind: 'partner' })); }
  }
  return type && type !== 'lead' ? ADMINS.filter(a => a.kind !== 'rep') : ADMINS;
}
let SERVICES = null;
onLists(() => { SERVICES = null; TPLS = null; });   // 410: הרשימות נערכו
async function services() {
  if (SERVICES) return SERVICES;
  const { data, error } = await sb.from('service_catalog').select('name,active,sort').eq('active', true).order('sort');
  SERVICES = !error && data?.length ? data.map(x => x.name) : SERVICES0; return SERVICES;
}
const deny = el => { el.innerHTML = `<header class="phead">${backBtn('#/')}</header><div class="empty-line">המסך הזה להנהלה בלבד</div>`; };

// ---------- שרת ----------
async function rpc(fn, args) {
  if (!navigator.onLine) return { offline: true };
  const { data, error } = await sb.rpc(fn, args);
  return { data, error, nofn: NOFN(error) };
}
// פעולה מהשורה/מהכרטיס. ck = אידמפוטנטיות (opp_act בודק opp_events.data->>'ck'): שליחה חוזרת מהתור לא נרשמת פעמיים
async function sendAct(id, action, payload = {}) {
  const p = { ...payload, ck: payload.ck || uid() };
  const args = { p_opp: id, p_action: action, p_payload: p };
  if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'opp_act', args }); return { queued: true }; }
  const r = await rpc('opp_act', args);
  if (r.nofn && action === 'assign') return legacyAssign(id, p);   // עד שהשרת מעודכן: אחראי ופעולה הבאה כמו היום
  if (r.nofn) return { nofn: true };
  if (r.error) return { error: r.error };
  if (r.data?.ok === false || r.data?.missing?.length) return { missing: r.data.missing || [], ck: p.ck };
  return { ok: true, data: r.data };
}
// גיליון שצריך להיפתח שוב עם שגיאות שדה כשהשרת החזיר missing (לפי ck של הקריאה)
const RETRY = new Map();
// בלי שרת מעודכן בלבד (opp_act חסר): אחראי ופעולה הבאה בשדות רגילים. לא נוגע בשלב
async function legacyAssign(id, p) {
  const patch = {}; if (p.owner) patch.owner_id = p.owner; if (p.next) patch.next_action = p.next; if (p.date) patch.next_action_at = p.date;
  const { error } = await sb.from('opportunities').update(patch).eq('id', id);
  return error ? { error } : { ok: true };
}
async function sendStage(id, to, payload = {}) {
  if (!navigator.onLine) return { offline: true };
  const r = await rpc('opp_set_stage', { p_opp: id, p_stage: to, p_payload: payload });
  if (r.nofn) return { nofn: true };
  if (r.error) return { error: r.error };
  if (r.data?.ok === false || r.data?.missing?.length) return { missing: r.data.missing || [] };
  return { ok: true, data: r.data };
}
// תשובה שלא הצליחה → הסבר אחד ברור
function explain(res, ctx) {
  if (res.queued) { toast('נשמר · יישלח כשתחזור קליטה', 2600); return true; }
  if (res.ok) return true;
  if (res.offline) toast('העברת שלב דורשת קליטה', 2600, 'error');
  else if (res.nofn) toast(NA, 2600);
  else if (res.missing?.some(m => MISS_TOAST[m?.code || m])) { const m = res.missing.find(x => MISS_TOAST[x?.code || x]), k = m?.code || m; toast(CALM.has(k) ? (m?.label || MISS_TOAST[k]) : MISS_TOAST[k], 2800, CALM.has(k) ? 'light' : 'error'); }
  else if (avihaiOnly(res.error)) toast(MISS_TOAST.quotes_avihai_only, 2800, 'light');
  else if (res.missing && RETRY.has(res.ck)) { const f = RETRY.get(res.ck); RETRY.delete(res.ck); f(res.missing); }
  else if (res.missing) gateSheet(ctx, res.missing, res.to);
  else if (res.error) toast(errText(res.error, 'לא נשמר'), 3000, 'error');
  return false;
}

// ---------- ביטול 8 שניות: הקריאה יוצאת רק אחרי ההשהיה; יציאה מהמסך שולחת מיד ----------
const PENDING = new Map();
const flushPending = () => { for (const [, p] of PENDING) { clearTimeout(p.t); p.run(); } };
addEventListener('hashchange', flushPending);
addEventListener('pagehide', flushPending);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPending(); });

// "טופלו היום": נוחות לצופה (localStorage)
const doneKey = () => `sx-done-${today()}-${me() || ''}`;
const doneGet = () => { try { return new Set(JSON.parse(localStorage.getItem(doneKey()) || '[]')); } catch { return new Set(); } };
const doneSet = s => { try { localStorage.setItem(doneKey(), JSON.stringify([...s])); } catch { /* */ } };

// ---------- מה מקדמים היום: נתונים ----------
// סוג שורה (sales_queue.kind, db/186) → קבוצה ואפשרויות ברירת מחדל (כשהשרת לא החזיר options, או בחישוב הזמני)
const o_ = (...L) => L.map(x => x.split('|')).map(([code, label, p]) => [code, label, p === '1' ? 1 : 0]);
const KIND = {
  assign: ['assign', o_('take|אני לוקח|1', 'assign|הקצה', 'close_lost|סגור')],
  intake_unverified: ['intake', o_('intake_verify|אמת והכנס|1', 'intake_reject|לא רלוונטי + סיבה', 'intake_dup|כפילות של…')],
  overdue: ['work', o_('called|התקשרתי, סוכם…|1', 'no_answer|לא ענה, מחר', 'snooze|דחה')],
  no_next: ['work', o_('called|התקשרתי, סוכם…|1', 'no_answer|לא ענה, מחר', 'snooze|דחה')],   // db/188: יש אחראי, אין פעולה הבאה
  quote_followup: ['work', o_('copy_template:quote_followup|העתק נוסח מעקב|1', 'called|התקשרתי, סוכם…', 'set_stage:discuss|עבר לדיון', 'close_lost|סגור')],
  spec_await_quote: ['work', o_('quote_draft|רשום הצעה|1', 'set_stage:sub_quote|קבלן משנה', 'open_spec|השלם אפיון', 'snooze|דחה')],
  pilot_await: ['work', o_('trial_open|לאישור הפיילוט|1', 'snooze|דחה')],   // 442: אביחי מאשר בגיליון; אחרים — לכרטיס
  new_untouched: ['work', o_('copy_template:first_contact|העתק פנייה ראשונית|1', 'called|התקשרתי…', 'request_survey|בקשת סיור', 'close_lost|לא רלוונטי')],
  hold_due: ['revive', o_('copy_template:hold_return|העתק נוסח חזרה|1', 'reopen|החזר לטיפול', 'snooze|דחה שוב', 'close_lost|סגור')],
  revival: ['revive', o_('copy_template:hold_return|העתק נוסח חזרה|1', 'reopen|החזר לטיפול', 'snooze|דחה', 'close_lost|סגור')],
  tender_new_unverified: ['work', o_('verify|אומת, לבחינה|1', 'set_stage:no_go|לא רלוונטי')],
  tender_decision_needed: ['work', o_('decide|מגישים / לא מגישים|1', 'set_target|יעד פנימי', 'snooze|דחה')],
  tender_questions_due: ['work', o_('questions_sent|שאלות נשלחו|1', 'snooze|דחה', 'set_stage:no_go|לא מגישים')],
  tender_site_visit: ['work', o_('visit_done|הסיור בוצע|1', 'schedule_visit|קבע סיור קבלנים', 'set_stage:no_go|לא מגישים')],
  tender_submit_due: ['work', o_('submitted|הוגש|1', 'set_target|יעד פנימי', 'set_stage:no_go|לא מגישים')],
  tender_result_pending: ['work', o_('result|תוצאה + זוכה בפועל|1', 'snooze|דחה')],
  grant_deadline: ['work', o_('start_prep|מתחילים להכין|1', 'submitted|הוגש', 'close_lost|לא מגישים')],
  grant_deadline_prep: ['work', o_('submitted|הוגש|1', 'docs|מסמכים חסרים', 'close_lost|לא מגישים')],
  grant_docs_missing: ['work', o_('docs|מסמכים חסרים|1', 'submitted|הוגש', 'snooze|דחה')],
  grant_result_pending: ['work', o_('result|תוצאה: אושר / נדחה|1', 'snooze|דחה')],
  // 203: שורות שנגזרות בממשק (לא מ-sales_queue): ליד שאושר ואין לו פרויקט; נציג דיווח "הלקוח מאשר" (opp_client_ok)
  handoff: ['work', o_('handoff|פתח פרויקט בתפעול|1')],
  client_ok: ['work', o_('win|אשר זכייה|1', 'called|התקשרתי…')],
  // 203: משימת "להשלים למסירה" (handoff:fix:<ליד>) שאצלי — פעולה אחת, גיליון שמבקש רק את מה שחסר
  handoff_fix: ['work', o_('handoff_fix|השלם פרטים|1')],
};
const kindOf = r => KIND[r.kind] ? r.kind : r.type === 'tender' ? 'tender_submit_due' : r.type === 'grant' ? 'grant_deadline_prep' : 'overdue';
// הקצאה ראשונה (db/188): "אני לוקח" / "הקצה" על ליד בלי אחראי, ודחייה / כפילות בקליטה — רק למקצה
const ASG_ONLY = ['take', 'assign', 'intake_reject', 'intake_dup'];
const asgCut = (O, own, lead) => lead && !own && !isAssigner() ? O.filter(x => !ASG_ONLY.includes(String(x.code))) : O;
// 203: סיור אפיון = מסלול אחד (request_survey, בקשה לתפעול). "קבע סיור אפיון" (schedule_survey) מהשרת מוצג ונשלח כמוה; בלי אחראי — לא מוצג
const SURV = new Set(['schedule_survey', 'request_survey']);
const survNorm = (L, owner) => { let seen = false;
  return L.filter(x => { if (!SURV.has(String(x.code))) return true; if (seen || !owner) return false; seen = true; return true; })
    .map(x => SURV.has(String(x.code)) ? { ...x, code: 'request_survey', label: 'בקשת סיור' } : x); };
const kindOpts = k => KIND[k][1].map(([code, label, primary]) => ({ code, label, primary: !!primary }));
// סבב הפישוט: מעבר שלב בכפתור = "עבר ל<שם השלב מהמסד>" (לא "עבר לדיון"), וסגירה = "סגור ללא עסקה" (לא "סגור", שנראה כמו סגירת גיליון)
const relabel = (L, type = 'lead') => L.map(x => { const k = String(x.code);
  return k.startsWith('set_stage:') ? { ...x, label: 'עבר ל' + stName({ type }, k.slice(10)) } : k === 'close_lost' && type === 'lead' ? { ...x, label: 'סגור ללא עסקה' } : x; });
// rc188 (320): בליד, "עבר ל…" רק למצב אחר (quote_sent → discuss = אותו מצב, לא כפתור). קבלן משנה = תכונה, לא שלב (השרת מסרב)
const stateCut = (L, r) => (r.type || 'lead') !== 'lead' ? L : L.filter(x => { const k = String(x.code); if (!k.startsWith('set_stage:')) return true;
  const t = k.slice(10); return t !== 'sub_quote' && !(r.stage && STATE[t] && STATE[t] === STATE[norm(r)]); });
const optsOf = r => relabel(survNorm(asgCut(repCut(stateCut(noTpl(r.options?.length ? r.options : kindOpts(kindOf(r)), r.dnc), r)), r.owner_id, (r.type || 'lead') === 'lead'), r.owner_id), r.type || 'lead').slice(0, 4);
const whyOf = r => r.kind === 'no_next' ? 'אין צעד הבא' : r.why_now;
// קודי שרת שמוצגים כהודעה קצרה ולא כגיליון חסרים
const MISS_TOAST = { quotes_avihai_only: 'הצעות מחיר מוציא אביחי', issuer_task: 'המשימה אצל מוציא ההצעות', assigner_only: 'הקצאה ראשונה של ליד: רק אביחי', partners_only: 'העברה לאחראי אחר: שותפים בלבד', not_assigned: 'הליד עוד לא הוקצה · לקריאה ולהערה בלבד' };
const CALM = new Set(['quotes_avihai_only', 'issuer_task']);   // db/190: סירוב צפוי → הודעה רגועה עם התווית מהשרת
// db/190: שגיאת 42501 עם hint quotes_avihai_only (opp_quotes / שלבי הצעה / אירוע quote) → הודעה רגועה, לא שגיאה
const avihaiOnly = e => !!e && (e.hint === 'quotes_avihai_only' || /^quotes_avihai_only/.test(String(e.message || '')));
const errToast = (e, fb) => avihaiOnly(e) ? toast(MISS_TOAST.quotes_avihai_only, 2800, 'light') : toast(errText(e, fb), 3000, 'error');
const SURVEY_MISS = { ...MISS_TOAST, lead_only: 'סיור אפיון רק לליד', owner_only: 'סיור אפיון: רק אחראי הליד', stage: 'סיור אפיון: רק מליד חדש או ביצירת קשר' };
const groupOf = r => r.kind === 'intake_unverified' ? 'intake' : (r.kind === 'assign' || (r.missing || []).some(m => (m.code || m) === 'owner')) ? 'assign' : KIND[kindOf(r)][0];

let TODAY = null;   // השורות האחרונות מהשרת (גם לכרטיס הליד)
let FALLBACK = false;
async function loadToday() {
  const r = await rpc('sales_today', {});
  if (!r.offline && !r.error) { TODAY = r.data || []; FALLBACK = false; cache.set('sales_today', TODAY); return TODAY; }
  if (r.offline) { TODAY = (await cache.get('sales_today')) || null; if (TODAY) return TODAY; }
  if (r.error && !r.nofn) throw r.error;
  // השרת עוד בלי sales_today: גוזרים שורות מאותן עובדות (תצוגה בלבד; הפעולות ממתינות לשרת)
  FALLBACK = true; TODAY = await deriveToday(); return TODAY;
}
// ---------- סבב A: ימים בשלב · דחיות · רדום (db/207) ----------
// הכל מהשרת: sales_stage_age() (אותה ספירה כמו sales_hygiene: ימים מאז הכניסה לשלב, exact, רדום), opp_date_slips (RLS: מי שרואה את הליד),
// והסף לשלב מ-app_settings.sales_hygiene.stage_days (אותו סף שהשרת מסמן בו "חורג"). ענבר רק מעל הסף; השאר אפור. בלי השרת (לפני 207) — כלום
let AGE = null;   // { at, m: Map(id → {days, exact, dormant, stage}), max: {stage: days} }
// אזור הליד (409): נקבע ידנית, ואם לא, מחושב בשרת ממיקום האתר או מהטקסט (אותה הגדרה כמו בכרטיס ובבנק). אף פעם לא נכתב חזרה.
// שרת בלי 409 / בלי קליטה: העמודה הידנית בלבד, והשאר "לא ידוע"
let RGN = null, RGP = null;
const regOf = o => o.region || RGN?.m.get(o.id) || '';
const regionReset = () => { RGN = null; };
async function regionLoad() {
  if (RGN && Date.now() - RGN.at < 6e4) return RGN;
  if (!navigator.onLine) return RGN;
  return RGP ||= (async () => { try { const { data, error } = await sb.rpc('opp_regions');
    if (!error && Array.isArray(data)) RGN = { at: Date.now(), m: new Map(data.filter(x => x.region).map(x => [x.id, x.region])) };
  } catch { /* נשאר מה שיש */ } finally { RGP = null; } return RGN; })();
}
// שורות שכבר על המסך: האזור מתמלא במקום, בלי לצייר מחדש
const regionFill = root => regionLoad().then(r => { if (r && root?.isConnected) $$('.sx-lr [data-rg]', root).forEach(e => { const v = r.m.get(e.closest('.sx-lr').dataset.id); if (v && !e.textContent) e.textContent = v; }); });
async function ageLoad() {
  if (AGE && Date.now() - AGE.at < 6e4) return AGE;
  if (!navigator.onLine) return AGE;
  const [a, h] = await Promise.all([sb.rpc('sales_stage_age'), sb.from('app_settings').select('value').eq('key', 'sales_hygiene').maybeSingle()]);
  if (a.error || !Array.isArray(a.data)) return AGE;
  AGE = { at: Date.now(), m: new Map(a.data.map(x => [x.id, x])), max: h.data?.value?.stage_days || {}, slipN: +h.data?.value?.slip_count || 2 };
  return AGE;
}
// דחייה נוכחית: השרשרת של הצעד הבא הנוכחי (אותו צעד, אותו תאריך) — כמו sales_hygiene_rows
async function slipsOf(L) {
  const ids = L.map(x => x.id).filter(Boolean); if (!ids.length || !navigator.onLine) return new Map();
  const { data, error } = await sb.from('opp_date_slips').select('id,opp_id,seq,to_date,step').eq('field', 'next_action_at').in('opp_id', ids).order('id', { ascending: false });
  if (error) return new Map();
  const out = new Map();
  for (const x of L) { const z = (data || []).find(r => r.opp_id === x.id); if (z && (z.step ?? null) === (x.next_action ?? null) && (!x.at || day10(z.to_date) === day10(x.at)) && z.seq > 0) out.set(x.id, z.seq); }
  return out;
}
// כרטיס (full): הכל — רדום, ימים בשלב, דחיות. שורה ב"היום": אות אחד לכל היותר, רק חריג — רדום › מעל הסף של השלב › נדחה מספיק פעמים (slip_count של השרת)
const ageBits = (g, slips, full = false) => {
  if (!g && !slips) return '';
  const max = g && AGE?.max?.[g.stage], over = max != null && g.days > max, B = [];
  if (!full) { slips = slips >= (AGE?.slipN || 2) ? slips : 0; if (g?.dormant) return tag('רדום'); if (!over) g = null; else slips = 0; if (!g && !slips) return ''; }
  if (g?.dormant) B.push(tag('רדום'));
  if (g) B.push(`<span class="sx-age${over ? ' warn' : ''}">${g.days === 0 ? 'נכנס לשלב היום' : `${g.exact === false ? 'לפחות ' : ''}${num(g.days)} ${g.days === 1 ? 'יום' : 'ימים'} בשלב`}</span>`);
  if (slips) B.push(`<span class="sx-age">${slips === 1 ? 'נדחה פעם אחת' : slips === 2 ? 'נדחה פעמיים' : `נדחה ${num(slips)} פעמים`}</span>`);
  return B.join('<span class="sx-dsep"> · </span>');
};

// שורת sales_today (db/186) נושאת url, evidence, intake_source, internal_target, deadline, site_visit_at, service, docs_missing — נקראים ישירות
const SEL191 = ',credit_to,origin,lead_source,created_by';
const SEL196 = ',bank_rep,region,hold_reason';   // 14/12: אזור (רשימת הלידים) וסיבת "נדחה" (שורת הסטטוס)
//   // 196: ליד בבנק — לא ב"שלי" של השותף, תג ב"הכל"   // 191: קרדיט ומקור ("הלידים שלי" = אחראי או קרדיט)
const SEL406 = ',services,is_parent,parent_opp_id';   // 406: כמה שירותים, ליד אב ולידי נכס
// 406: השירותים של ליד (services; שרת בלי 406 = service). ספירה לפי שירות = כל אחד מהם (docs/design/lead-multi.md)
// 410: שם ישן של שירות → השם הנוכחי, בקריאה בלבד
const svcList = o => [...new Set((o?.services?.length ? o.services : o?.service ? [o.service] : []).map(svcName))];
let PROPS_NEXT = null;   // 406: אב שנפתח עכשיו — הכרטיס שלו נפתח עם "פירוק לנכסים"
const SEL185 = ',hold_from,internal_target,intake_status,intake_source,questions_sent_at,site_visit_at,docs_missing';
const SEL = 'id,type,title,stage,stage_at,client_id,site_id,project_id,owner_id,next_action,next_action_at,deadline,deadline_text,questions_deadline,verified_at,source,seen_at,urgent,lost_reason,recontact_at,service,src,url,evidence,created_at,clients!opportunities_client_id_fkey(name),owner:owner_id(full_name)';
// db/393: opportunities ב-select לפי עמודה — בלי est_value / winner_amount (מגיעים מ-oppMoney). עמודה חדשה: גם כאן וגם grant select (col) במיגרציה שלה.
const OPP_COLS = 'id,ext_key,type,title,client_id,contact_id,site_id,project_id,service,source,url,evidence,verified_at,deadline,deadline_text,questions_deadline,why_us,disqualifiers,src,owner_id,stage,stage_at,lost_reason,recontact_at,next_action,next_action_at,urgent,seen_at,monday_lead_id,monday_tender_id,created_by,created_at,updated_at,kind,lead_source,orderer_client_id,site_contact_id,wanted_at,scope_text,direct_quote,hold_from,hold_reason,do_not_contact,pilot_ok_by,pilot_ok_at,internal_target,site_visit_at,questions_sent_at,decision,decision_reason,decided_by,decided_at,submitted_at,result_at,winner_name,ext_source,ext_id,docs_missing,intake_status,intake_reason,intake_source,dup_of,next_action_owner,origin,created_via,credit_to,bank_rep,bank_at,region,finance_contact_id,lost_code,lost_note,is_subcontract';
// 14/12 (v2): איש קשר לחיוג מהשורה, כפילות (לא ניתנת להעברה, לא נספרת בתמונת מכירות) וקוד סיבת הפסד
const SELV2 = ',do_not_contact,dup_of,lost_code,contact:contact_id(name,phone,active,do_not_contact)';
async function opps() {
  const go = sel => sb.from('opportunities').select(sel).order('created_at', { ascending: false }).limit(1000);
  let { data, error } = await go(SEL + SEL185 + SEL191 + SEL196 + SEL406 + SELV2);
  if (error) ({ data, error } = await go(SEL + SEL185 + SEL191 + SEL196 + SEL406));
  if (error) ({ data, error } = await go(SEL + SEL185 + SEL191 + SEL196));   // השרת עוד בלי 406
  if (error) ({ data, error } = await go(SEL + SEL185 + SEL191));   // השרת עוד בלי 196
  if (error) ({ data, error } = await go(SEL + SEL185));   // השרת עוד בלי 191
  if (error) ({ data, error } = await go(SEL));   // השרת עוד בלי עמודות 185
  if (error) throw error; return oppMoney(data || []);
}
async function deriveToday() {
  const [O, { data: Q }] = await Promise.all([opps(), sb.from('opp_quotes').select('opp_id,sent_at,status').in('status', ['sent', 'waiting'])]);
  const t = today(), out = [], seen = new Set();
  const qs = new Map((Q || []).map(q => [q.opp_id, q]));
  const push = (o, kind, why, due, extra = {}) => { if (seen.has(o.id)) return; seen.add(o.id);
    out.push({ opp_id: o.id, title: short(o.title), client: o.clients?.name && short(o.clients.name) !== short(o.title) ? o.clients.name : '', type: o.type, kind, why_now: why, due_at: due,
      owner_id: o.owner_id, owner_name: o.owner?.full_name || '', next_action: o.next_action, stage: o.stage, est_value: o.type === 'grant' ? null : o.est_value, service: o.service, missing: [], options: [],
      deadline: o.deadline, internal_target: o.internal_target, site_visit_at: o.site_visit_at, docs_missing: o.docs_missing || [], url: o.url, evidence: o.evidence, intake_source: o.intake_source,
      source: o.source, in_forecast: o.type !== 'grant', ...extra }); };
  for (const o of O) {
    const s = norm(o), open = isOpen(o);
    if (o.intake_status === 'unverified' || (o.intake_status === undefined && o.source === 'scan' && !o.seen_at && open)) push(o, 'intake_unverified', 'נכנס מהחיפוש, עוד לא אומת', o.created_at, { intake_source: o.intake_source || o.src?.source_name || 'סריקה' });
    if ((s === 'hold' || s === 'lost') && o.recontact_at && o.recontact_at <= t) push(o, s === 'hold' ? 'hold_due' : 'revival', `מועד החזרה הגיע${o.lost_reason ? ' · ' + o.lost_reason : ''}`, o.recontact_at);
    if (!open) continue;
    // 440: אין ליד פתוח בלי אחראי (השרת אוכף) — אין תור "דורש הקצאה" ללידים, רק "אין צעד הבא"
    if (o.type === 'lead' && o.owner_id && (!o.next_action || !o.next_action_at) && o.source !== 'scan') push(o, 'no_next', 'אין צעד הבא', o.created_at);
    if (o.next_action_at && o.next_action_at <= t) push(o, o.type === 'tender' ? 'tender_submit_due' : o.type === 'grant' ? 'grant_deadline_prep' : 'overdue', (daysTo(o.next_action_at) < 0 ? 'באיחור: ' : '') + (o.next_action || 'פעולה הבאה'), o.next_action_at);
    if (o.type !== 'lead' && o.deadline && o.deadline >= t && daysTo(o.deadline) <= 14) push(o, o.type === 'tender' ? (['new', 'verified'].includes(s) ? 'tender_decision_needed' : 'tender_submit_due') : (s === 'new' ? 'grant_deadline' : 'grant_deadline_prep'), ['new', 'verified'].includes(s) ? 'צריך החלטת הגשה' : 'מועד הגשה מתקרב', o.deadline);
    if (o.type !== 'lead' && s === 'submitted') push(o, o.type === 'tender' ? 'tender_result_pending' : 'grant_result_pending', 'הוגש, מחכים לתוצאה', o.deadline || o.stage_at);
    const q = qs.get(o.id);
    if (o.type === 'lead' && q?.sent_at && daysTo(q.sent_at) <= -7 && ['quote_sent', 'discuss'].includes(s)) push(o, 'quote_followup', `הצעה בלי מענה ${-daysTo(q.sent_at)} ימים`, t, { sent_at: q.sent_at });
    if (o.type === 'lead' && ['spec_done', 'pilot_done', 'sub_quote'].includes(s)) push(o, 'spec_await_quote', `אפיון שלם, ממתין להצעה ${Math.max(0, -daysTo(o.stage_at))} ימים`, o.stage_at);
    if (s === 'pilot_wait') push(o, 'pilot_await', `מחכה להחלטת שותפים ${Math.max(0, -daysTo(o.stage_at))} ימים`, o.stage_at);
    if (o.type === 'lead' && s === 'new' && o.source !== 'scan') push(o, 'new_untouched', 'ליד חדש בלי מגע', o.created_at);
  }
  return out;
}

// ---------- מסך: שני אזורים ----------
// sales = לידים בלבד. bids = מכרזים ומענקים (היום, צנרת מכרזים, מענקים). אותו שער לשניהם בינתיים: שותפים בלבד
// סבב הפישוט (09/12, ביקורת UX): 6 לשוניות → 3 לשותף (היום · צנרת · לקוחות), אחת לנציג (היום).
// "הלידים שלי" התמזג ל"היום" (קיפול "כל הלידים שלי" בתחתית). "בנק לידים" ו"בריאות" = דפים (SUB) שנפתחים משורה ב"היום", לא לשוניות
const AREAS = {
  sales: { base: '#/sales', title: 'מכירות', types: ['lead'], def: 'today', tabs: [['pic', 'תמונת מצב'], ['today', 'היום'], ['leads', 'לידים'], ['stats', 'ניתוח'], ['funnel', 'צנרת'], ['team', 'צוות'], ['orgs', 'ארגונים']] },   // 20/12: למנכ"ל קודם תמונת מצב   // 14/12: "לידים" = הרשימה המסוננת להנהלה   // rc181: רשימה מסוננת שמובילה לתיק הלקוח המשותף
  bids: { base: '#/bids', title: 'מכרזים ומענקים', types: ['tender', 'grant'], def: 'today', tabs: [['today', 'מה מקדמים היום'], ['tenders', 'צנרת מכרזים'], ['grants', 'מענקים']] },
};
const areaOf = t => (t || 'lead') === 'lead' ? 'sales' : 'bids';
const F0 = () => ({ owner: 'all', type: 'all', grp: null, sel: null, pstage: null, drop: null });
// איש מכירות: "היום" בלבד (בלי לשוניות; תיק הלקוח שלו נפתח מהליד ומ"עוד" — rc181). שותף: היום · צנרת · ארגונים בצנרת
// צוות (אביחי 10/12): שותפים בלבד — לא לנציג
const tabsOf = A => isRep() && A.base === '#/sales' ? A.tabs.filter(t => t[0] === 'today') : A.tabs.filter(t => !['team', 'leads', 'stats', 'pic'].includes(t[0]) || isPartner());
// 20/12: "צנרת" ו"צוות" נכנסו לתמונת המצב (שלבים + שורה לכל איש מכירות). הכתובות נשארות, הלשוניות לא מוצגות
const HIDE_T = new Set(['funnel', 'team']);
// דפים בלי לשונית (שותפים בלבד, 196 / 206): חזרה = "היום"
const SUB = { bank: 'בנק לידים', health: 'בריאות המכירות', sources: 'מאיפה הגיעו' };
const FS = { sales: F0(), bids: F0() };
let F = FS.sales;
let KEYS = null;

export const renderSales = (el, tab = null, sub = null) => renderArea(el, 'sales', tab || (isPartner() ? 'pic' : 'today'), sub);
export const renderBids = (el, tab = 'today') => renderArea(el, 'bids', tab);
async function renderArea(el, area, tab, sub0 = null) {
  if (!isAdmin() || (area === 'bids' && !isPartner())) return deny(el);
  const A = AREAS[area]; F = FS[area];
  const TB = tabsOf(A);
  const DEF = area === 'sales' && isPartner() ? 'pic' : A.def;
  if (tab === 'new') { replaceHash(A.base, false); tab = DEF; setTimeout(() => newLead({ type: A.types[0], types: A.types }), 0); }
  if (area === 'sales' && ['quotes', 'mine'].includes(tab)) { replaceHash(A.base, false); tab = 'today'; }   // קישורים ישנים: "הצעות במעקב" / "הלידים שלי" → היום
  // #/sales/team/<משתמש> = "המבט של ליאון": דף בלי לשוניות, חזרה = הצוות
  const who = area === 'sales' && tab === 'team' && isPartner() && /^[0-9a-f-]{36}$/.test(sub0 || '') ? sub0 : null;
  const sub = who ? 'צוות' : area === 'sales' && SUB[tab] && isPartner() ? SUB[tab] : null;
  if (!sub && !TB.some(t => t[0] === tab)) tab = DEF;
  if (KEYS) { removeEventListener('keydown', KEYS); KEYS = null; }
  TOT = null;   // סיכומי הצנרת נטענים מחדש בכל כניסה / אחרי מעבר שלב
  if (!(area === 'sales' && tab === 'today')) DAYQ = [];   // סבב A: "לבא ›" רק כשהגיעו מ"היום"
  const again = () => renderArea(el, area, tab, ['leads', 'stats'].includes(tab) ? location.hash.split('/')[3] || '' : who);
  el.innerHTML = `<div class="sx sx-${tab} sx-a-${area}"><header class="phead">${sub ? backBtn(who && !isPartner() ? A.base + '/team' : A.base).replace('class="back"', 'class="back" data-up="1"') : backBtn('#/menu')}<h1 class="grow" id="sxh1">${sub || A.title}</h1>${sub ? '' : `<button class="btn ghost sm" id="snew">${icon('M12 5v14M5 12h14', 16)} חדש</button>`}</header>
    ${sub ? '' : `<div class="tabs scroll-x sx-tabs" id="stabs"${TB.length < 2 ? ' hidden' : ''}>${TB.filter(([k]) => !HIDE_T.has(k) || k === tab).map(([k, l]) => `<button data-t="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>`}
    <div id="sbody" class="sx-body"><div class="skel tall"></div><div class="skel"></div><div class="skel"></div></div></div>`;
  $('#snew') && ($('#snew').onclick = () => newLead({ type: tab === 'grants' ? 'grant' : A.types[0], types: A.types }));
  $$('#stabs [data-t]').forEach(b => b.onclick = () => replaceHash(A.base + '/' + b.dataset.t + (b.dataset.t === 'leads' && LQS ? '/' + LQS : b.dataset.t === 'stats' && statQs() ? '/' + statQs() : '')));
  const box = $('#sbody');
  try {
    if (area === 'sales' && tab === 'pic') return await picView(box);   // 20/12: תמונת מצב למנכ"ל
    if (area === 'sales' && tab === 'today') return await dayView(box, again);   // סבב 1 (08/12): "היום" = בית המכירות, לנציג ולשותף
    if (tab === 'leads') return await leadsView(box, sub0 || '');   // 14/12: מסננים בכתובת
    if (tab === 'stats') return await (await import('./sales-stats.js')).statsView(box, sub0 || '', { statusData, admins, norm, stOf, svcList, SDEF, LSRC_LBL, REGIONS, first, ageLoad, regOf, regionLoad, share: shareQs });   // 14/12: תמונת מכירות
    if (tab === 'team') return who ? await repView(box, who, again) : await teamView(box);
    if (tab === 'health') return await (await import('./sales-health.js')).healthView(box);   // 206
    if (tab === 'bank') return await bankView(box, again);
    if (tab === 'sources') return await sourcesView(box);   // 403
    if (tab === 'today') return await todayView(box, area, again);
    if (tab === 'funnel') return await funnelView(box, 'lead', again);
    if (tab === 'tenders') return await funnelView(box, 'tender', again);
    const O = await opps(); if (!box.isConnected) return;
    if (tab === 'grants') return deadlineView(box, O.filter(o => o.type === 'grant'), 'מענקים');
    if (tab === 'orgs') return orgsView(box, O.filter(o => (o.type || 'lead') === 'lead'));
  } catch (e) {
    if (box.isConnected) box.innerHTML = `<div class="empty-card"><span class="ei">${icon('alert', 24)}</span><span class="grow"><b>לא נטען</b><small>${esc(errText(e, 'בדקו קליטה ונסו שוב'))}</small></span><button class="btn ghost sm" id="sretry">שוב</button></div>`;
    $('#sretry') && ($('#sretry').onclick = again);
  }
}

// ---------- 403: לידים בלי מקור (ישנים / ממאנדי). השלמה רכה, לחיצה אחת לליד. לא חוסם כלום ----------
async function sourcesRow(box) {
  if (!box) return 0;
  const { data } = await sb.rpc('lead_source_queue').then(r => r, () => ({ data: [] }));
  const n = (data || []).filter(r => r.open).length;
  if (!n || !box.isConnected) return 0;
  box.innerHTML = `<a class="lrow mg-d" href="#/fill/lead_source"><span class="grow"><b>${n === 1 ? 'ליד פתוח אחד בלי מקור' : `${n} לידים פתוחים בלי מקור`}</b><small>מאיפה הגיעו? לחיצה אחת לכל ליד</small></span><span class="chev">${icon('chev', 16)}</span></a>`;
  box.hidden = false; return n;
}
export const srcRowHtml = r => `<div class="sx-srow" data-id="${r.id}"><div class="sx-srh"><b class="grow">${esc(r.title)}</b><small class="muted">${esc([stName({ type: 'lead', stage: r.stage }), r.owner, r.created_via === 'monday' ? 'ממאנדי' : ''].filter(Boolean).join(' · '))}</small></div>
    <div class="sx-pick">${LSRC.map(([k, l]) => `<button type="button" class="chip sm" data-v="${esc(k)}">${esc(l)}</button>`).join('')}</div></div>`;
async function sourcesView(box) {
  const { data, error } = await sb.rpc('lead_source_queue'); if (error) throw error; if (!box.isConnected) return;
  const L = data || [], open = L.filter(r => r.open), old = L.filter(r => !r.open);
  box.innerHTML = !L.length ? `<div class="empty-card"><span class="ei">${icon('check', 24)}</span><span class="grow"><b>לכל הלידים יש מקור</b></span></div>`
    : `${open.length ? `<div class="sx-day">פתוחים · ${open.length}</div>${open.map(srcRowHtml).join('')}` : ''}
       ${old.length ? `<details class="fold"><summary><span class="sh">נסגרו · ${old.length}</span></summary>${old.map(srcRowHtml).join('')}</details>` : ''}`;
  $$('.sx-srow [data-v]', box).forEach(b => b.onclick = async () => {
    const r = b.closest('.sx-srow'), v = b.dataset.v; if (r.dataset.busy) return;
    const note = v === 'other' ? await ask('מאיפה הגיע?', { placeholder: 'למשל: כנס מהנדסים', ok: 'שמירה' }) : null;
    if (v === 'other' && !note?.trim()) return;
    r.dataset.busy = '1';
    const { data: res, error: e } = await sb.rpc('opp_source_fill', { p_opp: r.dataset.id, p_source: v, ...(note ? { p_note: note.trim() } : {}) });
    r.removeAttribute('data-busy');
    if (e || !res?.ok) return toast(res?.missing?.[0]?.label || errText(e, 'לא נשמר'), 2600, 'error');
    haptic('success'); r.classList.add('sx-sdone'); $('.sx-pick', r).outerHTML = `<span class="pill ok">${esc(LSRC_LBL[v])}</span>`;
  });
}

// ---------- מה מקדמים היום ----------
// אביחי 06/12: 80 שורות מלאות = עומס. למעלה פס מונים (לחיצה מסננת), כל קבוצה מקופלת ל-5 הדחופות + "עוד N",
// ושורה = שם, הפעולה הבאה, מועד, סימן קטן ופעולה ראשית אחת. כל השאר בכרטיס
const GROUPS = {
  sales: [['work', 'להיום', 'להיום', ''], ['assign', 'להקצאה', 'להקצאה', 'bad'], ['intake', 'לאימות', 'לאימות · נכנסו מהחיפוש', 'blue'], ['revive', 'החייאה', 'החייאה · מועד החזרה הגיע', 'warn']],
  bids: [['intake', 'לבחינה', 'לבחינה ולאימות', 'blue'], ['decide', 'החלטה', 'החלטת הגשה', 'warn'], ['submit', 'להגשה', 'בהכנה ולהגשה', ''], ['result', 'תוצאה', 'הוגש · ממתין לתוצאה', ''], ['revive', 'החייאה', 'החייאה · מועד החזרה הגיע', 'warn']],
};
const bidGroup = r => ['intake_unverified', 'tender_new_unverified'].includes(r.kind) ? 'intake' : r.kind === 'tender_decision_needed' ? 'decide'
  : /result_pending$/.test(r.kind || '') ? 'result' : ['hold_due', 'revival'].includes(r.kind) ? 'revive' : 'submit';
const grpOf = (area, r) => area === 'bids' ? bidGroup(r) : groupOf(r);
// דחיפות: המועד הקרוב מבין יעד פנימי / הגשה רשמית / מועד השורה
const urgKey = r => [r.internal_target, r.deadline, r.due_at].filter(Boolean).map(day10).sort()[0] || '9999';
// המועד שמוצג בשורה. קליטה: רק מועד הגשה (due_at שם = תאריך הכניסה, לא מועד)
const whenOf = (r, g) => {
  const d = r.type !== 'lead' && r.type ? [r.internal_target, r.deadline].filter(Boolean).map(day10).sort()[0] || (g === 'intake' ? null : r.due_at) : g === 'intake' ? null : r.due_at;
  if (!d) return ['', ''];
  return [d, g === 'work' || g === 'submit' || g === 'decide' || daysTo(d) >= 0 ? rel(d) : 'מ-' + dm(day10(d))];
};

// מכרזים ומענקים (#/bids). במכירות (#/sales) הבית הוא dayView ("היום") — אותן שורות מהשרת, בסדר אחד
async function todayView(box, area, again) {
  const rows = (await loadToday()).filter(r => AREAS[area].types.includes(r.type || 'lead')); if (!box.isConnected) return;
  const done = doneGet(), strips = new Map();   // opp_id → {text, undo}
  // 203: וואטסאפ מהשורה. WAC: opp_id → {phone, text, code, title} (נוסח ממולא מראש לפי fill); WAASK: אחרי לחיצה — "נשלח?" כן / לא
  const WAC = new Map(), WAASK = new Map();
  const G = GROUPS[area], gOf = r => grpOf(area, r);
  const types = area === 'bids' ? TYPES_PL.filter(([k]) => k !== 'all' && k !== 'lead' && rows.some(r => r.type === k)) : [];
  const typeN = t => rows.filter(r => r.type === t).length;
  if (F.type !== 'all' && !types.some(([k]) => k === F.type)) F.type = 'all';
  const passT = r => F.type === 'all' || (r.type || 'lead') === F.type;
  const passO = r => F.owner !== 'mine' || r.owner_id === me();
  if (F.grp && !rows.some(r => gOf(r) === F.grp)) F.grp = null;
  const IDX = new Map();   // opp_id → השורה המוצגת (גם שורות ההצעות)
  const split = wide();
  box.innerHTML = `${FALLBACK ? `<div class="sx-fb">${icon('alert', 16)}<span>${NA}. מוצג חישוב זמני מהנתונים; הפעולות יפעלו כשהשרת יעודכן.</span></div>` : ''}
    <div class="sx-cnt" id="sxcnt" role="group" aria-label="סינון לפי קבוצה"></div>
    ${types.length > 1 ? `<div class="chips sx-chips" id="sxtype"><button type="button" class="chip" data-ty="all" aria-pressed="${F.type === 'all'}">הכל</button>${types.map(([k, l]) => `<button type="button" class="chip" data-ty="${k}" aria-pressed="${F.type === k}">${l} ${num(typeN(k))}</button>`).join('')}</div>` : ''}
    <div class="${split ? 'sx-split' : ''}"><div class="sx-list" id="sxlist"></div>${split ? `<aside class="sx-pane" id="sxpane"></aside>` : ''}</div>`;
  // פס המונים: קבוצה = סינון (לחיצה שנייה מבטלת). "שלי" = האחראי הוא אני
  const counts = () => {
    const L = rows.filter(r => passT(r) && passO(r)), mineN = rows.filter(r => passT(r) && r.owner_id === me()).length;
    $('#sxcnt').innerHTML = G.map(([k, l, , tone]) => [k, l, tone, L.filter(r => gOf(r) === k).length]).filter(x => x[3]).map(([k, l, tone, n]) =>
      `<button type="button" class="sx-ct ${tone}" data-g="${k}" aria-pressed="${F.grp === k}"><b class="sx-n">${n}</b><small>${l}</small></button>`).join('')
      + (mineN ? `<button type="button" class="sx-ct mine" data-mine aria-pressed="${F.owner === 'mine'}"><b class="sx-n">${mineN}</b><small>שלי</small></button>` : '');
    $$('#sxcnt [data-g]').forEach(b => b.onclick = () => { F.grp = F.grp === b.dataset.g ? null : b.dataset.g; draw(); });
    $('#sxcnt [data-mine]') && ($('#sxcnt [data-mine]').onclick = () => { F.owner = F.owner === 'mine' ? 'all' : 'mine'; draw(); }); };
  let lime = true;
  const rowHtml = (r, g) => {
    IDX.set(r.opp_id, r);
    const s = strips.get(r.opp_id);
    if (s) return `<div class="sx-w done" data-id="${r.opp_id}"><span class="sx-dn">${icon('check', 18)}<span class="grow"><b>${esc(r.title)}</b> · ${esc(s.text)}</span>${s.undo ? `<button type="button" class="sx-undo" data-undo="${r.opp_id}">ביטול</button>` : ''}</span></div>`;
    const held = isRep() && r.owner_id && r.owner_id !== me();   // db/190: sales_queue.owner_id = מי שפועל; המשימה אצל מוציא ההצעות
    const O = held ? [] : optsOf(r), P = O.find(x => x.primary) || O[0], [d, dl] = whenOf(r, g);
    const tone = g === 'assign' ? 'bad' : relTone(d) || (r.kind === 'pilot_await' ? 'warn' : g === 'intake' ? 'blue' : '');
    const txt = held ? `ההצעה אצל ${first(r.owner_name) || 'מוציא ההצעות'}` : g === 'assign' || g === 'intake' || !r.next_action ? whyOf(r) : r.next_action;
    const mark = types.length > 1 ? typeTag(r.type) + ' ' : '';
    // 203: מעקב הצעה / "הלקוח מאשר" — גם "אושר" (שער הזכייה עם ראיה). שותפים בלבד; השרת מכריע
    const W = !held && isPartner() && ['quote_followup', 'client_ok'].includes(r.kind) && P?.code !== 'win' ? ['win', 'אושר'] : null;
    const wq = P && String(P.code).startsWith('copy_template') ? WAC.get(r.opp_id) : null;
    if (WAASK.has(r.opp_id)) return `<div class="sx-w sx-r" data-id="${r.opp_id}"><i class="sx-dot"></i><a class="sx-name" href="#/opp/${r.opp_id}">${esc(r.title)}</a><span></span>
      <small class="sx-rt">נשלח בוואטסאפ?</small><span class="sx-opw sx-ask"><button type="button" class="sx-opt" data-wn="${r.opp_id}">לא</button><button type="button" class="sx-opt go" data-wy="${r.opp_id}">כן, נשלח</button></span></div>`;
    const html = `<div class="sx-w sx-r${g === 'assign' ? ' assign' : ''}${W && P ? ' sx-r2' : ''}${F.sel === r.opp_id ? ' sel' : ''}" data-id="${r.opp_id}" tabindex="0">
      <i class="sx-dot ${tone}"></i><a class="sx-name" href="#/opp/${r.opp_id}">${esc(r.title)}</a>${d ? `<span class="sx-when ${relTone(d)}">${esc(dl)}</span>` : '<span></span>'}
      <small class="sx-rt">${mark}${r.qhtml || esc(txt || '')}</small>${P || W ? `<span class="sx-opw">${W ? `<button type="button" class="sx-opt" data-op="${W[0]}" data-i="1">${W[1]}</button>` : ''}${wq ? `<a class="sx-opt wa${P.primary ? (lime ? ' go' : ' sug') : ''}" data-wa="${r.opp_id}" data-i="0" href="${esc(waUrl(wq.phone, wq.text))}" target="_blank" rel="noopener">שלח בוואטסאפ</a>`
        : P ? `<button type="button" class="sx-opt${P.primary ? (lime ? ' go' : ' sug') : ''}" data-op="${esc(P.code)}" data-i="0">${esc(P.label)}</button>` : ''}</span>` : ''}</div>`;
    if (P?.primary) lime = false;
    return html;
  };
  // קבוצה: 5 הדחופות, והשאר מאחורי "עוד N" (נשמר עד רענון). קבוצה שנבחרה בפס המונים = הכל
  const OPEN = (todayView.open ||= {})[area] ||= new Set();
  const sect = (g, title, list) => { if (!list.length) return ''; const cut = F.grp !== g && !OPEN.has(g) && list.length > 5 ? 5 : list.length;
    return `<section class="sx-sec sx-g-${g}"><div class="sx-sh"><h3>${title}</h3><span class="sx-c">${num(list.length)}</span></div><div class="sx-rows">${list.slice(0, cut).map(r => rowHtml(r, g)).join('')}</div>${cut < list.length ? `<button type="button" class="sx-more" data-more="${g}">עוד ${num(list.length - cut)}</button>` : ''}</section>`; };
  const draw = () => {
    lime = true; counts();
    const L = rows.filter(r => passT(r) && passO(r));
    const html = G.filter(([k]) => !F.grp || F.grp === k).map(([k, , title]) => sect(k, title, L.filter(r => gOf(r) === k).sort((a, b) => urgKey(a) < urgKey(b) ? -1 : urgKey(a) > urgKey(b) ? 1 : 0))).join('');
    $('#sxlist').innerHTML = (html || `<div class="empty-card ok"><span class="ei">${icon('check', 26)}</span><span class="grow"><b>התור ריק</b><small>${rows.length ? 'אין שורות בסינון הזה' : 'אין מה לקדם היום'}</small></span><a class="btn ghost sm" href="${AREAS[area].base}/${area === 'bids' ? 'tenders' : 'funnel'}">לצנרת</a></div>`);
    bind();
    if (split) { const shown = $$('#sxlist .sx-w:not(.done)').map(w => w.dataset.id); if (!F.sel || !shown.includes(F.sel)) F.sel = shown[0] || null; paneShow(); }
  };
  const paneShow = () => { const p = $('#sxpane'); if (!p) return; $$('.sx-w', box).forEach(w => w.classList.toggle('sel', w.dataset.id === F.sel));
    if (!F.sel) { p.innerHTML = ''; p.dataset.id = ''; return; } if (p.dataset.id === F.sel) return; p.dataset.id = F.sel; oppCard(p, F.sel, { embedded: true, row: IDX.get(F.sel) || rows.find(r => r.opp_id === F.sel), onDone: again }); };
  // פעולה מהשורה: גיליון (אם צריך) → השורה מתקפלת לפס ירוק עם ביטול → הקריאה יוצאת אחרי 8 שניות
  const commit = (r, action, payload, text) => {
    const id = r.opp_id;
    const run = async () => { PENDING.delete(id); const s = strips.get(id); if (s) s.undo = false; const res = await sendAct(id, action, payload);
      if (res.ok || res.queued) { if (res.queued) toast('נשמר · יישלח כשתחזור קליטה', 2400); if (box.isConnected) draw(); return; }
      strips.delete(id); done.delete(id); doneSet(done); if (box.isConnected) draw(); explain(res, ctxOf(r)); };
    strips.set(id, { text, undo: true }); done.add(id); doneSet(done); haptic('success');
    PENDING.set(id, { t: setTimeout(run, 8000), run }); draw();
  };
  const stageDone = (r, text) => { strips.set(r.opp_id, { text, undo: false }); done.add(r.opp_id); doneSet(done); draw(); };
  const onOpt = (r, code) => handleOpt(ctxOf(r), code, { act: (a, p, text) => commit(r, a, p, text), stage: text => stageDone(r, text) });
  const bind = () => {
    $$('#sxlist [data-op]').forEach(b => b.onclick = e => { e.stopPropagation(); const r = IDX.get(b.closest('[data-id]').dataset.id); if (r) onOpt(r, b.dataset.op); });
    $$('#sxlist [data-more]').forEach(b => b.onclick = () => { OPEN.add(b.dataset.more); draw(); });
    // וואטסאפ: הקישור נפתח (וואטסאפ שולח רק בלחיצה של המשתמש), והשורה שואלת "נשלח?" לחזרה לאפליקציה
    $$('#sxlist [data-wa]').forEach(a => a.onclick = e => { e.stopPropagation(); const id = a.dataset.wa; haptic('tap'); setTimeout(() => { WAASK.set(id, WAC.get(id)); draw(); }, 400); });
    $$('#sxlist [data-wy]').forEach(b => b.onclick = e => { e.stopPropagation(); const id = b.dataset.wy, w = WAASK.get(id), r = IDX.get(id); WAASK.delete(id); if (!w || !r) return draw();
      commit(r, 'copy_template:' + w.code, { mark_sent: true, channel: 'whatsapp', text: w.text }, `${w.title} · נשלח בוואטסאפ · מעקב ${dm(plus(3))}`); });
    $$('#sxlist [data-wn]').forEach(b => b.onclick = e => { e.stopPropagation(); WAASK.delete(b.dataset.wn); draw(); });
    $$('#sxlist [data-undo]').forEach(b => b.onclick = () => { const id = b.dataset.undo, p = PENDING.get(id); if (p) clearTimeout(p.t); PENDING.delete(id); strips.delete(id); done.delete(id); doneSet(done); haptic('tap'); draw(); });
    // לחיצה על השורה: במחשב = כרטיס בצד; בטלפון = הכרטיס עצמו (הקישור שבשורה)
    $$('#sxlist .sx-w:not(.done)').forEach(w => w.onclick = e => {
      if (split) { if (e.target.closest('a,button')) { if (e.target.closest('a.sx-name')) { e.preventDefault(); F.sel = w.dataset.id; paneShow(); } return; } F.sel = w.dataset.id; paneShow(); return; }
      if (!e.target.closest('a,button')) w.querySelector('a.sx-name')?.click(); });
  };
  $$('#sxtype [data-ty]').forEach(b => b.onclick = () => { F.type = b.dataset.ty; $$('#sxtype [data-ty]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  // מחשב: חץ למעלה/למטה בין שורות, 1 = הפעולה הראשית
  if (split) { KEYS = e => { if (!$('#sxlist') || !$('#sheet')?.hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      const L = $$('#sxlist .sx-w:not(.done)'), i = L.findIndex(w => w.dataset.id === F.sel);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = L[Math.min(L.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { F.sel = n.dataset.id; paneShow(); n.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === '1' && i >= 0) L[i].querySelector('[data-i="0"]')?.click(); };
    addEventListener('keydown', KEYS); }
  draw();
  // 203: טלפון ונוסח ממולא לשורות שהפעולה הראשית שלהן היא נוסח. רק כשכל השדות מולאו (בלי [שם] בהודעה שיוצאת)
  const wIds = rows.filter(r => { const P = optsOf(r)[0]; return P && String(P.code).startsWith('copy_template') && !r.dnc; }).map(r => r.opp_id);
  if (wIds.length && navigator.onLine) (async () => {
    const [T, { data: O }, { data: Q }] = await Promise.all([templates(), sb.from('opportunities').select('id,title,service,contact:contact_id(name,phone),sites(name)').in('id', wIds),
      sb.from('opp_quotes').select('opp_id,doc_no,sent_at,created_at').in('opp_id', wIds).order('created_at', { ascending: false })]);
    for (const o of O || []) { if (!waNo(o.contact?.phone)) continue;
      const r = rows.find(x => x.opp_id === o.id), code = String(optsOf(r)[0]?.code || '').split(':')[1], t = T.find(x => x.code === code); if (!t) continue;
      const q = (Q || []).find(x => x.opp_id === o.id);
      const text = fill(t.body, { contact: o.contact.name, site: o.sites?.name || short(o.title), title: o.title, service: o.service, quote_no: q?.doc_no || '', quote_date: q?.sent_at ? dm(day10(q.sent_at)) : '' });
      if (!/\{[a-z_]+\}/.test(text)) WAC.set(o.id, { phone: o.contact.phone, text, code, title: t.title });
    }
    if (WAC.size && box.isConnected) draw();
  })().catch(() => {});
}

// ---------- היום (סבב 1 של מחקר המכירות, 08/12: המלצות 2, 3, 10) ----------
// בית המכירות, לנציג ולשותף. רשימה אחת בסדר קבוע: באיחור · היום · מחכה לנו · בלי צעד הבא · הצעות בלי מענה · (שותף) לאישור ומורנינג.
// ליד אחד = שורה אחת. בשורה פעולה ראשית אחת (חייג / וואטסאפ / הפעולה של השרת, ואם אין — פתח) ו"דחה" (מחר · עוד יומיים · שבוע). מונה אחד למעלה.
// הנתונים: sales_today (השרת) + מה שהשרת לא מחזיר (מסירה, "הלקוח מאשר", "להשלים למסירה", הצעות בלי מענה). בלי קליטה: מהמטמון
const QX = 7;   // הצעה שנשלחה ואין החלטה: נכנסת ל"היום" אחרי 7 ימים (אם אין לה צעד הבא עתידי)
// סבב הפישוט (09/12): "החלטות שלך" (שותף: אישורים, הקצאה ואימות, מורנינג, בנק) בנפרד מ"לפעולה עכשיו" (מה שעושים מול לקוח)
const DAY_G = [['late', 'באיחור'], ['today', 'היום'], ['first', 'חדשים לפנייה ראשונה'], ['wait', 'ממתין לנו'], ['nonext', 'בלי צעד הבא'], ['quotes', 'הצעות בלי מענה']];   // 16/12: ליד חדש בלי צעד הבא = "לפנייה ראשונה", לא כישלון
const DEC_G = [['approve', 'לאישור שלך'], ['assign', 'לאימות']]   /* 440: אין לידים להקצאה; נשאר אימות פניות */, DEC = new Set(DEC_G.map(x => x[0]));
const WAIT_K = new Set(['client_ok', 'new_untouched', 'intake_unverified', 'assign']);   // הלקוח ענה / ביקש, או פנייה נכנסת שמחכה לנו
const APPR_K = new Set(['pilot_await', 'handoff', 'client_ok']);   // החלטה של השותפים
const ASG_K = new Set(['assign', 'intake_unverified']);   // הקצאה / אימות פנייה = החלטה של המקצה
const SRV_K = new Set(['intake_unverified', 'assign', 'pilot_await', 'handoff', 'handoff_fix', 'client_ok', 'spec_await_quote']);   // הפעולה הראשית = של השרת, לא חיוג
const dayG = r => APPR_K.has(r.kind) && isPartner() ? 'approve' : ASG_K.has(r.kind) && isPartner() ? 'assign'
  : r.kind === 'new_untouched' || (r.kind === 'no_next' && norm({ type: 'lead', stage: r.stage }) === 'new') ? 'first' : WAIT_K.has(r.kind) ? 'wait' : r.kind === 'no_next' ? 'nonext' : r.kind === 'quote_followup' ? 'quotes'
  : r.due_at && day10(r.due_at) < today() ? 'late' : 'today';

const baseOf = o => ({ opp_id: o.id, title: short(o.title), client: o.clients?.name && short(o.clients.name) !== short(o.title) ? o.clients.name : '', type: 'lead', owner_id: o.owner_id,
  owner_name: o.owner?.full_name || '', next_action: o.next_action, stage: o.stage, hold_from: o.hold_from, est_value: o.est_value, service: o.service, missing: [], options: [] });
let ALLO = [];   // הלידים כפי שנטענו ל"היום" (לקיפול "כל הלידים שלי")
async function salesRows() {
  const P = isPartner();
  const [R0, O0, QM, OK, iss, FX] = await Promise.all([loadToday(), opps().then(O => { cache.set('sales_mine', O); return O; }).catch(() => cache.get('sales_mine')),
    openQuotes().catch(() => new Map()), P ? clientOks().catch(() => new Map()) : new Map(), P ? amIssuer() : false, navigator.onLine ? fixTasks().catch(() => []) : []]);
  const rows = R0.filter(r => (r.type || 'lead') === 'lead').filter(r => isAssigner() || r.owner_id || r.kind === 'intake_unverified');   // db/188: "דורש הקצאה" רק אצל המקצה
  const at = new Map(rows.map((r, i) => [r.opp_id, i]));
  const put = (id, x, base) => { if (at.has(id)) rows[at.get(id)] = { ...rows[at.get(id)], ...x }; else { at.set(id, rows.length); rows.push({ ...base, ...x }); } };
  // 203: ליד שאושר ואין לו פרויקט (מסירה לתפעול, שותפים) · "הלקוח מאשר" של נציג (למוציא ההצעות). ליד שכבר בתור — השורה שלו מתחלפת
  const okOf = o => iss && ['quote_sent', 'discuss'].includes(norm(o)) && okFresh(OK.get(o.id), o) ? OK.get(o.id) : null;
  for (const o of O0 || []) {
    if ((o.type || 'lead') !== 'lead' || o.intake_status === 'unverified') continue;
    const e = okOf(o);
    const x = P && norm(o) === 'won' && !o.project_id ? { kind: 'handoff', why_now: 'אושר · לפתוח פרויקט בתפעול', due_at: o.stage_at || today() }
      : e ? { kind: 'client_ok', why_now: okWhy(e), due_at: day10(e.at), ok_ev: e } : null;
    if (x) put(o.id, { ...x, options: [] }, baseOf(o));
  }
  ALLO = O0 || [];
  // 203: "להשלים למסירה" שאצלי — שורה אחת לליד
  for (const t of FX || []) {
    const id = String(t.auto_key).slice('handoff:fix:'.length); if (!/^[0-9a-f-]{36}$/.test(id)) continue;
    put(id, { kind: 'handoff_fix', why_now: String(t.instructions || 'חסר למסירה').replace(/^חסר: /, 'חסר למסירה: '), next_action: null, due_at: t.due, options: [], missing: [] },
      { opp_id: id, title: short(String(t.title || '').replace(/^להשלים למסירה: /, '')), type: 'lead', owner_id: me(), owner_name: '', stage: 'handed' });
  }
  // הצעות שנשלחו ואין החלטה מעל QX ימים, בלי צעד הבא עתידי (נדחה = יוצא עד אז). שורה קיימת של אותו ליד מקבלת את פרטי ההצעה
  const OB = new Map((O0 || []).map(o => [o.id, o])), td = today();
  for (const x of QM.values()) {
    const o = x.opportunities, ob = OB.get(o.id) || o, i = at.get(o.id);
    if (i != null) { rows[i] = { ...rows[i], q: x, ...(rows[i].kind === 'quote_followup' ? { qhtml: qHtml(x) } : {}) }; continue; }
    if (!x.sent_at || daysTo(x.sent_at) > -QX || (ob.next_action_at && day10(ob.next_action_at) > td) || ob.bank_rep) continue;
    put(o.id, { kind: 'quote_followup', why_now: `הצעה בלי מענה ${-daysTo(x.sent_at)} ימים`, due_at: td, q: x, qhtml: qHtml(x), sent_at: x.sent_at }, baseOf({ ...ob, ...o }));
  }
  return rows;
}
// טלפון ואיש קשר לשורות (שאילתה אחת). בלי קליטה: מהמטמון
async function rowContacts(ids) {
  if (!ids.length) return new Map();
  if (!navigator.onLine) return new Map(Object.entries((await cache.get('sales_day_ct')) || {}));
  const { data, error } = await sb.from('opportunities').select('id,title,service,next_action_at,contact:contact_id(name,phone,active,do_not_contact),sites(name)').in('id', ids);
  if (error) return new Map(Object.entries((await cache.get('sales_day_ct')) || {}));
  const m = new Map((data || []).map(o => [o.id, o])); cache.set('sales_day_ct', Object.fromEntries(m)); return m;
}

async function dayView(box, again) {
  // נציג: משימה שאצל מוציא ההצעות (db/190 owner_id = מי שפועל) היא לא "לעשות היום" שלו — נשארת ב"הלידים שלי"
  const rows = (await salesRows()).filter(r => !(isRep() && r.owner_id && r.owner_id !== me())); if (!box.isConnected) return;
  const [K, T] = await Promise.all([rowContacts(rows.map(r => r.opp_id)).catch(() => new Map()), templates().catch(() => TPL0)]); if (!box.isConnected) return;
  // לכל שורה: טלפון (אם מותר ליצור קשר), ונוסח וואטסאפ ממולא כשהפעולה של השרת היא נוסח (רק אם כל השדות מולאו — בלי [שם] בהודעה שיוצאת)
  for (const r of rows) {
    const o = K.get(r.opp_id), ct = o?.contact && o.contact.active !== false ? o.contact : null, ph = !r.dnc && !ct?.do_not_contact && waNo(ct?.phone) ? ct.phone : '';
    const P0 = optsOf(r)[0], code = P0 && String(P0.code).startsWith('copy_template') ? String(P0.code).split(':')[1] : '';
    const t = ph && code ? T.find(x => x.code === code) : null;
    const text = t ? fill(t.body, { contact: ct.name, site: o.sites?.name || short(o.title), title: o.title, service: o.service, quote_no: r.q?.doc_no || '', quote_date: r.q?.sent_at ? dm(day10(r.q.sent_at)) : '' }) : '';
    Object.assign(r, { ph, contact: ct?.name || '', tpl: t && !/\{[a-z_]+\}/.test(text) ? { code, title: t.title, text } : null });
    OUTCTX.set(r.opp_id, { id: r.opp_id, title: r.title, client: '', type: 'lead', stage: r.stage, owner_id: r.owner_id, hold_from: r.hold_from, next_action: r.next_action, contact: r.contact, tpl: r.tpl });
  }
  const done = doneGet(), strips = new Map(), SNZ = new Set(), IDX = new Map(), AB = new Map();   // AB: סבב A — ימים בשלב / דחיות / רדום לשורה
  const G = new Map([...DEC_G, ...DAY_G].map(([k]) => [k, []]));
  for (const r of rows) G.get(dayG(r)).push(r);
  for (const L of G.values()) L.sort((a, b) => urgKey(a) < urgKey(b) ? -1 : urgKey(a) > urgKey(b) ? 1 : 0);
  // rc182: הצעות אצל הלקוח — לפי ₪ × ימים מאז השליחה (הכסף הגדול שמחכה הכי הרבה למעלה). נציג: רק הלידים שלו, אז רק הסכומים שלו
  const qw = r => (Number(r.q?.amount_net ?? r.est_value) || 0) * Math.max(1, -daysTo(r.q?.sent_at || r.sent_at || today()));
  G.get('quotes').sort((a, b) => qw(b) - qw(a));
  const split = wide();
  box.innerHTML = `${FALLBACK ? `<div class="sx-fb">${icon('alert', 16)}<span>${NA}. מוצג חישוב זמני מהנתונים; הפעולות יפעלו כשהשרת יעודכן.</span></div>` : ''}
    <div class="${split ? 'sx-split' : ''}"><div class="sx-lcol"><div id="sxwt"></div><div id="sxmiss" hidden></div><div id="sxvd" hidden></div><div class="sx-day sx-dech" id="sxdech" hidden>החלטות שלך</div><div class="sx-dcs" id="sxdc"><div id="sxmq" hidden></div><div id="sxsr" hidden></div><div id="sxls" hidden></div><div id="sxbk" hidden></div></div>
      <div class="sx-list" id="sxlist"></div><details class="hm-f" id="sxtrf"><summary>הדגמות ופיילוטים</summary><div id="sxtr"></div></details><div id="sxall"></div></div>${split ? '<aside class="sx-pane" id="sxpane"></aside>' : ''}</div>`;
  let lime = true;
  // 456: מה שתקוע בשרשרת אצל הנציג (בקשת סיור שלא נשלחה, מועד לענות, מסירה). לידים להיום = הרשימה שמתחת
  if (isRep()) import('../lib/waiting.js').then(async m => { m.pushRow($('#sxwt', box)).catch(() => {}); const b = $('#sxwt', box), d = m.lastWaiting() || await m.loadWaiting(); if (b && d?.groups?.some(g => g.k !== 'followup')) m.waitingBlock(b, { skip: ['followup'], badge: false }); }).catch(() => {});
  const rowHtml = (r, g) => {
    const id = r.opp_id; IDX.set(id, r);
    const s = strips.get(id);
    if (s) return `<div class="sx-w done" data-id="${id}"><span class="sx-dn">${icon('check', 18)}<span class="grow"><b>${esc(r.title)}</b> · ${esc(s.text)}</span>${s.undo ? `<button type="button" class="sx-undo" data-undo="${id}">ביטול</button>` : ''}</span></div>`;
    const O = optsOf(r), P0 = O.find(x => x.primary) || O[0];
    const pr = SRV_K.has(r.kind) && P0 ? 'op' : r.tpl ? 'wa' : r.ph ? 'tel' : null;
    const dec = DEC.has(g), cl = `sx-opt ${lime && !dec ? 'go' : 'sug'}`; if (pr && !dec) lime = false;   // ליים אחד במסך: הפעולה הראשונה ב"לפעולה עכשיו" (החלטות — בלי ליים)
    const btn = pr === 'op' ? `<button type="button" class="${cl}" data-op="${esc(P0.code)}" data-i="0">${esc(P0.label)}</button>`
      : pr === 'wa' ? `<a class="${cl}" href="${esc(waUrl(r.ph, r.tpl.text))}" target="_blank" rel="noopener" data-out="wa" data-oid="${id}" data-i="0">וואטסאפ</a>`
      : pr === 'tel' ? `<a class="${cl}" href="tel:${esc(local(r.ph))}" data-out="tel" data-oid="${id}" data-i="0">חייג</a>`
      : '';
    const txt = g === 'nonext' ? '' : g === 'wait' || dec || !r.next_action ? whyOf(r) : r.next_action;
    const ld = -daysTo(r.due_at), late = g === 'late' ? ld === 1 ? 'מאתמול' : ld === 2 ? 'יומיים' : `${ld} ימים` : '';   // הכותרת כבר אומרת "באיחור"
    const qtx = r.q && g === 'quotes' ? [r.q.sent_at ? esc(sentAgo(r.q.sent_at)) : '', r.q.doc_no ? esc('הצעה ' + r.q.doc_no) : ''].filter(Boolean).join(' · ') : '';
    const sz = SNZ.has(id);
    return `<div class="sx-w sx-r${sz ? ' sx-snz' : ''}${F.sel === id ? ' sel' : ''}" data-id="${id}" tabindex="0">
      <i class="sx-dot ${r.kind === 'new_untouched' && agoN(r.due_at || today()) > STUCK_NEW ? 'bad' : g === 'late' ? 'warn' : g === 'wait' ? 'blue' : dec ? 'warn' : ''}"></i><a class="sx-name" href="#/opp/${id}">${esc(r.title)}</a>${late ? `<span class="sx-when">${esc(late)}</span>` : ''}
      <small class="sx-rt">${AB.has(id) ? AB.get(id) + (qtx || r.qhtml || txt ? '<span class="sx-dsep"> · </span>' : '') : ''}${qtx || r.qhtml || esc(txt || '')}</small>
      ${sz ? `<span class="sx-opw sx-szw" role="group" aria-label="דחה ל"><button type="button" class="sx-opt" data-sz="1">מחר</button><button type="button" class="sx-opt" data-sz="2">עוד יומיים</button><button type="button" class="sx-opt" data-sz="7">שבוע</button><button type="button" class="sx-opt sx-szx" data-szx aria-label="ביטול">${icon('x', 16)}</button></span>`
        : `<span class="sx-opw">${btn}</span>`}</div>`;   // 16/12: "דחה" ירד מהשורה (0 שימושים) — בכרטיס, ⋯ ← "דחייה לתאריך"
  };
  const OPEN = dayView.open ||= new Set();
  const sect = (g, title, list) => { if (!list.length) return ''; const cut = !OPEN.has(g) && list.length > 5 ? 5 : list.length;
    return `<section class="sx-sec sx-g-${g}"><div class="sx-sh"><h3>${title}</h3><span class="sx-c">${num(list.length)}</span></div><div class="sx-rows">${list.slice(0, cut).map(r => rowHtml(r, g)).join('')}</div>${cut < list.length ? `<button type="button" class="sx-more" data-more="${g}">עוד ${num(list.length - cut)}</button>` : ''}</section>`; };
  const draw = () => {
    lime = true;
    const dh = DEC_G.map(([k, title]) => sect(k, title, G.get(k))).join(''), html = DAY_G.map(([k, title]) => sect(k, title, G.get(k))).join('');
    // 16/12: פס התקדמות "X מתוך Y טופלו היום" (done = מה שנשמר היום בטלפון, מהשורה ומהכרטיס)
    const DN = doneGet(), dn = DN.size, of = dn + rows.filter(r => !DN.has(r.opp_id) && !strips.has(r.opp_id) && !DEC.has(dayG(r))).length, pct = of ? Math.round(dn * 100 / of) : 0;
    const prog = of ? `<div class="sx-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${dn}" aria-label="${dn} מתוך ${of} טופלו היום"><div class="sx-progt"><b class="sx-n">${num(dn)}</b><span>מתוך <bdi dir="ltr">${num(of)}</bdi> טופלו היום</span></div><i><b style="inline-size:${pct}%"></b></i></div>` : '';
    $('#sxlist').innerHTML = dh + (prog || `<div class="sx-day">לפעולה עכשיו</div>`) + (html || `<div class="empty-line sx-empty">${icon('check', 20)} אין מה לעשות עכשיו.</div>`);
    const TOPQ = [...DEC_G, ...DAY_G].flatMap(([k]) => G.get(k)); decVis(); const REST = allLeads(new Set(TOPQ.map(r => r.opp_id))) || [];
    DAYQ = [...TOPQ.filter(r => !strips.has(r.opp_id)).map(r => ({ id: r.opp_id, title: r.title })), ...REST.map(o => ({ id: o.id, title: short(o.title) }))]; keepQ();   // סבב A: הסדר של "לבא ›"
    bind();
    if (split) { const shown = $$('#sxlist .sx-w:not(.done)').map(w => w.dataset.id); if (!F.sel || !shown.includes(F.sel)) F.sel = shown[0] || null; paneShow(); }
  };
  const paneShow = () => { const p = $('#sxpane'); if (!p) return; $$('.sx-w', box).forEach(w => w.classList.toggle('sel', w.dataset.id === F.sel));
    if (!F.sel) { p.innerHTML = ''; p.dataset.id = ''; return; } if (p.dataset.id === F.sel) return; p.dataset.id = F.sel; oppCard(p, F.sel, { embedded: true, row: IDX.get(F.sel), onDone: again }); };
  // כותרת "החלטות שלך" רק כשיש בה משהו (שורות אישור / הקצאה, שבב מורנינג, שורת בנק)
  const decVis = () => { const h = $('#sxdech', box); if (h) h.hidden = !($$('#sxlist .sx-sec', box).some(x => DEC_G.some(([k]) => x.classList.contains('sx-g-' + k))) || !$('#sxmq', box)?.hidden || !$('#sxbk', box)?.hidden); };
  // "כל הלידים שלי" (במקום הלשונית "הלידים שלי"): קיפול בתחתית. נציג — שלו (השרת מסנן); שותף — אחראי או קרדיט, בלי הבנק. שורה = שם · שלב · צעד הבא
  const allLeads = up => { const el = $('#sxall', box); if (!el) return [];
    const L = ALLO.filter(o => (o.type || 'lead') === 'lead' && o.intake_status !== 'unverified' && (isRep() || (!o.bank_rep && (o.owner_id === me() || o.credit_to === me()))));
    if (!L.length) { el.innerHTML = ''; return []; }
    const d0 = o => o.next_action_at ? day10(o.next_action_at) : '', key = o => { const d = d0(o); return !d ? '1' : '0' + d; };
    const open = L.filter(o => isOpen(o) && !up?.has(o.id)).sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0), shut = L.filter(o => !isOpen(o)).sort((a, b) => String(b.stage_at || '').localeCompare(String(a.stage_at || '')));
    const away = o => o.owner_id && o.owner_id !== me() && !isRep() ? 'אצל ' + (first(o.owner?.full_name) || 'אחר') : '', byId = new Map(L.map(o => [o.id, o]));
    el.innerHTML = `<details class="fold sx-all"${dayView.all ?? (isRep() || !$$('#sxlist .sx-w', box).length) ? ' open' : ''}><summary><span class="sh">שאר הלידים שלי</span><span class="count">${open.length}</span></summary><div id="sxallb"><div class="skel"></div></div></details>`;
    const D = $('.sx-all', el), fill = async () => {
      if (D.dataset.on) return; D.dataset.on = '1';
      const [QM, TM] = await Promise.all([openQuotes().catch(() => new Map()), touchLoad().catch(() => new Map())]); const b = $('#sxallb', el); if (!b) return;
      const row = o => leadRow(o, statusOf(o, QM.get(o.id), TM.get(o.id)), { extra: away(o) });
      const QL = open.filter(o => QSTG.has(norm(o))), OL = open.filter(o => !QSTG.has(norm(o))), gr = (t, L) => L.length ? `${QL.length && OL.length ? `<div class="sx-sh"><h3>${t}</h3><span class="sx-c">${num(L.length)}</span></div>` : ''}<div class="sx-lrs">${L.map(row).join('')}</div>` : '';
      b.innerHTML = `${gr('הצעות אצל הלקוח', QL)}${gr('בהמשך', OL)}${shut.length ? `<details class="fold sx-shut"><summary><span class="sh">נסגרו או בהמתנה</span><span class="count">${shut.length}</span></summary><div class="sx-lrs">${shut.slice(0, 80).map(row).join('')}</div></details>` : ''}`;
      bindRows(b, id => byId.get(id), again, { onPick: split ? id => { F.sel = id; paneShow(); } : null }); };
    if (D.open) fill();
    D.ontoggle = e => { if (e.target !== e.currentTarget) return; dayView.all = e.target.open; if (dayView.all) fill(); }; D.querySelector(':scope>summary')?.addEventListener('click', () => { if (!D.open && !isRep()) trackAct('sales:all-leads'); }); return [...open.filter(o => QSTG.has(norm(o))), ...open.filter(o => !QSTG.has(norm(o)))]; };
  // פעולה מהשורה: גיליון (אם צריך) → השורה מתקפלת לפס ירוק עם ביטול → הקריאה יוצאת אחרי 8 שניות
  const commit = (r, action, payload, text) => {
    const id = r.opp_id;
    const run = async () => { PENDING.delete(id); const s = strips.get(id); if (s) s.undo = false; const res = await sendAct(id, action, payload);
      if (res.ok || res.queued) { if (res.queued) toast('נשמר · יישלח כשתחזור קליטה', 2400); if (box.isConnected) draw(); return; }
      strips.delete(id); done.delete(id); doneSet(done); if (box.isConnected) draw(); explain(res, ctxOf(r)); };
    SNZ.delete(id); strips.set(id, { text, undo: true }); done.add(id); doneSet(done); haptic('success');
    PENDING.set(id, { t: setTimeout(run, 8000), run }); draw();
  };
  const stageDone = (r, text) => { strips.set(r.opp_id, { text, undo: false }); done.add(r.opp_id); doneSet(done); draw(); };
  const bind = () => {
    const R = b => IDX.get(b.closest('[data-id]').dataset.id);
    $$('#sxlist [data-op]').forEach(b => b.onclick = e => { e.stopPropagation(); const r = R(b); if (r) handleOpt(ctxOf(r), b.dataset.op, { act: (a, p, t) => commit(r, a, p, t), stage: t => stageDone(r, t) }); });
    $$('#sxlist [data-snz]').forEach(b => b.onclick = e => { e.stopPropagation(); SNZ.clear(); SNZ.add(R(b).opp_id); haptic('tap'); draw(); });
    $$('#sxlist [data-szx]').forEach(b => b.onclick = e => { e.stopPropagation(); SNZ.clear(); draw(); });
    $$('#sxlist [data-sz]').forEach(b => b.onclick = e => { e.stopPropagation(); const r = R(b), d = plus(+b.dataset.sz); commit(r, 'snooze', { date: d }, `נדחה ל${d === plus(1) ? 'מחר' : '-' + dm(d)}`); });
    $$('#sxlist [data-more]').forEach(b => b.onclick = () => { OPEN.add(b.dataset.more); draw(); });
    $$('#sxlist [data-undo]').forEach(b => b.onclick = () => { const id = b.dataset.undo, p = PENDING.get(id); if (p) clearTimeout(p.t); PENDING.delete(id); strips.delete(id); done.delete(id); doneSet(done); haptic('tap'); draw(); });
    $$('#sxlist [data-out]').forEach(a => a.addEventListener('click', e => e.stopPropagation()));
    // לחיצה על השורה: במחשב = כרטיס בצד; בטלפון = הכרטיס עצמו
    $$('#sxlist .sx-w:not(.done)').forEach(w => w.onclick = e => {
      if (split) { if (e.target.closest('a,button')) { if (e.target.closest('a.sx-name,a[data-open]')) { e.preventDefault(); F.sel = w.dataset.id; paneShow(); } return; } F.sel = w.dataset.id; paneShow(); return; }
      if (!e.target.closest('a,button')) w.querySelector('a.sx-name')?.click(); });
  };
  if (split) { KEYS = e => { if (!$('#sxlist') || !$('#sheet')?.hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      const L = $$('#sxlist .sx-w:not(.done)'), i = L.findIndex(w => w.dataset.id === F.sel);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const nx = L[Math.min(L.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (nx) { F.sel = nx.dataset.id; paneShow(); nx.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === '1' && i >= 0) L[i].querySelector('[data-i="0"]')?.click(); };
    addEventListener('keydown', KEYS); }
  OUTBACK = { el: box, fn: again };
  draw();
  import('../lib/trials.js').then(m => m.trialsList($('#sxtr', box))).catch(() => {});   // rc184: "ההדגמות והפיילוטים שלי" (באיחור למעלה, באדום)
  // סבב A: ימים בשלב / דחיות / רדום — אחרי הציור הראשון (לא מעכב את הרשימה)
  (async () => { const A = await ageLoad(); if (!A || !box.isConnected) return;
    const S = await slipsOf(rows.map(r => ({ id: r.opp_id, next_action: r.next_action, at: K.get(r.opp_id)?.next_action_at || null })));
    for (const r of rows) { const h = ageBits(A.m.get(r.opp_id), S.get(r.opp_id)); if (h) AB.set(r.opp_id, h); }
    if (AB.size && box.isConnected) draw(); })().catch(() => {});
  // סבב הפישוט: לשותף — שורת פסק דין (במקום לשונית בריאות), שבב מורנינג ושורת בנק (במקום לשונית) בראש, תחת "החלטות שלך". הכל אחרי הציור הראשון
  if (isPartner()) {
    import('./sales-health.js').then(m => { m.verdictLine($('#sxvd', box)).catch(() => {}); return m.morningChip($('#sxmq', box)); }).then(decVis).catch(() => {});
    import('./survey-req.js').then(m => m.queueRow($('#sxsr', box))).then(n => n && decVis()).catch(() => {});   // 393
    if (isPartner()) sourcesRow($('#sxls', box)).then(n => n && decVis()).catch(() => {});   // 403
    rpc('lead_bank_list', {}).then(b => { const n = Array.isArray(b.data) ? b.data.length : 0, el = $('#sxbk', box); if (!n || !el) return;
      el.innerHTML = `<a class="sx-dc" href="#/sales/bank"><span class="grow">${n === 1 ? 'ליד אחד בבנק' : `${num(n)} לידים בבנק`} · למשוך לנציג</span><span class="chev">${icon('chev', 16)}</span></a>`; el.hidden = false; decVis(); }).catch(() => {});
  }
  CL.missLine($('#sxmiss', box)); const onCl = () => box.isConnected ? CL.missLine($('#sxmiss', box)) : removeEventListener('edrone:calllog', onCl); addEventListener('edrone:calllog', onCl);
  outCheck();
}

// ---------- יציאה לחיוג / וואטסאפ → גיליון תוצאה בחזרה (המלצה 10) ----------
// PWA לא רואה את יומן השיחות. הלחיצה על tel: / wa.me מתוך האפליקציה נשמרת במכשיר (רגע היציאה), וכשחוזרים לאפליקציה נפתח גיליון של 4 תוצאות,
// ואחריו "מה הלאה?". נרשם אירוע אחד: שיחה עם התוצאה (opp_act called), או "נשלח בוואטסאפ" כשיצא נוסח (copy_template + mark_sent).
// סגירה בלי תוצאה = הערה "חיוג/וואטסאפ בלי תוצאה" (opp_act note), כך שהיציאה לא הולכת לאיבוד. אפליקציה שנסגרה באמצע: הגיליון עולה בכניסה הבאה (עד 12 שעות)
// 15/12 (call-log): הגיליון, החזרה מחיוג והשמירה עברו ל-calllog.js. כאן רק ההקשר (OUTCTX = CTX) ורענון המסך שפתח את היציאה
const OUTCTX = CL.CTX;
let OUTBACK = null;   // { el, fn }: רענון המסך שפתח את היציאה, אם הוא עוד מוצג
addEventListener('edrone:calllog', e => { trackAct('sales:call-saved'); handled(e.detail?.opp); if (OUTBACK?.el?.isConnected) OUTBACK.fn('נשמר'); });
const outCheck = () => CL.outCheck();
// גיליון שנסגר (משיכה, רקע, Esc, או גיליון אחר שהחליף אותו) → fn
const watchSheet = fn => { const s = $('#sheet'); if (!s) return; const tok = s.dataset.t;
  const mo = new MutationObserver(() => { if (s.dataset.t !== tok || s.hidden) { mo.disconnect(); fn(); } });
  mo.observe(s, { attributes: true, attributeFilter: ['hidden', 'data-t'] }); };

// ---------- מה הלאה? צעד הבא חובה (המלצה 2) ----------
// נפתח אחרי תוצאת שיחה / וואטסאפ, אחרי "בוצע", וכשאין צעד הבא. צ'יפ אחד = צעד הבא עם תאריך (opp_act עם next; השרת סוגר את המשימה הקודמת).
// ליד פתוח לא נשאר בלי צעד הבא: היציאות היחידות הן טיפוח (בהמתנה עם מועד חזרה וסיבה) או סגירה. טיפוח / זכייה רק כשהמעבר מותר (opp_next_ok, NEXT)
function nextSheet(c, done, { sub = '', back = null, onDismiss = null } = {}) {
  let settled = false;
  const al = allowed({ type: c.type || 'lead', stage: c.stage, hold_from: c.hold_from });
  const canHold = al.includes('hold'), canWon = isPartner() && al.includes('won'), who = first(c.contact);
  // rc182 (260): בעסקה שיש בה הצעה אצל הלקוח — הצ'יפ הראשון הוא נקודת המעקב הבאה (7 / 14 / 21 יום מהשליחה), בלחיצה אחת
  const qd = QSTG.has(c.stage) ? qCad(c.q_sent || c.row?.q?.sent_at || c.row?.sent_at) : '';
  const CH = [qd && ['qfu', `מעקב הצעה · ${dm(qd)}`], ['call2', 'שיחה בעוד יומיים'], ['wa1', 'וואטסאפ מחר'], ['meet', 'פגישה / סיור'], ['wait', 'מחכה להם עד…'], canHold && ['hold', 'נדחה לתאריך'], ['close', 'סגירת ליד']].filter(Boolean);
  sheet(`${head('מה הלאה?', c, sub)}<div class="sx-nx">${CH.map(([k, l]) => `<button type="button" class="sx-opt" data-nx="${k}" aria-pressed="false">${l}</button>`).join('')}</div>
    <div class="sx-nd" id="sxnd" hidden></div><button type="button" class="sx-alt2" id="sxoth">צעד אחר…</button>`, (sh, close) => {
    const go = ch => { settled = true; close(); done(ch); };
    const D = $('#sxnd', sh);
    const nextOn = (action, label, opts) => { D.hidden = false; D.innerHTML = `${q(label)}${dateRow('nd', opts, '')}`;
      dateBind(sh, 'nd', v => { const d = v === 'sun' ? nextSunday() : /^\d+$/.test(v) ? plus(+v) : v; if (!d || d < today()) return toast('תאריך מהיום והלאה');
        go({ next: { action, due: d }, text: `${action} · ${dueLbl(d)}` }); }); };
    $$('[data-nx]', sh).forEach(b => b.onclick = () => { $$('[data-nx]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); const k = b.dataset.nx;
      if (k === 'qfu') return go({ next: { action: 'מעקב הצעה', due: qd }, text: `מעקב הצעה · ${dueLbl(qd)}` });
      if (k === 'call2') return go({ next: { action: who ? 'שיחה עם ' + who : 'שיחה', due: plus(2) }, text: `שיחה · ${dm(plus(2))}` });
      if (k === 'wa1') return go({ next: { action: who ? 'וואטסאפ ל' + who : 'וואטסאפ', due: plus(1) }, text: 'וואטסאפ · מחר' });
      if (k === 'meet') return nextOn('פגישה / סיור', 'מתי?', [['1', 'מחר'], ['sun', 'יום א׳'], ['7', 'בעוד שבוע']]);
      if (k === 'wait') return nextOn('מחכים לתשובה', 'מחכים עד', [['3', '3 ימים'], ['7', 'שבוע'], ['14', 'שבועיים']]);
      if (k === 'hold') { let why = '', back = '';   // rc182 (261): "נדחה" = סיבה ותאריך חזרה, שניהם חובה. בתאריך העסקה חוזרת ל"היום"
        D.hidden = false; D.innerHTML = `${q('למה?')}${pick('nh', HOLD_R)}${q('חוזרים אליו')}${dateRow('nhd', HOLD_D, '')}`;
        const fire = () => why && back && go({ hold: { recontact_at: back, reason: why } });
        pickBind(sh, 'nh', v => { why = v; fire(); });
        return dateBind(sh, 'nhd', v => { const d = holdDay(v); if (!d || d <= today()) { back = ''; return toast('תאריך אחרי היום'); } back = d; fire(); }); }
      if (k === 'close') { if (!canWon) return go({ lost: true });
        D.hidden = false; D.innerHTML = `<div class="sx-two"><button type="button" class="sx-opt" id="sxwon">זכינו</button><button type="button" class="sx-opt" id="sxlst">לא נסגר</button></div>`;
        $('#sxwon', sh).onclick = () => go({ won: true }); $('#sxlst', sh).onclick = () => go({ lost: true }); }
    });
    // צעד בנוסח חופשי (היכולת הקודמת של "מה הצעד הבא" בכרטיס)
    $('#sxoth', sh).onclick = () => { $$('[data-nx]', sh).forEach(x => x.setAttribute('aria-pressed', 'false'));
      D.hidden = false; D.innerHTML = `<input id="sxnt2" class="sx-in" placeholder="מה הצעד הבא" autocomplete="off" aria-label="מה הצעד הבא">${dateRow('no', [['1', 'מחר'], ['3', '3 ימים'], ['7', 'שבוע']], '')}`;
      $('#sxnt2', sh).focus();
      dateBind(sh, 'no', v => { const t = $('#sxnt2', sh).value.trim(); if (!t) { $('#sxnt2', sh).focus(); return toast('מה הצעד הבא?'); }
        const d = /^\d+$/.test(v) ? plus(+v) : v; if (!d || d < today()) return toast('תאריך מהיום והלאה'); go({ next: { action: t, due: d }, text: `${t} · ${dueLbl(d)}` }); }); };
  }, back ? { back: () => { settled = true; back(); } } : {});
  if (onDismiss) watchSheet(() => { if (!settled) { settled = true; onDismiss(); } });
}
// base = [פעולה, payload] שנרשמת (שיחה / נוסח / "בוצע"); ch = הבחירה ב"מה הלאה?". next נשלח באותה קריאה. טיפוח = שלב "בהמתנה" אחרי הרישום
async function applyNext(c, [a, p], ch, after) {
  const fin = (res, text) => { if (!explain(res, c)) return false; const bar = (res.ok || res.queued) && afterSave(c, ch.next, text);   // סבב A: לפני after (הרשימה מתרעננת ו-DAYQ משתנה)
    if (res.ok) { haptic('success'); if (!bar) toast(text, 2000, 'success'); } after?.(text); return true; };
  if (ch.next) return fin(await sendAct(c.id, a, { ...p, next: ch.next }), ch.text);
  if (ch.lost) return lostSheet(c, async (a2, p2, text) => {
    if (a2 === 'set_stage:hold') return applyNext(c, [a, p], { hold: p2 }, after);   // rc182: "לא עכשיו" מתוך הסגירה
    if (a === 'called') return fin(await sendAct(c.id, 'called', { ...p, outcome: 'not_interested', ...p2 }), text);
    const r1 = a ? await sendAct(c.id, a, p) : { ok: true }; if (!(r1.ok || r1.queued)) return explain(r1, c);
    return fin(await sendAct(c.id, 'close_lost', p2), text); });
  const r1 = a ? await sendAct(c.id, a, p) : { ok: true };
  if (!(r1.ok || r1.queued)) return explain(r1, c);
  if (ch.hold) return fin(await sendAct(c.id, 'set_stage:hold', ch.hold), `נדחה · חוזרים ${dm(ch.hold.recontact_at)}`);
  if (ch.won) return moveStage(c, 'won', t => after?.(t));
  return fin(r1, ch.text || 'נשמר');
}
// ---------- סבב A: תור רציף ("לבא ›") והוספה ליומן ----------
// אחרי שמירה מ"היום" (גיליון התוצאה / "מה הלאה?" / תיעוד בכרטיס שנפתח משורה): פס תחתון עם "לבא ›" — פותח את הליד הבא בסדר של "היום".
// בלי קפיצה אוטומטית. במחשב (רשימה + כרטיס בצד) אין "לבא": החיצים במקלדת כבר עושים את זה.
// צעד הבא שהוא פגישה / סיור עם תאריך → "הוסף ליומן": אירוע Google Calendar ממולא (כל היום, בתאריך שנבחר). בכותרת: שם הליד וסוג הצעד.
// בפרטים רק קישור לליד באפליקציה (דורש התחברות). בלי טלפון, מייל או סכום
let DAYQ = [];   // [{id, title}] בסדר שבו הרשימה מוצגת ("היום" בכל ציור; כל רשימה אחרת ברגע שפותחים ממנה ליד)
// 22/12: "הבא" היה רק מ"היום", קטן, ונעלם כשהאפליקציה נפתחה מחדש. אף אחד לא לחץ עליו בשבועיים, וליאון חזר לרשימה 65 פעם. עכשיו: מכל רשימה, נשמר במכשיר עד סוף היום
const QK = () => 'edrone-nextq:' + (me() || '');
const keepQ = () => { try { localStorage.setItem(QK(), JSON.stringify({ d: isoDay(), q: DAYQ.slice(0, 300) })); } catch { /* */ } };
const loadQ = id => { if (DAYQ.some(x => x.id === id)) return; try { const s = JSON.parse(localStorage.getItem(QK()) || 'null'); if (s?.d === isoDay() && s.q?.some(x => x.id === id)) DAYQ = s.q; } catch { /* */ } };
const listQ = (root, id) => { if (DAYQ.some(x => x.id === id)) return keepQ();
  const L = [...new Map($$('.sx-lr[data-id]', root).filter(w => !w.closest('.sx-shut,[data-grp=closed]')).map(w => [w.dataset.id, { id: w.dataset.id, title: ($('.sx-lr-a', w)?.textContent || 'ליד').trim().slice(0, 60) }])).values()];
  if (L.length > 1 && L.some(x => x.id === id)) { DAYQ = L; keepQ(); } };
const MEET_RE = /פגיש|סיור/, NOT_MEET = /^לתאם/;
const gdate = d => d.replace(/-/g, '');
const calUrl = (c, nx) => { const end = isoDay(new Date(new Date(nx.due + 'T12:00:00').getTime() + 864e5));
  const P = new URLSearchParams({ action: 'TEMPLATE', text: `${short(c.title)} · ${hideMoneyText(nx.action)}`, dates: `${gdate(nx.due)}/${gdate(end)}`,
    details: `${location.origin}${location.pathname}#/opp/${c.id}`, ctz: 'Asia/Jerusalem' });
  return 'https://calendar.google.com/calendar/render?' + P.toString(); };
// "טופלו היום" (פס ההתקדמות ב"היום"): כל שמירה מהכרטיס נספרת, לא רק מהשורה
const handled = id => { if (!id) return; const d = doneGet(); if (!d.has(id)) { d.add(id); doneSet(d); } };
function afterSave(c, nx, text) {
  handled(c.id);
  const meet = nx?.due && MEET_RE.test(nx.action || '') && !NOT_MEET.test(nx.action || '') ? nx : null;
  const i = DAYQ.findIndex(x => x.id === c.id), nxt = !wide() && i >= 0 ? DAYQ.slice(i + 1).find(x => x.id !== c.id) || null : null;
  if (!meet && !nxt) return false;
  qbar(c, meet, nxt && { ...nxt, pos: DAYQ.indexOf(nxt) + 1, of: DAYQ.length }, text); return true;
}
function qbar(c, meet, nxt, text) {
  $('#sxqb')?.remove(); clearTimeout(qbar.t);
  const el = document.createElement('div'); el.id = 'sxqb'; el.className = 'sx-qb'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="grow"><b>${esc(text || 'נשמר')}</b>${nxt ? `<small>הבא: ${esc(nxt.title)}</small>` : ''}</span>
    ${meet ? `<a class="sx-qba" href="${esc(calUrl(c, meet))}" target="_blank" rel="noopener" data-qcal>הוסף ליומן</a>` : ''}
    ${nxt ? `<a class="sx-qba nx" href="#/opp/${esc(nxt.id)}" data-qn aria-label="לליד הבא: ${esc(nxt.title)}">הבא${nxt.pos ? ` <bdi dir="ltr">${nxt.pos}/${nxt.of}</bdi>` : ''} ›</a>` : ''}
    <button type="button" class="sx-qbx" aria-label="סגירה">${icon('x', 16)}</button>`;
  document.body.appendChild(el); haptic('success');
  const off = () => { clearTimeout(qbar.t); removeEventListener('hashchange', off); el.remove(); };
  $('.sx-qbx', el).onclick = off;
  $('[data-qcal]', el) && ($('[data-qcal]', el).onclick = () => setTimeout(off, 300));
  // מכרטיס ליד: הבא מחליף את הנוכחי (חזרה = "היום", לא הליד הקודם). מהרשימה: מעבר רגיל
  $('[data-qn]', el) && ($('[data-qn]', el).onclick = e => { if (/^#\/opp\//.test(location.hash)) { e.preventDefault(); off(); replaceHash('#/opp/' + nxt.id); } });
  addEventListener('hashchange', off);
  qbar.t = setTimeout(off, 15000);
}
// "בוצע" על הצעד הבא (כרטיס / ציר הזמן): בלי בחירה ב"מה הלאה?" — לא נרשם כלום. setNext: ליד בלי צעד הבא (בלי אירוע "בוצע")
const setNext = (c, after) => nextSheet(c, ch => applyNext(c, ch.next ? ['note', { note: 'צעד הבא: ' + ch.next.action }] : [null, {}], ch, after));
const markDone = (c, after) => { const was = short(c.next_action) || 'הצעד הקודם';
  nextSheet(c, ch => applyNext(c, ['note', { note: 'בוצע: ' + was }], ch, after), { sub: 'בוצע · ' + was }); };

// ---------- בנק לידים (db/196, אביחי 08/12) ----------
// לידים שמחכים לאיש מכירות. שותפים בלבד: מושכים לאט לאט ("משוך לליאון"), עם תקרה רכה של פעילים. איש המכירות לא רואה את המסך.
// קיבוץ במתג אחד: חברה / אזור / סקטור / שלב. חיפוש טקסט. לחיצה על שורה = כרטיס הליד
const BANK_G = [['client', 'חברה'], ['region', 'אזור'], ['sector', 'סקטור'], ['stage', 'שלב']];
const REGIONS = ['צפון', 'חיפה', 'שרון', 'מרכז', 'ירושלים', 'דרום'];
const NOCLS = { client: 'בלי ארגון', region: 'לא ידוע', sector: 'לא מסווג', stage: 'חדש' };
const bankKey = (g, x) => g === 'client' ? short(x.client_name) || NOCLS.client : g === 'region' ? (REGIONS.includes(x.region) ? x.region : NOCLS.region)
  : g === 'sector' ? x.sector || x.org_type || NOCLS.sector : stName({ type: 'lead', stage: x.stage });
const bankOrd = (g, k) => g === 'region' ? (REGIONS.indexOf(k) + 1 || 99) : g === 'stage' ? Object.values(ST.lead).indexOf(k) : Object.values(NOCLS).includes(k) ? 99 : 0;
const ago = n => n == null ? '' : n <= 0 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`;
// משיכה: השרת מחליט על התקרה. מעל התקרה — אישור נוסף ושליחה חוזרת עם p_force
async function bankPull(id, rep, nm, after) {
  if (!navigator.onLine) return toast('משיכה מהבנק דורשת קליטה', 2400, 'error');
  let r = await rpc('lead_bank_pull', { p_opp: id, p_rep: rep || null, p_force: false });
  if (r.data?.reason === 'cap') {
    if (!await confirmBox(`ל${nm} כבר ${r.data.active} פעילים`, { body: `התקרה היא ${r.data.cap}. למשוך בכל זאת?`, ok: 'משוך בכל זאת' })) return;
    r = await rpc('lead_bank_pull', { p_opp: id, p_rep: rep || null, p_force: true });
  }
  if (r.nofn) return toast(NA, 2600);
  if (r.error) return toast(errText(r.error, 'לא נמשך'), 3000, 'error');
  if (!r.data?.ok) return toast({ not_in_bank: 'הליד כבר לא בבנק', not_rep: 'איש המכירות לא פעיל' }[r.data?.reason] || 'לא נמשך', 2800, 'error');
  haptic?.();
  toast(`נמשך ל${nm}`, 8000, 'success');   // 8 שניות ל"בטל"
  const u = document.createElement('button'); u.type = 'button'; u.className = 'undo'; u.textContent = 'בטל';
  u.onclick = async () => { const b = await rpc('lead_bank_return', { p_opp: id, p_rep: r.data.rep }); if (b.error || !b.data?.ok) return toast(errText(b.error, 'לא בוטל'), 2600, 'error'); toast('הוחזר לבנק', 1600); after?.(); };
  $('#toast')?.append(u);
  after?.();
}
async function bankReturn(o, nm, after) {
  if (!navigator.onLine) return toast('החזרה לבנק דורשת קליטה', 2400, 'error');
  const self = o.origin === 'self_sourced';
  if (!await confirmBox(`להחזיר לבנק של ${nm}?`, { body: `הליד יוצא מהרשימה שלו${self ? '. הקרדיט נשאר שלו' : ''}`, ok: 'החזר לבנק' })) return;
  const r = await rpc('lead_bank_return', { p_opp: o.id, p_rep: null });
  if (r.nofn) return toast(NA, 2600);
  if (r.error) return toast(errText(r.error, 'לא הוחזר'), 3000, 'error');
  if (!r.data?.ok) return toast({ closed: 'הליד סגור', not_rep: 'האחראי אינו איש מכירות', lead_only: 'רק ליד' }[r.data?.reason] || 'לא הוחזר', 2800, 'error');
  toast('הוחזר לבנק', 1800, 'success'); after?.();
}
async function bankView(box, again) {
  if (!isPartner()) { box.innerHTML = '<div class="empty-line">המסך הזה לשותפים בלבד</div>'; return; }
  let L, R;
  const [a, b] = await Promise.all([rpc('lead_bank_list', {}), rpc('lead_bank_reps', {})]);
  if (a.nofn || b.nofn) { box.innerHTML = `<div class="empty-card"><span class="ei">${icon('clock', 24)}</span><span class="grow"><b>${NA}</b></span></div>`; return; }
  if (a.offline || a.error || b.error) {
    const c = await cache.get('sales_bank'); if (!c) throw a.error || b.error || new Error('אין קליטה'); [L, R] = c;
  } else { L = a.data || []; R = b.data || []; cache.set('sales_bank', [L, R]); }
  if (!box.isConnected) return;
  if (!F.bg) F.bg = 'client';
  if (F.brep && !R.some(x => x.rep_id === F.brep)) F.brep = null;
  const rep = () => R.find(x => x.rep_id === F.brep) || R.find(x => x.bank_n > 0) || R[0] || null;
  // 203: שם הנציג פעם אחת בכותרת (בכמה נציגים — המתג), ובשורה רק "משוך"
  box.innerHTML = `${R.length > 1 ? `<div class="chips sx-chips" id="bkrep">${R.map(x => `<button type="button" class="chip" data-r="${x.rep_id}">${esc(first(x.full_name))}</button>`).join('')}</div>` : ''}
    <div class="sx-sh sx-bkh"><h3 id="bkh"></h3></div>
    <div class="sx-cnt sx-cnt3" id="bkcnt"></div>
    <input type="search" class="search" id="bkq" placeholder="חיפוש: שם, לקוח, עיר" value="${esc(F.bq || '')}" autocomplete="off" aria-label="חיפוש">
    <div class="chips sx-chips" id="bkg" role="group" aria-label="קיבוץ">${BANK_G.map(([k, l]) => `<button type="button" class="chip" data-g="${k}">${l}</button>`).join('')}</div>
    <div id="bklist" class="stack"></div>`;
  const rowHtml = (x, nm) => { const city = x.city || x.address || '', site = x.site_name && short(x.site_name) !== short(x.title) ? short(x.site_name) : '';
    const sub = [x.client_name && short(x.client_name) !== short(x.title) ? short(x.client_name) : '', [site, city].filter(Boolean).join(', ')].filter(Boolean);
    return `<div class="sx-w sx-r sx-bk" data-id="${x.id}" tabindex="0"><i class="sx-dot ${x.has_quote ? 'ok' : norm({ type: 'lead', stage: x.stage }) === 'new' ? 'blue' : ''}"></i>
      <a class="sx-name" href="#/opp/${x.id}">${esc(short(x.title))}</a><span class="sx-when">${esc(ago(x.age_days))}</span>
      <small class="sx-rt"><button type="button" class="sx-tag sx-clsb" data-cl aria-label="סיווג">${esc([REGIONS.includes(x.region) ? x.region : '', x.sector].filter(Boolean).join(' · ') || 'סווג')}</button> ${stTag({ type: 'lead', stage: x.stage })}${x.has_quote && !['quote_sent', 'discuss'].includes(norm({ type: 'lead', stage: x.stage })) ? ' ' + tag('יש הצעה', 'ok') : ''}${x.est_value != null ? ' ' + amt(x.est_value) : ''}${sub.length ? ' · ' + sub.map(esc).join(' · ') : ''}</small>
      <button type="button" class="sx-opt go" data-pull aria-label="משוך ל${esc(nm)}">משוך</button></div>`; };
  const draw = () => {
    const rp = rep(), nm = first(rp?.full_name) || 'איש המכירות', cap = rp?.cap ?? 10, act = rp?.active_n ?? 0;
    if (rp) F.brep = rp.rep_id;   // הבחירה נשמרת: אחרי משיכת הליד האחרון של איש מכירות — נשארים עליו (בנק ריק), לא קופצים לאחר
    $$('#bkrep [data-r]').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === rp?.rep_id));
    $$('#bkg [data-g]').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === F.bg));
    const mine = L.filter(x => !rp || x.bank_rep === rp.rep_id);
    const qs = String(F.bq || '').trim().toLowerCase();
    const hit = x => !qs || [x.title, x.client_name, x.site_name, x.address, x.city, x.region, x.sector, x.org_type, x.service, x.next_action].some(v => String(v || '').toLowerCase().includes(qs));
    const list = mine.filter(x => hit(x) && (!F.bmf || x.has_quote));
    $('#bkh').textContent = rp ? `מושכים ל${nm}` : 'אין איש מכירות פעיל';
    $('#bkcnt').innerHTML = `<div class="sx-ct"><b class="sx-n">${mine.length}</b><small>בבנק</small></div>
      <div class="sx-ct ${act >= cap ? 'warn' : ''}"><b class="sx-of">${num(act)} מתוך ${num(cap)}</b><small>ל${esc(nm)}</small></div>
      <button type="button" class="sx-ct ${mine.some(x => x.has_quote) ? 'blue' : ''}" data-mf aria-pressed="${!!F.bmf}"><b class="sx-n">${mine.filter(x => x.has_quote).length}</b><small>עם הצעה</small></button>`;
    $('#bkcnt [data-mf]').onclick = () => { F.bmf = !F.bmf; draw(); };
    if (!mine.length) { $('#bklist').innerHTML = `<div class="empty-card ok"><span class="ei">${icon('check', 26)}</span><span class="grow"><b>הבנק ריק</b></span></div>`; return; }
    if (!list.length) { $('#bklist').innerHTML = '<div class="empty-line">אין תוצאות</div>'; return; }
    const G = new Map(); for (const x of list) { const k = bankKey(F.bg, x); if (!G.has(k)) G.set(k, []); G.get(k).push(x); }
    const groups = [...G].sort((p, q) => bankOrd(F.bg, p[0]) - bankOrd(F.bg, q[0]) || q[1].length - p[1].length || p[0].localeCompare(q[0], 'he'));
    // קבוצה של ליד אחד בקיבוץ לפי חברה: בלי כותרת נפרדת (אחרת 20 כותרות של 1)
    const solo = F.bg === 'client' ? groups.filter(g => g[1].length === 1) : [], multi = groups.filter(g => !solo.includes(g));
    const grp = (k, X, open) => `<details class="fold sx-bkg"${open ? ' open' : ''}><summary><span class="sh">${esc(k)}</span><span class="count">${X.length}</span></summary><div class="sx-rows">${X.map(x => rowHtml(x, nm)).join('')}</div></details>`;
    $('#bklist').innerHTML = multi.map(([k, X]) => grp(k, X, qs || multi.length <= 6)).join('')
      + (solo.length ? (multi.length ? grp('חברות עם ליד אחד', solo.map(g => g[1][0]), true) : `<div class="sx-rows">${solo.map(g => rowHtml(g[1][0], nm)).join('')}</div>`) : '');
    $$('#bklist [data-pull]').forEach(b => b.onclick = async e => { e.stopPropagation(); b.disabled = true;
      await bankPull(b.closest('[data-id]').dataset.id, rp?.rep_id, nm, () => bankView(box, again)); if (b.isConnected) b.disabled = false; });
    $$('#bklist [data-cl]').forEach(b => b.onclick = e => { e.stopPropagation(); const x = L.find(y => y.id === b.closest('[data-id]').dataset.id); if (x) clsSheet(x, () => bankView(box, again)); });
    $$('#bklist .sx-bk').forEach(w => w.onclick = e => { if (!e.target.closest('a,button')) w.querySelector('a.sx-name')?.click(); });
  };
  $$('#bkrep [data-r]').forEach(b => b.onclick = () => { F.brep = b.dataset.r; draw(); });
  $$('#bkg [data-g]').forEach(b => b.onclick = () => { F.bg = b.dataset.g; draw(); });
  $('#bkq').oninput = e => { F.bq = e.target.value; draw(); };
  draw();
}

// ---------- סיווג ליד (db/198): אזור + סקטור מתפריט נפתח, רשימות סגורות מהשרת ----------
// שותף: שני תפריטים בכרטיס ובגיליון מהבנק. איש מכירות: לקריאה בלבד בליד שלו. כל שינוי = אירוע בציר הזמן
const SECTORS0 = ['מסחר וקניונים', 'משרדים', 'תעשייה', 'לוגיסטיקה', 'מוסדות ציבור', 'בריאות', 'מגורים', 'מלונאות ותיירות', 'תשתיות ואנרגיה', 'ביטחון', 'אחר'];
let CLS_OPT = null;
async function clsOptions() {
  if (CLS_OPT) return CLS_OPT;
  const r = await rpc('opp_class_options', {});
  CLS_OPT = !r.error && r.data?.sectors ? r.data : { regions: REGIONS, sectors: SECTORS0 };
  return CLS_OPT;
}
const clsSel = (k, label, opts, cur, none, dis) => `<label class="sx-cls-f"><span>${label}</span><select data-cls="${k}"${dis ? ` disabled title="${esc(dis)}"` : ''}>
  <option value="">${none}</option>${opts.map(v => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
async function clsSave(id, k, v) {
  if (!navigator.onLine) { toast('שינוי סיווג דורש קליטה', 2400, 'error'); return null; }
  regionReset(); const r = await rpc('opp_set_class', { p_opp: id, p_region: k === 'region' ? v : null, p_sector: k === 'sector' ? v : null });
  if (r.nofn) { toast(NA, 2600); return null; }
  if (r.error) { toast(errText(r.error, 'לא נשמר'), 3000, 'error'); return null; }
  if (r.data?.ok === false) { toast(r.data.missing?.[0]?.label || 'לא נשמר', 2800, 'error'); return null; }
  if (r.data?.changed) toast('הסיווג נשמר', 1400, 'success');
  return r.data;
}
// אזור: "" = אוטומטי (מחושב מקואורדינטות / עיר). בחירה מפורשת = ידני, גם אם זה אותו ערך
const autoLbl = c => c.region_manual ? 'אוטומטי' : `אוטומטי (${c.region || 'לא ידוע'})`;
// בכרטיס: נטען אחרי הציור (כמו המצגות והצ'אט). בלי שרת מעודכן — לא מוצג
async function oppClass(box, id, after) {
  if (!box || !navigator.onLine) return;
  const [r, O] = await Promise.all([rpc('opp_class', { p_opp: id }), isPartner() ? clsOptions() : null]);
  if (!box.isConnected || r.error || !r.data) return;
  const c = r.data;
  if (!isPartner()) {
    const t = [c.region, c.sector || c.org_type].filter(Boolean);
    box.innerHTML = t.length ? `<div class="sx-cls ro">${t.map(x => tag(x)).join(' ')}</div>` : '';
    return;
  }
  // סבב הפישוט: בתוך הקיפול "עוד פרטים" של הכרטיס (לא אזור נפרד) — שני התפריטים ישירות
  box.innerHTML = `<div class="sx-clsz"><div class="sx-cls">${clsSel('region', 'אזור', O.regions, c.region_manual ? c.region : '', autoLbl(c))}${clsSel('sector', 'סקטור', O.sectors, c.sector, 'לא מסווג', c.has_client ? '' : 'קודם לשייך ארגון')}</div>
    ${c.has_client ? '' : '<small class="sx-cls-n">סקטור: קודם לשייך ארגון</small>'}</div>`;
  // אחרי שמירה: התווית מתרעננת מהשרת (גם "אוטומטי (אזור מחושב)"), ואז הכרטיס
  $$('[data-cls]', box).forEach(s => s.onchange = async () => { s.disabled = true; const d = await clsSave(id, s.dataset.cls, s.value); s.disabled = false;
    await oppClass(box, id, after); if (d?.changed) after?.(); });
}
// מהבנק: גיליון עם אותם שני תפריטים
async function clsSheet(x, after) {
  if (!navigator.onLine) return toast('שינוי סיווג דורש קליטה', 2400, 'error');
  const [O, r0] = await Promise.all([clsOptions(), rpc('opp_class', { p_opp: x.id })]);
  if (r0.nofn) return toast(NA, 2600);
  if (r0.error || !r0.data) return toast(errText(r0.error, 'לא נטען'), 2600, 'error');
  const c = r0.data, rg0 = c.region_manual ? c.region : '';
  sheet(`<h3>סיווג</h3><div class="sx-subh">${esc(short(x.title))}</div>
    <div class="sx-cls sx-cls-sh">${clsSel('region', 'אזור', O.regions, rg0, autoLbl(c))}${clsSel('sector', 'סקטור', O.sectors, c.sector, 'לא מסווג', c.has_client ? '' : 'קודם לשייך ארגון')}</div>
    ${c.has_client ? '' : '<small class="sx-cls-n">סקטור: קודם לשייך ארגון</small>'}
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="clok">שמור</button></div>`, (sh, close) => {
    $('#clok', sh).onclick = async () => {
      const rg = $('[data-cls=region]', sh).value, sc = $('[data-cls=sector]', sh).value, b = $('#clok', sh);
      const p = { p_opp: x.id, p_region: rg !== rg0 ? rg : null, p_sector: c.has_client && sc !== (c.sector || '') ? sc : null };
      if (p.p_region === null && p.p_sector === null) return close();
      if (!navigator.onLine) return toast('שינוי סיווג דורש קליטה', 2400, 'error');
      b.disabled = true; regionReset(); const r = await rpc('opp_set_class', p); b.disabled = false;
      if (r.nofn) return toast(NA, 2600);
      if (r.error) return toast(errText(r.error, 'לא נשמר'), 3000, 'error');
      if (r.data?.ok === false) return toast(r.data.missing?.[0]?.label || 'לא נשמר', 2800, 'error');
      close(); toast('הסיווג נשמר', 1400, 'success'); after?.();
    };
  });
}

// ---------- הקשר לפעולה (מהשורה או מהכרטיס) ----------
const ctxOf = r => ({ id: r.opp_id || r.id, title: short(r.title), type: r.type || 'lead', stage: r.stage, owner_id: r.owner_id, owner_name: r.owner_name || r.owner?.full_name || '',
  next_action: r.next_action, est_value: r.est_value, client: r.client || r.clients?.name || '', contact: r.contact_name || r.contact?.name || '', service: r.service || '', hold_from: r.hold_from,
  row: r });   // שורת התור או רשומת ההזדמנות: אותם שמות שדות (deadline, internal_target, site_visit_at, docs_missing, intake_source)
// פרטים לנוסח (איש קשר, אתר, הצעה אחרונה): נטען רק כשפותחים נוסח
async function ctxFull(c) {
  const [{ data: o }, { data: q }] = await Promise.all([
    sb.from('opportunities').select('id,title,service,contact:contact_id(name,phone,email),clients!opportunities_client_id_fkey(name),sites(name)').eq('id', c.id).maybeSingle(),
    sb.from('opp_quotes').select('doc_no,sent_at,amount_net,status').eq('opp_id', c.id).order('created_at', { ascending: false }).limit(1)]);
  return { ...c, contact: o?.contact?.name || c.contact, phone: o?.contact?.phone, email: o?.contact?.email, site: o?.sites?.name || short(o?.title || c.title), service: o?.service || c.service,
    quote_no: q?.[0]?.doc_no || '', quote_date: q?.[0]?.sent_at ? dm(day10(q[0].sent_at)) : '' };
}

// אפשרות → פעולה. h.act(action,payload,text) כותב (בשורה: עם ביטול; בכרטיס: מיד). h.stage(text) אחרי מעבר שלב שהצליח
// קודי האפשרויות = sales_queue.options (db/186). "פעולה:ארגומנט" (copy_template:quote_followup, set_stage:discuss)
const ONE = { reopen: 'הוחזר לטיפול', approve_pilot: 'פיילוט אושר', verify: 'אומת · לבחינה', questions_sent: 'שאלות הבהרה נשלחו', visit_done: 'סיור קבלנים בוצע',
  start_prep: 'מתחילים להכין' };
function handleOpt(c, code, h) {
  const [k, arg] = String(code).split(':');
  if (k === 'copy_template' && (c.dnc || c.row?.dnc)) return toast('סומן "לא ליצור קשר" · אין נוסחים');
  if (isRep() && REP_NO.has(String(code))) return toast('נשאר אצל השותפים');
  if (k === 'send_deck') return deckSheet(c, h);
  if (k === 'request_survey' || k === 'schedule_survey') return c.owner_id ? surveyReqSheet(c, h) : toast('סיור אפיון: צריך אחראי לליד', 2400);   // 203: מסלול אחד
  if (k === 'called') return callLog(c, h.stage);
  if (k === 'win') return isRep() ? toast(MISS_TOAST.quotes_avihai_only, 2400, 'light') : moveStage(c, 'won', h.stage, okPre(c.row?.ok_ev));   // 203: "אושר" → שער הזכייה עם ראיה
  if (k === 'trial_open' || k === 'approve_pilot' || k === 'reject_pilot') return import('../lib/trials.js').then(m => m.pilotDecide(c.id, () => h.stage?.('פיילוט')));   // 442: אישור בקשת פיילוט = אביחי בלבד, בגיליון (לא opp_act)
  if (k === 'handoff') return handoff(c, h.stage);
  if (k === 'handoff_fix') return fixFrom(c, h.stage);
  if (ASG_ONLY.includes(k) && (c.type || 'lead') === 'lead' && !c.owner_id && !isAssigner()) return toast(MISS_TOAST.assigner_only, 2600);
  const T = { assign: assignSheet, snooze: snoozeSheet, close_lost: lostSheet, copy_template: tplSheet,
    decide: decideSheet, result: resultSheet, docs: docsSheet, submitted: submittedSheet, schedule_visit: dateSheet, set_target: dateSheet, reject_pilot: rejectPilotSheet,
    intake_verify: verifySheet, intake_reject: rejectSheet, intake_dup: dupSheet };
  if (k === 'take') return h.act('take', { next: c.next_action || null }, 'אצלך · פעולה להיום');
  if (k === 'no_answer') return h.act('no_answer', {}, 'לא ענה · ננסה מחר');
  if (ONE[k]) return h.act(k, {}, ONE[k]);
  if (k === 'set_stage' || k === 'stage') return moveStage(c, arg, h.stage);
  if (k === 'quote_draft') return quoteSheet({ id: c.id, type: c.type, stage: c.stage }, null, () => h.stage('הצעה נרשמה'));
  if (k === 'open_spec') return openSpec(c);
  if (T[k]) return T[k](c, (action, payload, text) => h.act(action, payload, text), arg || k);
  location.hash = '#/opp/' + c.id;   // קוד שהממשק לא מכיר: לכרטיס
}
// 203: מסירה לתפעול — ליד שאושר ואין לו פרויקט (opp_create_project; שותפים, השרת אוכף)
async function handoff(c, after) {
  if (isRep()) return toast('פתיחת פרויקט: שותפים בלבד', 2400);
  const TR = await import('../lib/trials.js'), k = await TR.handoffAsk(); if (!k) return;   // rc184: עבודה / פיילוט בתחילת עבודה (שער קטע ראשון)
  if (await createProject({ id: c.id }, 'פרויקט', k.pilot ? pid => TR.gateSave(pid, k.gate) : null)) after?.(k.pilot ? 'נפתח פרויקט · פיילוט בתחילת עבודה' : 'נפתח פרויקט בתפעול');
}
// 203: השלמה למסירה — הפרויקט של הליד (זכייה / פיילוט) → גיליון ההשלמה (lib/handoff.js)
async function fixFrom(c, after) {
  const { data: o } = await sb.from('opportunities').select('project_id').eq('id', c.id).maybeSingle();
  if (!o?.project_id) return toast('לליד אין פרויקט', 2000);
  const m = await import('../lib/handoff.js');
  m.fixSheet(o.project_id, null, () => after?.('הושלם למסירה'));
}
// משימות "להשלים למסירה" שאצלי (tasks: assignee = אני, RLS)
async function fixTasks() {
  const { data, error } = await sb.from('tasks').select('title,instructions,due,auto_key').like('auto_key', 'handoff:fix:%').eq('assignee_id', me()).not('status', 'in', '(done,dropped)').limit(50);
  return error ? [] : data || [];
}
// השלמת אפיון: לאתר הראשי של ההזדמנות (אם אין: לכרטיס)
async function openSpec(c) {
  const { data } = await sb.from('opportunities').select('sites(slug)').eq('id', c.id).maybeSingle();
  location.hash = data?.sites?.slug ? '#/site/' + data.sites.slug + '/go' : '#/opp/' + c.id;
}

// ---------- גיליונות פעולה ----------
const pick = (name, opts, sel) => `<div class="sx-pick" data-pk="${name}">${opts.map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${v === sel}">${l}</button>`).join('')}</div>`;
const pickBind = (sh, name, on) => $$(`[data-pk="${name}"] [data-v]`, sh).forEach(b => b.onclick = () => { $$(`[data-pk="${name}"] [data-v]`, sh).forEach(x => x.setAttribute('aria-pressed', x === b)); on(b.dataset.v, b); });
const head = (t, c, sub = '') => `<h3>${esc(t)}</h3><div class="sx-subh">${esc([c.title, c.client && c.client !== c.title ? c.client : '', sub].filter(Boolean).join(' · '))}</div>`;
const q = t => `<div class="sx-q">${t}</div>`;
const auto = (body, small) => `<div class="sx-auto"><div class="sx-ah">${icon('clock', 14)} משימת המשך שתיווצר</div><div class="sx-task">${av(state.profile?.full_name)}<span class="grow"><b id="sxab">${body}</b>${small != null ? `<small id="sxas">${small}</small>` : ''}</span></div></div>`;
const btns = (ok, danger) => `<div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn ${danger ? 'danger' : 'primary'}" id="sxok">${esc(ok)}</button></div>`;
const dateRow = (name, opts, sel) => `${pick(name, [...opts, ['pick', 'תאריך']], sel)}<input type="date" class="sx-date" id="${name}d" hidden>`;
const dateBind = (sh, name, on) => { const inp = $('#' + name + 'd', sh); pickBind(sh, name, v => { inp.hidden = v !== 'pick'; if (v === 'pick') { inp.focus(); try { inp.showPicker?.(); } catch { /* */ } } else on(v); }); inp.onchange = () => inp.value && on(inp.value); };
const dueLbl = d => d === today() ? 'היום' : d === plus(1) ? 'מחר' : dm(d);

async function assignSheet(c, done) {
  const A = await admins(c.type); let own = c.owner_id || me(), due = today();
  const ACT = ['שיחת היכרות', 'פנייה ראשונית', 'קבע סיור'];
  sheet(`${head('הקצאה', c)}${q('אחראי')}${pick('ow', A.map(a => [a.id, a.id === me() ? `אני (${esc(first(a.full_name))})` : esc(first(a.full_name))]), own)}
    ${q('פעולה הבאה')}${pick('ac', ACT.map(x => [x, x]), ACT.includes(c.next_action) ? c.next_action : '')}<input id="sxact" class="sx-in" value="${esc(c.next_action || '')}" placeholder="או כתבו">
    ${q('עד')}${dateRow('du', [['0', 'היום'], ['1', 'מחר'], ['3', '3 ימים']], '0')}${btns('הקצה')}`, (sh, close) => {
    pickBind(sh, 'ow', v => own = v); pickBind(sh, 'ac', v => { $('#sxact', sh).value = v; });
    dateBind(sh, 'du', v => due = /^\d+$/.test(v) ? plus(+v) : v);
    $('#sxok', sh).onclick = () => { const act = $('#sxact', sh).value.trim(); if (!act) return toast('חסרה פעולה'); close();
      done('assign', { owner: own, next: act, date: due }, `${own === me() ? 'אצלך' : first(A.find(a => a.id === own)?.full_name)} · ${act} ${dueLbl(due)}`); };
  });
}
function snoozeSheet(c, done) {
  let until = plus(1), why = '';
  sheet(`${head('לדחות לתאריך', c)}${q('מתי')}${dateRow('sn', [['1', 'מחר'], ['sun', 'יום א׳ הבא'], ['14', 'בעוד שבועיים']], '1')}${q('למה (רשות)')}${pick('sr', [['ביקשו', 'ביקשו'], ['מחכים לתקציב', 'מחכים לתקציב'], ['חגים', 'חגים']])}
    ${auto(`${esc(c.next_action || 'אותה פעולה')}, ב-${dm(until)}`, 'יוצא מהתור עד אז')}${btns('דחה')}`, (sh, close) => {
    dateBind(sh, 'sn', v => { until = v === 'sun' ? nextSunday() : /^\d+$/.test(v) ? plus(+v) : v; $('#sxab', sh).textContent = `${c.next_action || 'אותה פעולה'}, ב-${dm(until)}`; });
    pickBind(sh, 'sr', v => why = v);
    $('#sxok', sh).onclick = () => { if (!until || until <= today()) return toast('תאריך אחרי היום'); close(); done('snooze', { date: until, reason: why || null }, `נדחה ל-${dm(until)}`); };
  });
}
// rc182 (261): השלמת מקור חסר בעסקה ישנה (opp_source_fill: רק כשריק; שינוי מקור קיים — שותף). רשימה סגורה, בחירה אחת = שמירה
// כרטיס פשוט (16/12): אותה שמירה גם מגיליון "עדכון" (שאלה אחת, לא שורה קבועה בכרטיס)
async function srcFill(c, v) {
  const note = v === 'other' ? await ask('מאיפה הגיע?', { placeholder: 'למשל: כנס מהנדסים', ok: 'שמירה' }) : null;   // 403: "אחר" במילים
  if (v === 'other' && !note?.trim()) return false;
  const r0 = await rpc('opp_source_fill', { p_opp: c.id, p_source: v, ...(note ? { p_note: note.trim() } : {}) }), res = r0.offline || r0.error ? r0 : r0.data || {};
  if (!res.ok) { if (res.missing) toast(res.missing[0]?.label || 'לא נשמר', 2800, 'error'); else explain(res, c); return false; }
  return true;
}
function srcSheet(c, after) {
  sheet(`${head('מאיפה הגיע הליד?', c)}${pick('src', LSRC.map(([k, l]) => [k, esc(l)]))}`, (sh, close) => pickBind(sh, 'src', async v => {
    if (!await srcFill(c, v)) return;
    close(); haptic('success'); toast('מקור: ' + (LSRC_LBL[v] || v), 1600, 'success'); after?.();
  }));
}
// סגירה: ליד = נסגר ללא עסקה; מכרז לפני הגשה = לא מגישים (השרת מחליט לפי השלב); מענק = לא מגישים
export function lostSheet(c, done) {   // 403: מיוצא גם לצילומי המסך (mock)
  let reason = '', back = plusM(3), dnc = false;
  const lead = c.type === 'lead', amtTxt = c.est_value != null && lead ? ` (${nis(c.est_value)})` : '';
  const title = lead ? 'סגירה ללא עסקה' : 'לא מגישים', R = lead ? LOST_R : ['לא עומדים בתנאי סף', 'לא בתחום', 'עומס', 'לוח זמנים', 'לא משתלם'];
  sheet(`${head(title, c)}${lead && allowed({ type: 'lead', stage: c.stage, hold_from: c.hold_from }).includes('hold') ? '<button type="button" class="sx-alt2" id="sxlhold">לא עכשיו? נדחה לתאריך</button>' : ''}${q(lead ? 'סיבה (חובה)' : 'נימוק (חובה)')}${pick('lr', R.map(x => [x, esc(x)]))}${q('לחזור אליהם')}${pick('lb', [['3', 'בעוד 3 חודשים'], ['6', 'בעוד 6 חודשים'], ['summer', 'לפני הקיץ'], ['never', 'לא לחזור']], lead ? '3' : 'never')}
    ${lead ? `<label class="sx-toggle"><input type="checkbox" id="sxdnc"><span>לא לפנות שוב לאיש הקשר הזה</span></label>` : ''}
    <div class="sx-auto"><div class="sx-ah">${icon('clock', 14)} מה יקרה</div><div class="sx-task">${av(state.profile?.full_name)}<span class="grow"><b id="sxab"></b><small id="sxas"></small></span></div></div>${btns(title, true)}`, (sh, close) => {
    if (!lead) back = null;
    const up = () => { $('#sxab', sh).textContent = back ? `יחזור לתור ב-${dm(back)}` : 'לא יחזור לתור'; $('#sxas', sh).textContent = back ? `עם ההקשר הקודם${amtTxt}${reason ? ' והסיבה' : ''}` : (dnc ? 'מסומן "לא לפנות"' : ''); };
    pickBind(sh, 'lr', v => { reason = v; up(); });
    pickBind(sh, 'lb', v => { const y = new Date().getFullYear(), su = `${today() >= y + '-05-01' ? y + 1 : y}-05-01`; back = v === 'never' ? null : v === 'summer' ? su : plusM(+v); up(); });
    $('#sxdnc', sh) && ($('#sxdnc', sh).onchange = e => { dnc = e.target.checked; up(); }); up();
    // rc182 (261): "לא עכשיו" = נדחה עם תאריך חזרה, לא הפסד. אותו done עם פעולת השלב (הקוראים שולחים את הפעולה שקיבלו)
    $('#sxlhold', sh) && ($('#sxlhold', sh).onclick = () => { close(); holdSheet(c, p => done('set_stage:hold', p, `נדחה · חוזרים ${dm(p.recontact_at)}`)); });
    $('#sxok', sh).onclick = () => { if (!reason) return toast(lead ? 'חובה סיבה' : 'חובה נימוק'); close(); done('close_lost', { reason, recontact_at: back, do_not_contact: dnc }, `${lead ? 'נסגר' : 'לא מגישים'} · ${reason}${back ? ' · חוזר ' + dm(back) : ''}`); };
  });
}
// פגישה / הערה (db/192 opp_log_activity). שרת בלי הפונקציה (PGRST202/42883): אותו תוכן דרך opp_act הקיים (called / note + snooze)
const LOGFN_K = 'sx-logfn';
const logFn = () => { try { const v = localStorage.getItem(LOGFN_K); return v === '1' ? true : v === '0' ? false : null; } catch { return null; } };
const setLogFn = v => { try { localStorage.setItem(LOGFN_K, v ? '1' : '0'); } catch { /* */ } };
async function logLegacy(c, p) {
  if (p.kind === 'note') {
    const r = await sendAct(c.id, 'note', { note: p.summary });
    if (!(r.ok || r.queued) || !p.next_at) return r;
    return sendAct(c.id, 'snooze', { date: p.next_at, reason: p.next_text || null });
  }
  return sendAct(c.id, 'called', { outcome: 'later', note: (p.kind === 'meeting' ? 'פגישה: ' : '') + p.summary, date: p.next_at, next: { action: p.next_text, due: p.next_at } });
}
async function logAct(c, p) {
  const args = { p_opp: c.id, p_kind: p.kind, p_summary: p.summary, p_next_at: p.next_at || null, p_next_text: p.next_text || null };
  if (!navigator.onLine) {
    if (logFn() !== true) return logLegacy(c, p);
    await enqueue({ kind: 'rpc', fn: 'opp_log_activity', args, qk: 'opp:' + c.id }); return { queued: true };
  }
  const r = await rpc('opp_log_activity', args);
  if (r.nofn) { setLogFn(false); return logLegacy(c, p); }
  if (!r.error) setLogFn(true);
  if (r.error) return { error: r.error };
  if (r.data?.ok === false || r.data?.missing?.length) return { missing: r.data.missing || [] };
  return { ok: true, data: r.data };
}
// 203: גיליון תיעוד אחד (במקום "התקשרתי · מה סוכם" ו"+ שיחה / פגישה"): סוג · תוצאה בצ'יפ · סיכום (רשות) · המשך שנגזר מהתוצאה וניתן לשינוי.
// שיחה → opp_act called / no_answer (התוצאה, ההמשך והשלב בשרת; בלי קליטה — לתור; בשורת התור — עם ביטול 8 שניות).
// פגישה / הערה → opp_log_activity (בשרת סיכום חובה: בפגישה בלי סיכום נשלח שם התוצאה). "לא מעוניין" → סגירה (lostSheet).
// "רוצים סיור" בליד חדש / ביצירת קשר (מי שמותר לו לבקש) → באותו גיליון גם הבקשה לתפעול: מתי נוח ללקוח · תנאי גישה
const OUTCOME = [['no_answer', 'לא ענה'], ['survey', 'רוצים סיור'], ['quote', 'שולח הצעה'], ['thinking', 'שוקלים'], ['later', 'חוזרים בתאריך'], ['not_interested', 'לא מעוניין']];
const FU_DAYS = { survey: 1, quote: 2, thinking: 3 };
const canSurveyC = c => (c.type || 'lead') === 'lead' && !!c.owner_id && ['new', 'contact'].includes(norm(c)) && (isPartner() || (isRep() && c.owner_id === me()));
// 15/12: שיחה = הגיליון של calllog.js (סיכום כשדיברו, "לא ענה" בלחיצה). פגישה / הערה נשארות כאן
const callLog = (c, after, more = {}) => CL.callSheet({ opp: c.id, title: c.title, client: c.row?.client_id || null }, { done: t => after?.(t), lost: lostSheet, meeting: () => logSheet(c, { act: null, after }, 'meeting'), ...more });
function logSheet(c, { act, after }, kind0 = 'call') {
  if (kind0 === 'call') return callLog(c, after);
  const who = first(c.contact), back = who ? 'לחזור ל' + who : 'לחזור ללקוח';
  const FU = { survey: 'לתאם סיור', quote: 'להכין הצעה', thinking: back, later: back };
  const kinds = kind0 === 'note' ? LOG_K : LOG_K.filter(x => x[0] === 'meeting');   // 15/12: שיחה = גיליון השיחה   // בליד: הערה פנימית = השיחה הפנימית בכרטיס
  let kind = kind0, out = '', due = '', typed = false;
  const OC = () => OUTCOME.filter(([k]) => (k !== 'no_answer' || kind === 'call') && (k !== 'quote' || !isRep()));
  sheet(`${head('תיעוד', c, c.contact)}${kinds.length > 1 ? pick('lk', kinds, kind) : ''}<div id="sxoc"></div>
    <textarea id="sxsum" class="sx-ta" rows="2"></textarea>
    <div id="sxsv" hidden>${q('לתפעול · סיור אפיון')}<input id="sxsw" class="sx-in" maxlength="200" placeholder="מתי נוח ללקוח (רשות)" autocomplete="off"><input id="sxsa" class="sx-in" maxlength="300" placeholder="תנאי גישה (רשות)" autocomplete="off"></div>
    <div id="sxfu" hidden>${q('<span id="sxnq">המשך</span>')}<input id="sxnt" class="sx-in" autocomplete="off" placeholder="${esc(back)}">${dateRow('nx', [['1', 'מחר'], ['3', '3 ימים'], ['7', 'שבוע']], '')}</div>
    <div class="sx-stg" id="sxstg"></div>${btns('שמור')}`, (sh, close) => {
    const sv = () => out === 'survey' && kind !== 'note' && canSurveyC(c);
    const chips = d => $$('[data-pk="nx"] [data-v]', sh).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === d));
    const draw = () => {
      const note = kind === 'note';
      $('#sxoc', sh).hidden = note;
      if (!note) { if (!OC().some(([k]) => k === out)) out = ''; $('#sxoc', sh).innerHTML = pick('oc', OC(), out); pickBind(sh, 'oc', v => { if (v === 'not_interested') { close(); return lostSheet(c, act); } pickOut(v); }); }
      $('#sxsum', sh).placeholder = note ? 'הערה' : 'מה סוכם?';
      $('#sxfu', sh).hidden = note ? false : !out || out === 'no_answer';
      $('#sxnq', sh).textContent = note ? 'המשך (רשות)' : 'המשך';
      $('#sxsv', sh).hidden = !sv();
      $('#sxstg', sh).innerHTML = !note && out && out !== 'no_answer' && norm(c) === 'new' ? `שלב: ${esc(stName(c))} ← <b>יצירת קשר</b>`
        : out === 'thinking' && kind === 'call' && norm(c) === 'quote_sent' && !isRep() ? `שלב: ${esc(stName(c))} ← <b>בדיון</b>` : '';
    };
    const pickOut = v => { out = v; const n = FU_DAYS[v];
      due = n ? plus(n) : ''; chips(n ? String(n) : '');
      if (!typed) $('#sxnt', sh).value = FU[v] || ''; draw(); };
    if (kinds.length > 1) pickBind(sh, 'lk', v => { if (v === 'call') { close(); return callLog(c, after); } kind = v; draw(); });
    dateBind(sh, 'nx', v => { due = /^\d+$/.test(v) ? plus(+v) : v; });
    $('#sxnt', sh).oninput = () => { typed = true; };
    addMic($('#sxsum', sh));   // סבב A: הכתבה בעברית (אותו רכיב כמו באפיון)
    draw(); if (kind === 'note') setTimeout(() => $('#sxsum', sh).focus(), 80);
    $('#sxok', sh).onclick = async e => {
      const sum = $('#sxsum', sh).value.trim(), nt = $('#sxnt', sh).value.trim(), note = kind === 'note';
      if ((note || kind === 'meeting') && CL.emptySum(sum)) { $('#sxsum', sh).focus(); return toast(note ? 'חסר תוכן' : 'מה סוכם?'); }   // 412: פגישה בלי סיכום = לא
      if (!note && !out) return toast('בחרו תוצאה');
      if (!note && out !== 'no_answer' && !due) return toast('מתי ממשיכים?');
      if (due && due < today()) return toast('תאריך מהיום והלאה');
      const lbl = note ? 'הערה' : OUTCOME.find(x => x[0] === out)[1], nextT = nt || FU[out] || back;
      const S = sv() ? { when: $('#sxsw', sh).value.trim(), access: $('#sxsa', sh).value.trim() } : null;
      const text = out === 'no_answer' ? 'לא ענה · ננסה מחר' : `${lbl}${due ? ' · המשך ' + dueLbl(due) : ''}`;
      const toDiscuss = out === 'thinking' && norm(c) === 'quote_sent' && !isRep() ? { stage: 'discuss' } : {};
      if (kind === 'call' && !S) { close();
        if (out === 'no_answer') return act('no_answer', sum ? { note: sum } : {}, text);
        return act('called', { outcome: out, note: sum || null, date: out === 'later' ? due : null, next: { action: nextT, due }, ...toDiscuss }, text); }
      e.target.disabled = true;
      const res = kind === 'call' ? await sendAct(c.id, 'called', { outcome: out, note: sum || null, next: { action: nextT, due } })
        : await logAct(c, { kind, summary: sum, next_at: due || null, next_text: due ? nextT : null });
      if (!(res.ok || res.queued)) { e.target.disabled = false; return explain(res, c); }
      let msg = res.ok ? text : 'נשמר · יישלח כשתחזור קליטה', good = !!res.ok;
      if (S) { const r2 = await requestSurvey(c, S); good = good && r2.ok; msg = r2.ok ? `${lbl} · סיור אפיון נשלח לתפעול` : `התיעוד נשמר · סיור אפיון: ${r2.msg}`; }
      close(); haptic('success'); const bar = !S && (res.ok || res.queued) && afterSave(c, due ? { action: nextT, due } : null, msg);
      if (!bar) toast(msg, S ? 3200 : 2000, good ? 'success' : undefined); after?.(msg);
    };
  });
}

// נוסחים: השרת ממלא (opp_act copy_template:<code> בלי mark_sent = קריאה בלבד). בלי שרת/קליטה: מילוי מקומי מאותן תבניות.
// המערכת לא שולחת. "סמנתי שנשלח" = opp_act copy_template:<code> {mark_sent, text, channel} → יומן + משימת מעקב
const TPL0 = [
  { code: 'first_contact', title: 'פנייה ראשונית', channel: 'whatsapp', body: 'היי {first_name}, כאן {sender} מ-E-Drone.\nקיבלנו את הפנייה לגבי {service} ב{site}. נשמח לתאם שיחה קצרה או סיור באתר.\nמתי נוח לך?' },
  { code: 'schedule_survey', title: 'תיאום סיור', channel: 'whatsapp', body: 'היי {first_name}, כאן {sender} מ-E-Drone.\nנשמח לתאם סיור קצר ב{site} כדי לאפיין את העבודה.\nמה מתאים לך השבוע?' },
  { code: 'quote_followup', title: 'מעקב אחרי הצעה', channel: 'whatsapp', body: 'היי {first_name}, כאן {sender} מ-E-Drone.\nרציתי לבדוק אם יצא לך לעבור על ההצעה ל{service} ב{site} ששלחנו ב-{quote_date}.\nאם נוח, נשמח לתאם שיחה קצרה השבוע.' },
  { code: 'hold_return', title: 'חזרה לליד בהמתנה', channel: 'whatsapp', body: 'היי {first_name}, כאן {sender} מ-E-Drone.\nדיברנו לפני זמן מה על {service} ב{site}. רציתי לבדוק אם עכשיו זמן טוב לחזור לזה.' },
];
let TPLS = null;
async function templates() {
  if (TPLS) return TPLS;
  const { data, error } = await sb.from('sales_templates').select('code,title,channel,body,active,sort').order('sort');
  TPLS = !error && data?.length ? data.filter(t => t.active !== false) : TPL0; return TPLS;
}
const fill = (body, c) => { const M = { first_name: first(c.contact), sender: first(state.profile?.full_name), site: c.site || c.title, service: svcName(c.service), quote_no: c.quote_no, quote_date: c.quote_date };
  return String(body).replace(/\{([a-z_]+)\}/g, (m, k) => M[k] || m); };
// 203: וואטסאפ עם נוסח. רק טלפון ישראלי / בינ"ל תקין (972…, 11–15 ספרות). אין טלפון → נשאר "העתק"
const waNo = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '972' + d.slice(1); return d.length >= 11 && d.length <= 15 ? d : ''; };
const waUrl = (phone, text) => `https://wa.me/${waNo(phone)}?text=${encodeURIComponent(text)}`;
const PH = { first_name: 'שם', site: 'אתר', service: 'שירות', quote_no: 'מספר הצעה', quote_date: 'תאריך הצעה', visit_date: 'תאריך סיור', sender: 'השם שלך' };
async function serverFill(id, code) {
  const r = await rpc('opp_act', { p_opp: id, p_action: 'copy_template:' + code, p_payload: {} });
  return !r.error && !r.offline && r.data?.template?.body ? r.data.template : null;
}
async function tplSheet(c0, done, code) {
  const [c, T] = await Promise.all([ctxFull(c0), templates()]);
  let t = T.find(x => x.code === code) || T[0], ch = t.channel === 'email' || (!c.phone && c.email) ? 'email' : 'whatsapp';
  sheet(`${head(waNo(c.phone) ? 'נוסח לשליחה' : 'נוסח להעתקה', c, c.contact)}<div class="sx-pick">${T.map(x => `<button type="button" class="chip" data-tk="${esc(x.code)}" aria-pressed="${x.code === t.code}">${esc(x.title)}</button>`).join('')}</div>
    ${q('ערוץ')}${pick('ch', [['whatsapp', 'וואטסאפ'], ['email', 'מייל']], ch)}${q('הנוסח (אפשר לערוך)')}<textarea id="sxtpl" class="sx-ta sx-tpl" rows="6"></textarea><div id="sxun" class="sx-un" hidden></div>
    <div class="sx-fine">${icon('shield', 14)}<span>${waNo(c.phone) ? 'המערכת לא שולחת. השליחה בוואטסאפ, בלחיצה שלך.' : 'המערכת לא שולחת. מעתיקים, שולחים מהטלפון, ומסמנים.'}</span></div>
    <div class="row-btns sx-btns" id="sxbt"></div><small class="muted sx-after">אחרי סימון: משימת מעקב ל-3 ימים, עד שיש תשובה</small>`, (sh, close) => {
    // כפתור ראשי אחד: וואטסאפ כשיש טלפון וערוץ וואטסאפ; אחרת "סמנתי שנשלח". אחרי וואטסאפ: "נשלח?" כן / לא
    const wa = () => ch === 'whatsapp' && !!waNo(c.phone);
    const mark = how => { close(); done('copy_template:' + t.code, { mark_sent: true, channel: how || ch, text: $('#sxtpl', sh).value }, `${t.title} · ${how === 'whatsapp' ? 'נשלח בוואטסאפ' : 'סומן כנשלח'} · מעקב ${dm(plus(3))}`); };
    const btnsDraw = () => { const B = $('#sxbt', sh);
      B.innerHTML = wa() ? `<button class="btn ghost" id="sxcp">העתק</button><a class="btn primary" id="sxwa" href="#" target="_blank" rel="noopener">שלח בוואטסאפ</a>`
        : `<button class="btn ghost" id="sxcp">העתק</button><button class="btn primary" id="sxok">סמנתי שנשלח</button>`;
      $('#sxcp', sh).onclick = async () => { try { await navigator.clipboard.writeText($('#sxtpl', sh).value); haptic('success'); toast('הועתק', 1200, 'success'); } catch { $('#sxtpl', sh).select(); toast('סמנו והעתיקו'); } };
      if ($('#sxok', sh)) $('#sxok', sh).onclick = () => mark();
      if ($('#sxwa', sh)) $('#sxwa', sh).onclick = e => { const a = e.currentTarget; a.href = waUrl(c.phone, $('#sxtpl', sh).value); haptic('tap');
        setTimeout(() => { if (!sh.isConnected) return;
          B.innerHTML = `<span class="grow sx-q">נשלח?</span><button class="btn ghost" id="sxno">לא</button><button class="btn primary" id="sxyes">כן, נשלח</button>`;
          $('#sxyes', sh).onclick = () => mark('whatsapp'); $('#sxno', sh).onclick = btnsDraw; }, 400); };
    };
    const set = async () => { const ta = $('#sxtpl', sh); ta.value = fill(t.body, c);
      const srv = await serverFill(c.id, t.code); if (srv && sh.isConnected && $('#sxtpl', sh) === ta) ta.value = srv.body;
      ta.value = ta.value.replace(/\{([a-z_]+)\}/g, (m, k) => PH[k] ? `[${PH[k]}]` : m);   // מה שלא מולא: סוגריים בעברית, בולט ולא נשבר ב-RTL
      const un = [...new Set(ta.value.match(/\[[^\]]+\]/g) || [])]; $('#sxun', sh).hidden = !un.length; $('#sxun', sh).innerHTML = un.length ? `${icon('alert', 14)} להשלים לפני ששולחים: ${un.map(esc).join(' ')}` : ''; };
    $$('[data-tk]', sh).forEach(b => b.onclick = () => { t = T.find(x => String(x.code) === b.dataset.tk); $$('[data-tk]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); set(); });
    pickBind(sh, 'ch', v => { ch = v; btnsDraw(); }); set(); btnsDraw();
  });
}
// מכרז: החלטת הגשה עם נימוק (opp_act decide). מגישים: יעד פנימי (רשות, ברירת מחדל 3 ימים לפני ההגשה)
function decideSheet(c, done, _k, force) {
  let go = force || '', target = '';
  const dl = c.row?.deadline, def = dl && daysTo(dl) > 3 ? isoDay(new Date(new Date(day10(dl) + 'T12:00').getTime() - 3 * 864e5)) : '';
  sheet(`${head('החלטת הגשה', c, dl ? 'הגשה ' + dm(day10(dl)) : '')}${pick('go', [['go', 'מגישים'], ['no_go', 'לא מגישים']], go)}${q('נימוק (חובה)')}<textarea id="sxnote" class="sx-ta" rows="2" placeholder="תנאי סף, התאמה, עומס"></textarea>
    <div id="sxtg" ${go === 'go' ? '' : 'hidden'}>${q('יעד פנימי')}${dateRow('tg', def ? [[def, 'שלושה ימים לפני']] : [['3', 'בעוד 3 ימים']], def || '3')}</div>${btns('שמור החלטה')}`, (sh, close) => {
    target = def || plus(3);
    pickBind(sh, 'go', v => { go = v; $('#sxtg', sh).hidden = v !== 'go'; });
    dateBind(sh, 'tg', v => target = /^\d+$/.test(v) ? plus(+v) : v);
    $('#sxok', sh).onclick = () => { const r = $('#sxnote', sh).value.trim(); if (!go) return toast('בחרו החלטה'); if (!r) return toast('חובה נימוק'); close();
      done('decide', { decision: go, reason: r, target: go === 'go' ? target : null }, go === 'go' ? `מגישים · יעד ${dm(target)}` : 'לא מגישים'); };
  });
}
// מכרז / מענק: תוצאה (opp_act result). מכרז שהפסדנו: הזוכה בפועל (זכייה של מתחרה = "לא זכינו")
function resultSheet(c, done, _k, force) {
  const grant = c.type === 'grant', W = grant ? [['approved', 'אושר'], ['rejected', 'נדחה']] : [['won', 'זכינו'], ['lost', 'לא זכינו']];
  let res = force ? (force === 'won' ? W[0][0] : W[1][0]) : '';
  const loss = () => res === 'lost';
  sheet(`${head('תוצאה', c)}${pick('rs', W, res)}<div id="sxwin" ${loss() ? '' : 'hidden'}>${q('מי זכה בפועל (חובה)')}<input id="sxwn" class="sx-in" placeholder="שם הזוכה">
    <label class="sx-toggle"><input type="checkbox" id="sxwu"><span>זוכה לא ידוע</span></label>${q('סכום הזכייה (אם פורסם)')}<input id="sxwa" class="sx-in" inputmode="decimal" dir="ltr"></div>
    ${q('הערה (רשות)')}<textarea id="sxnote" class="sx-ta" rows="2"></textarea>${btns('שמור תוצאה')}`, (sh, close) => {
    pickBind(sh, 'rs', v => { res = v; $('#sxwin', sh).hidden = !loss(); });
    $('#sxwu', sh).onchange = e => { $('#sxwn', sh).disabled = e.target.checked; if (e.target.checked) $('#sxwn', sh).value = ''; };
    // סיבת ההפסד נגזרת בשרת (זכה מתחרה / זוכה לא ידוע / הבקשה נדחתה): לא נשלחת מכאן
    $('#sxok', sh).onclick = () => { if (!res) return toast('בחרו תוצאה');
      const unk = $('#sxwu', sh).checked, wn = unk ? '' : $('#sxwn', sh).value.trim(), wa = $('#sxwa', sh).value.replace(/[^\d.]/g, '');
      if (loss() && !wn && !unk) return toast('מי זכה? או סמנו "זוכה לא ידוע"'); close();
      done('result', { outcome: res, ...(loss() ? (unk ? { winner_unknown: true } : { winner: wn }) : {}), winner_amount: loss() && wa ? Number(wa) : null, note: $('#sxnote', sh).value.trim() || null },
        W.find(x => x[0] === res)[1] + (wn ? ' · ' + wn : loss() && unk ? ' · זוכה לא ידוע' : '')); };
  });
}
function docsSheet(c, done) {
  const cur = c.row?.docs_missing || [];
  sheet(`${head('מסמכים חסרים', c)}${q('מה חסר (שורה לכל מסמך; ריק = הכל הושלם)')}<textarea id="sxnote" class="sx-ta" rows="4" placeholder="אישור ניהול ספרים&#10;דוח כספי">${esc(cur.join('\n'))}</textarea>${btns('שמור')}`, (sh, close) => {
    $('#sxok', sh).onclick = () => { const docs = $('#sxnote', sh).value.split('\n').map(x => x.trim()).filter(Boolean); close();
      done('docs', { docs }, docs.length ? `חסרים ${docs.length} מסמכים` : 'כל המסמכים הושלמו'); };
  });
}
// הוגש (מכרז / מענק): תאריך בדיקת התוצאה נקבע בשרת
function submittedSheet(c, done) {
  let at = today();
  sheet(`${head('הוגש', c)}${q('מתי הוגש')}${dateRow('mk', [['0', 'היום'], ['-1', 'אתמול']], '0')}${btns('סמן הוגש')}`, (sh, close) => {
    dateBind(sh, 'mk', x => at = /^-?\d+$/.test(x) ? plus(+x) : x);
    $('#sxok', sh).onclick = () => { close(); done('submitted', at === today() ? {} : { date: at }, `הוגש · ${dm(at)}`); };
  });
}
// תאריך יחיד: סיור קבלנים / יעד פנימי
const DATE_T = { schedule_visit: ['סיור קבלנים', 'קבע סיור'], set_target: ['יעד פנימי להגשה', 'שמור יעד'] };
function dateSheet(c, done, code) {
  const [t, ok] = DATE_T[code]; let at = plus(1);
  sheet(`${head(t, c, c.row?.deadline ? 'הגשה רשמית ' + dm(day10(c.row.deadline)) : '')}${q('מתי')}${dateRow('dt', [['1', 'מחר'], ['3', 'בעוד 3 ימים'], ['7', 'בעוד שבוע']], '1')}${btns(ok)}`, (sh, close) => {
    dateBind(sh, 'dt', x => at = /^\d+$/.test(x) ? plus(+x) : x);
    $('#sxok', sh).onclick = () => { close(); done(code, { date: at }, `${t} · ${dm(at)}`); };
  });
}
function rejectPilotSheet(c, done) {
  let r = '';
  sheet(`${head('פיילוט לא מאושר', c)}${q('למה (רשות)')}${pick('rp', [['יקר מדי', 'יקר מדי'], ['לא מוכיח כלום', 'לא מוכיח כלום'], ['ישר להצעה', 'ישר להצעה']])}${auto('להכין הצעה', 'בעוד יומיים · שלב: אפיון בוצע')}${btns('לא מאשר')}`, (sh, close) => {
    pickBind(sh, 'rp', v => r = v);
    $('#sxok', sh).onclick = () => { close(); done('reject_pilot', { reason: r || null }, 'פיילוט לא אושר · להכין הצעה'); };
  });
}
// טיוטה מהחיפוש: אימות והכנסה → opp_act intake_verify {type, service, owner, next:{action,due}} — הכל בטרנזקציה אחת בשרת.
// ערך שהשרת דחה (missing: service / type / owner) → הגיליון נפתח שוב עם הבחירות ושגיאה ליד השדה
const V_ERR = { type: 'סוג לא מוכר. בחרו ליד, מכרז או מענק', service: 'השירות לא בקטלוג. בחרו שירות מהרשימה', owner: 'האחראי לא פעיל. בחרו אחראי אחר' };
async function verifySheet(c, done, _k, prev = null) {
  const [A, S] = await Promise.all([admins(), services()]);
  const defAct = t => t === 'lead' ? 'פנייה ראשונית' : t === 'tender' ? 'החלטה: מגישים או לא' : 'בדיקת התאמה';
  let typ = prev?.typ || c.type || 'lead', svc = prev?.svc ?? (c.service || ''), own = prev?.own || me(), due = prev?.due || today();
  const errs = new Map((prev?.errs || []).map(x => [typeof x === 'string' ? x : x.code, typeof x === 'string' ? x : x.label]));
  const fe = k => errs.has(k) ? `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(V_ERR[k])}</span></div>` : '';
  const other = [...errs].filter(([k]) => !V_ERR[k]).map(([k, l]) => `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(l || k)}</span></div>`).join('');
  const dsel = !prev || due === today() ? '0' : due === plus(1) ? '1' : due === plus(3) ? '3' : '';
  sheet(`${head('אימות והכנסה', c, c.row?.intake_source || '')}${other}${isRep() ? '' : `${q('סוג')}${pick('vt', Object.entries(TYPE), typ)}${fe('type')}`}${q('שירות')}${pick('vs', S.map(x => [x, esc(x)]), svc)}${fe('service')}${q('אחראי')}${pick('vo', A.map(a => [a.id, esc(first(a.full_name))]), own)}${fe('owner')}
    ${q('פעולה הבאה')}<input id="sxact" class="sx-in" value="${esc(prev?.act || defAct(typ))}">${dateRow('vd', [['0', 'היום'], ['1', 'מחר'], ['3', '3 ימים']], dsel)}${btns('אמת והכנס')}`, (sh, close) => {
    pickBind(sh, 'vt', v => { const a = $('#sxact', sh); if (a.value === defAct(typ)) a.value = defAct(v); typ = v; });
    pickBind(sh, 'vs', v => svc = v); pickBind(sh, 'vo', v => own = v); dateBind(sh, 'vd', v => due = /^\d+$/.test(v) ? plus(+v) : v);
    $('#sxok', sh).onclick = () => { const act = $('#sxact', sh).value.trim(); if (!act) return toast('חסרה פעולה'); close();
      const ck = uid();
      RETRY.set(ck, missing => verifySheet(c, done, _k, { typ, svc, own, due, act, errs: missing }));
      done('intake_verify', { ck, type: typ, service: svc || null, owner: own, next: { action: act, due } }, `אומת · ${TYPE[typ]} · ${act} ${dueLbl(due)}`); };
  });
}
function rejectSheet(c, done) {
  let r = '';
  sheet(`${head('לא רלוונטי', c)}${q('סיבה (חובה)')}${pick('rr', [['לא בתחום', 'לא בתחום'], ['אזור', 'אזור'], ['קטן מדי', 'קטן מדי'], ['פג תוקף', 'פג תוקף'], ['אחר', 'אחר']])}<input id="sxnote" class="sx-in" placeholder="פירוט (רשות)">${btns('סמן לא רלוונטי', true)}`, (sh, close) => {
    pickBind(sh, 'rr', v => r = v);
    $('#sxok', sh).onclick = () => { if (!r) return toast('חובה סיבה'); const n = $('#sxnote', sh).value.trim(); close(); done('intake_reject', { reason: n ? `${r} · ${n}` : r }, `לא רלוונטי · ${r}`); };
  });
}
async function dupSheet(c, done) {
  const { data } = await sb.from('opportunities').select('id,title,type,stage,clients!opportunities_client_id_fkey(name)').neq('id', c.id).order('created_at', { ascending: false }).limit(1000);
  const L = data || []; let of = null;
  sheet(`${head('כפילות של…', c)}<input type="search" class="search" id="sxdq" placeholder="חיפוש ליד, מכרז או לקוח" value="${esc(first(c.title))}"><div class="list sx-dupl" id="sxdl"></div>${btns('סמן ככפילות')}`, (sh, close) => {
    const draw = () => { const qq = $('#sxdq', sh).value.trim(); const hits = L.filter(o => !qq || `${o.title} ${o.clients?.name || ''}`.includes(qq)).slice(0, 12);
      $('#sxdl', sh).innerHTML = hits.map(o => `<button type="button" class="lrow${of === o.id ? ' sx-on' : ''}" data-d="${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${typeTag(o.type)} ${esc(stName(o))}${o.clients?.name ? ' · ' + esc(o.clients.name) : ''}</small></span>${of === o.id ? icon('check', 18) : ''}</button>`).join('') || '<div class="empty-line">לא נמצא</div>';
      $$('[data-d]', sh).forEach(b => b.onclick = () => { of = b.dataset.d; draw(); }); };
    $('#sxdq', sh).oninput = draw; draw();
    $('#sxok', sh).onclick = () => { if (!of) return toast('בחרו את הרשומה הקיימת'); close(); done('intake_dup', { dup_of: of }, `כפילות של ${short(L.find(o => o.id === of)?.title)}`); };
  });
}

// ---------- מעבר שלב (כרטיס, צנרת, אפשרות): opp_set_stage, או opp_act כשהמעבר דורש החלטה/תוצאה. השער מחזיר רשימת חסרים ----------
async function moveStage(c, to, after, pre = null) {
  const fin = async (payload, text) => { const t2 = text || 'עבר ל' + stName(c, to); const res = await sendStage(c.id, to, payload); res.to = to;
    if (res.ok) { haptic('success'); toast(t2, 1600, 'success'); after?.(t2); return true; }
    explain(res, c); return false; };
  const viaAct = async (a, p, text) => { const res = await sendAct(c.id, a, p); res.to = to; if (explain(res, c)) { if (res.ok) toast(text, 1600, 'success'); after?.(text); } };
  const ty = c.type || 'lead', s = norm(c);
  if (to === 'hold') return holdSheet(c, p => fin(p, `נדחה עד ${dm(p.recontact_at)}`));
  if (ty === 'lead' && to === 'lost') return lostSheet(c, viaAct);
  if (ty === 'lead' && to === 'won') return evidenceSheet(c, p => fin(p), pre);
  if (ty === 'tender' && (to === 'go' || to === 'no_go')) return decideSheet(c, viaAct, 'decide', to);
  if (ty === 'tender' && to === 'visit') return dateSheet({ ...c, row: c.row }, (a, p) => fin({ date: p.date }, 'סיור קבלנים ' + dm(p.date)), 'schedule_visit');
  if (ty !== 'lead' && to === 'submitted') return submittedSheet(c, viaAct);
  if (ty !== 'lead' && (to === 'won' || (to === 'lost' && (ty === 'tender' || s === 'submitted')))) return resultSheet(c, viaAct, 'result', to);
  if (ty === 'grant' && to === 'lost') return lostSheet(c, viaAct);
  if (ty === 'grant' && to === 'preparing') return viaAct('start_prep', {}, 'מתחילים להכין');
  if (ty === 'tender' && to === 'verified' && s === 'new') return viaAct('verify', {}, 'אומת · לבחינה');
  return fin({});
}
function holdSheet(c, done) {
  let back = plusM(1), why = '';   // rc182 (261): סיבה ותאריך חזרה — שניהם חובה (השרת אוכף: a_opp_hold_guard)
  sheet(`${head(stName(c, 'hold'), c)}${q('למה?')}${pick('hr', [...HOLD_R, ['מחכים לאישור', 'מחכים לאישור']])}${q('חוזרים אליו')}${dateRow('hb', HOLD_D, '1')}${btns('נדחה')}`, (sh, close) => {
    dateBind(sh, 'hb', v => back = holdDay(v)); pickBind(sh, 'hr', v => why = v);
    $('#sxok', sh).onclick = () => { if (!why) return toast('למה נדחה?'); if (!back || back <= today()) return toast('מועד חזרה אחרי היום'); close(); done({ recontact_at: back, reason: why }); };
  });
}
// אישור הצעה: ראיה על ההצעה האחרונה שנשלחה (opp_set_stage won {quote_id, evidence_kind, evidence_note, amount_approved})
// 203: pre = {kind, note} ממולא מראש ("הלקוח מאשר" של הנציג) → אישור בהקשה אחת
async function evidenceSheet(c, done, pre = null) {
  const { data: Q } = await sb.from('opp_quotes').select('id,doc_no,amount_net,sent_at,status').eq('opp_id', c.id).in('status', ['sent', 'waiting', 'approved']).order('sent_at', { ascending: false, nullsFirst: false }).limit(5);
  if (!Q?.length) return gateSheet(c, [{ code: 'no_sent_quote', label: 'אין הצעה שנשלחה. רושמים קודם את ההצעה (סכום ותאריך)' }], 'won');
  let kind = pre?.kind || '', qid = Q[0].id;
  sheet(`${head(stName(c, 'won'), c)}${Q.length > 1 ? `${q('איזו הצעה')}${pick('eq', Q.map(x => [x.id, `${x.doc_no ? esc(x.doc_no) : 'הצעה'}${x.sent_at ? ' · ' + dm(day10(x.sent_at)) : ''}`]), qid)}` : `<div class="sx-ln"><span class="grow"><b>${esc(Q[0].doc_no ? 'הצעה ' + Q[0].doc_no : 'ההצעה')}</b><small>${Q[0].sent_at ? 'נשלחה ' + dm(day10(Q[0].sent_at)) : ''}</small></span>${Q[0].amount_net != null ? amt(Q[0].amount_net) : ''}</div>`}
    ${q('ראיה (חובה)')}${pick('ek', [['written', 'אישור בכתב'], ['po', 'הזמנת רכש'], ['contract', 'חוזה']], kind)}${q('פירוט או קישור')}<input id="sxnote" class="sx-in" placeholder="מספר הזמנה, מייל אישור, קישור לקובץ" value="${esc(pre?.note || '')}">
    ${q('סכום מאושר (אם שונה מההצעה)')}<input id="sxam" class="sx-in" inputmode="decimal" dir="ltr"><p class="err" id="sxeer" role="alert" hidden></p>${btns('אשר')}`, (sh, close) => {
    // E2E v172: "אשר" בלי ראיה = הודעה בתוך הגיליון (מה חסר) + סימון השדה, לא toast שנבלע מאחורי הגיליון
    const er = $('#sxeer', sh), note = $('#sxnote', sh), ek = $('[data-pk="ek"]', sh);
    const clr = () => { er.hidden = true; note.removeAttribute('aria-invalid'); ek.removeAttribute('aria-invalid'); };
    pickBind(sh, 'ek', v => { kind = v; clr(); }); Q.length > 1 && pickBind(sh, 'eq', v => qid = v); note.oninput = clr;
    if (pre) setTimeout(() => $('#sxok', sh)?.focus(), 80);
    $('#sxok', sh).onclick = () => { const n = note.value.trim(), a = $('#sxam', sh).value.replace(/[^\d.]/g, '');
      const miss = [!kind && 'סוג ראיה (אישור בכתב / הזמנת רכש / חוזה)', !n && 'פירוט או קישור לראיה'].filter(Boolean);
      if (miss.length) { er.textContent = 'חסר: ' + miss.join(' · '); er.hidden = false; haptic('warn');
        if (!kind) ek.setAttribute('aria-invalid', 'true'); if (!n) note.setAttribute('aria-invalid', 'true');
        (kind ? note : ek).scrollIntoView({ behavior: 'smooth', block: 'center' }); if (kind) note.focus(); return; }
      close();
      done({ quote_id: qid, evidence_kind: kind, evidence_note: n, ...(a ? { amount_approved: Number(a) } : {}) }); };
  });
}
// שער חסום: מה חסר, עם קישור לתיקון
const FIX = { no_sent_quote: 'card', evidence: 'card', client: 'card', service: 'card', scope: 'card', quote_exists: 'card' };
function gateSheet(c, missing, to) {
  // סבב הפישוט: בשפת מוכר ("לפני X חסר"), בלי משפט הסבר. מתוך הכרטיס עצמו (מסך מלא או בצד במחשב) — בלי "לכרטיס" שמחזיר לאותו מקום
  const lbl = x => typeof x === 'string' ? x : x.label || x.text || x.code || '';
  const onCard = location.hash.startsWith('#/opp/' + c.id) || $('#sxpane')?.dataset.id === c.id;
  sheet(`<h3>${to ? `לפני "${esc(stName(c, to))}" חסר` : 'חסר'}</h3><div class="sx-subh">${esc(c.title || '')}</div>
    <ul class="sx-miss">${missing.map(x => `<li>${icon('alert', 16)}<span class="grow">${esc(lbl(x))}</span>${x?.href ? `<a class="sx-fix" href="${/^#\//.test(String(x.href)) ? esc(x.href) : safeHref(x.href)}">תיקון</a>` : ''}</li>`).join('')}</ul>
    <div class="row-btns sx-btns">${onCard ? '<button class="btn primary" data-close>הבנתי</button>' : `<button class="btn ghost" data-close>ביטול</button><a class="btn primary" href="#/opp/${c.id}" id="sxgo">לכרטיס</a>`}</div>`, (sh, close) => {
    $$('.sx-fix, #sxgo', sh).forEach(a => a.addEventListener('click', () => close()));
  });
}
// "העבר שלב": רק השלבים המותרים מהשלב הנוכחי
const NEED = { hold: 'חובה מועד חזרה', lost: 'חובה סיבה', no_go: 'חובה נימוק', go: 'חובה נימוק', visit: 'מועד סיור', won: '' };
installGates({ ST, COLS, DROPS, TRACK, TRACK_AT, LOST_R, NEED, MISS_TOAST, CALM, SDEF, STATE, SUB: SUBL, MOVES });   // 208 + rc188 (שבעה מצבים)
function stageSheet(c, after) {
  const L = allowed(c), ty = c.type || 'lead';
  const need = s => s === 'won' ? (ty === 'lead' ? 'חובה ראיה' : 'תוצאה רשמית') : s === 'lost' && ty === 'tender' ? 'חובה זוכה בפועל' : NEED[s] || '';
  sheet(`<h3>העבר שלב</h3><div class="sx-subh">${esc(c.title)} · עכשיו: ${esc(stName(c))}</div><div class="sx-stlist">${L.map(s => `<button type="button" class="lrow${s === 'lost' || s === 'no_go' ? ' sx-bad' : ''}" data-s="${s}"><span class="grow"><b>${esc(stName(c, s))}</b>${need(s) ? `<small>${need(s)}</small>` : ''}</span><span class="chev">${icon('chev', 18)}</span></button>`).join('') || '<div class="empty-line">אין מעבר ידני מהשלב הזה</div>'}</div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button></div>`, (sh, close) => {
    $$('[data-s]', sh).forEach(b => b.onclick = () => { close(); moveStage(c, b.dataset.s, after); });
  });
}

// ---------- צנרת ----------
// כמות וסכום לכל שלב = sales_pipeline_totals() (שותפים, db/186): בלי נתוני בדיקה ובלי קליטות שלא אומתו; סכום רק בתחזית (לא מענק).
// "שלי" / שרת בלי הפונקציה: כמות מהכרטיסים, בלי סכום (לא מחשבים סכומים כאן)
let TOT = null;
async function pipeTotals() {
  if (TOT) return TOT;
  const r = await rpc('sales_pipeline_totals', {});
  return r.error || r.offline || !Array.isArray(r.data) ? null : (TOT = r.data);
}
// fixed = אחראי קבוע (הצנרת של ליאון בתוך "צוות"): בלי צ'יפים. אחרת, בליד אצל שותף: צ'יפים כולם / שלי / ליאון / … (sales_owners)
async function funnelView(box, T, again, fixed = null) {
  const chips = !fixed && T === 'lead' && isPartner();
  // 14/12: כל מספר בצנרת = השורות שנפתחות מתחתיו (ספירה מהרשימה עצמה, לא מסיכומי השרת). שורה = אותו סטטוס כמו ברשימת הלידים
  const [D, AD] = await Promise.all([T === 'lead' ? statusData() : opps().then(O => ({ O, SM: new Map() })), chips ? admins('lead').catch(() => []) : []]); if (!box.isConnected) return;
  const O = D.O, TT = null;
  const box406 = new Set(O.map(o => o.parent_opp_id).filter(Boolean));   // 406: ליד אב שיש לו נכסים = מכל, לא נספר (יחידת הספירה = הנכס)
  const base = O.filter(o => o.type === T && o.intake_status !== 'unverified' && !box406.has(o.id));
  if (!fixed && F.owner !== 'all' && F.owner !== 'mine' && !AD.some(a => a.id === F.owner)) F.owner = 'all';
  const own = fixed || F.owner, who = own === 'mine' ? me() : own;
  const L = base.filter(o => own === 'all' || o.owner_id === who);
  const cols = COLS[T], drops = DROPS[T];
  const srv = own === 'all' && TT ? TT.filter(x => x.type === T) : null;
  const sumOf = stages => srv ? srv.filter(x => stages.includes(x.stage)).reduce((a, x) => ({ n: a.n + (x.n || 0), total: x.total == null ? a.total : (a.total || 0) + Number(x.total) }), { n: 0, total: null }) : null;
  // מסונן לאחראי: הסכומים מהרשימה עצמה (סיכומי השרת = כל הצנרת)
  const loc = list => ({ n: list.length, total: list.reduce((a, o) => o.est_value != null ? (a || 0) + Number(o.est_value) : a, null) });
  const colTot = k => srv ? sumOf(cols.find(c => c[0] === k)[2]) : loc(inCol(k));
  const colN = k => colTot(k)?.n ?? inCol(k).length;
  const dropN = k => sumOf(k === 'won' ? ['won', 'handed'] : [k])?.n ?? inDrop(k).length;
  const colAmt = k => { const t = T !== 'grant' && colTot(k); return t && t.total ? `<span class="sx-amt">${amt(t.total)}</span>` : ''; };
  const colOf = o => { const s = norm(o); return cols.find(c => c[2].includes(s))?.[0] || (CLOSED.includes(s) || s === 'hold' ? null : cols[0][0]); };
  const inCol = k => { const C = L.filter(o => isOpen(o) && colOf(o) === k); return D.SM.size ? byStatus(C, D.SM) : C.sort((a, b) => (a.next_action_at || '9') < (b.next_action_at || '9') ? -1 : 1); };
  const inDrop = k => L.filter(o => k === 'won' ? ['won', 'handed'].includes(norm(o)) : norm(o) === k);
  const openTot = T !== 'grant' ? (srv ? sumOf(cols.flatMap(c => c[2])) : loc(cols.flatMap(([k]) => inCol(k)))) : null;
  const needs = o => !o.owner_id || !o.next_action || !o.next_action_at;
  const subTag = o => { const s = norm(o); return T === 'lead' ? (subOf(o) ? tag(subOf(o), s === 'pilot_wait' ? 'warn' : '') : '') + (o.is_subcontract ? tag('קבלן משנה') : '') : s === 'questions' ? tag(stName(o)) : o.internal_target ? tag('יעד ' + dm(o.internal_target), relTone(o.internal_target)) : ''; };
  const why = o => needs(o) && T === 'lead' ? [o.owner_id ? 'אין צעד הבא' : 'בלי אחראי', 'bad'] :   /* 440: ליד פתוח תמיד עם אחראי */ o.next_action_at ? [`${rel(o.next_action_at)}${o.next_action ? ' · ' + short(o.next_action).slice(0, 28) : ''}`, relTone(o.next_action_at)] : o.deadline ? [`הגשה ${dm(o.deadline)} · ${rel(o.deadline)}`, daysTo(o.deadline) <= 7 ? 'warn' : ''] : ['', ''];
  const card = o => { const S0 = D.SM.get(o.id), [w, tone] = S0 ? [S0.stuck ? S0.when : S0.next, S0.stuck ? 'bad' : S0.late ? 'warn' : ''] : why(o).map((x, i) => i ? x : esc(x));   // 14/12: אדום רק לתקוע
    return `<div class="sx-kc" draggable="true" data-o="${o.id}"><a class="sx-kn" href="#/opp/${o.id}" draggable="false">${esc(short(o.title))}</a>
      ${w ? `<div class="sx-kw"><i class="sx-dot ${tone}"></i><span>${w}</span></div>` : ''}
      <div class="sx-kr">${av(o.owner?.full_name)}${svcList(o).length ? `<span class="sx-tag">${esc(svcList(o)[0])}${svcList(o).length > 1 ? ` +${svcList(o).length - 1}` : ''}</span>` : ''}${subTag(o)}${o.est_value != null && T !== 'grant' ? `<span class="sx-amt">${amt(o.est_value)}</span>` : ''}</div>
      <div class="sx-ko"><button type="button" data-mv="${o.id}">העבר שלב ${icon('chev', 14)}</button></div></div>`; };
  // סבב הפישוט: בלי צ'יפ "שלי" (צ'יפ יחיד בלי משמעות). שורת סיכום אחת
  const openN = openTot?.n ?? cols.reduce((a, [k]) => a + colN(k), 0);
  const oc = id => base.filter(o => isOpen(o) && (id === 'all' || o.owner_id === id)).length;
  const chipL = chips ? [['all', 'כולם', oc('all')], ['mine', 'שלי', oc(me())], ...AD.filter(a => a.id !== me()).map(a => [a.id, first(a.full_name), oc(a.id), a.kind]).filter(x => x[2])
    .sort((a, b) => (a[3] === 'rep' ? 0 : 1) - (b[3] === 'rep' ? 0 : 1) || b[2] - a[2])] : [];
  const chipH = chipL.length ? `<div class="chips sx-chips sx-own" id="sxown" role="group" aria-label="סינון לפי אחראי">${chipL.map(([k, l, n]) => `<button type="button" class="chip" data-own="${esc(k)}" aria-pressed="${F.owner === k}">${esc(l)} ${num(n)}</button>`).join('')}</div>` : '';
  const filt = chipH + `<div class="sx-sh sx-fnh"><small class="muted">בצנרת פתוחה · ${num(openN)}</small><span class="grow"></span>${openTot?.total ? `<span class="sx-amt">${amt(openTot.total)}</span>` : ''}</div>`;
  const dropList = F.drop ? inDrop(F.drop) : [];
  const drz = `<div class="sx-drops">${drops.map(([k, l, s]) => `<button type="button" class="sx-drop${F.drop === k ? ' on' : ''}" data-st="${k}" data-drop="${k}"><span class="grow"><b>${l}</b><small>${s}</small></span><span class="sx-c">${num(dropN(k))}</span></button>`).join('')}</div>
    ${F.drop ? `<section class="sx-sec"><div class="sx-sh"><h3>${esc(drops.find(d => d[0] === F.drop)[1])}</h3><span class="sx-c">${num(dropList.length)}</span></div><div class="list">${dropList.slice(0, 60).map(o => `<a class="lrow" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${esc([o.clients?.name, o.lost_reason, o.recontact_at ? 'חוזר ' + dm(o.recontact_at) : ''].filter(Boolean).join(' · '))}</small></span>${stTag(o)}</a>`).join('') || '<div class="empty-line">ריק</div>'}</div></section>` : ''}`;
  if (wide()) {
    box.innerHTML = `${filt}<div class="sx-kb" style="--n:${cols.length}">${cols.map(([k, l]) => { const C = inCol(k);
      return `<section class="sx-col" data-st="${k}"><div class="sx-colh"><b>${l}</b>${colAmt(k)}<span class="sx-c">${num(colN(k))}</span></div>${C.map(card).join('') || '<div class="sx-empty">—</div>'}</section>`; }).join('')}</div>${drz}`;
    let drag = null;
    $$('[data-o]', box).forEach(a => { a.ondragstart = e => { drag = a.dataset.o; a.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', drag); } catch { /* */ } };
      a.ondragend = () => a.classList.remove('dragging'); });
    $$('.sx-col, .sx-drop', box).forEach(c => { c.ondragover = e => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
      c.ondrop = e => { e.preventDefault(); c.classList.remove('over'); const o = L.find(x => x.id === drag); drag = null; if (!o) return;
        const to = c.dataset.st; if (colOf(o) === to || norm(o) === to) return;
        moveStage(ctxOf(o), to, again); }; });
  } else {
    // סבב הפישוט (טלפון): משפך אחד — כל השלבים בבת אחת, כמות וסכום לכל שלב, פס יחסי. נגיעה בשלב = הלידים שלו מתחתיו (נגיעה שנייה סוגרת).
    // אחרי קו: זכייה / בהמתנה / הפסד באותה צורה. בלי "העבר שלב" ברשימה — בכרטיס הליד
    const isDrop = k => drops.some(d => d[0] === k);
    // 14/12: כמה שלבים פתוחים יחד (נגיעה פותחת / סוגרת רק את השלב הזה). נשאר פתוח בחזרה מהכרטיס
    const PS = F.pset ||= new Set(); for (const k of [...PS]) if (!cols.some(c => c[0] === k) && !isDrop(k)) PS.delete(k);
    const max = Math.max(1, ...cols.map(([k]) => colN(k)));
    const lr = o => { const S0 = D.SM.get(o.id); if (S0) return leadRow(o, S0, { meta: true });
      const [w] = why(o); return `<a class="lrow" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${esc([w || (norm(o) === 'lost' ? o.lost_reason : o.recontact_at ? 'חוזרים ' + dm(o.recontact_at) : ''), first(o.owner?.full_name)].filter(Boolean).join(' · '))}</small></span>${subTag(o)}${o.est_value != null && T !== 'grant' ? amt(o.est_value) : ''}</a>`; };
    const stg = (k, l, n, money, list, bar) => `<div class="sx-fs${PS.has(k) ? ' on' : ''}"><button type="button" class="sx-fsb" data-fs="${k}" aria-expanded="${PS.has(k)}">
        ${bar ? `<span class="sx-fbar" style="inline-size:${Math.max(4, Math.round(bar * 100))}%"></span>` : ''}<span class="grow sx-fl">${esc(l)}</span>${money}<b class="sx-fn sx-n">${num(n)}</b><span class="chev">${icon('chev', 16)}</span></button>
      ${PS.has(k) ? `<div class="sx-lrs sx-fsl">${list.slice(0, 200).map(lr).join('') || '<div class="empty-line">אין כאן כרגע</div>'}</div>` : ''}</div>`;
    box.innerHTML = `${filt}<div class="sx-funnel">${cols.map(([k, l]) => stg(k, l, colN(k), colAmt(k), inCol(k), colN(k) / max)).join('')}</div>
      <div class="sx-funnel sx-fdrops">${drops.map(([k, l]) => stg(k, l, dropN(k), '', inDrop(k), null)).join('')}</div>`;
    $$('[data-fs]', box).forEach(b => b.onclick = () => { const k = b.dataset.fs; if (PS.has(k)) PS.delete(k); else { PS.add(k); trackAct('sales:funnel-stage'); } funnelView(box, T, again, fixed); });
    if (D.SM.size) { bindRows(box, id => O.find(o => o.id === id), again); regionFill(box).catch(() => {}); OUTBACK = { el: box, fn: again }; }
  }
  $$('[data-mv]', box).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const o = L.find(x => x.id === b.dataset.mv); stageSheet(ctxOf(o), again); });
  $$('[data-drop]', box).forEach(b => b.onclick = () => { F.drop = F.drop === b.dataset.drop ? null : b.dataset.drop; funnelView(box, T, again, fixed); });
  $$('[data-own]', box).forEach(b => b.onclick = () => { F.owner = b.dataset.own; F.drop = null; trackAct('sales:funnel-owner'); funnelView(box, T, again); });
}

// ---------- סדר ובהירות (אביחי 14/12: "קודם כל סדר … שיהיה קל להבין את הסטטוס") ----------
// סטטוס אחד לליד, מחושב מאותם שדות בכל מסך (רשימה, מבט נציג, צנרת, כרטיס): שלב · מתי · הצעד הבא (ומי).
// ארבע קבוצות בלבד: דורש פעולה (אין צעד הבא / הגיע מועדו) · ממתין ללקוח (צעד הבא בעתיד) · בבנק · סגור (זכייה / נדחה / הפסד).
// אדום רק ל"תקוע": ליד חדש בלי מגע מעל שבוע, או ליד שדורש פעולה ואין בו מגע 21 ימים. איחור רגיל = ענבר, לא אדום.
// מגע = שיחה / פגישה / הערה / שלב / הצעה / פנייה (opp_events). בלי שרת חדש: הכל משאילתות קיימות.
const TOUCH_K = ['call', 'meeting', 'note', 'stage', 'quote', 'outreach'];
const STUCK_NEW = 7, STUCK_ANY = 21;
let TOUCH = null;   // { at, m: Map(opp_id → ISO של המגע האחרון) }
async function touchLoad() {
  if (TOUCH && Date.now() - TOUCH.at < 6e4) return TOUCH.m;
  if (!navigator.onLine) return TOUCH?.m || new Map();
  const since = new Date(Date.now() - 120 * 864e5).toISOString();
  const { data, error } = await sb.from('opp_events').select('opp_id,at,kind').in('kind', TOUCH_K).gte('at', since).order('at', { ascending: false }).limit(10000);
  if (error) return TOUCH?.m || new Map();
  const m = new Map(); for (const e of data || []) if (!m.has(e.opp_id) || e.at > m.get(e.opp_id)) m.set(e.opp_id, e.at);
  TOUCH = { at: Date.now(), m }; return m;
}
const agoN = t => Math.max(0, -daysTo(dIL(t)));
const stuckW = n => `${num(n)} ${n === 1 ? 'תקוע' : 'תקועים'}`;
// תאריך, שעה, עשרוני, אלפים, טווח וטלפון = מספר אחד (אחרת מוצג הפוך). ישות HTML מ-esc (&#39;) נשארת שלמה
const nb = s => String(s).replace(/&#?\w+;|\d+(?:[.,:/-]\d+)*%?/g, m => m[0] === '&' ? m : `<bdi dir="ltr" class="sx-n">${m}</bdi>`);
const daysW = n => n === 1 ? 'יום' : n === 2 ? 'יומיים' : `${num(n)} ימים`;
// o = שורת opportunities · q = ההצעה הפתוחה (openQuotes) · touch = ISO של המגע האחרון (או null). מחזיר חלקים — כל מסך מרכיב מהם
function statusOf(o, q = null, touch = null) {
  const s = norm(o), st = stName(o) + (subOf(o) ? ' · ' + subOf(o) : '');
  if (!isOpen(o)) {
    const why = s === 'lost' ? o.lost_reason || o.lost_note || '' : s === 'hold' ? [o.hold_reason || o.lost_reason, o.recontact_at ? 'חוזרים ' + dm(day10(o.recontact_at)) : ''].filter(Boolean).join(' · ') : '';
    return { g: 'closed', st, since: nb(esc(why)), next: '', when: '', stuck: false, idle: null, row: nb(esc(why)) };
  }
  const d = o.next_action_at ? day10(o.next_action_at) : '', t = today(), g = !d || d <= t ? 'act' : 'wait';
  const idle = agoN(touch || o.created_at), stuck = g === 'act' && idle > (s === 'new' ? STUCK_NEW : STUCK_ANY - 1);
  const who = first(o.owner?.full_name);
  const since = q?.sent_at && QSTG.has(s) ? nb(esc(sentAgo(q.sent_at)))
    : stuck ? `בלי מגע ${daysW(idle)}` : s === 'new' ? (idle === 0 ? 'נכנס היום' : `נכנס לפני ${daysW(idle)}`) : '';
  const act = esc(short(o.next_action) || NEXT_BY[s] || 'צעד הבא');
  const late = d && d < t ? -daysTo(d) : 0;
  const next = !d ? 'אין צעד הבא' : `${late ? `באיחור ${daysW(late)}: ` : d === t ? 'היום: ' : ''}${act}${late || d === t ? '' : ' ' + num(dm(d))}${who ? ` (${esc(who)})` : ''}`;
  const when = stuck ? `${daysW(idle)} בלי מגע` : !d ? 'אין צעד הבא' : late ? `באיחור ${daysW(late)}` : d === t ? 'היום' : nb(esc(rel(d)));
  // הצעד הבא ראשון: אם אין מקום, נחתך מה שאחריו. בטלפון "נשלחה לפני…" (snc) יורד לשורת השלב.
  // בשורה: המועד כבר בצד ("באיחור 4 ימים" / "מחר") — כאן רק מה (ובממתין גם התאריך). תקוע: "בלי מגע" כבר בצד
  const row = [d ? act + (g === 'wait' ? ' ' + num(dm(d)) : '') : stuck ? 'אין צעד הבא' : '', stuck || !since ? '' : d ? `<span class="snc"> · ${since}</span>` : since].filter(Boolean).join('');
  return { g, st, since, next, when, stuck, idle, late, row };
}
// משפט אחד: "הצעה אצל הלקוח · נשלחה לפני 11 ימים · מעקב 17.12 (נועם)"
const statusLine = S => [esc(S.st), S.since, S.next].filter(Boolean).join(' · ');
const plain = h => String(h).replace(/<[^>]+>/g, '');
// אייקונים של פעולות המכירות (24px, קו)
const QI = {
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z', wa: 'M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8a4.5 4.5 0 0 1-2.2-2.2l.8-1-1-2z',
  next: 'M3 5h18v16H3z M3 9h18 M8 3v4 M16 3v4 M9 15l2 2 4-4', more: 'M5 12h.01 M12 12h.01 M19 12h.01', swap: 'M4 8h14 M14 4l4 4-4 4 M20 16H6 M10 12l-4 4 4 4',
};
// מי שמותר לפעול על הליד מהשורה: שותף, או הנציג האחראי (השרת אוכף בכל מקרה). טלפון רק כשמותר ליצור קשר והמספר תקין
const canAct = o => isPartner() || o.owner_id === me();
const phOf = o => { const k = o.contact; return k && k.active !== false && !k.do_not_contact && !o.do_not_contact && waNo(k.phone) ? k.phone : ''; };
const qkLink = (k, ph, o, who) => k === 'call' ? `href="tel:${esc(telNorm(ph))}"${canAct(o) ? ` data-out="tel" data-oid="${o.id}"` : ''} aria-label="חיוג ל${esc(who)}"`
  : `href="https://wa.me/${waNo(ph)}" target="_blank" rel="noopener"${canAct(o) ? ` data-out="wa" data-oid="${o.id}"` : ''} aria-label="וואטסאפ ל${esc(who)}"`;
// פעולות מהירות בשורה: בטלפון חיוג ולצדו "⋯" (השאר בגיליון), במחשב כולן בריחוף. אין טלפון / ליד סגור = הכפתור לא קיים (לא כפתור מת)
function rowQa(o, note) {
  if (!canAct(o)) return '';
  const ph = phOf(o), nm = short(o.title), who = o.contact?.name || nm, open = isOpen(o);
  if (ph) OUTCTX.set(o.id, { id: o.id, title: nm, client: o.clients?.name || '', type: 'lead', stage: o.stage, owner_id: o.owner_id, hold_from: o.hold_from, next_action: o.next_action, contact: o.contact?.name || '', tpl: null });
  const B = [ph && `<a class="sx-qk call" data-tip="חיוג" ${qkLink('call', ph, o, who)}>${icon(QI.call, 20)}</a>`,
    ph && `<a class="sx-qk wa" data-tip="וואטסאפ" ${qkLink('wa', ph, o, who)}>${icon(QI.wa, 20)}</a>`,
    open && `<button type="button" class="sx-qk nx" data-qx="next" data-tip="צעד הבא" aria-label="צעד הבא: ${esc(nm)}">${icon(QI.next, 20)}</button>`,
    note && `<button type="button" class="sx-qk msg" data-qx="note" data-note data-tip="הערה ל${esc(note)}" aria-label="הערה ל${esc(note)}">${icon('chat', 20)}</button>`].filter(Boolean);
  if (ph || open || note) B.push(`<button type="button" class="sx-qk dots" data-qx="more" aria-label="פעולות: ${esc(nm)}">${icon(QI.more, 20)}</button>`);
  return B.length ? `<div class="sx-qa${ph ? ' q2' : ''}">${B.join('')}</div>` : '';
}
// שורת ליד אחידה (רשימה, מבט נציג, צנרת, "כל הלידים שלי"): שם · מתי (אדום רק בתקוע, ענבר באיחור) / תג שלב נייטרלי · הצעד הבא / (אופציונלי) מי · אזור · שירות.
// הקישור (sx-lr-a, על השם) מתוח על כל השורה; הכפתורים לצדו, לא בתוכו. האחראי = כפתור ההעברה (שותפים, כשהליד ניתן להעברה)
function leadRow(o, S, { meta = false, note = false, sel = false, extra = '', bulk = null } = {}) {
  const blk = meta && isPartner() ? xferWhy(o) : '-', own = first(o.owner?.full_name) || 'בלי אחראי', fam = !!famOf(o) && !blk;
  const can = !blk && !(bulk && fam), why = blk && blk !== '-' ? blk : fam ? 'עובר עם כל הנכסים' : '';
  const m = meta ? [!blk && !bulk ? { tr: meta === 'rep' ? 'העבר' : own } : meta === 'rep' ? '' : own, { rg: regOf(o) }, svcList(o)[0] ? svcList(o)[0] + (svcList(o).length > 1 ? ` ⁦+${svcList(o).length - 1}⁩` : '') : '', o.bank_rep && meta !== 'rep' ? 'בבנק' : ''].filter(Boolean) : extra ? [extra] : [];   // ‎+1 בבידוד LTR
  const none = isOpen(o) && !o.next_action_at;
  const qa = rowQa(o, note);
  return `<div class="sx-lr${sel ? ' sel' : ''}${qa.includes('sx-qa q2') ? ' q2' : qa ? ' q1' : ''}${bulk?.has(o.id) && can ? ' on' : ''}${bulk && !can ? ' nt' : ''}" data-id="${o.id}">${bulk ? `<label class="sx-lck"><input type="checkbox" data-ck${bulk.has(o.id) && can ? ' checked' : ''}${can ? '' : ' disabled'} aria-label="${esc(short(o.title))}${why ? ' · ' + esc(why) : ''}"><i>${icon('check', 14)}</i></label>` : ''}<div class="sx-lr-g"><a class="sx-lrn sx-lr-a" href="#/opp/${o.id}" title="${plain(statusLine(S))}">${esc(short(o.title))}</a>${S.when ? `<span class="sx-lrw${S.stuck ? ' bad' : S.late ? ' warn' : ''}">${S.when}</span>` : '<span></span>'}
    <span class="sx-lrl">${tag(S.st)}<span class="t${none ? ' none' : ''}">${S.row}</span></span>${m.length ? `<span class="sx-lrm">${bulk && !can ? `<span class="sx-ntr">${icon('M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3', 12)}${esc(why)}</span>` : ''}<span>${m.map(x => x.tr ? `<button type="button" class="p sx-ow" data-qx="tr" aria-label="העברת ${esc(short(o.title))} · אחראי ${esc(own)}">${icon(QI.swap, 13)}${esc(x.tr)}</button>` : x.rg === undefined ? `<span class="p">${esc(x)}</span>` : `<span class="p" data-rg>${esc(x.rg)}</span>`).join('')}</span></span>` : S.row.includes('"snc"') ? `<span class="sx-lrm ph"><span>${S.since}</span></span>` : ''}</div>${bulk ? '' : qa}</div>`;
}
// חיבור השורות: לחיצה על השורה = הכרטיס (במחשב: בחלונית, דרך onPick), ופעולות מהירות. get = id → ליד; after = רענון המסך
function bindRows(root, get, after, { onPick = null, who = null } = {}) {
  $$('.sx-lr', root).forEach(w => {
    const o = get(w.dataset.id); if (!o) return;
    $$('[data-qx]', w).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); rowRun(b.dataset.qx, o, after, who); });
    w.onclick = e => { if (e.target.closest('.sx-qa, .sx-ow, .sx-lck')) return; const a = $('.sx-lr-a', w);
      if (onPick) { e.preventDefault(); return onPick(o.id); }
      listQ(root, o.id); if (!e.target.closest('a')) a.click(); };
  });
}
function rowRun(k, o, after, who) {
  haptic('tap');
  if (k === 'next') { trackAct('sales:row-next'); return setNext(ctxOf(o), after); }
  if (k === 'note') return repNote(o, who);
  if (k === 'more') return rowMore(o, after, who);
  if (k === 'tr') return transferSheet([o], after);
}
// ---------- העברת ליד (408) · שותפים בלבד ----------
// למה אי אפשר להעביר ('' = אפשר). אותם כללים כמו lead_transfer_block בשרת. נכס תחת ליד אב: עובר עם כל המשפחה, דרך האב
const xferWhy = o => { const s = norm(o); return (o.type || 'lead') !== 'lead' ? 'רק ליד עובר' : o.dup_of ? 'ליד כפול' : ['won', 'handed'].includes(s) ? 'זכייה לא עוברת' : s === 'lost' ? 'ליד שהפסדנו לא עובר'
  : !isOpen(o) && s !== 'hold' ? 'ליד סגור לא עובר' : !o.owner_id && !isAssigner() ? 'קודם הקצאה ראשונה' : ''; };
// נכס עובר רק עם האב כשהאב פתוח והאחראי (והבנק) שלהם זהה; נכס שכבר אצל אדם אחר עובר לבד (408, אותו כלל). מחזיר את האב או null
let OMAP = new Map();
const sameHold = (a, b) => (a.owner_id || null) === (b.owner_id || null) && (a.bank_rep || null) === (b.bank_rep || null);
const famOf = (o, M = OMAP) => { const p = o.parent_opp_id && M.get(o.parent_opp_id); return p && !p.dup_of && (isOpen(p) || norm(p) === 'hold') && sameHold(p, o) ? p : null; };
const XR = { won: 'זכייה', lost: 'הפסד', closed: 'סגור', dup: 'כפול', property_under_parent: 'עובר עם ליד האב', same_owner: 'כבר אצלו', assigner_only: 'קודם הקצאה ראשונה', not_found: 'לא נמצא', bad_target: 'האדם הזה לא יכול לקבל לידים', too_many: 'עד 200 לידים בפעם אחת' };
const leadsW = n => n === 1 ? 'ליד אחד' : `${num(n)} לידים`;
async function transferSheet(L, after) {
  if (!navigator.onLine) return toast('העברה דורשת קליטה', 2400, 'error');
  trackAct('sales:transfer-open');
  const [A, RP, D, BC] = await Promise.all([admins('lead'), rpc('lead_bank_reps', {}), statusData(), rpc('lead_bank_credits', {})]);
  const bc = new Map((Array.isArray(BC.data) ? BC.data : []).map(x => [x.id, x.credit_to])), crOf = o => o.credit_to || bc.get(o.id) || null;   // ליד שבבנק: הקרדיט שמור בצד (408)
  const one = L.length === 1 ? L[0] : null, par = one ? famOf(one)?.id || null : null, ids = [...new Set(L.map(o => par || o.id))];
  const LD = new Map((Array.isArray(RP.data) ? RP.data : []).map(x => [x.rep_id, x])), act = id => D.L.filter(o => o.owner_id === id && isOpen(o) && !o.bank_rep).length;
  const kids = one && (par || one.is_parent) ? D.O.filter(o => o.parent_opp_id === (par || one.id) && (isOpen(o) || norm(o) === 'hold') && !o.dup_of && sameHold(o, one)) : [], pt = par ? D.O.find(o => o.id === par)?.title : one?.title;
  const cur = one && !one.bank_rep ? one.owner_id : null, nm = id => first(A.find(a => a.id === id)?.full_name), CR = [...new Set(L.map(crOf).filter(Boolean))];
  const cred = CR.length === 1 && nm(CR[0]) && L.every(crOf) ? `הקרדיט נשאר אצל <b>${esc(nm(CR[0]))}</b>` : CR.length ? 'הקרדיט נשאר אצל מי שהביא' : '';
  const row = a => { const x = LD.get(a.id), n = x ? x.active_n : act(a.id), cap = x?.cap, is = a.id === cur;
    return `<button type="button" class="sx-tro${cap && n >= cap ? ' full' : ''}" role="radio" aria-checked="false" data-to="${esc(a.id)}"${is ? ' disabled' : ''}>${av(a.full_name)}<span class="nm"><b>${esc(a.full_name)}${a.id === me() ? ' (אני)' : ''}</b><small>${is ? 'האחראי היום' : a.kind === 'rep' ? 'נציג מכירות' : 'שותף'}</small></span>
      <span class="ld"><span class="sx-n">${esc(n)}${cap ? `<small>/${esc(cap)}</small>` : ''}</span>${cap ? `<i><b style="--p:${Math.min(100, Math.round(n / cap * 100))}%"></b></i>` : ''}</span><span class="rd"></span></button>`; };
  const reps = A.filter(a => a.kind === 'rep'), prt = A.filter(a => a.kind !== 'rep');
  sheet(`<div class="sx"><h3>${one ? 'העברת ליד' : `העברת ${leadsW(ids.length)}`}</h3>${one ? `<div class="sx-subh">${esc(short(pt || one.title))}${kids.length ? ` · ${kids.length === 1 ? 'הנכס הפתוח עובר איתו' : `${num(kids.length)} נכסים פתוחים עוברים יחד`}` : ''}</div>` : ''}
    ${cred ? `<div class="sx-cred">${icon('M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z', 18)}<span>${cred}</span></div>` : ''}
    <div role="radiogroup" aria-label="למי להעביר">${[['נציגים', reps], ['שותפים', prt]].map(([t, X]) => X.length ? `<div class="sx-trg">${t} · לידים פתוחים</div><div class="sx-trl">${X.map(row).join('')}</div>` : '').join('')}</div>
    <div class="sx-trgo"><button type="button" class="btn primary" id="sxtrgo" disabled>למי להעביר?</button></div></div>`, (sh, close) => {
    let to = null; const go = $('#sxtrgo', sh);
    $$('[data-to]', sh).forEach(b => b.onclick = () => { to = b.dataset.to; haptic('tap'); $$('[data-to]', sh).forEach(x => x.setAttribute('aria-checked', x === b)); go.disabled = false; go.textContent = `העבר ל${nm(to)}`; });
    go.onclick = async () => { if (!to) return; go.disabled = true; const ok = await transferRun(ids, to, nm(to), after); if (ok) close(); else go.disabled = false; };
  });
}
async function transferRun(ids, to, nm, after) {
  const call = (I, t, force, exact = false) => rpc('lead_transfer_many', { p_ids: I, p_to: t, p_note: null, p_force: force, p_exact: exact });
  let r = await call(ids, to, false);
  if (r.data?.reason === 'cap') {
    if (!await confirmBox(`אצל ${nm} ${r.data.active} לידים, ועוד ${r.data.n ?? ids.length} בדרך`, { body: `התקרה היא ${r.data.cap}. להעביר בכל זאת?`, ok: 'העבר בכל זאת' })) return false;
    r = await call(ids, to, true);
  }
  if (r.nofn) { toast(NA, 2600); return false; }
  if (r.error) { toast(errText(r.error, 'לא הועבר'), 3000, 'error'); return false; }
  const res = r.data?.results || [], good = res.filter(x => x.ok), bad = res.filter(x => !x.ok);
  if (!r.data?.ok) { toast(`לא הועבר · ${XR[r.data?.reason] || 'נסו שוב'}`, 3000, 'error'); return false; }
  haptic('success'); trackAct('sales:transfer');
  toast(`${good.length === 1 ? 'הועבר' : `${good.length} לידים הועברו`} ל${nm}${bad.length ? ` · ${bad.length} לא עברו: ${[...new Set(bad.map(x => XR[x.reason] || 'לא ניתן'))].join(', ')}` : ''}`, 8000, 'success');
  // ביטול: בדיוק מה שעבר (כולל הנכסים שעברו עם האב) חוזר למי שהיה אצלו, או לבנק. ליד שלא היה לו אחראי: בלי ביטול
  const back = good.filter(x => x.from || x.bank || x.with_parent);
  if (back.length === good.length) {
    const u = document.createElement('button'); u.type = 'button'; u.className = 'undo'; u.textContent = 'בטל';
    u.onclick = async () => { u.disabled = true; let miss = 0; const G = new Map();
      for (const x of back.filter(y => !y.with_parent)) for (const i of [x.id, ...(x.kids || [])]) if (x.bank) { const b = await rpc('lead_bank_return', { p_opp: i, p_rep: x.bank }); if (b.error || !b.data?.ok) miss++; } else G.set(x.from, [...(G.get(x.from) || []), i]);
      for (const [f, I] of G) { const b = await call(I, f, true, true); if (b.error || !b.data?.ok) miss += I.length; else miss += (b.data.results || []).filter(z => !z.ok).length; }
      toast(miss ? `${miss} לא הוחזרו` : 'ההעברה בוטלה', 2400, miss ? 'error' : 'success'); after?.(); };
    $('#toast')?.append(u);
  }
  after?.(); return true;
}
// "⋯" בטלפון: אותן פעולות עם מילים
function rowMore(o, after, who) {
  const ph = phOf(o), nm = o.contact?.name || short(o.title), ln = (ic, l, sub = '') => `<span class="sx-mi">${icon(ic, 20)}</span><span class="grow"><b>${l}</b>${sub ? `<small>${sub}</small>` : ''}</span>`;
  sheet(`<h3>${esc(short(o.title))}</h3><div class="sx-subh">${esc([stName(o), first(o.owner?.full_name)].filter(Boolean).join(' · '))}</div><div class="sx-stlist">
    ${ph ? `<a class="lrow" data-x ${qkLink('call', ph, o, nm)}>${ln(QI.call, 'חיוג', esc(nm))}</a><a class="lrow" data-x ${qkLink('wa', ph, o, nm)}>${ln(QI.wa, 'וואטסאפ', esc(nm))}</a>` : ''}
    ${isOpen(o) ? `<button type="button" class="lrow" data-rm="next">${ln(QI.next, 'צעד הבא', esc(short(o.next_action) || 'אין צעד הבא'))}</button>` : ''}
    ${isPartner() && !xferWhy(o) ? `<button type="button" class="lrow" data-rm="tr">${ln(QI.swap, 'העברה', esc(first(o.owner?.full_name) || 'בלי אחראי'))}</button>` : ''}
    ${who ? `<button type="button" class="lrow" data-rm="note">${ln('chat', `הערה ל${esc(first(who.full_name))}`)}</button>` : ''}</div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button></div>`, (sh, close) => {
    $$('[data-rm]', sh).forEach(b => b.onclick = () => { close(); rowRun(b.dataset.rm, o, after, who); });
    $$('[data-x]', sh).forEach(a => a.addEventListener('click', () => setTimeout(close, 50))); });
}
// סדר בתוך קבוצה: תקוע · באיחור הכי הרבה · היום · בלי צעד · (ממתין) הקרוב קודם · (סגור) האחרון שנסגר קודם
const leadKey = (o, S) => S.g === 'closed' ? 'z' + (9e12 - new Date(o.stage_at || o.created_at).getTime()) : (S.stuck ? '0' : '1') + (o.next_action_at ? day10(o.next_action_at) : '0000') + (o.title || '');
const byStatus = (L, SM) => [...L].sort((a, b) => { const x = leadKey(a, SM.get(a.id)), y = leadKey(b, SM.get(b.id)); return x < y ? -1 : x > y ? 1 : 0; });
// הבסיס לכל ספירה: לידים, בלי קליטה שלא אומתה, בלי אב שיש לו נכסים (יחידת הספירה = הנכס — כמו הצנרת)
const leadBase = O => { const box = new Set(O.map(o => o.parent_opp_id).filter(Boolean)); return O.filter(o => (o.type || 'lead') === 'lead' && o.intake_status !== 'unverified' && !box.has(o.id)); };
async function statusData() {
  const [O, QM, TM] = await Promise.all([opps(), openQuotes().catch(() => new Map()), touchLoad().catch(() => new Map()), loadLists()]);
  const L = leadBase(O), SM = new Map(L.map(o => [o.id, statusOf(o, QM.get(o.id), TM.get(o.id))]));
  OMAP = new Map(O.map(o => [o.id, o]));
  return { O, L, SM, QM, TM };
}

// ---------- תמונת מצב (אביחי 20/12: "בתור מנכ״ל אני לא מקבל תמונת מצב וגישה מהירה לכל מצב וסטטוס") ----------
// מקור אחד: statusData, כמו רשימת הלידים. כל שורה = קישור לרשימה המסוננת, והמספר בשורה = מה שנפתח. בלי מספרים שלא נפתחים
async function picView(box) {
  const [{ L, SM }, AD, W] = await Promise.all([statusData(), admins('lead').catch(() => []), import('../lib/waiting.js').then(m => m.loadWaiting()).catch(() => null)]);
  if (!box.isConnected) return;
  const X = await facts(L, norm).catch(() => null); if (!box.isConnected) return;
  const open = L.filter(o => SM.get(o.id).g !== 'closed'), sum = list => list.reduce((a, o) => a + (Number(o.est_value) || 0), 0);
  const link = q => '#/sales/leads/' + new URLSearchParams(q).toString();
  const row = (href, label, n, sub = '', tone = '') => `<a class="sxp-r${tone ? ' ' + tone : ''}" href="${href}"><span class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="sxp-n">${num(n)}</span>${icon('chev', 16)}</a>`;
  const sec = (t, body) => body ? `<section class="sxp-s"><h3 class="sh">${t}</h3><div class="card sxp-c">${body}</div></section>` : '';
  const stages = ['new', 'qualify', 'trial', 'quote'].map(k => { const l = open.filter(o => stOf(o) === k), v = sum(l); return row(link({ st: k }), SDEF[k].label, l.length, v ? amt(v) : ''); }).join('');
  const stuck = open.filter(o => SM.get(o.id).stuck), act = open.filter(o => SM.get(o.id).g === 'act'), wait = open.filter(o => SM.get(o.id).g === 'wait');
  const mo = today().slice(0, 7), ev = e => X ? L.filter(o => drill(o, X.get(o.id), { mo, ev: e })) : [];   // אותה הגדרה כמו הרשימה שנפתחת (mo + ev)
  const nNew = ev('o').length, won = ev('w'), lost = ev('l');
  const by = new Map(); for (const o of open) { const k = o.owner_id || NONE; const x = by.get(k) || { n: 0, s: 0, name: first(o.owner?.full_name) || 'בלי אחראי' }; x.n++; if (SM.get(o.id).stuck) x.s++; by.set(k, x); }
  const people = [...by.entries()].sort((a, b) => b[1].n - a[1].n).map(([id, x]) => row(id === NONE ? link({ o: NONE }) : '#/sales/team/' + id, esc(x.name), x.n, x.s ? `<span class="bad">${num(x.s)} תקועים</span>` : 'אין תקועים')).join('');
  const mine = W?.n ? `<a class="sxp-me" href="#/"><span class="grow"><b>${W.n === 1 ? 'דבר אחד מחכה לך' : `${num(W.n)} דברים מחכים לך`}</b><small>${esc((W.groups || []).slice(0, 2).map(g => g.t).join(' · '))}</small></span>${icon('chev', 16)}</a>` : '';
  box.innerHTML = `<div class="sxp">
    <a class="sxp-top" href="${link({ g: 'open' })}"><span><b class="num">${num(open.length)}</b><small>לידים פתוחים</small></span>${sum(open) ? `<span><b>${amt(sum(open))}</b><small>בצנרת</small></span>` : ''}</a>
    ${mine}
    ${sec('איפה זה עומד', stages)}
    ${sec('דורש תשומת לב', row(link({ g: 'stuck' }), 'תקועים', stuck.length, 'בלי מגע זמן רב', stuck.length ? 'bad' : '') + row(link({ g: 'act' }), 'דורש פעולה', act.length, 'הצעד הבא הגיע או חסר') + row(link({ g: 'wait' }), 'ממתין ללקוח', wait.length, 'הצעד הבא בעתיד'))}
    ${sec('החודש', row(link({ g: 'all', mo, ev: 'o' }), 'נפתחו', nNew) + row(link({ g: 'all', mo, ev: 'w' }), 'זכיות', won.length, sum(won) ? amt(sum(won)) : '', won.length ? 'ok' : '') + row(link({ g: 'all', mo, ev: 'l' }), 'הפסדים', lost.length))}
    ${sec('לפי אחראי', people)}
    <div class="sxp-more"><a class="btn ghost sm" href="#/sales/stats">ניתוח מלא</a><a class="btn ghost sm" href="#/sales/funnel">לוח שלבים</a></div>
  </div>`;
  void AD;
}

// ---------- רשימת הלידים להנהלה (#/sales/leads/<מסננים>) · שותפים בלבד ----------
// מסננים בכתובת (חזרה מהכרטיס = אותה רשימה מסוננת, ואותו מקום גלילה): אזור · אחראי · שלב · שירות · מקור · מצב · חיפוש.
// לכל אפשרות מונה = כמה יחזרו אם בוחרים בה (עם שאר המסננים). אפשרות בלי תוצאות לא מוצגת.
let LQS = '';   // המסננים האחרונים של הרשימה: חזרה ללשונית "לידים" = אותה רשימה
const LF0 = { r: '', o: '', st: '', sv: '', src: '', g: 'open', q: '', sel: '', p: '', mo: '', ev: '', f: '', lr: '' };
// p / mo / ev / f / lr = הקידוח ממסך המצב (lib/salesfacts.js): תקופה, חודש, נפתחו / זכייה / הפסד, "הגיעו לשלב", סיבת הפסד. מוצג כצ'יפ אחד שמסירים בלחיצה
const DR = ['p', 'mo', 'ev', 'f', 'lr'];
// אזור ואחראי משותפים לרשימה ולמסך המצב; התקופה נשמרת
let STP = '6';
const statQs = () => { const a = new URLSearchParams(LQS), u = new URLSearchParams(); u.set('p', STP); for (const k of ['r', 'o']) if (a.get(k)) u.set(k, a.get(k)); return u.toString(); };
const shareQs = S => { STP = S.p; const u = new URLSearchParams(LQS); for (const k of DR) u.delete(k); for (const k of ['r', 'o']) if (S[k]) u.set(k, S[k]); else u.delete(k); LQS = u.toString(); };
const LG = [['open', 'פתוחים'], ['act', 'דורש פעולה'], ['wait', 'ממתין ללקוח'], ['stuck', 'תקוע'], ['closed', 'סגורים'], ['all', 'הכל']];
const LGROUPS = [['act', 'דורש פעולה'], ['wait', 'ממתין ללקוח'], ['closed', 'סגור']];
const NONE = '-';
const fold = s => String(s || '').toLowerCase().replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();
async function leadsView(box, qs) {
  const [{ O, L, SM }, AD] = await Promise.all([statusData(), admins('lead').catch(() => [])]); if (!box.isConnected) return;
  const onList = () => /^#\/sales\/leads(\/|$)/.test(location.hash), U = () => new URLSearchParams((onList() ? location.hash.split('/')[3] : qs) || ''), UP = U();
  // סינון לפי אזור בכתובת: מחכים לאזורים (אחרת הרשימה ריקה לרגע); בלי סינון כזה הרשימה לא מחכה
  if (UP.get('r') && !RGN) await Promise.race([regionLoad().catch(() => null), new Promise(r => setTimeout(r, 3000))]); else if (RGN && Date.now() - RGN.at > 6e4) regionLoad().catch(() => {});
  const RGN0 = RGN; if (!box.isConnected) return;
  const X = DR.some(k => UP.get(k)) ? await facts(L, norm) : null, LLB = UP.get('lr') ? await lossLabels().catch(() => ({})) : {}; if (!box.isConnected) return;
  // המסננים נקראים אחרי כל הטעינות: בטעינה מחדש (פעולה נשמרה בחלונית) הרשימה הישנה עדיין פעילה, ומה שנבחר או הוקלד בינתיים לא נמחק
  const typed = $('#sxlq', box)?.value, S = { ...LF0 }, U0 = U(); for (const k in LF0) if (U0.has(k)) S[k] = U0.get(k);
  if (typed != null) S.q = typed.trim();
  if (!LG.some(x => x[0] === S.g)) S.g = 'open'; if (S.sv) S.sv = svcName(S.sv);
  LQS = U0.toString();
  const dr = () => !!X && DR.some(k => S[k]);
  const T = new Map(O.map(o => [o.id, o.title]));
  let hay; const mkHay = () => { hay = new Map(L.map(o => [o.id, fold([o.title, o.clients?.name, T.get(o.parent_opp_id), o.owner?.full_name, o.next_action, regOf(o), ...svcList(o)].filter(Boolean).join(' '))])); };
  const val = { r: o => regOf(o) || NONE, o: o => o.owner_id || NONE, st: o => stOf(o) || NONE, src: o => o.lead_source && o.lead_source !== 'unknown' ? o.lead_source : NONE };
  const okG = (o, g) => { const x = SM.get(o.id); return g === 'all' || (g === 'open' ? x.g !== 'closed' : g === 'stuck' ? x.stuck : x.g === g); };
  const pass = (o, skip, skip2) => (skip === 'r' || !S.r || val.r(o) === S.r) && (skip === 'o' || !S.o || val.o(o) === S.o) && (skip === 'st' || !S.st || val.st(o) === S.st)
    && (skip === 'sv' || !S.sv || (S.sv === NONE ? !svcList(o).length : svcList(o).includes(S.sv))) && (skip === 'src' || !S.src || val.src(o) === S.src)
    && (!X || !dr() || drill(o, X.get(o.id), S)) && (skip === 'g' || skip2 === 'g' || okG(o, S.g)) && (skip === 'q' || !S.q || fold(S.q).split(' ').every(w => hay.get(o.id).includes(w)));
  const nm = id => id === NONE ? 'בלי אחראי' : (AD.find(a => a.id === id)?.full_name || L.find(o => o.owner_id === id)?.owner?.full_name || 'אחר');
  const FD = [
    ['r', 'אזור', () => [...REGIONS, NONE], v => v === NONE ? 'לא ידוע' : v],
    ['o', 'אחראי', () => [...new Set(L.map(val.o))].sort((a, b) => nm(a).localeCompare(nm(b), 'he')), nm],
    ['st', 'שלב', () => [...Object.keys(SDEF), NONE], v => v === NONE ? 'אחר' : SDEF[v]?.label || v],
    ['sv', 'שירות', () => [...new Set(L.flatMap(svcList))].sort((a, b) => a.localeCompare(b, 'he')).concat(NONE), v => v === NONE ? 'בלי שירות' : v],
    ['src', 'מקור', () => [...LSRC.map(x => x[0]), NONE], v => v === NONE ? 'לא ידוע' : LSRC_LBL[v] || v],
  ];
  const facet = k => { const B = L.filter(o => pass(o, k, k === 'st' ? 'g' : null)), Bg = k === 'st' ? B.filter(o => okG(o, S.g)) : B; return v => (k === 'st' && SDEF[v] && !SDEF[v].open ? B : Bg).filter(o => k === 'sv' ? (v === NONE ? !svcList(o).length : svcList(o).includes(v)) : val[k](o) === v).length; };
  const push = () => { const u = new URLSearchParams(); for (const k in LF0) if (S[k] && S[k] !== LF0[k]) u.set(k, S[k]); const s = u.toString(); LQS = s; replaceHash('#/sales/leads' + (s ? '/' + s : ''), false); };
  const split = wide(), OPEN = leadsView.open ||= new Set(), SEL = new Set(), BY = new Map(L.map(o => [o.id, o]));
  const refresh = () => { if (!box.isConnected) return; TOUCH = null; leadsView(box, location.hash.split('/')[3] || ''); };
  OUTBACK = { el: box, fn: refresh }; outCheck();   // חזרה מחיוג / וואטסאפ מהשורה
  box.innerHTML = `<div class="sx-lf"><input type="search" class="search sx-lq" id="sxlq" placeholder="חיפוש: שם, ארגון, אחראי, צעד הבא" value="${esc(S.q)}" aria-label="חיפוש לידים">
    <div class="sx-lg sx-seg" id="sxlg" role="group" aria-label="מצב"></div><div class="sx-lfs" id="sxlfs" role="group" aria-label="סינון"></div></div>
    <div class="${split ? 'sx-split' : ''}"><div class="sx-lcol"><div class="sx-bb" id="sxbb" role="region" aria-label="לידים שנבחרו" hidden></div><div class="sx-lsum" id="sxlsum"></div><div id="sxll"></div></div>${split ? '<aside class="sx-pane" id="sxpane"></aside>' : ''}</div>`;
  let BULK = false;
  const canSel = o => !xferWhy(o) && !famOf(o);
  const draw = () => {
    $('#sxlfs', box).innerHTML = (dr() ? `<button type="button" class="sx-fsel on sx-drl" id="sxldr" aria-label="הסר: ${esc(drillText(S, LLB))}"><span class="sx-fst">${esc(drillText(S, LLB))}</span>${icon('x', 14)}</button>` : '') + FD.map(([k, l, opts, lbl]) => { const n = facet(k), on = !!S[k];
      const O2 = opts().map(v => [v, n(v)]).filter(([v, c]) => c || v === S[k]);
      return `<label class="sx-fsel${on ? ' on' : ''}"><span class="sx-fst">${on ? esc(lbl(S[k])) : l}</span>${icon('chev', 14)}<select data-f="${k}" aria-label="${l}"><option value="">${l} · הכל</option>${O2.map(([v, c]) => `<option value="${esc(v)}" data-n="${c}"${v === S[k] ? ' selected' : ''}>${esc(lbl(v))} · ${c}</option>`).join('')}</select></label>`; }).join('')
      + (FD.some(([k]) => S[k]) || S.q || dr() || S.g !== 'open' ? `<button type="button" class="sx-fclr" id="sxlclr">${icon('x', 14)} נקה</button>` : '');
    const gn = g => L.filter(o => pass(o, 'g') && okG(o, g)).length;
    $('#sxlg', box).innerHTML = LG.map(([g, l]) => { const c = gn(g); return !c && S.g !== g ? '' : `<button type="button"${g === 'stuck' && c ? ' class="alert"' : ''} data-g="${g}" data-n="${c}" aria-pressed="${S.g === g}">${l} ${num(c)}</button>`; }).join('');
    const R = L.filter(o => pass(o));
    const sum = $('#sxlsum', box); sum.dataset.n = R.length;
    const sect = (g, title) => { const list = byStatus(R.filter(o => SM.get(o.id).g === g), SM); if (!list.length) return '';
      const cut = OPEN.has(g) || list.length <= 40 ? list.length : 30;
      return `<section class="sx-rg" data-grp="${g}" data-n="${list.length}"><div class="sx-sh"><h3>${title}</h3><span class="sx-c">${num(list.length)}</span>${g !== 'closed' && list.some(canSel) ? `<button type="button" class="sx-selbtn" data-bulk aria-pressed="${BULK}">${BULK ? 'סיום' : 'בחר'}</button>` : ''}</div><div class="sx-lrs${BULK ? ' sx-bulk' : ''}">${list.slice(0, cut).map(o => leadRow(o, SM.get(o.id), { meta: true, sel: split && !BULK && S.sel === o.id, bulk: BULK ? SEL : null })).join('')}</div>${cut < list.length ? `<button type="button" class="sx-more" data-more="${g}">עוד ${num(list.length - cut)}</button>` : ''}</section>`; };
    $('#sxll', box).innerHTML = R.length ? LGROUPS.map(([g, t]) => sect(g, t)).join('')
      : `<div class="empty-card"><span class="ei">${icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4', 22)}</span><span class="grow"><b>אין לידים בסינון הזה</b><small>אפשר להסיר מסנן אחד או לנקות הכל</small></span><button type="button" class="btn ghost sm" data-clr>נקה</button></div>`;
    bind(); bar(R); if (split) pane();
  };
  // בחירה מרובה: מה שנבחר ויצא מהסינון לא נספר. "הכל" = כל מה שברשימה וניתן להעברה
  const bar = R => { const b = $('#sxbb', box); b.hidden = !BULK; if (!BULK) { SEL.clear(); b.innerHTML = ''; return; }
    const ok = R.filter(canSel); for (const id of [...SEL]) if (!ok.some(o => o.id === id)) SEL.delete(id);
    const n = SEL.size; b.innerHTML = `<span class="n"><b>${n}</b> נבחרו</span><button type="button" class="sx-ball" id="sxball">${n && n === ok.length ? 'נקה' : `הכל ${num(ok.length)}`}</button><span class="skip"></span><button type="button" class="go" id="sxbgo"${n ? '' : ' disabled'}>${icon(QI.swap, 18)}העבר</button><button type="button" class="x" id="sxbx" aria-label="סיום בחירה">${icon('x', 18)}</button>`;
    $('#sxball', b).onclick = () => { if (n && n === ok.length) SEL.clear(); else ok.forEach(o => SEL.add(o.id)); draw(); };
    $('#sxbgo', b).onclick = () => transferSheet([...SEL].map(id => BY.get(id)), refresh); $('#sxbx', b).onclick = () => { BULK = false; draw(); }; };
  const pane = () => { const p = $('#sxpane', box); if (!p) return; const shown = $$('#sxll .sx-lr', box).map(a => a.dataset.id);
    if (!S.sel || !shown.includes(S.sel)) S.sel = shown[0] || ''; $$('#sxll .sx-lr', box).forEach(a => a.classList.toggle('sel', a.dataset.id === S.sel));
    if (!S.sel) { p.innerHTML = ''; p.dataset.id = ''; return; } if (p.dataset.id === S.sel) return; p.dataset.id = S.sel; oppCard(p, S.sel, { embedded: true, onDone: refresh }); };
  const clear = () => { Object.assign(S, LF0); $('#sxlq', box).value = ''; push(); draw(); };
  const bind = () => {
    $$('select[data-f]', box).forEach(s => s.onchange = () => { S[s.dataset.f] = s.value; if (s.dataset.f === 'st' && ['won', 'hold', 'lost'].includes(s.value) && ['open', 'act', 'wait', 'stuck'].includes(S.g)) S.g = 'closed';
      if (s.dataset.f === 'st' && SDEF[s.value]?.open && S.g === 'closed') S.g = 'open'; push(); draw(); trackAct('sales:leads-filter'); });
    $$('#sxlg [data-g]', box).forEach(b => b.onclick = () => { S.g = b.dataset.g; push(); draw(); });
    $('#sxldr', box) && ($('#sxldr', box).onclick = () => { for (const k of DR) S[k] = ''; if (S.g === 'all') S.g = 'open'; push(); draw(); });
    $$('#sxlclr, [data-clr]', box).forEach(b => b.onclick = clear);
    $$('[data-bulk]', box).forEach(b => b.onclick = () => { BULK = !BULK; SEL.clear(); trackAct('sales:bulk'); draw(); });
    $$('#sxll [data-ck]', box).forEach(c => c.onchange = () => { const id = c.closest('.sx-lr').dataset.id; c.checked ? SEL.add(id) : SEL.delete(id); c.closest('.sx-lr').classList.toggle('on', c.checked); bar(L.filter(o => pass(o))); });
    $$('#sxll [data-more]', box).forEach(b => b.onclick = () => { OPEN.add(b.dataset.more); draw(); });
    bindRows($('#sxll', box), id => BY.get(id), refresh, { onPick: BULK ? id => { const c = $(`#sxll .sx-lr[data-id="${id}"] [data-ck]`, box); if (c && !c.disabled) c.click(); } : split ? id => { S.sel = id; push(); pane(); } : null });
  };
  // חיפוש בהשהיה קצרה. פתיחת כרטיס לפני שההשהיה נגמרה: החיפוש נכתב לכתובת הרשימה קודם, והטיימר לא דורס את כתובת הכרטיס (טלפון איטי)
  let qt = null; const qi = $('#sxlq', box);
  const flushQ = () => { if (!qt) return false; clearTimeout(qt); qt = null; if (!qi.isConnected || !onList()) return false; S.q = qi.value.trim(); push(); return true; };
  qi.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { if (flushQ()) draw(); }, 200); };
  $$('#sxll, #sxpane', box).forEach(c => c.addEventListener('click', e => { if (e.target.closest('a[href^="#/opp/"]') && !(split && c.id === 'sxll')) flushQ(); }, true));
  if (typed != null && S.q !== (U0.get('q') || '')) push();   // הוקלד בזמן הטעינה ועוד לא נכתב לכתובת
  mkHay(); draw();
  // האזור המחושב (409) מגיע אחרי הרשימה: מונים, חיפוש ושורות מתעדכנים. בלי שינוי = בלי ציור מחדש
  if (!RGN0) regionLoad().then(r => { if (r && box.isConnected && $('#sxlfs', box)) { mkHay(); draw(); } }).catch(() => {});
}

// ---------- צוות (אביחי 10/12): שותף רואה כל איש מכירות — מצב, תקיעות, ומה זז השבוע ----------
// הכל משאילתות קיימות: sales_owners (מי), salesRows = sales_today + הצעות בלי מענה (מה על השולחן שלו), opps (פתוחים, בנק), opp_events (פעולות, אחרונה).
// כרטיס לאדם: נציגים פעילים + שותפים שיש להם לידים פתוחים. לחיצה = "המבט של ליאון": אותו מבנה כמו "היום" שלו, מסונן לאחראי שלו, ומתג לצנרת שלו.
// הערה לנציג = הודעה בשיחה הפנימית של הליד עם תיוג שלו (opp_chat_post). בלי טבלה חדשה; ההתראה בתיוג = המנגנון הקיים. שותפים בלבד; השרת אוכף בכל מקרה
// 14/12 (סדר): מבט אחד לנציג ב-4 קבוצות — דורש פעולה · ממתין ללקוח · בבנק שלו · סגור (מקופל). אותו statusOf כמו ברשימה ובכרטיס,
// כך שהמספרים בכרטיס הצוות = מה שנפתח, ו"פתוחים" = דורש פעולה + ממתין ללקוח. הערה לנציג: אייקון רק בשורות שדורשות פעולה (ולחיצה ארוכה בכל שורה)
const REP_G = [['act', 'דורש פעולה'], ['wait', 'ממתין ללקוח'], ['bank', 'בבנק שלו'], ['closed', 'סגור']];
const openLeads = (O, id) => leadBase(O).filter(o => isOpen(o) && o.owner_id === id);
function repGroups(D, id) {
  const G = new Map(REP_G.map(([k]) => [k, []]));
  for (const o of D.L) {
    const S = D.SM.get(o.id);
    if (o.owner_id === id) G.get(S.g).push(o);
    else if (o.bank_rep === id && S.g !== 'closed') G.get('bank').push(o);   // לידים שמשך מהבנק: הוא עובד עליהם, האחראי אחר
  }
  for (const [k, L] of G) G.set(k, byStatus(L, D.SM));
  return G;
}
// השבוע = מיום ראשון. פעולה = ליד אחד ביום אחד (שיחה + צעד הבא באותו רגע = פעולה אחת). אחרונה = האירוע האחרון שלו בכלל
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); d.setHours(0, 0, 0, 0); return d; };
async function teamActs(ids) {
  if (!ids.length || !navigator.onLine) return null;
  const [W, ...L] = await Promise.all([sb.from('opp_events').select('by,opp_id,at,kind').in('by', ids).gte('at', weekStart().toISOString()).neq('kind', 'system').limit(5000),
    ...ids.map(u => sb.from('opp_events').select('at').eq('by', u).neq('kind', 'system').order('at', { ascending: false }).limit(1))]);
  if (W.error) return null;
  const m = new Map(ids.map((u, i) => [u, { week: new Set(), last: L[i].data?.[0]?.at || null }]));
  for (const e of W.data || []) m.get(e.by)?.week.add(e.opp_id + ':' + dIL(e.at));
  return m;
}
const lastLbl = t => { if (!t) return 'עוד לא פעל'; const n = -daysTo(dIL(t)); return n <= 0 ? 'פעל היום' : n === 1 ? 'פעל אתמול' : n > 60 ? `פעל לפני ${Math.round(n / 30)} חודשים` : `פעל לאחרונה ${dm(dIL(t))}`; };
async function teamData() {
  const [A, D] = await Promise.all([admins('lead'), statusData()]);
  const P = A.filter(a => a.kind === 'rep' || openLeads(D.O, a.id).length).sort((a, b) => (a.kind === 'rep' ? 0 : 1) - (b.kind === 'rep' ? 0 : 1) || openLeads(D.O, b.id).length - openLeads(D.O, a.id).length);
  return { A, P, D };
}
const leadsHref = q => '#/sales/leads/' + new URLSearchParams(q).toString();
async function teamView(box) {
  const { P, D } = await teamData(); if (!box.isConnected) return;
  if (!P.length) { box.innerHTML = `<div class="empty-line">אין עדיין אנשי מכירות עם לידים</div>`; return; }
  // כרטיס לאדם: הכותרת = המבט שלו; כל מספר = הרשימה המסוננת (אחראי + מצב). בבנק = המבט שלו (הבנק לא ברשימה לפי אחראי)
  const card = (a, act) => { const G = repGroups(D, a.id), n = k => G.get(k).length, stk = G.get('act').filter(o => D.SM.get(o.id).stuck).length, x = act?.get(a.id);
    const meta = [a.kind === 'rep' ? 'נציג מכירות' : 'שותף', act ? lastLbl(x?.last) : '', act ? `השבוע ${x?.week.size || 0} ${x?.week.size === 1 ? 'פעולה' : 'פעולות'}` : ''].filter(Boolean);
    const tile = (k, l, g, sub = '') => `<a class="sx-tmv${n(k) ? '' : ' z'}" data-tg="${k}" data-n="${n(k)}" href="${k === 'bank' ? `#/sales/team/${esc(a.id)}` : leadsHref({ o: a.id, g })}"><b class="sx-n">${n(k)}</b><small>${l}</small><span class="sx-tsub">${sub}</span></a>`;
    return `<div class="sx-tm" data-tm="${esc(a.id)}"><a class="sx-tmh" href="#/sales/team/${esc(a.id)}">${av(a.full_name, 'lg')}<span class="grow"><b>${esc(a.full_name)}${a.id === me() ? ' <small class="muted">(אני)</small>' : ''}</b>
      <small>${meta.map(t => nb(esc(t))).join(' · ')}</small></span><span class="chev">${icon('chev', 18)}</span></a>
      <span class="sx-tms">${tile('act', 'דורש פעולה', 'act', stk ? stuckW(stk) : '')}${tile('wait', 'ממתין ללקוח', 'wait')}${tile('bank', 'בבנק', '')}</span></div>`; };
  const draw = act => { box.innerHTML = `<div class="sx-tmg">${P.map(a => card(a, act)).join('')}</div>`; };
  draw(null);
  teamActs(P.map(a => a.id)).then(m => { if (m && box.isConnected) draw(m); }).catch(() => {});
}
async function repView(box, id, again) {
  const { A, D } = await teamData(); if (!box.isConnected) return;
  const who = A.find(a => a.id === id);
  if (!who) { box.innerHTML = `<div class="empty-line">האדם הזה לא ברשימת אנשי המכירות</div>`; return; }
  const h1 = $('#sxh1'); if (h1) h1.textContent = who.full_name;
  const G = repGroups(D, id), self = id === me(), nmf = first(who.full_name), n = k => G.get(k).length, stk = G.get('act').filter(o => D.SM.get(o.id).stuck).length;
  const split = wide(), OPEN = repView.open ||= new Set();
  const sect = g => { const list = G.get(g), title = REP_G.find(x => x[0] === g)[1]; if (!list.length) return '';
    const row = o => leadRow(o, D.SM.get(o.id), { meta: 'rep', note: !self && g === 'act' && (D.SM.get(o.id).stuck || D.SM.get(o.id).late) ? nmf : false, sel: split && F.sel === o.id });
    if (g === 'closed') return `<details class="sx-rg sx-rgc" data-grp="closed" data-n="${list.length}"${OPEN.has('closed') ? ' open' : ''}><summary class="sx-sh"><h3>${title}</h3><span class="sx-c">${num(list.length)}</span><span class="grow"></span><span class="sx-tgl">הצג</span></summary><div class="sx-lrs">${list.slice(0, 60).map(row).join('')}</div></details>`;
    const cut = !OPEN.has(g) && list.length > 6 ? 5 : list.length;
    return `<section class="sx-rg" data-grp="${g}" data-n="${list.length}"><div class="sx-sh"><h3>${title}</h3><span class="sx-c">${num(list.length)}</span>${g === 'act' && stk ? `<span class="sx-late">${stuckW(stk)}</span>` : ''}</div>
      <div class="sx-lrs">${list.slice(0, cut).map(row).join('')}</div>${cut < list.length ? `<button type="button" class="sx-more" data-more="${g}">עוד ${num(list.length - cut)}</button>` : ''}</section>`; };
  const draw = () => {
    const open = n('act') + n('wait');
    const sum = `<div class="sx-lsum" id="sxrsum" data-open="${open}">${[`${num(open)} פתוחים`, `${num(n('act'))} דורשים פעולה`, `${num(n('wait'))} ממתינים ללקוח`, n('bank') ? `${num(n('bank'))} בבנק` : ''].filter(Boolean).join(' · ')}
      <a class="sx-lall" href="${leadsHref({ o: id, g: 'all' })}">כל הלידים של ${esc(nmf)} ברשימה</a></div>`;
    // 20/12 (ישיבה עם ליאון): שלבים של האדם הזה בשורה אחת, כל שלב פותח את הרשימה שלו
    const mineO = D.L.filter(o => o.owner_id === id && D.SM.get(o.id)?.g !== 'closed'), stg = isPartner() ? ['new', 'qualify', 'trial', 'quote'].map(k => { const l = mineO.filter(o => stOf(o) === k), v = l.reduce((a, o) => a + (Number(o.est_value) || 0), 0); return l.length ? `<a class="sxp-chip" href="${leadsHref({ o: id, st: k })}"><b>${num(l.length)}</b><span>${SDEF[k].label}</span>${v ? `<small>${amt(v)}</small>` : ''}</a>` : ''; }).join('') : '';
    box.innerHTML = `${stg ? `<div class="sxp-chips" aria-label="שלבים">${stg}</div>` : ''}<div class="${split ? 'sx-split' : ''}"><div class="sx-lcol">${sum}<div id="sxtl">${REP_G.map(([g]) => sect(g)).join('') || `<div class="empty-line sx-empty">${icon('check', 20)} אין אצל ${esc(nmf)} לידים פתוחים.</div>`}</div></div>${split ? '<aside class="sx-pane" id="sxpane"></aside>' : ''}</div>`;
    bind();
    if (split) { const shown = $$('#sxtl .sx-lr', box).map(w => w.dataset.id); if (!F.sel || !shown.includes(F.sel)) F.sel = shown[0] || null; pane(); }
  };
  const pane = () => { const p = $('#sxpane', box); if (!p) return; $$('#sxtl .sx-lr', box).forEach(w => w.classList.toggle('sel', w.dataset.id === F.sel));
    if (!F.sel) { p.innerHTML = ''; p.dataset.id = ''; return; } if (p.dataset.id === F.sel) return; p.dataset.id = F.sel; oppCard(p, F.sel, { embedded: true, onDone: again }); };
  const byId = new Map(D.L.map(o => [o.id, o])), refresh = () => { TOUCH = null; again(); };
  OUTBACK = { el: box, fn: refresh }; outCheck();
  const bind = () => {
    $$('[data-more]', box).forEach(b => b.onclick = () => { OPEN.add(b.dataset.more); draw(); });
    $('.sx-rgc', box) && ($('.sx-rgc', box).ontoggle = e => { if (e.target.open) OPEN.add('closed'); else OPEN.delete('closed'); });
    bindRows($('#sxtl', box), id => byId.get(id), refresh, { who: self ? null : who });
    $$('#sxtl .sx-lr', box).forEach(w => {
      // לחיצה ארוכה על שורה = הערה (כמו הכפתור). מבטלת את הלחיצה שאחריה
      let t = null, long = false;
      const off = () => { clearTimeout(t); t = null; };
      if (!self) { w.onpointerdown = e => { if (e.button > 0 || e.target.closest('.sx-qa')) return; long = false; off(); t = setTimeout(() => { long = true; haptic('tap'); const o = byId.get(w.dataset.id); if (o) repNote(o, who); }, 550); };
        w.onpointerup = w.onpointerleave = w.onpointercancel = off; w.onpointermove = e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) off(); };
        w.oncontextmenu = e => { if (long || t) e.preventDefault(); }; }
      const go = w.onclick;
      w.onclick = e => { if (long) { e.preventDefault(); e.stopPropagation(); long = false; return; }
        if (split && !e.target.closest('.sx-qa')) { e.preventDefault(); F.sel = w.dataset.id; return pane(); } go?.(e); };
    });
  };
  draw(); regionFill(box).catch(() => {});
}
// הערה לאחראי: הודעה בשיחה הפנימית של הליד, "@<שם> …" עם תיוג. בלי קליטה: לתור (כמו בשיחה בכרטיס)
function repNote(r, who) {
  const c = ctxOf(r), nm = first(who.full_name);
  sheet(`${head('הערה ל' + nm, c)}<textarea id="sxrn" class="sx-ta" rows="4" dir="auto" maxlength="4000" placeholder="מה ${esc(nm)} צריך לדעת או לעשות" aria-label="הערה ל${esc(nm)}"></textarea>
    ${btns('שליחה ל' + nm)}`, (sh, close) => {
    const ta = $('#sxrn', sh), ok = $('#sxok', sh); setTimeout(() => ta.focus(), 120);
    ok.onclick = async () => {
      const t = ta.value.trim(); if (!t) { ta.focus(); return toast('מה לכתוב?'); }
      const body = `@${who.full_name} ${t}`, mentions = [who.id]; ok.disabled = true;
      const queue = async () => { await enqueue({ kind: 'insert', table: 'messages', row: { id: uid(), opp_id: c.id, author_id: me(), body, source: 'app', important: false, mentions } });
        toast('נשמר · יישלח כשתחזור קליטה', 2400); close(); };
      try {
        if (!navigator.onLine) return await queue();
        const { data, error } = await sb.rpc('opp_chat_post', { p_opp: c.id, p_body: body, p_mentions: mentions });
        if (error && /fetch|network|load failed|timeout/i.test(String(error.message || ''))) return await queue();
        if (error) { ok.disabled = false; return toast(NOFN(error) ? NA : errText(error, 'לא נשלח'), 3000, 'error'); }
        if (data?.ok === false) { ok.disabled = false; return toast((data.missing || []).map(x => x.label || x.code).join(' · ') || 'לא נשלח', 2600, 'error'); }
        haptic('success'); toast(data?.dropped ? `נשמר בשיחה · ל${nm} אין גישה לליד הזה` : `נשלח ל${nm}`, 2600, data?.dropped ? 'light' : 'success'); close(); trackAct('sales:team-note');
      } catch (e) { ok.disabled = false; toast(errText(e, 'לא נשלח'), 3000, 'error'); }
    };
  });
}

// ---------- הצעות פתוחות (203: מונה "הצעות" ב"הלידים שלי", במקום הלשונית "הצעות במעקב") ----------
// opp_id → ההצעה האחרונה שנשלחה ועוד בלי החלטה, בליד פתוח. איש מכירות: מה שה-RLS מחזיר לו (קריאה בלבד, db/190)
async function openQuotes() {
  const { data, error } = await sb.from('opp_quotes').select('*,opportunities!inner(id,type,title,stage,owner_id,next_action,service,clients!opportunities_client_id_fkey(name),owner:owner_id(full_name))').in('status', ['sent', 'waiting']).order('sent_at', { ascending: true });
  if (error) throw error;
  const m = new Map();
  for (const x of data || []) { const o = x.opportunities; if (!o || (o.type || 'lead') !== 'lead' || CLOSED.includes(norm(o))) continue;
    const p = m.get(x.opp_id); if (!p || String(x.sent_at || '') > String(p.sent_at || '')) m.set(x.opp_id, x); }
  return m;
}
const sentAgo = d => { const n = -daysTo(d); return n <= 0 ? 'נשלחה היום' : n === 1 ? 'נשלחה אתמול' : `נשלחה לפני ${n} ימים`; };
// שורת הצעה: סכום · מספר הצעה · ימים מאז שליחה (HTML, הסכום ב-bdi)
const qHtml = x => [x.amount_net != null ? amt(x.amount_net) : '', esc(x.doc_no ? 'הצעה ' + x.doc_no : 'הצעה'), x.sent_at ? esc(sentAgo(x.sent_at)) : ''].filter(Boolean).join(' · ');
// "הלקוח מאשר" (opp_client_ok, db/201): opp_events kind=note, data.client_ok. opp_id → האירוע האחרון (45 יום)
async function clientOks() {
  const since = new Date(Date.now() - 45 * 864e5).toISOString();
  const { data, error } = await oppEvents({ kind: 'note', clientOk: true, since, limit: 300 });
  const m = new Map(); if (error) return m;
  for (const e of data || []) if (e.data?.client_ok && !m.has(e.opp_id)) m.set(e.opp_id, e);
  return m;
}
// האירוע תקף רק אם אחרי מעבר השלב האחרון (ליד שחזר להצעה מחדש — לא נגרר אישור ישן)
const okFresh = (e, o) => !!e && (!o?.stage_at || new Date(e.at) >= new Date(o.stage_at));
const okNote = e => String(e?.body || '').replace(/^הלקוח מאשר\s*(·\s*)?/, '').trim();
const okWhy = e => ['הלקוח מאשר', okNote(e), first(e?.who?.full_name)].filter(Boolean).join(' · ');
// ראיה ממולאת מראש לשער "הצעה אושרה" (evidenceSheet): אישור בכתב + מה שהנציג כתב, מי ומתי
const okPre = e => e ? { kind: 'written', note: `הלקוח מאשר${okNote(e) ? ': ' + okNote(e) : ''} · דיווח ${first(e.who?.full_name) || 'הנציג'} ${dm(day10(e.at))}` } : null;
// מוציא ההצעות (db/190 is_quote_issuer). בלי שרת / קליטה: המקצה
let ISSUER = null;
async function amIssuer() {
  if (ISSUER !== null) return ISSUER;
  const r = await rpc('is_quote_issuer', {});
  if (r.offline) return isAssigner();
  ISSUER = r.error ? isAssigner() : r.data === true; return ISSUER;
}

// ---------- מכרזים / מענקים / לקוחות (רשימות קיימות) ----------
const row = (o, right = '', extra = []) => `<a class="lrow" href="#/opp/${o.id}"><span class="grow"><b>${esc(short(o.title))}</b><small>${[o.clients?.name && short(o.clients.name) !== short(o.title) ? o.clients.name : '', first(o.owner?.full_name), ...extra].filter(Boolean).map(esc).join(' · ')}</small></span>${right || `<span class="pill ${stTone(o)}">${esc(stName(o))}</span>`}</a>`;
const sect = (title, rows, cap = 8) => rows.length ? `<section class="stack"><div class="sh-row"><h3 class="sh">${title}</h3><span class="count">${rows.length}</span></div><div class="list">${rows.slice(0, cap).join('')}</div>${rows.length > cap ? `<details class="fold"><summary><span class="small muted">ועוד ${rows.length - cap}</span></summary><div class="list">${rows.slice(cap).join('')}</div></details>` : ''}</section>` : '';
function deadlineView(box, O, what) {
  const open = O.filter(o => !CLOSED.includes(norm(o))).sort((a, b) => (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1), done = O.filter(o => CLOSED.includes(norm(o)));
  const r = o => row(o, o.deadline ? `<span class="pill ${daysTo(o.deadline) < 0 ? '' : daysTo(o.deadline) <= 2 ? 'bad' : daysTo(o.deadline) <= 7 ? 'warn' : ''}">${daysTo(o.deadline) < 0 ? 'המועד עבר' : dm(o.deadline)}</span>` : `<span class="pill ${stTone(o)}">${esc(stName(o))}</span>`,
    [o.deadline ? '' : (o.deadline_text ? o.deadline_text.slice(0, 50) : 'בלי מועד'), (o.src?.missing || []).length ? `חסר: ${o.src.missing.slice(0, 2).join(', ')}` : '']);
  box.innerHTML = `<div class="stack lg">${sect(what + ' פתוחים', open.map(r)) || `<div class="empty-line">אין ${what} פתוחים</div>`}
    ${done.length ? `<details class="fold"><summary><span class="sh">סגורים</span><span class="count">${done.length}</span></summary><div class="list">${done.map(o => row(o)).join('')}</div></details>` : ''}</div>`;
}
function orgsView(box, O) {
  const m = new Map();
  O.forEach(o => { if (!o.client_id) return; const c = m.get(o.client_id) || { id: o.client_id, name: o.clients?.name || '', all: 0, open: 0, won: 0 }; c.all++; if (isOpen(o)) c.open++; if (['won', 'handed'].includes(norm(o))) c.won++; m.set(o.client_id, c); });
  const C = [...m.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'he'));
  box.innerHTML = `<div class="stack lg"><input type="search" class="search" id="soq" placeholder="חיפוש ארגון">
    <div class="list">${C.map(c => `<a class="lrow" href="#/client/${c.id}/deals" data-n="${esc(c.name)}"><span class="grow"><b>${esc(c.name)}</b><small>${[c.open ? `${c.open} פתוחות` : '', c.won ? `${c.won} נסגרו` : '', `${c.all} הזדמנויות`].filter(Boolean).join(' · ')}</small></span><span class="chev">${icon('chev', 18)}</span></a>`).join('')}</div></div>`;
  $('#soq').oninput = e => { const qq = e.target.value.trim(); $$('[data-n]', box).forEach(a => a.hidden = qq && !a.dataset.n.includes(qq)); };
}

// ---------- חדש ----------
export async function newLead(prefill = {}) {
  if (!isAdmin()) return;
  return leadForm(prefill);
}

// ---------- 483: רקע, הערה בלי קשר עם הלקוח, אפיון ישיר ----------
const HOW = [['call', 'שיחה'], ['meet', 'פגישה'], ['visit', 'ביקור במקום']];   // איך הליד נולד
const canSpecNow = () => isPartner() && can('specs');   // השרת אוכף (opp_spec_now)
// הרקע של הליד: העדכון האחרון שלו, אחרת מה שנכתב בהקמה
const bgOf = ev => ((ev || []).find(e => e.kind === 'memo' && e.data?.bg) || (ev || []).find(e => e.kind === 'note' && e.data?.act === 'rep_new_lead' && e.body && e.body !== 'נפתח ידנית'))?.body || '';
function memoSheet(c, after, { bg = false, was = '' } = {}) {
  const ck = uid();
  sheet(`<h3>${bg ? 'רקע' : 'הערה'}</h3><div class="sx-subh">${esc(short(c.title))}${bg ? '' : ' · בלי קשר עם הלקוח'}</div>
    <label class="field">${bg ? 'איך הליד נולד ומה סוכם' : 'מה לרשום'}<textarea id="mmt" rows="${bg ? 5 : 4}" maxlength="2000">${esc(was)}</textarea></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="mmok">שמירה</button></div>`, (sh, close) => {
    const ta = $('#mmt', sh); try { addMic(ta); } catch { /* */ } setTimeout(() => ta.focus(), 80);
    $('#mmok', sh).onclick = async e => {
      const b = ta.value.trim(); if (!b) return toast('אין מה לשמור', 1800, 'error');
      const args = { p_opp: c.id, p_body: b, p_bg: bg, p_ck: ck }; e.target.disabled = true;
      if (!navigator.onLine) { await enqueue({ kind: 'rpc', fn: 'opp_memo', args }); close(); return toast('נשמר בטלפון · יישלח כשתהיה קליטה', 2400); }
      const { data, error } = await sb.rpc('opp_memo', args);
      if (error || data?.ok === false) { e.target.disabled = false; return toast(error ? errText(error, 'לא נשמר') : (data.missing || []).map(m => m.label).join(' · '), 3000, 'error'); }
      close(); toast('נשמר', 1200, 'success'); after?.(); };
  });
}
// אפיון עכשיו: השרת מכין אתר וטופס, רושם אותי כסוקר היום וסוגר בקשת סיור פתוחה. משם ישר לטופס
async function specNow(id) {
  if (!navigator.onLine) return toast('פתיחת אפיון דורשת קליטה', 2400, 'error');
  const { data, error } = await sb.rpc('opp_spec_now', { p_opp: id });
  if (error || !data?.slug) return toast(errText(error, 'האפיון לא נפתח'), 3200, 'error');
  if (data.mine === false) toast('הסיור כבר נקבע לסוקר אחר · הטופס פתוח', 2600);
  location.hash = data.building ? `#/b/${data.slug}/${data.building}` : '#/site/' + data.slug;
}

// ---------- ליד חדש (v2, משותף לשותף ולאיש מכירות): מי · איפה · עם מי ----------
// חובה: מזמין, ומאיפה הגיע. מומלץ: איש קשר וטלפון, שירות, איפה. מקופל: תפקיד, מייל, פוטנציאל, הערה.
// 202b: שאלה אחת "מאיפה הליד" — lead_source, ו-origin נגזר ממנה (SRC1). origin קובע קרדיט בהכנסה (191: self_sourced ← היוצר / האחראי;
//   pool ו-inbound בלי קרדיט). אביחי 08/12: "לקוח קיים" ו"אחר" — בלי קרדיט לנציג (pool). אותם ערכים כמו בשתי השאלות הקודמות, השרת לא השתנה. "מהמאגר" = lead_source cold.
// 202b (שותף): המזמין והאתר מוצעים מתוך הקבוצות / החברות / האתרים (lib/contacts.js orgField), חברה חסרה נפתחת בשורה אחת (שם בלבד).
//   שלושה תפקידים: איש קשר אצל המזמין (contact_id) · איש קשר באתר (site_contact_id) · כספים / חשבוניות (finance_contact_id; ריק = לפי המזמין / הקבוצה).
// ליד (איש מכירות ושותף): rep_new_lead (191) עם p_lead_source / p_origin / p_site {name} ו-p_owner לשותף. מכרז / מענק של שותף: insert כמו קודם.
// שגיאות {ok:false, missing:[{code,label}]} מוצגות ליד השדה
const SRC1 = [['referral', 'הפניה', 'self_sourced'], ['existing_client', 'לקוח קיים', 'pool'], ['cold', 'יוזמה שלי', 'self_sourced'], ['linkedin', 'לינקדאין', 'self_sourced'],
  ['exhibition', 'תערוכה', 'self_sourced'], ['tender', 'מכרז', 'self_sourced'], ['pool', 'מהמאגר', 'pool', 'cold'], ['website', 'פנייה מהאתר', 'inbound'],
  ['phone', 'התקשרו אלינו', 'inbound'], ['inbound', 'פנייה נכנסת אחרת', 'inbound', 'other'], ['other', 'אחר', 'pool']];   // 403: טלפון. "אחר" = במילים (lfsn0)
// 410: אותה רשימה כמו #/lists. מקור חדש = בלי קרדיט (pool, כמו "אחר"); מוסתר לא מוצע; שם ששונה מחליף את הניסוח כאן. סדר: רק אם שונה במסך הרשימות
const src1s = () => {
  const on = LSRC.map(x => x[0]), D = defaults('lead_source'), was = D.map(x => x[0]).filter(k => on.includes(k)), moved = on.filter(k => was.includes(k)).join() !== was.join();
  const out = SRC1.filter(x => on.includes(x[3] || x[0])).map(x => { const l = LSRC_LBL[x[0]], d = D.find(y => y[0] === x[0]); return d && l && l !== d[1] ? [x[0], l, ...x.slice(2)] : x; });
  const add = LSRC.filter(([k]) => !SRC1.some(x => (x[3] || x[0]) === k)).map(([k, l]) => [k, l, 'pool']);
  out.splice(out.findIndex(x => (x[3] || x[0]) === 'other'), 0, ...add);
  return moved ? out.map((x, i) => [x, i]).sort((a, b) => on.indexOf(a[0][3] || a[0][0]) - on.indexOf(b[0][3] || b[0][0]) || a[1] - b[1]).map(x => x[0]) : out;
};
const SRC_NOTE = { inbound: 'פנייה נכנסת' };   // "פנייה נכנסת אחרת" = lead_source other; המילים קבועות
const RL_AT = { client: 'lfo', title: 'lfti', contact: 'lfc', contact_name: 'lfc', phone: 'lfp', email: 'lfe', service: 'lfs', est_value: 'lfv', lead_source: 'lfsrc', origin: 'lfsrc', site: 'lfw', owner: 'lfa', credit_to: 'lfa' };
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function leadForm(prefill = {}) {
  const rep = isRep();
  const TY = rep ? [['lead', TYPE.lead]] : Object.entries(TYPE).filter(([k]) => !prefill.types || prefill.types.includes(k));
  const [{ data: cl }, S, A, CT, PM, LP] = await Promise.all([rep ? sb.from('clients').select('id,name').order('name').limit(1000) : { data: [] }, services(), rep ? [] : admins(), import('../lib/contacts.js'), import('../lib/place.js'), import('../lib/leadphotos.js')]);   // 461
  const ck = globalThis.crypto?.randomUUID ? crypto.randomUUID() : uid();
  let typ = rep ? 'lead' : (prefill.type || 'lead'), svcs = [], multi = false, own = rep || A.some(a => a.id === me()) ? me() : '', src1 = '', org = null, site = null, fin = null;   // 440: אחראי חובה; ברירת מחדל = היוצר אם הוא שותף / איש מכירות   // 406: כמה שירותים; multi = חברה / בעל נכסים מרובים
  const S1L = src1s(), SR = rep ? S1L.filter(x => x[2] !== 'inbound' && x[0] !== 'pool') : S1L;   // איש מכירות: פנייה נכנסת מגיעה דרך שותף / הבנק; ליד מהמאגר רק שותף מקצה (אביחי 15/12)
  const pickC = window.ContactsManager && 'contacts' in navigator;
  // 483: מה קורה מיד אחרי ההקמה. "פנייה ראשונה" = כמו קודם; מי שכבר דיבר / נפגש לא מקבל אותה
  const NX = [canSpecNow() && ['spec', 'לאפיין עכשיו'], ['survey', 'לבקש סיור'], ['quote', 'להכין הצעה'], ['later', 'לחזור ללקוח'], ['first', 'עוד לא דיברנו']].filter(Boolean);
  let how = '', nx = 'first', nxTouched = false;
  const close = sheet(`<h3>${typ === 'lead' ? 'ליד חדש' : 'חדש'}</h3><div id="lfx"></div>
    <div class="chips" id="lft"${TY.length < 2 ? ' hidden' : ''}>${TY.map(([k, l]) => `<button type="button" class="chip" data-t="${k}" aria-pressed="${k === typ}">${l}</button>`).join('')}</div>
    <div class="chips lf-mode" id="lfm" role="group" aria-label="סוג הליד"><button type="button" class="chip" data-m="one" aria-pressed="true">נכס אחד</button><button type="button" class="chip" data-m="multi" aria-pressed="false">חברה / בעל נכסים מרובים</button></div>
    <section class="lf-g"><div class="lf-k">מי</div>
      <label class="field">${rep ? 'ארגון' : 'מזמין'}<input id="lfo" ${rep ? 'list="lfol" ' : ''}autocomplete="organization" placeholder="${rep ? 'שם החברה / הגוף' : 'חברה, קבוצה או אתר'}" enterkeyhint="next">${rep ? `<datalist id="lfol">${(cl || []).map(c => `<option value="${esc(c.name)}">`).join('')}</datalist>` : ''}</label>
      <small class="lf-org muted" id="lfoi" hidden></small>
      ${rep ? '' : `<div class="field" id="lfaw">אחראי<div class="chips" id="lfa" role="radiogroup" aria-label="אחראי">${A.map(a => `<button type="button" class="chip" data-a="${a.id}" aria-pressed="${a.id === own}">${esc(first(a.full_name))}${a.id === me() ? ' (אני)' : ''}</button>`).join('')}</div></div>`}
      <div class="lf-lead"><div class="field" id="lfsrc">מאיפה הליד<div class="sx-pick">${SR.map(([k, l]) => `<button type="button" class="chip" data-v="${esc(k)}">${esc(l)}</button>`).join('')}</div></div>
        <label class="field" id="lfsnw" hidden>מאיפה בדיוק?<input id="lfsn0" autocomplete="off" placeholder="למשל: כנס מהנדסים" enterkeyhint="next"></label></div></section>
    <section class="lf-g"><div class="lf-k">רקע</div>
      <div class="chips" id="lfhow" role="group" aria-label="איך הליד נולד">${HOW.map(([k, l]) => `<button type="button" class="chip" data-h="${k}" aria-pressed="false">${l}</button>`).join('')}</div>
      <label class="field">מה היה ומה סוכם<textarea id="lfn" rows="3" maxlength="1900" placeholder="איך הגענו אליהם, מה הם צריכים, מה הובטח"></textarea></label></section>
    <section class="lf-g" id="lfwg"><div class="lf-k">איפה</div>
      <label class="field">אתר או כתובת<input id="lfw" autocomplete="off" placeholder="רחוב ומספר, עיר. אפשר גם להדביק קישור מגוגל או וויז" enterkeyhint="search"></label><div id="lfpl"></div></section>
    <section class="lf-g" id="lfphg"><div class="lf-k">תמונות</div><div id="lfph"></div></section>
    <section class="lf-g"><div class="lf-k">עם מי${pickC ? '<button type="button" class="chip sm lf-pick" id="lfpc">מאנשי הקשר</button>' : ''}</div>
      <label class="field">${rep ? 'איש קשר' : 'איש קשר אצל המזמין'}<input id="lfc" autocomplete="name" enterkeyhint="next"></label>
      <label class="field">טלפון<input id="lfp" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" enterkeyhint="done"></label>
      ${!pickC && IOS ? `<small class="lf-help">באייפון: הקש בשדה ← 'מילוי אוטומטי' ← בחר איש קשר</small>` : ''}
      ${rep ? '' : `<div class="lf-role" id="lfsr"><button type="button" class="addrow" id="lfsadd">${icon('plus', 16)} איש קשר באתר</button>
        <div class="row" id="lfsf" hidden><label class="field grow">איש קשר באתר<input id="lfsn" autocomplete="off"></label><label class="field grow">טלפון<input id="lfsp" type="tel" inputmode="tel" dir="ltr" autocomplete="off"></label></div></div>
      <div class="lf-role" id="lffr"><div class="lf-fin"><span class="grow">כספים / חשבוניות: <b id="lffd">לפי המזמין</b></span><button type="button" class="chip sm" id="lffadd">אחר</button></div>
        <div class="row" id="lfff" hidden><label class="field grow">איש כספים<input id="lffn" autocomplete="off"></label><label class="field grow">טלפון או מייל<input id="lffp" dir="ltr" autocomplete="off"></label></div></div>`}</section>
    <div class="field" id="lfs">שירותים<div class="chips" role="group" aria-label="שירותים, אפשר כמה">${S.map(x => `<button type="button" class="chip" data-s="${esc(x)}" aria-pressed="false">${esc(x)}</button>`).join('')}</div></div>
    <section class="lf-g" id="lfnxg"><div class="lf-k">מה הלאה</div>
      <div class="chips" id="lfnx" role="radiogroup" aria-label="מה הלאה">${NX.map(([k, l]) => `<button type="button" class="chip" data-n="${k}" aria-pressed="${k === 'first'}">${l}</button>`).join('')}</div>
      <label class="field" id="lfndw" hidden>מתי לחזור<input type="date" id="lfnd" min="${today()}" value="${plus(3)}"></label></section>
    <p class="lf-help" id="lfmh" hidden>את הנכסים מוסיפים במסך הבא, כרשימה אחת</p>
    <details class="fold" id="lfmore"><summary><span class="small muted">עוד פרטים</span></summary><div class="stack">
      <label class="field">תפקיד<input id="lfr" autocomplete="organization-title"></label>
      <label class="field">מייל<input id="lfe" type="email" dir="ltr" autocomplete="email"></label>
      <label class="field">פוטנציאל (₪, לפני מע״מ)<input id="lfv" inputmode="decimal" dir="ltr" autocomplete="off"></label>
      ${rep ? '' : `<label class="field">כותרת<input id="lfti" placeholder="ברירת מחדל: שם הארגון"></label>
      <label class="field">קישור<input id="lfu" dir="ltr" autocomplete="off"></label>`}</div></details>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="lfok">פתיחה</button></div>`, sh => {
    const v = id => ($('#' + id, sh)?.value || '').trim();
    const PL = PM.placeField($('#lfpl', sh), $('#lfw', sh)), PH = LP.photoPick($('#lfph', sh));   // 461: מיקום על מפה ותמונות לסוקר
    const one = (sel, attr, set, req) => $$(sel, sh).forEach(b => b.onclick = () => { const on = req || b.getAttribute('aria-pressed') !== 'true';
      $$(sel, sh).forEach(x => x.setAttribute('aria-pressed', x === b && on)); set(on ? b.dataset[attr] : ''); });
    // 406: "חברה / בעל נכסים מרובים" (ליד בלבד): בלי אתר ובלי איש קשר באתר — הנכסים נפתחים אחרי, כל אחד ליד משלו
    const leadOnly = () => { $('.lf-lead', sh).hidden = typ !== 'lead'; $('#lfm', sh).hidden = typ !== 'lead'; const mu = multi && typ === 'lead';
      $('#lfwg', sh).hidden = mu; $('#lfphg', sh).hidden = mu || typ !== 'lead'; if ($('#lfsr', sh)) $('#lfsr', sh).hidden = mu; $('#lfmh', sh).hidden = !mu; $('#lfnxg', sh).hidden = mu || typ !== 'lead'; $('#lfhow', sh).hidden = typ !== 'lead'; $('#lfok', sh).textContent = mu ? 'פתיחה והוספת נכסים' : 'פתיחה'; };
    one('#lft [data-t]', 't', x => { typ = x || 'lead'; leadOnly(); }, true);
    one('#lfm [data-m]', 'm', x => { multi = x === 'multi'; leadOnly(); }, true); leadOnly();
    one('#lfsrc [data-v]', 'v', x => { src1 = x; clr('lead_source'); clr('origin'); const w = $('#lfsnw', sh); w.hidden = x !== 'other'; if (x === 'other') $('#lfsn0', sh).focus(); }, true);
    // 406: שירותים = בחירה מרובה, לפי סדר הלחיצה (הראשון = opportunities.service)
    $$('#lfs [data-s]', sh).forEach(b => b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
      svcs = on ? [...svcs, b.dataset.s] : svcs.filter(x => x !== b.dataset.s); if (svcs.length) clr('service'); });
    const pickNx = k => { nx = k; $$('#lfnx [data-n]', sh).forEach(x => x.setAttribute('aria-pressed', x.dataset.n === k)); $('#lfndw', sh).hidden = k !== 'later'; };
    one('#lfhow [data-h]', 'h', x => { how = x; if (!nxTouched) pickNx(x ? 'later' : 'first'); });
    $$('#lfnx [data-n]', sh).forEach(b => b.onclick = () => { nxTouched = true; pickNx(b.dataset.n); });
    try { addMic($('#lfn', sh)); } catch { /* */ }
    one('#lfa [data-a]', 'a', x => { own = x; clr('owner'); }, true);   // 440: בחירה אחת, בלי ביטול
    setTimeout(() => $('#lfo', sh).focus(), 60);
    // 202b (שותף): מזמין / אתר מתוך הארגונים. אתר שנבחר מביא את החברה שלו; כספים — ברירת מחדל מהמזמין, אחרת מהקבוצה
    const finDefault = async () => {
      const ids = [org?.id, org?.parent_id].filter(Boolean); fin = null;
      if (ids.length) { const { data } = await sb.from('contacts').select('id,name,client_id').eq('layer', 'finance').eq('active', true).in('client_id', ids).order('created_at');
        fin = (data || []).sort((a, b) => (a.client_id === org.id ? 0 : 1) - (b.client_id === org.id ? 0 : 1))[0] || null; }
      if ($('#lffd', sh)) $('#lffd', sh).textContent = fin ? `${fin.name}${fin.client_id !== org?.id ? ' (מהקבוצה)' : ''}` : org ? 'אין עדיין · אפשר להוסיף' : 'לפי המזמין';
    };
    const orgInfo = () => { const O = $('#lfoi', sh); if (!O) return;
      O.hidden = !org && !site; O.textContent = [org ? (org.kind === 'group' ? 'קבוצה' : org.kind === 'end_client' ? 'מקבל שירות' : 'חברה') + (org.hp ? ` · ח״פ ${org.hp}` : '') : '', site ? 'אתר: ' + site.name : ''].filter(Boolean).join(' · '); };
    if (!rep) {
      CT.orgField($('#lfo', sh), { kinds: ['group', 'company', 'site'], add: 'company', onPick: x => {
        if (!x) { org = null; if (!site || site.fromOrg) site = null; orgInfo(); finDefault(); return; }
        org = x.client || null; if (x.site) { site = { ...x.site, fromOrg: true }; $('#lfw', sh).value = x.site.name; PL.reset(); }
        if (x.type === 'site' && !org) { $('#lfo', sh).value = ''; toast('לאתר הזה עוד אין חברה · בחרו מזמין', 2200); }
        else if (org) $('#lfo', sh).value = org.name;
        clr('client'); orgInfo(); finDefault(); } });
      CT.orgField($('#lfw', sh), { kinds: ['site'], add: '', near: null, onPick: x => { site = x?.site || null; if (site) PL.reset();
        if (site && !org && x.client) { org = x.client; $('#lfo', sh).value = org.name; finDefault(); } orgInfo(); } });
      $('#lfsadd', sh).onclick = () => { $('#lfsadd', sh).hidden = true; $('#lfsf', sh).hidden = false; $('#lfsn', sh).focus(); };
      $('#lffadd', sh).onclick = () => { $('#lfff', sh).hidden = false; $('#lffn', sh).focus(); };
    }
    $('#lfpc', sh) && ($('#lfpc', sh).onclick = async () => {
      try { const [p] = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: false }); if (!p) return;
        if (p.name?.[0]) $('#lfc', sh).value = p.name[0]; if (p.tel?.[0]) $('#lfp', sh).value = telNorm(p.tel[0]); if (p.email?.[0]) { $('#lfe', sh).value = p.email[0]; }
        haptic('success'); } catch { /* המשתמש ביטל */ } });
    $('#lfp', sh).onblur = e => { const n = telNorm(e.target.value); if (n) e.target.value = n; };
    const clr = code => $$(`.sx-un[data-fe="${code}"]`, sh).forEach(x => x.remove());
    const errs = missing => { $$('.sx-un[data-fe]', sh).forEach(x => x.remove()); $('#lfx', sh).innerHTML = '';
      for (const m of missing || []) { const code = typeof m === 'string' ? m : m.code, label = typeof m === 'string' ? m : m.label || m.code;
        if (code === 'origin' && $(`.sx-un[data-fe="lead_source"]`, sh)) continue;
        const html = `<div class="sx-un" role="alert" data-fe="${esc(code)}">${icon('alert', 14)}<span>${esc(label)}</span></div>`;
        const f = RL_AT[code] && $('#' + RL_AT[code], sh); const host = f ? (f.closest('.field') || f) : null;
        if (host) { host.insertAdjacentHTML('afterend', html); if (host.closest('details')) $('#lfmore', sh).open = true; } else $('#lfx', sh).insertAdjacentHTML('beforeend', html); }
      $('.sx-un[data-fe]', sh)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    // אחרי פתיחה (שותף): המזמין / האתר המדויקים שנבחרו, איש הקשר באתר, איש הכספים. כפילות = אותו איש קשר
    const roles = async id => {
      const fix = {}; if (org) fix.client_id = org.id; if (site?.id) fix.site_id = site.id;
      if (Object.keys(fix).length) await sb.from('opportunities').update(fix).eq('id', id);
      const link = async (slot, p) => { const { data } = await sb.rpc('contact_save', { p: { opp: id, slot, ...p } });
        if (data?.dup) await sb.rpc('opp_set_contact', { p_opp: id, p_slot: slot, p_contact: data.dup.id }); };
      if (v('lfsn') || v('lfsp')) await link('site', { name: v('lfsn') || 'איש קשר באתר', phone: telNorm(v('lfsp')) || null, layer: 'site_ops', ...(site?.id ? { site_id: site.id } : {}) });
      const fp = v('lffp');
      if (v('lffn') || fp) await link('finance', { name: v('lffn') || 'כספים', layer: 'finance', ...(fp.includes('@') ? { email: fp } : { phone: telNorm(fp) || null }), ...(org ? { client_id: org.id } : {}) });
    };
    $('#lfok', sh).onclick = async e => {
      const lead = typ === 'lead', miss = [], S1 = S1L.find(x => x[0] === src1);
      if (!v('lfo') && !v('lfti')) miss.push({ code: 'client', label: rep ? 'חסר ארגון' : 'חסר מזמין' });
      if (lead && !S1) miss.push({ code: 'lead_source', label: 'מאיפה הליד?' });
      if (lead && S1?.[0] === 'other' && v('lfsn0').length < 2) miss.push({ code: 'lead_source', label: 'אחר: מאיפה הגיע, במילים' });
      if (lead && !svcs.length) miss.push({ code: 'service', label: 'בחרו לפחות שירות אחד' });   // 406: חובה, כמו בשרת
      if (!rep && lead && !own) miss.push({ code: 'owner', label: 'בחרו אחראי' });   // 440: אין ליד פתוח בלי אחראי (השרת אוכף)
      if (miss.length) return errs(miss);
      if (!navigator.onLine) return toast('פתיחה דורשת קליטה', 2400, 'error');
      const mu = lead && multi, phone = telNorm(v('lfp')), siteTxt = mu ? '' : v('lfw'), ev = v('lfv').replace(/[^\d.]/g, '');
      const note = [HOW.find(x => x[0] === how)?.[1], v('lfn')].filter(Boolean).join(': ');
      if (lead && !mu && nx === 'later' && !v('lfnd')) return toast('מתי לחזור ללקוח?', 2000, 'error');
      e.target.disabled = true;
      try {
        if (lead) {
          const contact = v('lfc') || phone || v('lfe') ? { name: v('lfc') || null, role: v('lfr') || null, phone: phone || null, email: v('lfe') || null } : null;
          const { data, error } = await sb.rpc('rep_new_lead', { p_title: v('lfti') || null, p_client: org?.name || v('lfo') || null, p_contact: contact, p_services: svcs, p_multi: mu, p_note: note || null,
            p_est_value: ev ? Number(ev) : null, p_ck: ck, p_lead_source: S1[3] || S1[0], p_lead_source_note: S1[0] === 'other' ? v('lfsn0') : SRC_NOTE[S1[0]] || null, p_origin: S1[2], p_site: siteTxt && !site?.id ? { name: siteTxt } : null, ...(rep ? {} : { p_owner: own }) });
          if (error) throw error;
          if (data?.ok === false) { e.target.disabled = false; return errs(data.missing); }
          const pt = mu ? null : PL.get(), ph = mu ? [] : PH.blobs;   // הליד כבר נפתח: כשל במיקום או בתמונה לא מפיל אותו
          if (pt) { const { error: pe } = await sb.rpc('opp_place_set', { p_opp: data.id, p_lat: pt.lat, p_lng: pt.lng, p_address: pt.address }); if (pe) toast('הליד נפתח · המיקום לא נשמר', 2600, 'error'); }
          if (ph.length) await LP.uploadPhotos(data.id, ph).catch(() => toast('הליד נפתח · חלק מהתמונות לא נשמרו', 2600, 'error'));
          if (mu) site = null;   // אב: האתרים הם הנכסים
          if (!rep) { if (v('lfu')) await sb.from('opportunities').update({ url: v('lfu') }).eq('id', data.id); await roles(data.id).catch(() => toast('הליד נפתח · חלק מאנשי הקשר לא נשמרו', 2600, 'error')); }
          close(); toast(data?.linked === false ? 'הליד נפתח · שותף יקשר את הארגון' : 'הליד נפתח', data?.linked === false ? 3000 : 1400, 'success');
          if (mu) PROPS_NEXT = data.id;   // 406: הכרטיס של האב נפתח עם גיליון "פירוק לנכסים"
          // 483: הצעד הבא שנבחר. הליד כבר נפתח: כשל כאן לא מפיל אותו, הכרטיס נפתח עם "פנייה ראשונית"
          if (!mu && !data.dup) {
            const bad = r => !r || r.error || r.missing || r.nofn;
            if (how && nx !== 'spec' && nx !== 'survey') await sb.rpc('opp_set_stage', { p_opp: data.id, p_stage: 'contact', p_payload: {} }).then(() => {}, () => {});   // כבר דיברנו = לא "חדש"
            const st = nx === 'later' ? { action: 'לחזור ללקוח', due: v('lfnd') } : nx === 'quote' ? { action: 'להכין הצעה', due: plus(1) } : null;
            if (st && bad(await sendAct(data.id, 'note', { note: 'צעד הבא: ' + st.action, next: st }).catch(() => null))) toast('הליד נפתח · הצעד הבא לא נשמר', 2600, 'error');
            if (nx === 'spec') { location.hash = '#/opp/' + data.id; return specNow(data.id); }
            if (nx === 'survey') setTimeout(() => surveyReqSheet({ id: data.id, title: v('lfti') || org?.name || v('lfo') }, { stage: m => { toast(m || 'הבקשה נשלחה', 1800, 'success'); dispatchEvent(new HashChangeEvent('hashchange')); } }), 700);
          }
          location.hash = '#/opp/' + data.id; return;
        }
        const name = org?.name || v('lfo') || v('lfti');
        let c = org || (cl || []).find(x => x.name.trim() === name);
        if (!c) { const { data, error } = await sb.from('clients').insert({ name }).select('id,name').single(); if (error) throw error; c = data; }
        let contact = null; const cn = v('lfc');
        // 202: דרך contact_save — טלפון / מייל שכבר קיימים = אותו איש קשר (בלי כפילות)
        if (cn || phone || v('lfe')) { const { data, error } = await sb.rpc('contact_save', { p: { client_id: c.id, name: cn || 'איש קשר', role: v('lfr') || null, phone: phone || null, email: v('lfe') || null } }); if (error) throw error;
          if (data?.ok === false && !data.dup) throw new Error((data.missing || []).map(m => m.label).join(', ') || 'איש הקשר לא נשמר'); contact = data.dup?.id || data.id; }
        const { data: o, error } = await sb.from('opportunities').insert({ type: typ, title: v('lfti') || name, client_id: c.id, contact_id: contact, service: svcs[0] || null, ...(svcs.length > 1 ? { services: svcs } : {}), owner_id: own || null, source: 'manual', url: v('lfu') || null,
          est_value: ev ? Number(ev) : null, next_action: 'בדיקת תנאי סף ומועדים', next_action_at: plus(1), ...(site?.id ? { site_id: site.id } : siteTxt ? { src: { site_name: siteTxt } } : {}) }).select('id').single();
        if (error) throw error;
        await sb.from('opp_events').insert({ opp_id: o.id, kind: 'note', body: v('lfn') || 'נפתח ידנית' });
        close(); toast('נפתח', 1400, 'success'); location.hash = '#/opp/' + o.id;
      } catch (err) { e.target.disabled = false; toast(errText(err, 'לא נשמר'), 3000, 'error'); }
    };
  });
}

// ---------- 406: שירותים בליד · פירוק לנכסים · עדכון לכל הנכסים ----------
// עריכת שירותים: בחירה מרובה לפי סדר (הראשון = service). השרת (a_opp_services) מנרמל, לא מקבל רשימה ריקה או שירות מחוץ לקטלוג
async function svcSheet(o, after) {
  const S = await services(); let pick = [...svcList(o)];
  const all = [...pick.filter(x => !S.includes(x)), ...S];   // ערך ישן שלא בקטלוג נשאר גלוי
  sheet(`<h3>שירותים</h3><div class="sx-subh">${esc(short(o.title))}</div><div class="chips" id="svcp" role="group" aria-label="שירותים, אפשר כמה">${all.map(x => `<button type="button" class="chip" data-s="${esc(x)}" aria-pressed="${pick.includes(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="svcok">שמירה</button></div>`, (sh, close) => {
    $$('#svcp [data-s]', sh).forEach(b => b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); pick = on ? [...pick, b.dataset.s] : pick.filter(x => x !== b.dataset.s); });
    $('#svcok', sh).onclick = async e => {
      if (!pick.length) return toast('לפחות שירות אחד', 2000, 'error');
      e.target.disabled = true; const { error } = await sb.from('opportunities').update({ services: pick }).eq('id', o.id);
      if (error) { e.target.disabled = false; return errToast(error, 'לא נשמר'); }
      close(); toast('נשמר', 1200, 'success'); after(); };
  });
}
// פירוק לנכסים: רשימה קצרה במסך אחד (שם / כתובת + עיר, שירותים — ברירת מחדל של האב), אתרים קיימים של הלקוח בלחיצה, הדבקת רשימה (שורה לנכס).
// לקוח לנכס (לא חובה): הלקוח של האב, חברה בת קיימת, או (שותף) חברה בת חדשה. opp_add_properties — הכל או כלום, חוזר בלי נזק לפי ck
async function propsSheet(o, kids, after) {
  const base = svcList(o), partner = isPartner();
  const [S, { data: FAM }] = await Promise.all([services(), o.client_id ? sb.from('clients').select('id,name,parent_id').or(`id.eq.${o.client_id},parent_id.eq.${o.client_id}`).limit(100) : { data: [] }]);
  const fam = FAM || [], famIds = fam.map(c => c.id), subs = fam.filter(c => c.id !== o.client_id);
  const { data: ST } = famIds.length ? await sb.from('sites').select('id,name,address,client_id').in('client_id', famIds).eq('is_active', true).is('merged_into', null).order('name').limit(200) : { data: [] };
  const used = new Set((kids || []).map(k => k.site_id).filter(Boolean));
  const ck = globalThis.crypto?.randomUUID ? crypto.randomUUID() : uid();
  let rows = [], open = -1;
  const blank = () => ({ text: '', city: '', services: [...base], client: '' });
  const famName = id => fam.find(c => c.id === id)?.name || '';
  const rowH = (r, i) => {
    const sv = `<button type="button" class="pf-sv" data-sv="${i}" aria-expanded="${open === i}">${esc(r.services.join(' · ') || 'שירותים')}${icon(PEN, 13)}</button>`;
    const cl = subs.length || partner ? `<select class="pf-cl" data-cl="${i}" aria-label="לקוח לנכס"><option value="">${esc(o.clients?.name || 'הלקוח של הליד')}</option>${subs.map(c => `<option value="${c.id}"${r.client === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}${partner && o.client_id ? `<option value="__new"${r.client === '__new' ? ' selected' : ''}>חברה בת חדשה…</option>` : ''}</select>` : '';
    return `<div class="pf-row" data-i="${i}"><div class="pf-l1">${r.site_id ? `<b class="grow pf-site">${esc(r.text)}</b>` : `<input class="grow" data-tx="${i}" value="${esc(r.text)}" placeholder="שם או כתובת" autocomplete="off" enterkeyhint="next" aria-label="נכס ${i + 1}: שם או כתובת"><input class="pf-city" data-ci="${i}" value="${esc(r.city)}" placeholder="עיר" autocomplete="off" aria-label="עיר">`}<button type="button" class="pf-x" data-x="${i}" aria-label="הסרת נכס ${i + 1}">${icon('M6 6l12 12M18 6L6 18', 16)}</button></div>
      <div class="pf-l2">${sv}${cl}</div>${r.client === '__new' ? `<input class="pf-new" data-nw="${i}" value="${esc(r.client_new || '')}" placeholder="שם החברה הבת" autocomplete="organization" aria-label="שם החברה הבת">` : ''}
      ${open === i ? `<div class="chips pf-chips">${S.map(x => `<button type="button" class="chip sm" data-sc="${i}" data-s="${esc(x)}" aria-pressed="${r.services.includes(x)}">${esc(x)}</button>`).join('')}</div>` : ''}</div>`; };
  sheet(`<h3>פירוק לנכסים</h3><div class="sx-subh">${esc(short(o.clients?.name || o.title))}${kids?.length ? ` · כבר ${kids.length} נכסים` : ''}</div><div id="pfx"></div>
    ${(ST || []).length ? `<div class="field">מאתרי הלקוח<div class="chips" id="pfst">${ST.map(x => `<button type="button" class="chip sm" data-st="${x.id}" aria-pressed="false"${used.has(x.id) ? ' disabled' : ''}>${esc(x.name)}</button>`).join('')}</div></div>` : ''}
    <div class="pf-rows" id="pfrows"></div>
    <div class="pf-add"><button type="button" class="addrow" id="pfadd">${icon('plus', 16)} נכס</button><button type="button" class="chip sm" id="pfpaste">הדבקת רשימה</button></div>
    <div class="field" id="pfpw" hidden>שורה לכל נכס<textarea id="pfpt" rows="5" placeholder="מגדל א, הברזל 3 תל אביב&#10;סניף חולון, הרצל 5"></textarea><button type="button" class="chip sm" id="pfpgo">הוספה לרשימה</button></div>
    <div class="row-btns"><button class="btn ghost" data-close>אחר כך</button><button class="btn primary" id="pfok">פתיחת נכסים</button></div>`, (sh, close) => {
    const R = $('#pfrows', sh);
    const sync = () => { $$('[data-tx]', sh).forEach(x => rows[+x.dataset.tx].text = x.value); $$('[data-ci]', sh).forEach(x => rows[+x.dataset.ci].city = x.value); $$('[data-nw]', sh).forEach(x => rows[+x.dataset.nw].client_new = x.value); };
    const okLbl = () => { const n = rows.filter(r => r.site_id || r.text.trim()).length; $('#pfok', sh).textContent = n > 1 ? `פתיחת ${n} נכסים` : 'פתיחת נכס'; };
    const draw = (focus = -1) => { R.innerHTML = rows.map(rowH).join(''); okLbl();
      $$('[data-tx]', R).forEach(x => x.oninput = () => { rows[+x.dataset.tx].text = x.value; okLbl(); });
      $$('[data-tx]', R).forEach(x => x.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); sync(); rows.push(blank()); draw(rows.length - 1); } });
      $$('[data-x]', R).forEach(b => b.onclick = () => { sync(); const r = rows.splice(+b.dataset.x, 1)[0]; if (r?.site_id) $(`#pfst [data-st="${r.site_id}"]`, sh)?.setAttribute('aria-pressed', 'false'); open = -1; draw(); });
      $$('[data-sv]', R).forEach(b => b.onclick = () => { sync(); open = open === +b.dataset.sv ? -1 : +b.dataset.sv; draw(); });
      $$('[data-sc]', R).forEach(b => b.onclick = () => { const r = rows[+b.dataset.sc], x = b.dataset.s; r.services = r.services.includes(x) ? r.services.filter(y => y !== x) : [...r.services, x]; sync(); draw(); });
      $$('[data-cl]', R).forEach(sel => sel.onchange = () => { sync(); rows[+sel.dataset.cl].client = sel.value; draw(); if (sel.value === '__new') $(`[data-nw="${sel.dataset.cl}"]`, R)?.focus(); });
      if (focus >= 0) $(`[data-tx="${focus}"]`, R)?.focus(); };
    rows = [blank()]; draw(0);
    $('#pfadd', sh).onclick = () => { sync(); rows = rows.filter(r => r.site_id || r.text.trim()); rows.push(blank()); draw(rows.length - 1); };
    $$('#pfst [data-st]', sh).forEach(b => b.onclick = () => { sync(); const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
      if (on) { const x = ST.find(y => y.id === b.dataset.st); rows = rows.filter(r => r.site_id || r.text.trim()); rows.push({ ...blank(), text: x.name, site_id: x.id, client: subs.some(c => c.id === x.client_id) ? x.client_id : '' }); }
      else rows = rows.filter(r => r.site_id !== b.dataset.st);
      if (!rows.length) rows = [blank()]; draw(); });
    $('#pfpaste', sh).onclick = () => { $('#pfpw', sh).hidden = false; $('#pfpt', sh).focus(); };
    $('#pfpgo', sh).onclick = () => { sync(); const L = $('#pfpt', sh).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 60);
      if (!L.length) return; rows = rows.filter(r => r.site_id || r.text.trim()); rows.push(...L.map(t => ({ ...blank(), text: t }))); $('#pfpt', sh).value = ''; $('#pfpw', sh).hidden = true; draw(); };
    $('#pfok', sh).onclick = async e => {
      sync(); const L = rows.filter(r => r.site_id || r.text.trim());
      if (!L.length) return toast('אין נכסים', 1800, 'error');
      if (L.some(r => r.client === '__new' && !String(r.client_new || '').trim())) return toast('חסר שם לחברה הבת', 2200, 'error');
      if (!navigator.onLine) return toast('פתיחה דורשת קליטה', 2400, 'error');
      // טקסט עם מספר (רחוב 5) = גם כתובת; השם תמיד נשמר (שם האתר באפיון)
      const items = L.map(r => ({ ...(r.site_id ? { site_id: r.site_id } : { name: r.text.trim(), ...(/\d/.test(r.text) ? { address: r.text.trim() } : {}), ...(r.city.trim() ? { city: r.city.trim() } : {}) }),
        services: r.services, ...(r.client && r.client !== '__new' ? { client_id: r.client } : {}), ...(r.client === '__new' ? { client_new: r.client_new.trim() } : {}) }));
      e.target.disabled = true;
      const { data, error } = await sb.rpc('opp_add_properties', { p_parent: o.id, p_items: items, p_ck: ck });
      if (error) { e.target.disabled = false; return errToast(error, 'לא נשמר'); }
      if (data?.ok === false) { e.target.disabled = false; $('#pfx', sh).innerHTML = (data.missing || []).map(m => `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(m.label || m.code)}</span></div>`).join(''); $('#pfx', sh).scrollIntoView({ block: 'center' }); return; }
      haptic('success'); close(); toast(data.created === 1 ? 'נפתח נכס' : `נפתחו ${data.created} נכסים`, 1800, 'success'); after(); };
  });
}
// עדכון לכל הנכסים: הערה, ואם רוצים גם צעד הבא — בכל נכס פתוח (opp_family_note → opp_act note, אותם שערים)
function famNoteSheet(o, kids, after) {
  const ck = globalThis.crypto?.randomUUID ? crypto.randomUUID() : uid(); let due = '';
  const D = [['', 'בלי'], [plus(1), 'מחר'], [plus(3), 'בעוד 3 ימים'], [plus(7), 'בעוד שבוע']];
  sheet(`<h3>עדכון לכל הנכסים</h3><div class="sx-subh">${esc(short(o.clients?.name || o.title))} · ${kids.filter(isOpen).length} נכסים פתוחים</div>
    <label class="field">הערה<textarea id="fnt" rows="3" placeholder="מה קרה / מה סוכם"></textarea></label>
    <label class="field">צעד הבא לכולם<input id="fna" autocomplete="off" placeholder="למשל: לתאם סיורים"></label>
    <div class="chips" id="fnd">${D.map(([d, l]) => `<button type="button" class="chip sm" data-d="${d}" aria-pressed="${d === due}">${l}</button>`).join('')}</div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="fnok">עדכון</button></div>`, (sh, close) => {
    setTimeout(() => $('#fnt', sh).focus(), 60);
    $$('#fnd [data-d]', sh).forEach(b => b.onclick = () => { due = b.dataset.d; $$('#fnd [data-d]', sh).forEach(x => x.setAttribute('aria-pressed', x === b)); });
    $('#fnok', sh).onclick = async e => {
      const note = $('#fnt', sh).value.trim(), act = $('#fna', sh).value.trim();
      if (!note) return toast('הערה ריקה', 1800, 'error');
      if (act && !due) return toast('לבחור מתי', 1800, 'error');
      e.target.disabled = true;
      const { data, error } = await sb.rpc('opp_family_note', { p_parent: o.id, p_note: note, p_next: act ? { action: act, due } : null, p_ck: ck });
      if (error || data?.ok === false) { e.target.disabled = false; return error ? errToast(error, 'לא נשמר') : toast((data.missing || []).map(m => m.label).join(' · '), 2400, 'error'); }
      close(); toast(`עודכנו ${data.n || 0} נכסים${data.skipped ? ` · ${data.skipped} לא אצלך` : ''}`, 2000, 'success'); after(); };
  });
}

// 432: להכניס לליד חברה. ליד שנפתח לבד (למשל אתר אחד של רשת) נכנס תחת ליד חברה פתוח, ושומר הכל (שלב, אפיון, שירותים, אחראי, יומן).
// הבחירה: לידי חברה פתוחים שעוד לא התקדמו בעצמם; קודם של אותו לקוח, אחר כך של אותה קבוצה. לקוח שונה: "להעביר גם את הלקוח" (עם האתר).
// דורש קליטה, כמו פירוק לנכסים. opp_attach_to_parent — שותפים, חוזר בלי נזק לפי ck
async function attachSheet(o, after) {
  const { data: P0, error } = await sb.from('opportunities').select('id,title,stage,client_id,clients!opportunities_client_id_fkey(name,parent_id)')
    .eq('type', 'lead').eq('is_parent', true).is('parent_opp_id', null).is('dup_of', null).is('project_id', null).in('stage', ['new', 'contact', 'hold']).neq('id', o.id).limit(1000);
  if (error) return errToast(error, 'לא נטען');
  const P = (P0 || []).filter(p => p.id !== o.parent_opp_id), ids = P.map(p => p.id);
  const { data: K } = ids.length ? await sb.from('opportunities').select('parent_opp_id').in('parent_opp_id', ids).is('dup_of', null) : { data: [] };
  const nk = new Map(); (K || []).forEach(k => nk.set(k.parent_opp_id, (nk.get(k.parent_opp_id) || 0) + 1));
  const mine = o.client_id, myGrp = o.clients?.parent_id;
  // 0 = אותו לקוח · 1 = אותה קבוצה (חברת אם / חברה בת) · 2 = אחר
  const rank = p => !p.client_id || !mine ? 2 : p.client_id === mine ? 0 : p.client_id === myGrp || p.clients?.parent_id === mine || (myGrp && p.clients?.parent_id === myGrp) ? 1 : 2;
  P.sort((a, b) => rank(a) - rank(b) || String(a.title || '').localeCompare(String(b.title || ''), 'he'));
  const ck = globalThis.crypto?.randomUUID ? crypto.randomUUID() : uid(); let pk = null;
  const ttl = o.parent_opp_id ? 'להעביר לליד חברה אחר' : 'להכניס לליד חברה';
  sheet(`<h3>${ttl}</h3><div class="sx-subh">${esc(short(o.title))}${o.clients?.name && short(o.clients.name) !== short(o.title) ? ' · ' + esc(o.clients.name) : ''}</div>
    <input type="search" class="search" id="atq" placeholder="חיפוש ליד חברה או לקוח" autocomplete="off" aria-label="חיפוש ליד חברה"><div class="list sx-dupl" id="atl"></div>
    <div id="atc"></div><div id="atx"></div>
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="atok" disabled>להכניס</button></div>`, (sh, close) => {
    const conf = () => { const ok = $('#atok', sh), diff = pk && pk.client_id && pk.client_id !== mine;
      ok.disabled = !pk; ok.textContent = pk ? `להכניס ל${short(pk.title)}` : 'להכניס';
      // לקוח אחר: ברירת מחדל להעביר, חוץ מחברה בת של אותה קבוצה (שם הלקוח הנפרד נכון)
      $('#atc', sh).innerHTML = diff ? `<label class="sx-toggle"><input type="checkbox" id="atmv"${rank(pk) === 1 ? '' : ' checked'}><span>להעביר גם את הלקוח ל${esc(pk.clients?.name || 'לקוח ליד החברה')}${o.site_id ? ', עם האתר' : ''}</span></label>` : ''; };
    const draw = () => { const qq = fold($('#atq', sh).value); const hits = P.filter(p => !qq || fold(`${p.title} ${p.clients?.name || ''}`).includes(qq)).slice(0, 40);
      $('#atl', sh).innerHTML = hits.map(p => { const on = pk?.id === p.id, n = nk.get(p.id) || 0;
        return `<button type="button" class="lrow${on ? ' sx-on' : ''}" data-p="${p.id}" aria-pressed="${on}"><span class="grow"><b>${esc(short(p.title))}</b><small>${esc([p.clients?.name && short(p.clients.name) !== short(p.title) ? p.clients.name : '', n ? `${n} נכסים` : 'עוד בלי נכסים', rank(p) === 0 ? 'אותו לקוח' : ''].filter(Boolean).join(' · '))}</small></span>${on ? icon('check', 18) : ''}</button>`; }).join('')
        || `<div class="empty-line">${P.length ? 'לא נמצא ליד חברה בשם הזה' : 'אין ליד חברה פתוח. פותחים ליד חדש ומסמנים "חברה / בעל נכסים"'}</div>`;
      $$('[data-p]', sh).forEach(b => b.onclick = () => { pk = P.find(p => p.id === b.dataset.p); $('#atx', sh).innerHTML = ''; draw(); conf(); }); };
    $('#atq', sh).oninput = draw; draw(); conf();
    $('#atok', sh).onclick = async e => {
      if (!pk) return;
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const mv = !!$('#atmv', sh)?.checked;
      e.target.disabled = true;
      const { data, error: er } = await sb.rpc('opp_attach_to_parent', { p_opp: o.id, p_parent: pk.id, p_move_client: mv, p_ck: ck });
      if (er) { e.target.disabled = false; return errToast(er, 'לא נשמר'); }
      if (data?.ok === false) { e.target.disabled = false; $('#atx', sh).innerHTML = (data.missing || []).map(m => `<div class="sx-un" role="alert">${icon('alert', 14)}<span>${esc(m.label || m.code)}</span></div>`).join(''); return; }
      haptic('success'); close(); toast(`נכנס ל${short(pk.title)}${data.client_moved ? ' · הלקוח עבר' : ''}`, 2000, 'success'); after(); };
  });
}

// ---------- שלח מצגת (decks.js: אותו נוסח, אותו גיליון שיתוף) ----------
// "לא ליצור קשר" חוסם כמו נוסח. אחרי יצירת הקישור: רישום ביומן הליד (opp_act note, עם ck; בלי קליטה — לתור)
async function deckSheet(c, h, pre = null) {
  if (c.dnc || c.row?.dnc) return toast('סומן "לא ליצור קשר" · אין שליחה');
  const f = pre || await ctxFull(c);
  const D = await import('./decks.js');
  D.sendDeck({ oppId: c.id, name: f.contact || '', org: f.client || c.client || '', phone: f.phone || '',
    onSent: async l => { const res = await sendAct(c.id, 'note', { note: (l.deck_title ? `נשלחה מצגת "${l.deck_title}" ל${l.recipient_name}` : `נשלחה מצגת ל${l.recipient_name}`) });
      if (res.queued) toast('נשמר · יירשם ביומן כשתחזור קליטה', 2400); else if (!res.ok) explain(res, c); h?.stage?.(); } });
}
// המצגות שנשלחו לליד: dg_deck_link_summary.opp_id (db/188). השרת מחזיר לאיש מכירות רק את הקישורים שלו
// 225 (ADR 0011): "קבצים" בכרטיס הליד — מה שעלה במאנדי (קובץ הצעה, טופס אפיון, קבצים מעדכונים) ובעתיד מהאפליקציה.
// RLS מחליט: שותף הכל, נציג רק בליד שלו ובלי קובץ הצעה, תפעול כלום. אין קבצים (או הטבלה עוד לא קיימת) = לא מוצג כלום
// rc174: קובץ ממאנדי = שותפים בלבד עד ששותף מאשר שאין בו מחיר (price_cleared_at, RLS). השותף מאשר כאן: "אין מחיר · לאשר לנציג"
const FKIND = { quote: 'הצעה', spec: 'אפיון', doc: '', image: '', other: '' };
async function oppFiles(box, id) {
  if (!box) return;
  const { data, error } = await sb.from('opp_files').select('id,kind,name,ext,storage_path,thumb_path,source,author_name,at,price_cleared_at').eq('opp_id', id).eq('hidden', false).order('at', { ascending: false }).limit(60);
  if (!box.isConnected || error || !data?.length) { box.remove(); return; }
  const imgs = data.filter(f => f.thumb_path), docs = data.filter(f => !f.thumb_path);
  const U = imgs.length ? await signedUrls('sales', imgs.map(f => f.thumb_path), 3600) : {};
  if (!box.isConnected) return;
  // שם בלי הסיומת (".pdf" בסוף שם עברי נשבר ב-RTL), והסיומת כתג קטן
  const base = f => String(f.name || '').replace(/\.[a-z0-9]{2,5}$/i, ''), ext = f => (f.ext || (String(f.name).match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '').toUpperCase();
  const meta = f => [ext(f), FKIND[f.kind], dm(String(f.at).slice(0, 10)), f.source === 'monday' ? 'ממאנדי' : ''].filter(Boolean).join(' · ');
  const held = f => isPartner() && f.source === 'monday' && f.kind !== 'quote' && !f.price_cleared_at;   // הצעה לא נחשפת לנציג בכל מקרה
  const CLR = 'אין מחיר · לאשר לנציג', imgHeld = imgs.filter(held);
  box.innerHTML = `<details class="fold sx-z sx-files"><summary><span class="sh">קבצים</span><span class="fmeta">${data.length}</span></summary>
    ${imgs.length ? `<div class="sx-fgrid">${imgs.map(f => `<button type="button" class="sx-ft" data-f="${f.id}" aria-label="${esc(f.name)}"><img loading="lazy" alt="" src="${esc(U[f.thumb_path] || '')}"></button>`).join('')}</div>` : ''}
    ${imgHeld.length ? `<div class="sx-fclr"><button type="button" class="chip sm" data-clr="${imgHeld.map(f => f.id).join(',')}">${CLR}</button></div>` : ''}
    ${docs.map(f => `<div class="sx-ln sx-fdr"><button type="button" class="sx-lnb sx-fd" data-f="${f.id}">${icon('file', 18)}<span class="grow"><b>${esc(base(f))}</b><small>${esc(meta(f))}</small></span></button>${held(f) ? `<button type="button" class="chip sm" data-clr="${f.id}">${CLR}</button>` : ''}</div>`).join('')}</details>`;
  box.addEventListener('click', async ev => {
    const c = ev.target.closest('[data-clr]');
    if (c) {
      const ids = c.dataset.clr.split(',');
      if (!navigator.onLine) return toast('אישור דורש קליטה', 2400, 'error');
      if (!await confirmBox(ids.length > 1 ? `אין מחיר ב-${ids.length} התמונות?` : 'אין מחיר בקובץ?', { body: 'אחרי האישור איש המכירות של הליד יראה אותו', ok: 'אין מחיר · לאשר' })) return;
      c.disabled = true;
      const { data: u, error: e } = await sb.from('opp_files').update({ price_cleared_at: new Date().toISOString() }).in('id', ids).is('price_cleared_at', null).select('id');
      if (e || !u?.length) { c.disabled = false; return toast(e ? errText(e) : 'לא נשמר', 2600, 'error'); }
      data.forEach(f => { if (ids.includes(f.id)) f.price_cleared_at = 'now'; }); c.remove(); haptic?.(); toast('אושר לנציג', 1800); return;
    }
    const b = ev.target.closest('[data-f]'); if (!b) return;
    const f = data.find(x => x.id === b.dataset.f); if (!f?.storage_path) return toast('הקובץ עוד לא עלה');
    const w = window.open('', '_blank');
    const u = (await signedUrls('sales', [f.storage_path], 300))[f.storage_path];
    if (u && w) w.location = u; else { w?.close(); toast('הקובץ לא נפתח'); }
  });
}
// 228: הצעה ממורנינג שמחכה לאישור עם הליד הזה (התאמה בינונית / נמוכה; ודאיות מקושרות לבד). שותפים בלבד (השרת אוכף).
// לחיצה אחת = morning_quote_link הקיים (ממלא הצעה קיימת או מוסיף הצעה ומקדם שלב מוקדם, דרך השער). "לא זה" = לתור בלוח הבריאות
async function oppMorning(box, id, re) {
  if (!box) return;
  const { data, error } = await sb.rpc('morning_quotes_for_opp', { p_opp: id });
  if (!box.isConnected || error || !data?.length) { box.remove(); return; }
  // 229: הצעות היסטוריות (לפני חלון 90 הימים) = לתצוגה בלבד, בלי כפתור ובלי מעקב
  const P = data.filter(m => m.v !== 'old'), H = data.filter(m => m.v === 'old');
  const ln = (m, btn) => `<div class="sx-ln" data-doc="${esc(m.doc)}"${m.quote ? ` data-q="${esc(m.quote)}"` : ''}>
    <span class="grow"><b>הצעה ${esc(m.no)} · ${nis(m.amt)}</b><small>${esc([dm(m.date), m.why, m.conf === 'low' ? 'לבדיקה' : ''].filter(Boolean).join(' · '))}</small></span>${btn}</div>`;
  box.innerHTML = `<div class="sx-blk sx-mq"><h5>${P.length ? 'ממורנינג · לאישור' : 'ממורנינג'}</h5>${P.map((m, i) => ln(m, `
    <button type="button" class="chip sm${i === 0 ? ' primary' : ''}" data-ok>לקשר לליד</button>`)).join('')}${H.map(m => ln(m, '')).join('')}
    ${P.length ? '<div class="sx-mqf"><a class="small muted" href="#/sales/health">לא זה? לתור ההצעות</a></div>' : ''}</div>`;
  box.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-ok]'); if (!b) return;
    if (!navigator.onLine) return toast('קישור דורש קליטה', 2400, 'error');
    const w = b.closest('[data-doc]'); b.disabled = true;
    if (!await (await import('../lib/quotefix.js')).placeOk(w.dataset.doc, id)) { b.disabled = false; return; }   // 474
    const { data: r, error: e } = await sb.rpc('morning_quote_link', { p_doc: w.dataset.doc, p_opp: id, ...(w.dataset.q ? { p_quote: w.dataset.q } : {}) });
    if (e || r?.ok === false) { b.disabled = false; return toast(e ? errText(e, 'לא קושר') : (r.missing || []).map(x => x.label || x.l || x).join(' · ') || 'לא קושר', 2600, 'error'); }
    haptic?.(); toast(r?.stage === 'quote_sent' ? 'קושר · הליד ב"הצעה נשלחה"' : r?.stage === 'blocked' ? 'קושר · השלב לא זז: חסר אפיון' : 'קושר', 2200);
    re();
  });
}
// 402 (בדק בית Y2): הצעה בליד בלי מסמך, ומורנינג לא הציע התאמה — בחירה ידנית מכל המסמכים שלא מקושרים לליד. אותו ח"פ / שם לקוח קודם.
// הקישור = morning_quote_link הקיים (ממלא הצעה קיימת באותו סכום, או מוסיף הצעה דרך השער)
function morningPick(id, re) {
  sheet(`<h3>קשר מסמך מורנינג</h3>
    <input type="search" class="search" id="mqq" placeholder="חיפוש לקוח, מספר מסמך או תיאור" autocomplete="off">
    <div class="list" id="mql"><div class="skel"></div></div>
    <div class="row-btns"><button class="btn ghost" type="button" data-close>סגירה</button></div>`, (sh, close) => {
    const L = $('#mql', sh); let tm = 0, seq = 0;
    const load = async () => { const my = ++seq;
      const { data, error } = await sb.rpc('morning_quotes_pick', { p_opp: id, p_q: $('#mqq', sh).value.trim() || null });
      if (my !== seq || !L.isConnected) return;
      if (error) { L.innerHTML = `<div class="empty-line">${esc(errText(error, 'הרשימה לא נטענה'))}</div>`; return; }
      L.innerHTML = (data || []).map(m => `<button type="button" class="lrow sx-lnb" data-doc="${esc(m.doc)}"><span class="grow"><b>${esc(m.client || 'בלי שם לקוח')}</b>
        <small>${esc(['הצעה ' + (m.no || ''), m.date ? dm(m.date) : '', m.desc || ''].filter(Boolean).join(' · '))}</small></span><span class="sx-dv">${m.amt != null ? nis(m.amt) : ''}</span>${m.rank >= 2 ? '<span class="pill ok">מתאים</span>' : ''}</button>`).join('')
        || '<div class="empty-line">אין מסמכים פנויים במורנינג</div>'; };
    $('#mqq', sh).oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); };
    L.addEventListener('click', async ev => { const b = ev.target.closest('[data-doc]'); if (!b || b.disabled) return;
      if (!navigator.onLine) return toast('קישור דורש קליטה', 2400, 'error');
      b.disabled = true;
      if (!await (await import('../lib/quotefix.js')).placeOk(b.dataset.doc, id)) return;   // 474: החלון הוחלף בשאלה
      const { data: r, error: e } = await sb.rpc('morning_quote_link', { p_doc: b.dataset.doc, p_opp: id });
      b.disabled = false;
      if (e || r?.ok === false) return toast(e ? errText(e, 'לא קושר') : (r.missing || []).map(x => x.label || x.l || x).join(' · ') || 'לא קושר', 2600, 'error');
      close(); haptic?.(); toast(r?.stage === 'quote_sent' ? 'קושר · הליד ב"הצעה נשלחה"' : r?.stage === 'blocked' ? 'קושר · השלב לא זז: חסר אפיון' : 'קושר', 2200); re(); });
    load();
  });
}
async function oppDecks(box, id) {
  if (!box) return;
  const { data: S, error } = await sb.from('dg_deck_link_summary').select('id,deck_title,recipient_name,recipient_org,created_at,last_open_at,sessions,revoked_at').eq('opp_id', id).order('created_at', { ascending: false }).limit(50);
  if (error || !S?.length || !box.isConnected) return;
  const D = await import('./decks.js');
  box.innerHTML = `<div class="sx-blk"><h5>מצגות שנשלחו</h5>${S.map(l => `<a class="sx-ln" href="#/decks/${esc(l.id)}"><span class="grow"><b>${esc(l.recipient_name || '')}</b><small>${esc([l.deck_title, l.last_open_at ? 'נפתח לאחרונה ' + timeAgo(l.last_open_at) : 'נשלח ' + dm(day10(l.created_at))].filter(Boolean).join(' · '))}</small></span>${D.deckStatus(l)}</a>`).join('')}</div>`;
}

// ---------- שיחה פנימית בכרטיס הליד (db/195) ----------
// גישה מהשרת: opp_chat_access → 'rw' (כתיבה) | 'r' (קריאה בלבד: ליד שרק הקרדיט שלי) | null (לא מוצג).
// בלי realtime: נטען בפתיחת הכרטיס ואחרי שליחה. אופליין: הודעה נכנסת לתור (הוספה ישירה ל-messages עם id מהטלפון = אידמפוטנטי, policy msg_opp_ins),
// ומוצגת "ממתין" עד שהשרת מאשר. מטמון לכל ליד, כדי שהשיחה תוצג גם בלי קליטה
const CHAT_ALL = new Set();   // לידים שבהם נלחץ "הצג הכל" (עד רענון)
const hm = t => { try { return new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jerusalem' }); } catch { return ''; } };
const dIL = t => { try { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); } catch { return day10(t); } };
async function chatLoad(id) {
  const key = 'oppchat:' + id;
  if (!navigator.onLine) return (await cache.get(key)) || null;
  const a = await sb.rpc('opp_chat_access', { p_opp: id });
  if (a.error) return NOFN(a.error) ? null : (await cache.get(key)) || null;
  const acc = a.data || null;
  if (!acc) { cache.set(key, { acc: null }); return { acc: null }; }
  const [m, p] = await Promise.all([sb.rpc('opp_chat', { p_opp: id }), acc === 'rw' ? sb.rpc('opp_chat_people', { p_opp: id }) : { data: [] }]);
  if (m.error) return (await cache.get(key)) || null;
  const v = { acc, msgs: m.data || [], people: (p.data || []).filter(x => x.user_id && x.full_name) };
  cache.set(key, v); return v;
}
// גוף ההודעה: טקסט נקי, תיוגים מודגשים. dir=auto לכל הודעה (עברית / אנגלית / מספרים)
const chatBody = (body, names) => {
  let h = esc(body || '');
  for (const n of [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length)) h = h.split('@' + esc(n)).join(`<b class="sx-at">@${esc(n)}</b>`);
  return h;
};
async function oppChat(box, id) {
  if (!box) return;
  const v = await chatLoad(id);
  if (!box.isConnected) return;
  if (!v?.acc) { box.innerHTML = ''; return; }
  const mine = state.user?.id, myName = state.profile?.full_name || '';
  const pend = (await pendingItems(x => x.kind === 'insert' && x.table === 'messages' && x.row?.opp_id === id))
    .filter(x => !(v.msgs || []).some(m => m.id === x.row.id))
    .map(x => ({ ...x.row, author_name: myName, created_at: new Date(x.at).toISOString(), _pend: true }));
  const L = [...(v.msgs || []), ...pend], P = v.people || [];
  const names = [...P.map(p => p.full_name), myName, ...L.map(m => m.author_name)];
  const all = CHAT_ALL.has(id), show = all ? L : L.slice(-3);
  const row = m => `<div class="sx-ev sx-cm${m._pend ? ' pend' : ''}${(m.mentions || []).includes(mine) ? ' tagged' : ''}"><span class="sx-d">${num(dm(dIL(m.created_at)))}<br>${num(hm(m.created_at))}</span>
    <span class="grow small"><b>${esc(m.author_id === mine ? 'אני' : first(m.author_name) || 'משתמש')}</b>${m._pend ? ` <span class="sx-tag warn">ממתין לשליחה</span>` : ''}<span class="sx-cmb pre" dir="auto">${chatBody(m.body, names)}</span></span>${av(m.author_name || 'משתמש')}</div>`;
  box.innerHTML = `<section class="sx-blk sx-chat"><h5 class="sx-h5r"><span class="grow">שיחה פנימית</span></h5>
    ${L.length ? `${!all && L.length > 3 ? `<button type="button" class="sx-more" id="occall">הצג הכל (${num(L.length)})</button>` : ''}<div class="sx-tl">${show.map(row).join('')}</div>` : v.acc === 'rw' ? '' : '<div class="sx-ln muted small">אין הודעות</div>'}
    ${v.acc === 'rw' ? `<div class="sx-chc"><div class="mpop" id="ocpop" hidden></div><textarea id="occ" class="sx-ta" rows="1" dir="auto" maxlength="4000" placeholder="הודעה לצוות · @ לתיוג" aria-label="הודעה לצוות"></textarea>
      <button type="button" class="sx-ib sx-send" id="ocs" aria-label="שליחה">${icon('send', 18)}</button></div>`
      : `<small class="sx-why2 sx-ro2">${icon('alert', 13)}<span>לקריאה בלבד</span></small>`}</section>`;
  $('#occall', box) && ($('#occall', box).onclick = () => { CHAT_ALL.add(id); oppChat(box, id); });
  if (v.acc !== 'rw') return;
  const ta = $('#occ', box), pop = $('#ocpop', box), btn = $('#ocs', box);
  // תיוג: @ פותח רשימה מתוך opp_chat_people (רק מי שיש לו גישה לשיחה)
  const atQ = () => { const s = ta.value.slice(0, ta.selectionStart), m = /(^|\s)@([^\s@]{0,20}(?: [^\s@]{0,20})?)$/.exec(s); return m ? { q: m[2], at: s.length - m[2].length - 1 } : null; };
  const showPop = () => { const a = atQ(); if (!a || !P.length) { pop.hidden = true; return; }
    const q = a.q.trim(), list = P.filter(p => !q || p.full_name.startsWith(q) || p.full_name.split(' ').some(w => w.startsWith(q))).slice(0, 6);
    if (!list.length) { pop.hidden = true; return; }
    pop.innerHTML = list.map(p => `<button type="button" data-tag="${esc(p.user_id)}"><span class="sx-av">${esc(letter(p.full_name))}</span>${esc(p.full_name)}${p.access === 'r' ? ' <small class="muted">· קריאה</small>' : ''}</button>`).join('');
    pop.hidden = false;
    $$('[data-tag]', pop).forEach(b => b.onmousedown = b.ontouchstart = e => { e.preventDefault();
      const a2 = atQ(); if (!a2) return; const n = P.find(p => p.user_id === b.dataset.tag)?.full_name || '', c = ta.selectionStart;
      ta.value = ta.value.slice(0, a2.at) + '@' + n + ' ' + ta.value.slice(c); const pos = a2.at + n.length + 2;
      ta.setSelectionRange(pos, pos); ta.focus(); pop.hidden = true; grow(); }); };
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight + 2) + 'px'; };
  ta.oninput = () => { grow(); showPop(); };
  ta.onblur = () => setTimeout(() => { pop.hidden = true; }, 150);
  btn.onclick = async () => {
    const body = ta.value.trim(); if (!body || btn.disabled) return ta.focus();
    const mentions = P.filter(p => body.includes('@' + p.full_name)).map(p => p.user_id);
    btn.disabled = true;
    const queue = async () => { await enqueue({ kind: 'insert', table: 'messages', row: { id: uid(), opp_id: id, author_id: mine, body, source: 'app', important: false, mentions: mentions.length ? mentions : null } });
      toast('נשמר · יישלח כשתחזור קליטה', 2400); };
    try {
      if (!navigator.onLine) await queue();
      else {
        const { data, error } = await sb.rpc('opp_chat_post', { p_opp: id, p_body: body, p_mentions: mentions.length ? mentions : null });
        if (error && !NOFN(error) && /fetch|network|load failed|timeout/i.test(String(error.message || ''))) await queue();
        else if (error) { btn.disabled = false; return toast(errText(error, 'לא נשלח'), 3000, 'error'); }
        else if (data?.ok === false) { const m = data.missing || [];
          btn.disabled = false;
          if (m.some(x => x.code === 'read_only')) { toast('השיחה לקריאה בלבד', 2400, 'error'); return oppChat(box, id); }
          return toast(m.map(x => x.label || x.code).join(' · ') || 'לא נשלח', 2600, 'error'); }
        else if (data?.dropped) toast(`נשלח · ${data.dropped === 1 ? 'תיוג אחד לא נשלח' : data.dropped + ' תיוגים לא נשלחו'} (אין גישה לשיחה)`, 2800);
      }
    } catch (e) { btn.disabled = false; return toast(errText(e, 'לא נשלח'), 3000, 'error'); }
    haptic('success'); ta.value = '';
    oppChat(box, id);
  };
}

// ---------- כרטיס ליד ----------
const SRC_LBL = { threshold_requirements: 'תנאי סף', missing: 'חסר לבדוק', funding: 'מימון', eligibility_fit: 'התאמה לתנאים', proposal_idea: 'רעיון להגשה',
  partner_needed: 'שותף נדרש', asset: 'הנכס', location: 'מיקום', relevant_date: 'תאריך רלוונטי', scope: 'היקף', published_at: 'פורסם', domain: 'תחום', existing_account: 'חשבון קיים' };
const F_HE = { url: 'קישור', evidence: 'ראיה', deadline: 'מועד הגשה', deadline_text: 'מועד', questions_deadline: 'מועד שאלות', why_us: 'למה מתאים', disqualifiers: 'מה עלול לפסול', src: 'פרטי המקור' };
const sval = v => Array.isArray(v) ? v.join(' · ') : typeof v === 'object' && v ? Object.values(v).filter(Boolean).join(' · ') : String(v ?? '');
// 203: יש תאריך לצעד הבא ואין טקסט → טקסט לפי השלב
const NEXT_BY = { new: 'פנייה ראשונית', contact: 'לחזור ללקוח', survey_wait: 'ממתין לסיור', spec_done: 'להכין הצעה', sub_quote: 'הצעת קבלן משנה', pilot_wait: 'החלטה על פיילוט',
  pilot_ok: 'לבצע פיילוט', pilot_done: 'להכין הצעה', quote_sent: 'מעקב הצעה', discuss: 'מעקב הצעה', hold: 'לחזור ללקוח', lost: 'לחזור ללקוח' };
// כשאין שורה מהתור: הצעד הבא נגזר מהשלב
const stageKind = o => { const s = norm(o);
  if (o.intake_status === 'unverified' || (o.intake_status == null && o.source === 'scan' && !o.seen_at && isOpen(o))) return 'intake_unverified';
  if (o.type === 'tender') return s === 'new' ? 'tender_new_unverified' : s === 'verified' ? 'tender_decision_needed' : s === 'submitted' ? 'tender_result_pending' : s === 'go' && !o.questions_sent_at ? 'tender_questions_due' : 'tender_submit_due';
  if (o.type === 'grant') return s === 'submitted' ? 'grant_result_pending' : s === 'new' ? 'grant_deadline' : (o.docs_missing || []).length ? 'grant_docs_missing' : 'grant_deadline_prep';
  if (isOpen(o) && (!o.owner_id || !o.next_action || !o.next_action_at)) return o.owner_id || o.type === 'lead' ? 'no_next' : 'assign';   // 440: ליד תמיד עם אחראי
  return { new: 'new_untouched', spec_done: 'spec_await_quote', sub_quote: 'spec_await_quote', pilot_done: 'spec_await_quote', pilot_wait: 'pilot_await', quote_sent: 'quote_followup', discuss: 'quote_followup', hold: 'hold_due', lost: 'revival' }[s] || 'overdue'; };

export async function renderOpp(el, id, { sec = '' } = {}) {
  if (!isAdmin()) return deny(el);
  return oppCard(el, id, { sec });
}
async function oppCard(el, id, { embedded = false, row: R = null, onDone = null, sec = '' } = {}) {
  let back = '#/sales';
  el.innerHTML = `${embedded ? '' : `<header class="phead">${backBtn(back)}<h1>הזדמנות</h1></header>`}<div class="skel tall"></div><div class="skel"></div>`;
  // 22/12: מה שתלוי רק במזהה הליד יוצא יחד עם הליד, לא אחריו (היו 11 סבבים בזה אחר זה). אותן שאילתות, אותה RLS
  const none = () => ({ data: null }), pQS = sb.from('opp_quote_states').select('id,qstate,is_live').eq('opp_id', id).then(r => r, e => ({ error: e })),
    pKids = sb.from('opportunities').select('id,type,title,stage,hold_from,next_action,next_action_at,owner_id,service,services,site_id,project_id,dup_of').eq('parent_opp_id', id).order('created_at').then(r => r, none),
    pPayer = sb.rpc('opp_payer', { p_opp: id }).then(r => r, none),
    pInv = isPartner() ? sb.from('invoice_marks').select('id,sent,sent_on,paid_on').eq('opp_id', id).maybeSingle().then(r => (r.error ? null : { m: r.data }), () => null) : null;
  const [{ data: o, error }, { data: ev }, { data: qs }, A] = await Promise.all([
    (async () => { const q = c => sb.from('opportunities').select(c + ',clients!opportunities_client_id_fkey(id,name,parent_id),contact:contact_id(id,name,role,layer,phone,email,note,active,client_id,site_id,do_not_contact),owner:owner_id(full_name),sites(id,slug,name,visit_date),projects!opportunities_project_id_fkey(id,name,status_label,closed_summary,work_days(day,status))').eq('id', id).maybeSingle();
      const r = await q(OPP_COLS + SEL406); return r.error ? q(OPP_COLS) : r; })(),   // 406: שרת בלי העמודות החדשות = הכרטיס כמו קודם
    oppEvents({ opp: id, limit: 200 }),
    sb.from('opp_quotes').select('*').eq('opp_id', id).order('created_at', { ascending: false }),
    admins()]);
  if (!el.isConnected) return;
  const pMoney = o ? oppMoney(o) : null, pSites = o?.site_id ? sb.from('sites').select('id,slug,name,visit_date,address,end_client_id,buildings(id,code,name,sort,specs(id,status))').in('id', [o.site_id]).then(r => r, none) : null,
    pQB = qs?.length && o?.site_id ? sb.from('quote_buildings').select('quote_id,building_id').in('quote_id', qs.map(x => x.id)).is('removed_at', null).then(r => r, () => ({ data: [] })) : null,
    pUp = o?.parent_opp_id ? sb.from('opportunities').select('id,title').eq('id', o.parent_opp_id).maybeSingle().then(r => r, none) : null;
  // צדדים ואתרים: עמודות/טבלאות של 184. נטענות רק אם קיימות
  const pSides = o ? Promise.all([
    o.orderer_client_id ? sb.from('clients').select('id,name').eq('id', o.orderer_client_id).maybeSingle().then(r => r.data) : null,
    o.site_contact_id ? sb.from('contacts').select('id,name,role,layer,phone,email,note,active,client_id,site_id,do_not_contact').eq('id', o.site_contact_id).maybeSingle().then(r => r.data) : null,
    o.clients?.parent_id ? sb.from('clients').select('id,name').eq('id', o.clients.parent_id).maybeSingle().then(r => r.data) : null,   // 202: חברת האם (נציג לא רואה — ריק)
    import('../lib/contacts.js')]) : null;
  pSides?.catch(() => {}); pMoney?.catch?.(() => {});
  // 202b: "כספים / חשבוניות" — שנבחר בליד, אחרת ברירת מחדל (opp_payer: שכבת כספים אצל המזמין ← בקבוצה)
  const pFin = o ? (async () => { let fid = o.finance_contact_id, def = '';
      if (!fid) { const { data } = await pPayer; const p = data?.[0]; if (p?.contact_id) { fid = p.contact_id; def = p.source; } }
      if (!fid) return null;
      const { data: k } = await sb.from('contacts').select('id,name,role,layer,phone,email,note,active,client_id,site_id').eq('id', fid).maybeSingle(); return k ? { ...k, def } : null; })().catch(() => null) : null;
  if (o) await pMoney;   // 393: הסכום לא מהטבלה
  // rc188 (db/321): מצב מחושב לכל הצעה (RLS זהה ל-opp_quotes). שרת בלי 321 = נשאר המצב המוקלד
  if (qs?.length) { const { data: QS, error: qe } = await pQS;
    if (!qe) for (const x of qs) { const y = (QS || []).find(z => z.id === x.id); if (y) Object.assign(x, y); }
    if (!el.isConnected) return; }
  if (o) back = AREAS[areaOf(o.type)].base;
  if (error || !o) { el.innerHTML = `${embedded ? '' : `<header class="phead">${backBtn(back)}<h1>הזדמנות</h1></header>`}<div class="empty-line">${error ? esc(errText(error, 'לא נטען')) : 'לא נמצא'}</div>`; return; }
  // seen_at = שדה רגיל (RLS מתיר, לא שלב). קליטה שלא אומתה מסומנת רק ב-intake_verify
  if (!o.seen_at && o.source !== 'scan' && o.intake_status !== 'unverified') sb.from('opportunities').update({ seen_at: new Date().toISOString() }).eq('id', id).then(() => {}, () => {});
  const [orderer, siteMgr, parentOrg, CT] = await pSides;
  // 406: אב → הנכסים שלו (RLS: מה שהקורא רואה). נכס → האב
  const KIDS = o.is_parent ? (await pKids).data : [], UP = pUp ? (await pUp).data : null;
  const kids = (KIDS || []).filter(k => !k.dup_of), boxOpp = !!o.is_parent && kids.length > 0;
  const { data: S } = pSites ? await pSites : { data: [] };
  // 435: "בוצע, לא אושר ע״י הסוקר" — אפיון שזוהה כבוצע והסוקר עוד לא סימן "הושלם". בלי הטבלה (לפני 435) = בלי דגל
  const spIds = (S || []).flatMap(x => (x.buildings || []).flatMap(b => [].concat(b.specs || []).filter(Boolean).map(z => z.id))).filter(Boolean);
  const endIds = [...new Set((S || []).map(x => x.end_client_id).filter(Boolean))], ready = new Map();
  const [AU, { data: ENDS }] = await Promise.all([spIds.length ? sb.from('spec_survey_auto').select('spec_id').in('spec_id', spIds).then(r => r, () => ({ data: [] })) : { data: [] },
    endIds.length ? sb.from('clients').select('id,name').in('id', endIds) : { data: [] },
    ...(navigator.onLine ? (S || []).map(s => sb.rpc('spec_ready', { site: s.id }).then(r => { if (!r.error) ready.set(s.id, r.data); }, () => {})) : [])]);
  const AUTO = new Set((AU.data || []).map(x => x.spec_id));
  // 439: אילו מבנים כל הצעה מכסה (רבים-לרבים). שרת בלי 439 = בלי מבנים
  const QB = new Map(), BLD = new Map((S || []).flatMap(st => (st.buildings || []).map(b => [b.id, { ...b, site: st }])));
  if ((qs || []).length && BLD.size) { const { data: QBr } = await (pQB || { data: [] });
    for (const x of QBr || []) { if (!QB.has(x.quote_id)) QB.set(x.quote_id, []); QB.get(x.quote_id).push(x.building_id); } }
  // 438: חשבונית נשלחה ללקוח — שותפים, ליד שאושר / שהפרויקט שלו הסתיים. שרת בלי 438 (שגיאה) = בלי הבלוק
  const workDone = o.type === 'lead' && (['won', 'handed'].includes(o.stage) || !!o.projects?.closed_summary?.closed_at || /^(הסתיים|שולם)/.test(o.projects?.status_label || ''));
  const INV = isPartner() && workDone ? await pInv : null;
  const bName = b => b.name || b.code || 'מבנה', bSort = (a, b) => (a.sort ?? 99) - (b.sort ?? 99) || String(a.code || '').localeCompare(String(b.code || ''), 'he', { numeric: true });
  const qBTxt = x => (QB.get(x.id) || []).map(i => BLD.get(i)).filter(Boolean).sort(bSort).map(bName).join(', ');
  const bDocs = new Map(); for (const x of qs || []) for (const bi of QB.get(x.id) || []) { if (!bDocs.has(bi)) bDocs.set(bi, []); bDocs.get(bi).push(x.doc_no || 'בלי מספר'); }
  // לקוח → אתר → מבנים: שורת מבנים מתחת לאתר, וליד כל מבנה מספרי ההצעות שמכסות אותו (לא לנציג: הוא לא רואה הצעות בכרטיס)
  const bLine = st => { const B = (st.buildings || []).slice().sort(bSort); if (!B.length) return '';
    return `<span class="sx-bl">${B.map(b => { const d = isRep() ? [] : bDocs.get(b.id) || []; return `<span class="sx-b${d.length ? ' q' : ''}">${esc(bName(b))}${d.length ? ` · הצעה <bdi dir="ltr">${esc(d.join(', '))}</bdi>` : ''}</span>`; }).join('')}</span>`; };
  const finC = await pFin;   // 202b: מקבל השירות באתר (ENDS) וכספים
  const endOf = st => (ENDS || []).find(x => x.id === st.end_client_id);
  if (!el.isConnected) return;

  const r0 = R || (TODAY || []).find(x => x.opp_id === id) || null, r = r0 && (!r0.stage || r0.stage === o.stage) ? r0 : null;   // שורת תור ישנה (השלב זז מאז): לפי הרשומה
  const dnc = !!(r?.dnc || o.do_not_contact || o.contact?.do_not_contact || siteMgr?.do_not_contact);
  const c = { ...ctxOf(o), contact: o.contact?.name || '', est_value: o.est_value, dnc, box406: boxOpp };
  const lead = o.type === 'lead', s = norm(o);
  const kind = r ? kindOf(r) : stageKind(o);
  const shut = !r && (['won', 'handed', 'no_go'].includes(s) || (s === 'lost' && !lead));   // סגור בלי צעד הבא
  // db/193: איש מכירות רואה ליד שהוא האחראי עליו (כתיבה) או שהקרדיט שלו (קריאה בלבד). ליד שלא אצלו = בלי פעולות בכלל
  const ro = isRep() && lead && o.owner_id !== me();
  const holder = ro && o.owner_id ? first(o.owner?.full_name) || nmA(A, o.owner_id) || 'אחר' : '';
  const roLine = !ro ? '' : holder ? `הליד אצל ${holder}${o.credit_to === me() ? ' · הקרדיט שלך' : ''}` : `ממתין להקצאה${o.credit_to === me() ? ' · הקרדיט שלך' : ''}`;
  // db/190: בהכנת ההצעה הפעולה הבאה של מוציא ההצעות (next_action_owner). איש מכירות: בלי פעולות על המשימה — רק "התקשרתי"
  const issuer = lead && (s === 'spec_done' || isRep()) && o.next_action_owner && o.next_action_owner !== me() ? first(A.find(a => a.id === o.next_action_owner)?.full_name) || 'מוציא ההצעות' : '';   // db/188: ליד שעוד לא הוקצה — לאיש מכירות לקריאה ולהערה בלבד
  const O = ro || (issuer && isRep()) ? [] : asgCut(repCut(noTpl(stateCut(r ? optsOf(r) : shut ? [] : relabel(survNorm(kindOpts(kind), o.owner_id), o.type), o), dnc)), o.owner_id, lead);
  const whyTxt = ro ? (holder ? o.next_action || 'אין צעד הבא' : 'ממתין להקצאה') : issuer ? `ההצעה אצל ${issuer}` : (r && whyOf(r)) || (shut ? (s === 'won' && lead && !o.project_id && !isRep() ? 'אושר · לפתוח פרויקט בתפעול' : stName(o) + (o.winner_name ? ' · זוכה: ' + o.winner_name : o.decision_reason ? ' · ' + o.decision_reason : '')) : kind === 'assign' ? 'חסרים אחראי, פעולה או תאריך' : kind === 'no_next' ? 'אין צעד הבא' : o.next_action || 'לא נקבעה פעולה הבאה');
  const dueAt = shut ? null : r?.due_at || o.next_action_at;
  const live = p => p && p.active !== false ? p : null;   // declutter: לא פעיל = לא מוצג בתפקיד בליד (נשאר בתיק הלקוח, בקיפול "לא פעילים")
  // ui172 (212): משבצת שאיש הקשר בה מוסתר מהקורא (נציג: כספים / שכבת כספים) — השרת מחזיר ריק. מזהה בלי אובייקט = מוסתר, לא "אין"
  const hidC = { main: !!o.contact_id && !o.contact, site: !!o.site_contact_id && !siteMgr, finance: !!o.finance_contact_id && !finC };
  if (o.contact && !live(o.contact)) o.contact = null;
  const ct = o.contact || (!o.contact_id && o.src?.contact && (o.src.contact.phone || o.src.contact.email || o.src.contact.name) ? { ...o.src.contact, fromSrc: true } : null);
  const pend = typeof o.src?.client_pending === 'string' ? o.src.client_pending : '';   // db/188: לקוח שאיש מכירות כתב ושותף עוד לא קישר
  const SRC = o.src || {}, srcRows = Object.entries(SRC_LBL).filter(([k]) => SRC[k] != null && sval(SRC[k]).trim());
  // מסלול השלבים (לקריאה). פיילוט/קבלן משנה = על "אפיון" עם תגית; בהמתנה/נסגר = תגית
  const s0 = s === 'hold' ? norm({ type: o.type, stage: o.hold_from || 'new' }) : s, at = TRACK_AT[s0] || s0;
  const TR = (TRACK[o.type] || TRACK.lead).filter(t => !(lead && STATE[t[0]] === 'trial' && stOf(o, s0) !== 'trial')), idx = TR.findIndex(t => t[0] === at);   // rc188: ניסיון רק כשיש
  // 406: אב עם נכסים — במקום מסלול השלבים, סיכום שלבי הנכסים. לחיצה = סינון רשימת הנכסים
  const KS = boxOpp ? [...kids.reduce((m, k) => m.set(norm(k), [stName(k), (m.get(norm(k))?.[1] || 0) + 1]), new Map())] : [];
  const track = boxOpp ? `<div class="chips sx-ksum" id="oksum" role="group" aria-label="שלבי הנכסים">${KS.map(([k, [l, n]]) => `<button type="button" class="chip sm" data-ks="${esc(k)}" aria-pressed="false">${n} ${esc(l)}</button>`).join('')}</div>` : `<div class="sx-steps">${TR.map(([k, l], i) => `<span class="sx-st ${s === 'lost' ? '' : i < idx ? 'done' : i === idx ? 'cur' : ''}"><i></i>${l}</span>`).join('')}</div>`;
  // סכומים (שותפים בלבד, מהשרת): פוטנציאל · הצעה · מאושר. במענק לא מוצג
  const QL = [...(qs || [])].sort((a, b) => (b.is_live ? 1 : 0) - (a.is_live ? 1 : 0));   // rc188 (321): הגרסה החיה קודם = סכום אחד לעסקה
  const sent = QL.find(x => ['sent', 'waiting', 'approved'].includes(x.status)), appr = QL.find(x => x.status === 'approved');
  c.q_sent = (qs || []).find(x => ['sent', 'waiting'].includes(x.status))?.sent_at || r?.q?.sent_at || null;   // rc182: נקודת המעקב הבאה ב"מה הלאה?"
  const apprAmt = appr ? (appr.amount_approved ?? appr.amount_net) : null;
  // מכרז: בלי הצעות מחיר; רק סכום / פוטנציאל אם קיים. מענק: לא מוצג
  const money = o.type === 'grant' ? '' : o.type === 'tender' ? (o.est_value != null ? `<div class="sx-blk"><h5 class="sx-h5r"><span class="grow">סכום · שותפים בלבד</span><button class="chip sm" id="oest">עריכה</button></h5><div class="sx-ln"><span class="grow">פוטנציאל</span><b>${amt(o.est_value)}</b></div></div>` : '') : `<div class="sx-blk"><h5>${isRep() ? 'סכומים' : 'סכומים · שותפים בלבד'}</h5><div class="sx-money">
      <div${o.est_value == null ? ' class="nil"' : ''}><small>פוטנציאל</small><b>${o.est_value != null ? amt(o.est_value) : 'טרם'}</b></div>
      <div${sent?.amount_net == null ? ' class="nil"' : ''}><small>הצעה${sent?.sent_at ? ' ' + dm(day10(sent.sent_at)) : ''}</small><b>${sent?.amount_net != null ? amt(sent.amount_net) : 'טרם'}</b></div>
      <div${apprAmt == null ? ' class="nil"' : ''}><small>מאושר</small><b>${apprAmt != null ? amt(apprAmt) : 'טרם'}</b></div></div></div>`;
  const vis = (S || []).find(x => x.visit_date)?.visit_date;
  const dates = [['פעולה הבאה מול הלקוח', o.next_action_at && `${dmn(o.next_action_at)} · ${esc(rel(o.next_action_at))}`], ['ביקור מתואם', vis && dmn(vis)],
    ['יעד פנימי', o.internal_target && `${dmn(o.internal_target)} · ${esc(rel(o.internal_target))}`], ['סיור קבלנים', o.site_visit_at && dmn(o.site_visit_at)], ['שאלות נשלחו', o.questions_sent_at && dmn(o.questions_sent_at)], ['הוגש', o.submitted_at && dmn(o.submitted_at)], ['מועד הגשה רשמי', o.deadline && `${dmn(o.deadline)} · ${esc(rel(o.deadline))}`], ['מועד שאלות', o.questions_deadline && dmn(o.questions_deadline)],
    ['ביצוע מבוקש', o.wanted_at && dmn(o.wanted_at)], ['מועד חזרה', o.recontact_at && dmn(o.recontact_at)]].filter(x => x[1]);
  const party = (p, label, extra = '') => p ? `<div class="sx-ln">${av(p.name)}<span class="grow"><b>${esc(p.name || p.role || '')}</b><small>${esc(label)}</small></span>${extra}</div>` : '';
  const OUTA = ro || !lead ? '' : ` data-oid="${id}"`;   // יציאה לחיוג / וואטסאפ → גיליון תוצאה בחזרה (לא בליד לקריאה בלבד)
  OUTCTX.set(id, { id, title: c.title, client: o.clients?.name || '', type: o.type, stage: o.stage, owner_id: o.owner_id, hold_from: o.hold_from, next_action: o.next_action, contact: o.contact?.name || '', tpl: null,
    client_id: o.client_id, site_id: o.site_id, contact_id: o.contact_id, issuer: !!(issuer && isRep()), q_due: QSTG.has(o.stage) ? qCad(c.q_sent) || '' : '' });
  const callBtns = p => p?.phone ? `<a class="sx-ib" href="tel:${local(p.phone)}"${OUTA && OUTA + ' data-out="tel"'} aria-label="חיוג">${icon('M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', 17)}</a><a class="sx-ib" href="https://wa.me/${intl(p.phone)}" target="_blank" rel="noopener"${OUTA && OUTA + ' data-out="wa"'} aria-label="וואטסאפ">${icon('chat', 17)}</a>` : p?.email ? `<a class="sx-ib" href="mailto:${esc(p.email)}" aria-label="מייל">${icon('send', 17)}</a>` : '';
  const specSt = st => { const B = st.buildings || [], n = B.length, sp = b => [].concat(b.specs || [])[0]?.status, d = B.filter(b => sp(b) === 'done').length, miss = ready.get(st.id), mlist = Array.isArray(miss) ? miss : miss?.missing || [];
    if (B.some(b => sp(b) !== 'done' && AUTO.has([].concat(b.specs || [])[0]?.id))) return ['בוצע, לא אושר ע״י הסוקר', 'warn'];   // 435: לפני "חסר" — הסוקר מאשר בכפתור הקיים
    return mlist.length ? [`חסר באפיון: ${mlist.slice(0, 2).map(x => typeof x === 'string' ? x : x.label).join(', ')}`, 'warn'] : !n ? ['אין אפיון', ''] : d === n ? ['אפיון שלם', 'ok'] : d || B.some(b => sp(b) === 'draft') ? ['בתהליך', 'warn'] : ['לסיור', '']; };
  // 436: הצעה שנשלחה עם אפיון חסר — הליד ב"הצעה נשלחה", והחוסר מוצג כדגל (לא חוסם). חי מ-spec_ready: נעלם כשמשלימים
  const specMiss = lead && ['quote_sent', 'discuss'].includes(norm(o)) ? [...new Set((S || []).flatMap(st => { const m = ready.get(st.id); return (Array.isArray(m) ? m : m?.missing || []).map(x => String(typeof x === 'string' ? x : x.label || '').replace(/^חסר(ה)?\s+/, '')); }))] : [];
  const specMissTag = specMiss.length ? tag(`חסר באפיון: ${specMiss.slice(0, 2).join(', ')}${specMiss.length > 2 ? ` +${specMiss.length - 2}` : ''}`, 'warn') : '';
  const evTxt = e => { let b = e.body || '';
    if (e.kind === 'stage') b = `${stDetail(o, ALIAS[o.type]?.[e.data?.from] || e.data?.from)} ← ${stDetail(o, ALIAS[o.type]?.[e.data?.to] || e.data?.to)}` + (e.data?.reason ? ` · ${e.data.reason}` : /^אפיון זוהה אוטומטית/.test(e.body || '') ? ` · ${e.body}` : '');   // 435: מאיפה הקפיצה
    if (e.kind === 'source' && e.data) b = 'עודכן מהמקור: ' + Object.keys(e.data).map(k => F_HE[k] || k).join(', ');
    if (e.kind === 'followup') b = `משימה ${e.due ? dm(e.due) : ''}${e.done_at ? ' · בוצעה' : ''} · ${b}`;
    if (e.kind === 'system' && e.data?.owner_to) { const a = A.find(x => x.id === e.data.owner_to); b = 'אחראי: ' + (a ? first(a.full_name) : ''); }
    return b; };
  const sub = [svcName(o.service), o.kind_label, o.lead_source, (S || [])[0]?.city].filter(x => x && typeof x === 'string');
  // דרישה לאפיון (db/188): אחראי הליד (איש מכירות על ליד שלו) או שותף, בליד חדש / ביצירת קשר עם אחראי
  const specGo = lead && !shut && !boxOpp && ['new', 'contact', 'survey_wait'].includes(o.stage) && o.intake_status !== 'unverified' && canSpecNow();   // 483
  const canSurvey = lead && !shut && !boxOpp && o.owner_id && ['new', 'contact'].includes(o.stage) && o.intake_status !== 'unverified' && (isPartner() || (isRep() && o.owner_id === me()));
  const canAssign = !ro && (o.owner_id ? !isRep() : isAssigner());
  const canC = !ro && !(issuer && isRep());   // 202: עריכת אנשי קשר בליד (השרת אוכף: שותף / אחראי הליד)
  const extra = shut || ro || (issuer && isRep()) ? [] : [canSurvey && !O.some(x => x.code === 'request_survey') ? ['request_survey', 'בקשת סיור'] : null, !O.some(x => x.code === 'snooze') && isOpen(o) && kind !== 'intake_unverified' ? ['snooze', 'דחה לתאריך'] : null, isOpen(o) && kind !== 'intake_unverified' && !O.some(x => x.code === 'close_lost') && !(o.type === 'tender' && s === 'submitted') ? ['close_lost', lead ? 'סגור ללא עסקה' : 'לא מגישים'] : null].filter(Boolean);
  // ---------- כרטיס ליד v2 (08/12): 5 אזורים. כותרת · הצעד הבא + 2 כפתורים קבועים · ציר זמן · קשר ואתר (מקופל) · הצעות וכסף (שותפים, מקופל) ----------
  // איש מכירות: בלי מסלול השלבים, "העבר שלב", מקור וראיה ומועדים. שותף: אותם 5 אזורים, והכלים שלו מתחת
  const nm = uid0 => { const a = A.find(x => x.id === uid0); return a ? first(a.full_name) : ''; };
  // 203: "הלקוח מאשר" של נציג (opp_client_ok) אחרי מעבר השלב האחרון → לשותף "אשר זכייה" עם ראיה ממולאת. ליד שאושר בלי פרויקט → "פתח פרויקט בתפעול"
  const okEv = lead && isPartner() && ['quote_sent', 'discuss'].includes(s) ? (ev || []).find(e => e.kind === 'note' && e.data?.client_ok && okFresh(e, o)) || null : null;
  const handoffNow = lead && s === 'won' && !o.project_id && isPartner() && !boxOpp;
  let MORE = [];   // פעולות שמעבר ל-3 הגלויות: בגיליון "עוד…"
  // 196: בנק לידים (שותפים). בבנק → "משוך ל-"; אצל איש מכירות → "החזר לבנק"
  const bankNm = o.bank_rep ? nm(o.bank_rep) || 'איש המכירות' : '', ownRep = lead && A.find(a => a.id === o.owner_id)?.kind === 'rep';
  const bankChip = !isPartner() || !lead || shut || s === 'lost' ? '' : o.bank_rep ? `<button type="button" class="chip sm" id="obpull">משוך ל${esc(bankNm)}</button>`
    : ownRep ? '<button type="button" class="chip sm" id="obret">החזר לבנק</button>' : '';
  // 14/12 (סדר): אותו סטטוס כמו ברשימה. מגע אחרון = האירוע האחרון מסוג שיחה / פגישה / הערה / שלב / הצעה / פנייה (שלב שלא זז — לא)
  const lastEv = (ev || []).find(e => TOUCH_K.includes(e.kind) && !(e.kind === 'stage' && (ALIAS.lead[e.data?.from] || e.data?.from) === (ALIAS.lead[e.data?.to] || e.data?.to))) || null;
  const SC = lead ? statusOf(o, (qs || []).find(x => ['sent', 'waiting'].includes(x.status) && x.sent_at) || null, lastEv?.at || null) : null;
  const rt = d => relTone(d) === 'bad' && !SC?.stuck ? 'warn' : relTone(d);   // איחור = ענבר; אדום רק לתקוע
  // 15/12: אין טלפון לאיש הקשר הראשי, אבל יש לאחרים בליד / בלקוח / באתר → "חיוג" עם בחירה
  const otherPh = lead && !ro && !dnc && !waNo(o.contact?.phone) && navigator.onLine ? await CL.hasOtherPhones({ client_id: o.client_id, site_id: o.site_id, contact_id: o.contact_id }).catch(() => false) : false;
  if (!el.isConnected) return;
  const cardV2 = () => {
    const org = o.clients?.name || pend || short(o.title);
    const site = (S || [])[0]?.name || o.src?.site_name || o.src?.address || (short(o.title) !== short(org) ? short(o.title) : '');
    const via = { intake: 'נכנס מטופס האתר', scan: 'נכנס מהסריקה', monday: 'יובא ממאנדי', import: 'יובא' }[o.created_via || (o.source === 'monday' || o.source === 'scan' ? o.source : '')];
    const opened = o.created_by && nm(o.created_by) ? `נפתח ע״י ${esc(nm(o.created_by))}` : via || 'נפתח';
    // 203: צעד הבא אחד = טקסט + תאריך. יש תאריך בלי טקסט → טקסט נגזר (מהתור / מהשלב). אין תאריך → שדה "מה הצעד הבא" בכרטיס
    const myRep = isRep() && lead && !ro && !shut && o.owner_id === me();
    const canNext = !ro && !shut && !(issuer && isRep()) && isOpen(o) && kind !== 'intake_unverified' && (isPartner() || myRep);
    const derived = (r && r.kind !== 'no_next' && r.why_now) || NEXT_BY[s] || 'המשך טיפול';
    // סבב הפישוט: ליד שנסגר (הפסד / בתפעול) לא "אין צעד הבא" באדום — מה קרה, ובתפעול קישור לפרויקט
    const lostLn = lead && s === 'lost' && !r ? [stName(o), o.lost_reason, o.recontact_at ? 'חוזרים ' + dm(day10(o.recontact_at)) : ''].filter(Boolean).join(' · ') : '';
    const inOps = lead && !handoffNow && ['won', 'handed'].includes(s) && o.projects ? o.projects : null;
    const nextTxt = handoffNow ? 'לפתוח פרויקט בתפעול' : okEv ? 'לאשר זכייה' : ro ? whyTxt : issuer ? `ההצעה אצל ${issuer}` : lostLn || (shut ? whyTxt : o.next_action || (o.next_action_at ? derived : 'אין צעד הבא'));
    const due = handoffNow || okEv || shut || (ro && !holder) ? null : o.next_action_at;
    const askNext = canNext && !o.next_action_at && !handoffNow && !okEv;
    // ---------- כרטיס ליד פשוט (16/12, אביחי: "זורם איתך על המסך מכירות") ----------
    // ארבעה חלקים: כותרת (שם · אתר · עיר · שלב) · "הצעד הבא" (מה, מתי, מול מי, בוצע) · שורת פעולות (להתקשר בליים; וואטסאפ + עדכון) · 3 שורות היסטוריה ומתחתן עד ~6 שורות מקופלות.
    // כל השאר ב-⋯ (סיור, הערכת מחיר, מצגת, הדגמה / פיילוט, הודעה לצוות, דחייה, כלי השותפים; "סגירה ללא עסקה" בנפרד, באדום). לא נמחקה פעולה — רק עברה.
    // אותו כרטיס לנציג ולשותף. כסף: אותם שערים (השרת + isRep). ליד לקריאה בלבד: שורת המנעול, בלי פעולות
    const clientOk = myRep && ['quote_sent', 'discuss'].includes(s);
    const opt = isRep() ? [] : O.filter(x => !['called', 'request_survey', 'no_answer', 'win', 'handoff', 'snooze', 'close_lost'].includes(String(x.code)));
    const P1 = lostLn ? null : opt.find(x => x.primary);
    const moveIn = opt.some(x => String(x.code).startsWith('set_stage'));
    const dial = !ro && !dnc && waNo(ct?.phone) ? ct.phone : '';
    const callTo = first(ct?.name) || '';
    const isNewS = s === 'new';
    // כותרת: שם, ושורת משנה אחת — אתר · עיר; מתחתיה השלב וכמה זמן בו. האווטאר של האחראי רק כשהליד אצל מישהו אחר
    const site1 = site || o.sites?.name || '';
    const city = [o.src?.city, o.region].find(x => typeof x === 'string' && x && !String(site1).includes(x)) || '';
    const head1 = `<div class="sx-ttl"><span class="grow"><h1>${esc(short(org))}</h1>
      ${site1 || city ? `<div class="sx-sub1">${[site1, city].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
      <div class="sx-meta">${SC ? tag(SC.st) : stTag(o)}${SC?.g !== 'closed' && SC?.since ? `<span class="${SC.stuck ? 'bad' : ''}">${SC.since}</span>` : ''}${specMissTag}${UP ? `<a class="sx-up" href="#/opp/${UP.id}">חלק מ${esc(short(UP.title))}</a>` : ''}${o.is_parent ? `<span>${kids.length ? `${kids.length} נכסים` : 'חברה / בעל נכסים'}</span>` : ''}${dnc ? DNC_CHIP() : ''}${o.bank_rep && isPartner() ? tag('בבנק של ' + bankNm, 'warn') : ''}</div></span>${o.owner_id && o.owner_id !== me() ? av(nm(o.owner_id) || o.owner?.full_name, 'lg') : ''}</div>`;
    // הצעד הבא: מה (גדול), מתי (ענבר באיחור; אדום רק לתקוע), מול מי, ופעולה אחת. ליד חדש בלי צעד = "פנייה ראשונה" מוצעת, בלי אזעקה
    const tone = handoffNow || okEv ? 'warn' : lostLn ? '' : !due && !shut ? (SC?.stuck ? 'bad' : isNewS ? '' : 'warn') : rt(due);
    const nbAct = handoffNow ? '<button type="button" class="sx-opt sug sx-nba" data-run="handoff">פתח פרויקט בתפעול</button>'
      : okEv ? '<button type="button" class="sx-opt sug sx-nba" data-run="win">אשר זכייה</button>'
      : askNext ? `<button type="button" class="chip sm sx-dnb" id="onxgo">${isNewS ? 'קביעה' : 'מה הלאה?'}</button>`
      : canNext && due ? '<button type="button" class="chip sm sx-dnb" id="odone">בוצע</button>' : '';
    const nbTxt = askNext ? (isNewS ? 'פנייה ראשונה' : 'אין צעד הבא') : nextTxt;
    const nbWhen = askNext ? (isNewS ? `<div class="sx-nbw">צעד מוצע</div>` : '') : due ? `<div class="sx-nbw ${rt(due)}"><i class="sx-dot ${tone}"></i>${num(dm(day10(due)))} · ${nb(esc(rel(due)))}</div>` : '';
    const whoLn = handoffNow ? '' : ct?.name && !ct.fromSrc ? `<button type="button" class="sx-nbp" id="owho"${ro ? ' disabled' : ''}>${av(ct.name)}<span class="grow"><b>${esc(ct.name)}</b>${ct.role ? `<small>${esc(ct.role)}</small>` : ''}</span>${ro ? '' : icon(PEN, 14)}</button>`
      : ct?.name ? `<div class="sx-nbp">${av(ct.name)}<span class="grow"><b>${esc(ct.name)}</b><small>מהפרסום, לא אומת</small></span></div>` : lead && !ro && !hidC.main ? '<button type="button" class="sx-nbp sx-who" id="owho">+ איש קשר</button>' : '';
    const nbox = inOps ? `<div class="sx-hero sx-nb"><div class="sx-lbl">מצב</div>${isRep() ? `<div class="sx-why"><i class="sx-dot ok"></i><b class="grow">${esc(stName(o, 'handed'))} · פרויקט ${esc(inOps.name)}</b></div>` : `<a class="sx-why sx-hand" href="#/p/${inOps.id}"><i class="sx-dot ok"></i><b class="grow">${esc(stName(o, 'handed'))} · פרויקט ${esc(inOps.name)}</b><span class="chev">${icon('chev', 16)}</span></a>`}${whoLn}</div>`
      : `<div class="sx-hero sx-nb"><div class="sx-lbl">${lostLn || shut ? 'מצב' : 'הצעד הבא'}</div>
        <div class="sx-nbr"><span class="grow"><b class="sx-nbt">${esc(nbTxt)}</b>${nbWhen}</span>${nbAct}</div>
        ${okEv ? `<div class="sx-next">${esc(okWhy(okEv))} · ${num(dm(day10(okEv.at)))}</div>` : ''}${whoLn}<div class="sx-agel" id="oage" hidden></div></div>`;
    // שורת פעולות: להתקשר (ליים, רוחב מלא) · וואטסאפ + עדכון. בלי טלפון: "עדכון" הוא הראשי
    const updB = cls => `<button type="button" class="${cls}" data-run="upd">${icon(PEN, 18)}<span>עדכון</span></button>`;
    const prim = dial ? `<a class="sx-call" ${qkLink('call', dial, o, ct?.name || short(o.title))}>${icon(QI.call, 20)}<span>להתקשר${callTo ? ' ל' + esc(callTo) : ''}</span></a>`
      : !dnc && otherPh ? `<button type="button" class="sx-call" data-run="dialpick">${icon(QI.call, 20)}<span>להתקשר</span></button>` : updB('sx-call');
    const sec = [dial && `<a class="sx-opt sx-s2" ${qkLink('wa', dial, o, ct?.name || short(o.title))}>${icon(QI.wa, 18)}<span>וואטסאפ</span></a>`, (dial || otherPh) && !dnc && updB('sx-opt sx-s2'),
      specGo && `<button type="button" class="sx-opt sx-s2" data-run="spec">${icon('clipboard', 18)}<span>לאפיין עכשיו</span></button>`,
      canSurvey && !specGo && `<button type="button" class="sx-opt sx-s2" data-run="survey">${icon('calendar', 18)}<span>בקשת סיור</span></button>`].filter(Boolean);   // 20/12: היה מאחורי ⋯ בלי שם
    const acts = ro ? `<div class="sx-roln">${icon('M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3', 15)}<span>${esc(roLine)}</span></div>`
      : `<div class="sx-act1">${prim}${sec.length ? `<div class="sx-act2" data-n="${sec.length}">${sec.join('')}</div>` : ''}</div>`;
    // ⋯: הפעולות הנדירות. סדר: סיור · הערכת מחיר · מצגת · הדגמה / פיילוט · הודעה לצוות · דחייה · כלי השותפים · סגירה (באדום, בנפרד)
    // דחייה וסגירה: מהשרת (O) או מהתוספות — לנציג ולשותף, פעם אחת, תמיד ב-⋯ (ה"דחה" בשורת "היום" ירד)
    const ex = k => extra.find(x => x[0] === k) || (!shut && !(issuer && isRep()) && O.find(x => x.code === k) && [k, O.find(x => x.code === k).label]);
    MORE = ro ? [] : [canSurvey && ['survey', 'בקשת סיור'], lead && o.site_id && (isPartner() || o.owner_id === me()) && ['calc', 'הערכת מחיר'], lead && !dnc && ['deck', 'שליחת מצגת'],
      lead && !['won', 'handed', 'lost'].includes(o.stage) && (isPartner() || o.owner_id === me()) && ['trial', isPartner() ? 'פיילוט' : 'בקשת פיילוט'], lead && ['chat', 'הודעה לצוות'],
      ex('snooze') && ['op:snooze', 'דחייה לתאריך'],
      ...(isRep() ? [] : [P1 && !shut && ['op:' + P1.code, P1.label], ...opt.filter(x => x !== P1).map(x => ['op:' + x.code, x.label]),
        allowed(c).length && !moveIn && ['move', 'העבר שלב'], canAssign && ['assign', o.owner_id ? 'אחראי ופעולה' : 'הקצאה'],
        lead && isPartner() && ['tr', 'העברה'], bankChip && (o.bank_rep ? ['pull', 'משוך ל' + bankNm] : ['ret', 'החזר לבנק']),
        // 432: ליד שנפתח לבד ושייך לרשת — תחת ליד חברה קיים (שותפים). ליד שכבר תחת ליד חברה: העברה לאחר (תיקון טעות)
        lead && isPartner() && !o.is_parent && !o.dup_of && !['handed', 'lost', 'no_go'].includes(s) && ['attach', o.parent_opp_id ? 'להעביר לליד חברה אחר' : 'להכניס לליד חברה']]),
      ex('close_lost') && ['op:close_lost', ex('close_lost')[1]]].filter(Boolean);
    const moreB = MORE.length ? `<button type="button" class="sx-mo3" id="omore" aria-label="עוד פעולות">${icon(QI.more, 22)}</button>` : '';
    // "הבא 3/12": מעבר לליד הבא ברשימת "היום" בלי לחזור (רק בטלפון; במחשב החיצים)
    if (!embedded && !wide()) loadQ(id);
    const qi = embedded || wide() ? -1 : DAYQ.findIndex(x => x.id === id), qn = qi >= 0 ? DAYQ[qi + 1] : null, qp = qi > 0 ? DAYQ[qi - 1] : null;
    const nextB = qn || qp ? `<nav class="sx-nx" aria-label="מעבר בין לידים">${qp ? `<button type="button" class="sx-nxp" id="onxp" aria-label="לליד הקודם: ${esc(qp.title)}">קודם</button>` : ''}${qn ? `<button type="button" class="sx-nxc" id="onxl" aria-label="לליד הבא: ${esc(qn.title)}"><span class="grow"><small>הבא · <bdi dir="ltr">${qi + 2}/${DAYQ.length}</bdi></small><b>${esc(qn.title)}</b></span>${icon('chev', 18)}</button>` : '<span class="grow muted small">זה האחרון ברשימה</span>'}</nav>` : '';
    // היסטוריה: 3 שורות, ואז "כל ההיסטוריה (N)" פותח את ציר הזמן הקיים
    const tl = `<section class="sx-blk sx-hist" id="ohist"><h5 class="sx-h5r"><span class="grow">מה היה עד עכשיו</span>${ro ? '' : `<button type="button" class="chip sm" data-run="memo">${icon('plus', 14)} הערה</button>`}</h5><div id="otl"></div><button type="button" class="sx-more sx-hall" id="ohall" hidden></button></section>`;
    // 483: הרקע של הליד גלוי בכרטיס, לא קבור בהיסטוריה. חסר = שורה אחת להוספה, רק בליד פתוח
    const bgTxt = lead ? bgOf(ev) : '', bgB = bgTxt ? `<section class="sx-blk sx-bg"><h5 class="sx-h5r"><span class="grow">רקע</span>${ro ? '' : `<button type="button" class="chip sm" data-run="bg" aria-label="עריכת הרקע">${icon(PEN, 13)}</button>`}</h5><div class="small pre">${esc(isRep() && !myRep ? hideMoneyText(bgTxt) : bgTxt)}</div></section>`
      : lead && !ro && !shut && isOpen(o) ? `<button type="button" class="addrow" data-run="bg">${icon('plus', 16)} רקע: איך הליד נולד ומה סוכם</button>` : '';
    const phoneLn = p => p?.phone ? `<a class="sx-tel" href="tel:${esc(telNorm(p.phone))}"${OUTA && OUTA + ' data-out="tel"'}><bdi dir="ltr" class="sx-n">${esc(telNorm(p.phone))}</bdi></a>` : '';
    // 202: אנשי קשר — הראשי והאיש באתר: לחיצה = עריכה, "החלפה" = בחירה מאנשי הלקוח (כל הרמות), "+ איש קשר". נציג: רק בליד שבאחריותו
    const who = (p, slot, label) => p ? `<div class="sx-ln${canC ? ' sx-lnb' : ''}"${canC ? ` data-ce="${slot}" role="button" tabindex="0"` : ''}>${av(p.name)}<span class="grow"><b>${esc(p.name || p.role || '')}</b><small>${esc([label, p.role, CT.layerName(p.layer), p.active === false ? 'לא פעיל' : ''].filter(Boolean).join(' · '))}</small>${phoneLn(p)}</span>${callBtns(p)}${canC ? `<button class="chip sm" data-cp="${slot}" type="button">החלפה</button>` : ''}</div>`
      : hidC[slot] ? `<div class="sx-ln"><span class="grow muted small">${label}: איש קשר מוסתר</span></div>`
      : canC ? `<div class="sx-ln"><span class="grow muted">${label}: אין</span><button class="chip sm" data-cp="${slot}" type="button">בחירה</button></div>` : '';
    // 406: אב — רשימת הנכסים (שלב + צעד הבא), "+ נכס", "עדכון לכל הנכסים"
    const canFam = o.is_parent && !ro && !shut && s !== 'lost' && (isPartner() || (isRep() && o.owner_id === me()));
    const famB = !o.is_parent ? '' : `<section class="sx-blk sx-fam"><h5 class="sx-h5r"><span class="grow">נכסים${kids.length ? ' · ' + kids.length : ''}</span>${canFam && kids.length ? '<button type="button" class="chip sm" id="ofnote">עדכון לכולם</button>' : ''}${canFam ? '<button type="button" class="chip sm" id="ofadd">+ נכס</button>' : ''}</h5>${boxOpp ? track : ''}
      ${kids.map(k => `<a class="sx-ln" href="#/opp/${k.id}" data-kst="${esc(norm(k))}"><span class="grow"><b>${esc(short(k.title))}</b><small>${esc([svcList(k).join(' · '), k.next_action_at ? `${dm(day10(k.next_action_at))} ${k.next_action || ''}`.trim() : isOpen(k) ? 'אין צעד הבא' : ''].filter(Boolean).join(' · '))}</small></span>${stTag(k)}<span class="chev">${icon('chev', 16)}</span></a>`).join('')
        || `<div class="sx-ln"><span class="grow muted small">עוד אין נכסים</span>${canFam ? '<button type="button" class="chip sm" id="ofadd0">פירוק לנכסים</button>' : ''}</div>`}</section>`;
    // שורה 1: לקוח ואנשי קשר (כולל הרקע על הלקוח והמצגות שנשלחו)
    const zC = `<details class="fold sx-z" id="ozc"${!o.contact_id && !ct?.fromSrc && canC ? ' open' : ''}><summary><span class="sh">לקוח ואנשי קשר</span><span class="fmeta">${esc([ct?.name, o.clients?.name && o.clients.name !== org ? o.clients.name : ''].filter(Boolean).join(' · '))}</span></summary>
      <div id="obg"></div>
      ${ct?.fromSrc ? `<div class="sx-ln">${av(ct.name)}<span class="grow"><b>${esc(ct.name || ct.role || '')}</b><small>${esc(['מהפרסום · לא אומת', ct.name ? ct.role : ''].filter(Boolean).join(' · '))}</small>${phoneLn(ct)}</span>${callBtns(ct)}${canC && (o.client_id || o.site_id) ? '<button class="chip sm" id="ocsave" type="button">שמירה</button>' : ''}</div>` : ''}
      <div id="oppl">${who(o.contact, 'main', CT.slotName('main'))}
      ${who(live(siteMgr), 'site', CT.slotName('site'))}
      ${isRep() ? '' : who(live(finC), 'finance', finC?.def ? `כספים · ברירת מחדל מ${finC.def === 'group' ? 'הקבוצה' : 'המזמין'}` : CT.slotName('finance'))}
      ${canC ? `<button class="addrow sx-add" type="button" id="ocadd">${icon('plus', 18)} איש קשר</button>` : ''}</div>
      <div class="sx-ln">${av(o.clients?.name || pend)}<span class="grow">${o.clients ? `<a href="#/client/${o.clients.id}/deals"><b>${esc(o.clients.name)}</b></a><small>${parentOrg ? `מזמין · חלק מ<a href="#/client/${parentOrg.id}">${esc(parentOrg.name)}</a>` : 'מזמין'}</small>` : pend ? `<b>${esc(pend)}</b><small>ממתין לקישור ע״י שותף</small>` : '<span class="muted">בלי ארגון</span>'}</span>${ro ? '' : `<button class="chip sm" id="oorg">${o.clients ? 'החלפה' : 'שיוך'}</button>`}</div>
      ${o.projects ? (isRep() ? `<div class="sx-ln"><span class="grow"><b>${esc(o.projects.name)}</b><small>${esc(projPhase(o.projects).t)}</small></span></div>` : `<a class="sx-ln" href="#/p/${o.projects.id}"><span class="grow"><b>${esc(o.projects.name)}</b><small>${esc(projPhase(o.projects).t)}</small></span><span class="chev">${icon('chev', 16)}</span></a>`) : ''}
      <div id="odecks" class="sx-dk"></div></details>`;
    // שורה 2: אתר ואפיון (אתרים, מבנים, מקבל השירות, האפיון של הנציג, ו"כדי לעבור ל…" — השער רלוונטי רק כאן)
    const sp0 = (S || [])[0] ? specSt(S[0]) : null;
    const siteRows = (S || []).map(st => { const [t2, tn] = specSt(st), n = (st.buildings || []).length;
        const en = endOf(st);
        const inner = `<span class="grow"><b>${esc(st.name)}</b><small>${[st.address, n ? `${n} מבנים` : '', st.visit_date ? `סיור ${dm(st.visit_date)}` : ''].filter(Boolean).map(esc).join(' · ')}</small>${bLine(st)}</span>${tag(t2, tn)}`;   // 439: מבנים + הצעות
        return (isRep() ? `<div class="sx-ln">${inner}</div>` : `<a class="sx-ln" href="#/site/${esc(st.slug)}">${inner}<span class="chev">${icon('chev', 16)}</span></a>`)   // 402: נציג לא נכנס לאתר (האפיון שלו בכרטיס, 393)
          + (en ? `<a class="sx-ln" href="#/client/${en.id}/deals"><span class="grow"><b>${esc(en.name)}</b><small>מקבל השירות באתר</small></span><span class="chev">${icon('chev', 16)}</span></a>` : ''); }).join('');
    const zS = `<details class="fold sx-z" id="ozs"${S?.length || site1 || isRep() ? '' : ' hidden'}><summary><span class="sh">אתר ואפיון</span><span class="fmeta" id="ozsm">${esc([sp0?.[0], (S || [])[0] && (S[0].buildings || []).length ? `${S[0].buildings.length} מבנים` : ''].filter(Boolean).join(' · '))}</span></summary>
      ${siteRows}${!S?.length && site1 ? `<div class="sx-ln"><span class="grow"><b>${esc(site1)}</b><small>אתר</small></span></div>` : ''}
      ${isRep() ? '<div id="osurv"></div>' : ''}<div class="sx-gate sx-gate2" id="ogate" hidden></div></details>`;
    const quotesB = `<div class="sx-blk" id="oquotes"><h5 class="sx-h5r"><span class="grow">הצעות מחיר</span>${ro ? '' : '<button class="chip sm" id="oest">פוטנציאל</button><button class="chip sm" id="oq">+ הצעה</button>'}</h5>
      ${lead && isPartner() && s !== 'lost' && s !== 'handed' ? `<button type="button" class="addrow sx-add" id="omqp">${icon('plus', 18)} קשר מסמך מורנינג</button>` : ''}
      ${(qs || []).length ? qs.map(x => `<button class="sx-ln sx-lnb" data-q="${x.id}"><span class="grow"><b>${x.amount_net != null ? amt(x.amount_net) : 'בלי סכום'}</b><small>${[x.doc_no ? 'הצעה ' + x.doc_no : '', x.sent_at ? 'נשלחה ' + dm(day10(x.sent_at)) : '', x.valid_until ? 'בתוקף עד ' + dm(x.valid_until) : '', x.note].filter(Boolean).map(esc).join(' · ')}</small>${qBTxt(x) ? `<small class="sx-qb">מבנים: ${esc(qBTxt(x))}</small>` : ''}</span>${qPill(x)}</button>`).join('') : '<div class="sx-ln muted small">אין הצעות</div>'}${(qs || []).length && lead && !ro && (isPartner() || (isRep() && o.owner_id === me())) ? '<button type="button" class="chip sm nh-b" data-nh>הצעה לא של הליד הזה?</button>' : ''}</div>`;
    // 438: "חשבונית נשלחה ללקוח: כן / לא" + תאריך. כן = "ממתין לתשלום" עד "שולם". שותפים בלבד (השרת אוכף: invoice_mark_set)
    const im = INV?.m, invB = !INV ? '' : `<section class="sx-blk sx-inv" id="oinv"><h5>חשבונית ללקוח</h5>
      <div class="sx-ln"><span class="grow">חשבונית נשלחה ללקוח</span><span class="chips sx-yn" role="group" aria-label="חשבונית נשלחה ללקוח"><button type="button" class="chip sm" data-inv="1" aria-pressed="${!!im?.sent}">כן</button><button type="button" class="chip sm" data-inv="0" aria-pressed="${!im?.sent}">לא</button></span></div>
      ${im?.sent ? `<label class="sx-ln"><span class="grow">תאריך השליחה</span><input type="date" id="oinvd" value="${esc(im.sent_on || '')}" max="${today()}"></label>
      <div class="sx-ln"><span class="grow">${im.paid_on ? tag('שולם ' + dm(im.paid_on), 'ok') : tag('ממתין לתשלום', 'warn')}</span><button type="button" class="chip sm" id="oinvp">${im.paid_on ? 'לא שולם' : 'שולם'}</button></div>` : ''}</section>`;
    // שורה 3 (שותפים): הצעות וכסף. נציג: ההצעות שלו בתוך "אתר ואפיון" (393), הערכת מחיר ב-⋯
    const z5 = isRep() ? ((qs || []).length && lead && !ro && o.owner_id === me() ? '<button type="button" class="chip sm nh-b" data-nh>יש כאן הצעה לא של הליד הזה?</button>' : '') : `<details class="fold sx-z" id="oqz"><summary><span class="sh">הצעות וכסף</span><span class="fmeta">${sent?.amount_net != null ? amt(sent.amount_net) : o.est_value != null ? amt(o.est_value) : ''}</span></summary><div class="stack">${money}${quotesB}</div></details>`;
    // שיחה פנימית: שורה רק כשיש הודעות. כתיבה: ⋯ ← "הודעה לצוות"
    const chatF = `<details class="fold sx-z sx-chatf" id="ochatf" hidden><summary><span class="sh">שיחה פנימית</span><span class="fmeta" id="ochatn"></span></summary><div id="ochat"></div></details>`;
    const srcLn = [o.lead_source ? LSRC_LBL[o.lead_source] || o.lead_source : '', o.origin && ORIGIN_LBL[o.origin] ? ORIGIN_LBL[o.origin] : ''].filter(Boolean).join(' · ');
    const canSvc = lead && !ro && !shut && (isPartner() || (isRep() && o.owner_id === me()));   // 406: עריכת שירותים (השרת: לא ריק, מהקטלוג)
    const srcMiss = lead && canNext && srcMissing(o);   // מקור חסר: נשאל פעם אחת בגיליון "עדכון"; כאן רק נקודה ענברית על "עוד פרטים"
    const z6 = `<details class="fold sx-z sx-more2"><summary><span class="sh">עוד פרטים</span>${srcMiss ? '<i class="sx-dot warn" aria-label="חסר מקור"></i>' : ''}<span class="fmeta">${srcMiss ? 'חסר מקור' : 'שירותים · סיווג · מועדים · מקור'}</span></summary>${isPartner() && !boxOpp ? track : ''}<div id="oclass"></div>
      ${lead ? `<div class="sx-ln"><span class="grow">שירותים</span><span class="sx-dv">${esc(svcList(o).join(' · ') || 'אין')}</span>${canSvc ? '<button type="button" class="chip sm" id="osvc">עריכה</button>' : ''}</div>` : ''}
      ${srcLn ? `<div class="sx-ln"><span class="grow">מקור הליד</span><span class="sx-dv">${esc(srcLn)}</span></div>` : srcMiss ? '<div class="sx-ln"><span class="grow">מקור הליד</span><button type="button" class="chip sm" id="osrc">מאיפה הגיע?</button></div>' : ''}<div class="sx-ln"><span class="grow">${opened}</span><span class="sx-dv">${num(dm(day10(o.created_at)))}</span></div>
      ${isRep() ? '' : dates.map(([l, v]) => `<div class="sx-ln"><span class="grow">${l}</span><span class="sx-dv">${v}</span></div>`).join('')}
      ${o.url ? `<div class="sx-ln"><a class="small" href="${safeHref(o.url)}" target="_blank" rel="noopener" dir="ltr">${esc(o.url.replace(/^https?:\/\//, '').slice(0, 60))}</a></div>` : ''}
      ${o.evidence ? `<div class="small pre"><b>ראיה:</b> ${esc(o.evidence)}</div>` : ''}${isRep() ? '' : srcRows.map(([k, l]) => `<div class="small pre"><b>${l}:</b> ${esc(sval(SRC[k]))}</div>`).join('')}</details>`;
    const top = embedded ? `<div class="sx-ph"><span class="grow"></span><a class="btn ghost sm" href="#/opp/${id}">מסך מלא</a>${moreB}</div>` : `<header class="phead">${backBtn(back)}<span class="grow"></span>${lead ? `<button type="button" class="hbtn" data-forms="lead:${id}" aria-label="טופס">${icon('clipboard', 20)}</button>` : ''}${moreB}</header>${nextB}`;
    return `<div class="sx sx-card sx-v2 sx-v3">${top}
      ${head1}${boxOpp ? famB : ''}${nbox}${acts}${lead && !embedded ? '<div id="ohub" hidden></div>' : ''}${lead && !boxOpp ? '<div id="oplace"></div><div id="ophotos"></div>' : ''}${invB}<div id="omq"></div><div id="ofm"></div>${bgB}${tl}<div id="otrial"></div>${boxOpp ? '' : famB}${zC}${zS}${z5}<div id="ofiles"></div><div id="oinfo"></div>${chatF}${z6}</div>`;
  };
  if (lead) el.innerHTML = cardV2(); else el.innerHTML = `<div class="sx sx-card">${embedded ? `<div class="sx-ph"><span class="pill ${stTone(o)}">${esc(stName(o))}</span><span class="grow"></span><a class="btn ghost sm" href="#/opp/${id}">מסך מלא</a></div>` : `<header class="phead">${backBtn(back)}<span class="grow"></span><span class="pill ${stTone(o)}">${esc(stName(o))}</span></header>`}
    <div class="sx-ttl"><span class="grow"><h1>${esc(short(o.title))}${isPartner() || o.owner_id === state.user?.id ? ` <button type="button" class="hbtn sm" id="oren" aria-label="שינוי שם">${icon('pen', 16)}</button>` : ''}</h1><div class="sx-meta">${typeTag(o.type)}${dnc ? DNC_CHIP() : ''}${sub.map(x => `<span>${esc(x)}</span>`).join('')}</div></span>${av(o.owner?.full_name, 'lg')}</div>
    <div id="obg"></div>
    <div class="sx-hero"><div class="sx-lbl">הצעד הבא</div><div class="sx-why"><i class="sx-dot ${kind === 'assign' ? 'bad' : relTone(dueAt)}"></i><b class="grow">${esc(whyTxt)}</b>${dueAt ? `<span class="sx-when ${relTone(dueAt)}">${esc(rel(dueAt))}</span>` : ''}</div>
      ${o.next_action && !whyTxt.includes(o.next_action) ? `<div class="sx-next">הבא: <b>${esc(o.next_action)}</b></div>` : ''}${ct?.name && lead ? `<div class="sx-next">מול <b>${esc(ct.name)}${ct.role ? ', ' + esc(ct.role) : ''}</b></div>` : ''}
      <div class="sx-opts">${O.map((x, i) => `<button type="button" class="sx-opt${x.primary ? ' go' : ''}" data-op="${esc(x.code)}" data-i="${i}">${esc(x.label)}</button>`).join('')}${extra.map(([k, l]) => `<button type="button" class="sx-opt" data-op="${k}">${l}</button>`).join('')}</div></div>
    ${track}<div class="sx-trow">${s === 'hold' ? tag(stName(o) + (o.recontact_at ? ' עד ' + dm(o.recontact_at) : ''), 'warn') : s === 'lost' ? tag(stName(o) + (o.lost_reason ? ' · ' + o.lost_reason : ''), 'bad') : TRACK_AT[s] ? tag(stName(o), 'warn') : ''}${specMissTag}<span class="grow"></span>
      ${allowed(c).length && !ro ? `<button type="button" class="chip sm" id="omove">העבר שלב</button>` : ''}${canAssign ? `<button type="button" class="chip sm" id="oassign">${o.owner_id ? 'אחראי ופעולה' : 'הקצאה'}</button>` : ''}${lead && !dnc && !ro ? `<button type="button" class="chip sm" id="odeck">${icon('send', 14)} שלח מצגת</button>` : ''}</div>
    <div class="sx-grid">
      <div class="sx-blk"><h5>צדדים</h5>
        ${party(ct, ct?.fromSrc ? (pend ? ['איש קשר', ct.role].filter(Boolean).join(' · ') : 'איש קשר מהפרסום') : [lead ? 'מזמין' : 'איש קשר', ct?.role].filter(Boolean).join(' · '), callBtns(ct))}
        ${orderer && orderer.id !== o.client_id ? party(orderer, 'גוף מזמין') : ''}
        <div class="sx-ln">${av(o.clients?.name || pend)}<span class="grow">${o.clients ? `<a href="#/client/${o.clients.id}/deals"><b>${esc(o.clients.name)}</b></a><small>לקוח משלם</small>` : pend ? `<b>${esc(pend)}</b><small>לקוח ממתין לקישור ע״י שותף</small>` : '<span class="muted">בלי ארגון</span><small>לקוח משלם</small>'}</span><button class="chip sm" id="oorg">${o.clients ? 'החלפה' : 'שיוך'}</button></div>
        ${party(siteMgr, 'מנהל אתר', callBtns(siteMgr))}
        ${ct?.fromSrc && o.client_id && !isRep() ? `<div class="sx-ln"><span class="grow"></span><button class="chip sm" id="ocsave">לאנשי הקשר</button></div>` : ''}</div>
      ${lead ? `<div class="sx-blk"><h5>אתרים ואפיון</h5>${(S || []).map(st => { const [t, tn] = specSt(st), n = (st.buildings || []).length;
          return `<a class="sx-ln" href="#/site/${esc(st.slug)}"><span class="grow"><b>${esc(st.name)}</b><small>${[n ? `${n} מבנים` : '', st.visit_date ? `סיור ${dm(st.visit_date)}` : ''].filter(Boolean).join(' · ')}</small></span>${tag(t, tn)}<span class="chev">${icon('chev', 16)}</span></a>`; }).join('')}
        ${!S?.length && s !== 'lost' ? `<div class="sx-ln"><span class="grow muted">אין אתר</span>${isRep() ? '' : `<button class="chip sm" id="ospec">פתח אפיון</button>`}</div>` : ''}
        ${o.projects ? `<a class="sx-ln" href="#/p/${o.projects.id}"><span class="grow"><b>${esc(o.projects.name)}</b><small>${esc(projPhase(o.projects).t)}</small></span><span class="chev">${icon('chev', 16)}</span></a>` : ''}
        ${!o.project_id && s === 'won' && !isRep() ? `<button class="btn primary sm sx-wide" id="owon">פתח פרויקט בתפעול</button>` : ''}</div>` : ''}
      ${money}
      ${lead ? '<div id="odecks" class="sx-dk"></div>' : ''}
      ${(o.docs_missing || []).length ? `<div class="sx-blk"><h5>מסמכים חסרים</h5>${o.docs_missing.map(d => `<div class="sx-ln"><span class="grow">${esc(d)}</span>${tag('חסר', 'warn')}</div>`).join('')}</div>` : ''}
      ${dates.length ? `<div class="sx-blk"><h5>מועדים</h5>${dates.map(([l, v]) => `<div class="sx-ln"><span class="grow">${l}</span><span class="sx-dv">${v}</span></div>`).join('')}</div>` : ''}
      ${lead ? `<div class="sx-blk" id="oquotes"><h5 class="sx-h5r"><span class="grow">הצעות מחיר</span>${ro ? '' : isRep() ? '<button class="chip sm" id="oest">פוטנציאל</button>' : '<button class="chip sm" id="oest">פוטנציאל</button><button class="chip sm" id="oq">+ הצעה</button>'}</h5>
        ${(qs || []).length ? qs.map(x => `<${isRep() ? `button class="sx-ln sx-lnb" data-qo="${x.id}"` : `button class="sx-ln sx-lnb" data-q="${x.id}"`}><span class="grow"><b>${x.amount_net != null ? amt(x.amount_net) : 'בלי סכום'}</b><small>${[x.doc_no ? 'הצעה ' + x.doc_no : '', x.sent_at ? 'נשלחה ' + dm(day10(x.sent_at)) : '', x.valid_until ? 'בתוקף עד ' + dm(x.valid_until) : '', x.note].filter(Boolean).map(esc).join(' · ')}</small></span>${qPill(x)}</button>`).join('') : '<div class="sx-ln muted small">אין הצעות</div>'}${(qs || []).length && lead && !ro && (isPartner() || (isRep() && o.owner_id === me())) ? '<button type="button" class="chip sm nh-b" data-nh>הצעה לא של הליד הזה?</button>' : ''}</div>` : ''}
    </div>
    ${o.url || o.evidence || o.deadline_text || o.why_us || o.disqualifiers || srcRows.length ? `<details class="fold sx-src2"${o.source === 'scan' || !lead ? ' open' : ''}><summary><span class="sh">מקור וראיה</span>${o.verified_at ? `<small class="muted">אומת ${dm(day10(o.verified_at))}</small>` : ''}</summary><div class="card stack tight">
      ${o.url ? `<a class="small" href="${safeHref(o.url)}" target="_blank" rel="noopener" dir="ltr">${esc(o.url.replace(/^https?:\/\//, '').slice(0, 60))}</a>` : ''}
      ${o.deadline_text ? `<div class="small"><b>מועד:</b> ${esc(o.deadline_text)}</div>` : ''}
      ${o.evidence ? `<div class="small pre"><b>ראיה:</b> ${esc(o.evidence)}</div>` : ''}
      ${o.why_us ? `<div class="small pre"><b>למה מתאים:</b> ${esc(o.why_us)}</div>` : ''}
      ${o.disqualifiers ? `<div class="small pre"><b>מה עלול לפסול:</b> ${esc(o.disqualifiers)}</div>` : ''}
      ${srcRows.map(([k, l]) => `<div class="small pre"><b>${l}:</b> ${esc(sval(SRC[k]))}</div>`).join('')}
      ${(SRC.sources_extra || []).length ? `<div class="small">${SRC.sources_extra.map(u => `<a href="${safeHref(u)}" target="_blank" rel="noopener" dir="ltr">${esc(String(u).replace(/^https?:\/\//, '').slice(0, 40))}</a>`).join(' · ')}</div>` : ''}
    </div></details>` : ''}
    <section class="sx-blk"><h5 class="sx-h5r"><span class="grow">יומן</span><button class="chip sm" data-add="note">+ הערה</button></h5>
      <div class="sx-tl">${(ev || []).map(e => `<div class="sx-ev${e.kind === 'source' ? ' muted' : ''}"><span class="sx-d">${num(dm(day10(e.at)))}</span><span class="grow small pre">${esc(evTxt(e))}</span>${e.kind === 'followup' && !e.done_at && !ro ? `<button class="chip sm" data-fud="${e.id}">בוצע</button>` : ''}${av(e.who?.full_name || 'מערכת')}</div>`).join('') || '<div class="muted small">ריק</div>'}</div></section>
  </div>`;
  const re = () => oppCard(el, id, { embedded, row: null, onDone });
  // 15/12: ציר זמן אחד — קודם האירועים של הליד (כבר נטענו), ואחר כך כל הלקוח: לידים אחרים, הצעות, אפיונים, עבודות
  if (lead && $('#otl', el)) {
    const names = Object.fromEntries([o.contact, siteMgr, finC].filter(Boolean).map(p => [p.id, first(p.name)]));
    const canDone = x => !ro && (x.k === 'call' || x.k === 'meeting') && x.opp === id && (isPartner() || x.by === me());
    // כרטיס פשוט: 3 שורות, ואז "כל ההיסטוריה (N)" פותח את ציר הזמן המלא (פתוח נשאר פתוח גם אחרי הטעינה השנייה)
    const draw = D => { TL.render($('#otl', el), TL.build(D, { names }), { self: id, canDone, complete: CL.completeSheet, onDone: re, empty: 'עוד אין פעולה מתועדת' });
      const H = $('#ohist', el), b = $('#ohall', el), n = $$('#otl .tl-r', el).length, m = $$('#otl .tlx>.tl-r', el).length; if (!H || !b) return;
      H.classList.toggle('clip', m > 3); b.hidden = H.classList.contains('open') || m <= 3; b.textContent = `כל ההיסטוריה (${n})`;
      b.onclick = () => { H.classList.add('open'); b.hidden = true; }; };
    draw({ ev: (ev || []).map(e => ({ ...e, opp_id: id })), info: {} });
    // הליד הזה: מ-opp_events_read (הבעלים רואה טקסט מלא כמו היום); השאר מציר הלקוח (מסונן לנציג)
    if (navigator.onLine) TL.loadTimeline({ client: o.client_id || null, opp: id }).then(D => { if (el.isConnected && $('#otl', el)) draw({ ...D, ev: [...(D.ev || []).filter(e => e.opp_id !== id), ...(ev || []).map(e => ({ ...e, opp_id: id }))].sort((a, b) => (b.at > a.at) - (b.at < a.at)) }); }).catch(() => {});
  }
  const after = () => { if (embedded && onDone) onDone(); else re(); };
  const upd = async (patch, msg = 'נשמר') => { const { error: e } = await sb.from('opportunities').update(patch).eq('id', id); if (e) { errToast(e, 'לא נשמר'); return false; } toast(msg, 1200, 'success'); re(); return true; };
  const h = { act: async (a, p, text) => { const res = await sendAct(id, a, p); if (explain(res, c)) { const bar = (res.ok || res.queued) && !embedded && afterSave(c, p?.next, text); if (res.ok && !bar) toast(text, 1800, 'success'); after(); } }, stage: () => after() };
  $$('.sx-hero [data-op]', el).forEach(b => b.onclick = () => handleOpt(c, b.dataset.op, h));
  // 203: כרטיס ליד — עד 3 כפתורים גלויים (data-run), השאר ב"עוד…"
  const specManual = () => specNow(id);
  const clientOkNow = isRep() && lead && !ro && !shut && o.owner_id === me() && ['quote_sent', 'discuss'].includes(s);
  const srcAsk = lead && !ro && !shut && !(issuer && isRep()) && isOpen(o) && kind !== 'intake_unverified' && (isPartner() || o.owner_id === me()) && srcMissing(o);
  const RUN = k => String(k).startsWith('op:') ? handleOpt(c, String(k).slice(3), h) : ({
    handoff: () => handoff(c, after), win: () => moveStage(c, 'won', after, okPre(okEv)), log: () => callLog(c, after), dialpick: () => CL.dialPick({ title: c.title, client_id: o.client_id, site_id: o.site_id, contact_id: o.contact_id }, id),
    clientok: () => clientOkSheet(c, after), survey: () => surveyReqSheet(c, h), noans: () => h.act('no_answer', {}, 'לא ענה · ננסה מחר'),
    tr: () => xferWhy(o) ? toast(xferWhy(o), 2600) : transferSheet([o], after), move: () => stageSheet(c, after), assign: () => assignSheet(c, h.act), pull: () => bankPull(id, o.bank_rep, bankNm, after), ret: () => bankReturn(o, nm(o.owner_id) || 'איש המכירות', after),
    deck: () => deckSheet(c, { stage: () => re() }, { contact: ct?.name || siteMgr?.name || '', phone: ct?.phone || siteMgr?.phone || '', client: o.clients?.name || '' }), spec: specManual,
    attach: () => attachSheet(o, re),
    // כרטיס פשוט: "עדכון" = גיליון השיחה (calllog) עם "שלחתי וואטסאפ", "הלקוח מאשר" (בשלב הצעה, opp_client_ok) ומקור חסר (פעם אחת)
    upd: () => callLog(c, after, { head: 'מה קרה?', waBtn: lead && !ro, extra: [...(clientOkNow ? [['הלקוח מאשר', () => clientOkSheet(c, after)]] : []), ['רק הערה, בלי שיחה', () => memoSheet(c, re)]],
      src: srcAsk ? { list: LSRC, save: v => srcFill(c, v).then(ok => ok && toast('מקור: ' + (LSRC_LBL[v] || v), 1600, 'success')) } : null }),
    memo: () => memoSheet(c, re), bg: () => memoSheet(c, re, { bg: true, was: bgOf(ev) }),   // 483
    calc: () => sheet(`<h3>הערכת מחיר</h3><div class="sx-subh">${esc(c.title)}</div><div id="ocalc"><div class="skel"></div></div><div class="row-btns sx-btns"><button class="btn ghost" data-close>סגירה</button></div>`,
      async sh => (await import('./calc2.js')).calcCard($('#ocalc', sh), { id: o.site_id }, null)),
    trial: () => import('../lib/trials.js').then(m => m.requestFromMenu(o, re)),   // 442: בקשה (נציג, נימוק) / פתיחה (שותף)
    chat: () => { const f = $('#ochatf', el), ta = $('#occ', el); if (!f || !ta) return toast(navigator.onLine ? 'השיחה לקריאה בלבד' : 'השיחה נטענת כשיש קליטה', 2400);
      f.hidden = false; f.open = true; f.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => ta.focus(), 250); },
  }[k] || (() => {}))();
  $$('[data-run]', el).forEach(b => b.onclick = () => RUN(b.dataset.run));
  // 496: אותה שורת קיצורים כמו באפיון ובפרויקט. "הצעת מחיר" פותחת את ההצעות; אחרי אפיון גם הערכת מחיר
  const toQuote = () => { const z = $('#oqz', el) || $('#oquotes', el); if (!z) return; if (z.tagName === 'DETAILS') z.open = true; z.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  if ($('#ohub', el)) import('../lib/hub.js').then(m => m.hubStrip($('#ohub', el), { opp: id }, { here: 'opp', onTo: toQuote, extra: r => r && m.specDone(r) && o.site_id && !ro ? [{ k: 'calc', ic: 'cash', t: 'הערכת מחיר', s: 'לפי האפיון', run: () => RUN('calc') }] : [] })).catch(() => {});
  if (sec === 'quote' && !embedded) setTimeout(toQuote, 350);
  // סבב הפישוט: "סגור ללא עסקה" לא ליד כפתור היציאה מהגיליון (שהיה "סגור"): היציאה = "ביטול", וסגירת הליד בקבוצה נפרדת עם קו, אחרי שאר הפעולות
  const isLoss = k => /close_lost|:lost$/.test(k), mrow = ([k, l], i) => `<button type="button" class="lrow${isLoss(k) ? ' sx-bad' : ''}" data-mi="${i}"><span class="grow"><b>${esc(l)}</b></span><span class="chev">${icon('chev', 18)}</span></button>`;
  $('#omore', el) && ($('#omore', el).onclick = () => sheet(`<h3>עוד</h3><div class="sx-subh">${esc(c.title)}</div><div class="sx-stlist">${MORE.map((x, i) => isLoss(x[0]) ? '' : mrow(x, i)).join('')}</div>
    ${MORE.some(x => isLoss(x[0])) ? `<div class="sx-stlist sx-bad-gap">${MORE.map((x, i) => isLoss(x[0]) ? mrow(x, i) : '').join('')}</div>` : ''}
    <div class="row-btns sx-btns"><button class="btn ghost" data-close>ביטול</button></div>`, (sh, close) => { $$('[data-mi]', sh).forEach(b => b.onclick = () => { close(); RUN(MORE[+b.dataset.mi][0]); }); }));
  // סבב 1: "מה הלאה?" (אין צעד הבא) ו"בוצע" (יש) — opp_act note עם next (אירוע + משימת המשך; בלי קליטה — לתור), או טיפוח / סגירה
  $('#onxgo', el) && ($('#onxgo', el).onclick = () => setNext(c, after));
  $('#onxl', el) && ($('#onxl', el).onclick = () => { const i = DAYQ.findIndex(x => x.id === id), n = i >= 0 ? DAYQ[i + 1] : null; if (n) { trackAct('sales:next'); haptic('tap'); replaceHash('#/opp/' + n.id); scrollTo(0, 0); } });
  $('#onxp', el) && ($('#onxp', el).onclick = () => { const i = DAYQ.findIndex(x => x.id === id), n = i > 0 ? DAYQ[i - 1] : null; if (n) { haptic('tap'); replaceHash('#/opp/' + n.id); scrollTo(0, 0); } });
  $('#osrc', el) && ($('#osrc', el).onclick = () => srcSheet(c, after));
  $('#odone', el) && ($('#odone', el).onclick = () => markDone(c, after));
  // 406: שירותים, נכסים, עדכון לכולם. אב שנפתח עכשיו — "פירוק לנכסים" מיד
  $('#osvc', el) && ($('#osvc', el).onclick = () => svcSheet(o, re));
  $$('#ofadd, #ofadd0', el).forEach(b => b.onclick = () => propsSheet(o, kids, re));
  $('#ofnote', el) && ($('#ofnote', el).onclick = () => famNoteSheet(o, kids, re));
  $$('#oksum [data-ks]', el).forEach(b => b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true';
    $$('#oksum [data-ks]', el).forEach(x => x.setAttribute('aria-pressed', on && x === b));
    $$('.sx-fam [data-kst]', el).forEach(a => a.hidden = on && a.dataset.kst !== b.dataset.ks);
    if (on) $('.sx-fam', el)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  if (PROPS_NEXT === id && o.is_parent && !embedded) { PROPS_NEXT = null; propsSheet(o, kids, re); }
  // שמירה מגיליון השיחה (חזרה מחיוג / "עדכון"): נספר כ"טופל", ובטלפון — "הבא 3/12" בהודעה
  OUTBACK = { el, fn: t => { if (lead && !embedded) afterSave(c, null, typeof t === 'string' && t !== 'נשמר' ? t : 'נשמר'); else handled(id); return embedded && onDone ? onDone() : re(); } }; if (!embedded) outCheck();
  $('#omove', el) && ($('#omove', el).onclick = () => stageSheet(c, after));
  $('#oassign', el) && ($('#oassign', el).onclick = () => assignSheet(c, h.act));
  $('#obpull', el) && ($('#obpull', el).onclick = () => bankPull(id, o.bank_rep, bankNm, after));
  $('#obret', el) && ($('#obret', el).onclick = () => bankReturn(o, nm(o.owner_id) || 'איש המכירות', after));
  $('#odeck', el) && ($('#odeck', el).onclick = () => deckSheet(c, { stage: () => re() }, { contact: ct?.name || siteMgr?.name || '', phone: ct?.phone || siteMgr?.phone || '', client: o.clients?.name || '' }));
  if (o.clients) import('../lib/bgnote.js').then(m => m.bgNote($('#obg', el), o.clients)).catch(() => {});   // v183 (דיווח 10/12): רקע על הלקוח בראש העסקה
  if (lead) import('../lib/trials.js').then(m => m.trialCard($('#otrial', el), { opp: o, ro, onChange: re, add: false })).catch(() => {});   // 442: שורת מצב הפיילוט (בקשה דרך ⋯ / אישור אביחי / מסקנות לקריאה)
  if (lead && $('#ofm', el)) import('../lib/forms.js').then(m => m.formsBox($('#ofm', el), 'lead', id)).catch(() => {});   // 470
  if (lead && $('#oplace', el)) { const can = !ro && !shut && (isPartner() || o.owner_id === me());   // 461: מיקום לניווט ותמונות לסוקר
    import('../lib/place.js').then(m => m.placeRow($('#oplace', el), o, { edit: can })).catch(() => {}); import('../lib/leadphotos.js').then(m => m.photoStrip($('#ophotos', el), { opp: id, add: can, title: 'תמונות לסוקר' })).catch(() => {}); }
  if (lead && !shut) import('../lib/waiting.js').then(m => m.nowStrip($('.sx-hero', el), { opp: id })).catch(() => {});   // 458: איפה זה עומד
  if (lead && isRep() && $('#osurv', el)) import('./survey-req.js').then(m => m.surveyBlock($('#osurv', el), o, { canReq: !shut && o.owner_id === me() && o.intake_status !== 'unverified', onChange: null })).catch(() => {}).finally(() => {   // 393. "אתר ואפיון" בלי תוכן (אין אתר, אין בקשה, אין שער) — מוסתר
    const z = $('#ozs', el), b = $('#osurv', el); if (z && b && !S?.length && !$('.sv-req, .sv-b, .sx-ln:not(.muted)', b) && !$(':scope > .sx-ln', z) && $('#ogate', el)?.hidden) z.hidden = true; });
  if (lead) { oppDecks($('#odecks', el), id); if (isPartner()) oppMorning($('#omq', el), id, re); oppFiles($('#ofiles', el), id); oppClass($('#oclass', el), id, re);
    oppChat($('#ochat', el), id).then(() => { const f = $('#ochatf', el), n = $$('#ochat .sx-cm', el).length; if (f && (n || $('#occ', el))) { f.hidden = false; $('#ochatn', el).textContent = n || ''; } /* דיווח 8f7b8f9a: השיחה תמיד נמצאת למי שיכול לכתוב */ }).catch(() => {}); }
  if (lead && $('#oinfo', el)) import('./leadinfo.js').then(m => m.leadInfo($('#oinfo', el), id)).catch(() => {});   // 407: "כל המידע" (מודול נפרד)
  // סבב A: ימים בשלב / דחיות / רדום (207) ו"כדי לעבור ל…" (השערים של 208 כפי שהשרת מחשב). אחרי הציור, בלי לעכב את הכרטיס
  if (lead && !shut && isOpen(o)) {
    Promise.all([ageLoad(), slipsOf([{ id, next_action: o.next_action, at: o.next_action_at }])]).then(([A, S]) => { const b = $('#oage', el), g = A?.m.get(id);
      const hx = ageBits(g, S.get(id), true);
      if (b && hx) { b.innerHTML = hx; b.hidden = false; } }).catch(() => {});
    if (!ro) gateGuide(o).then(G => { const b = $('#ogate', el); if (!b || !G || G.items.every(x => x.ok)) return;
      const no = G.items.filter(x => !x.ok), ok = G.items.filter(x => x.ok), gi = x => `<span class="sx-gi ${x.ok ? 'ok' : 'no'}${x.soft ? ' soft' : ''}"><i aria-hidden="true">${x.ok ? '✓' : '✗'}</i>${esc(x.label)}</span>`;
      b.innerHTML = `<span class="sx-gl">כדי לעבור ל${esc(G.label)}:</span> ${[...no.map(gi), ...(ok.length > 2 ? [`<span class="sx-gi ok"><i aria-hidden="true">✓</i>עוד ${num(ok.length)} מוכנים</span>`] : ok.map(gi))].join(' ')}`;
      b.setAttribute('aria-label', `כדי לעבור ל${G.label}: ` + G.items.map(x => (x.ok ? 'יש ' : 'חסר ') + x.label).join(', ')); b.hidden = false;
      const z = $('#ozs', el), m = $('#ozsm', el); if (z) z.hidden = false; if (m && no.length) m.textContent = 'חסר: ' + no.slice(0, 2).map(x => x.label).join(', '); }).catch(() => {});
  }
  $('#oorg', el) && ($('#oorg', el).onclick = () => (ro ? toast(MISS_TOAST.not_assigned, 2400) : pickOrg(o, upd, re)));
  $('#ospec', el) && ($('#ospec', el).onclick = specManual);
  $('#owon', el) && ($('#owon', el).onclick = () => handoff(c, after));
  // 202: אנשי קשר דרך contact_save / opp_set_contact (lib/contacts.js)
  const places = [o.client_id && { key: 'c:' + o.client_id, label: o.clients?.name || 'הלקוח' }, parentOrg && !isRep() && { key: 'c:' + parentOrg.id, label: parentOrg.name + ' (הקבוצה)' },
    (S || [])[0] && { key: 's:' + S[0].id, label: 'אתר · ' + S[0].name }].filter(Boolean);
  // 202b: בחירה מכל הרמות — המזמין, הקבוצה שלו, האתר ומקבל השירות בו (עם תג רמה)
  const tags = { ...(o.client_id ? { [o.client_id]: 'מזמין' } : {}), ...(parentOrg ? { [parentOrg.id]: 'קבוצה' } : {}), ...(o.site_id ? { ['s:' + o.site_id]: 'אתר' } : {}),
    ...Object.fromEntries((ENDS || []).map(x => [x.id, 'מקבל שירות'])) };
  const pickC = slot => CT.pickContact({ opp: id, slot, clientIds: [o.client_id, parentOrg?.id, ...endIds].filter(Boolean), siteId: o.site_id, tags,
    current: slot === 'main' ? o.contact_id : slot === 'site' ? o.site_contact_id : o.finance_contact_id, places: slot === 'site' ? [...places, ...(ENDS || []).map(x => ({ key: 'c:' + x.id, label: 'מקבל שירות · ' + x.name }))] : places, onSaved: re });
  const editC = slot => { const p = slot === 'main' ? o.contact : slot === 'site' ? siteMgr : finC; if (!p) return pickC(slot); CT.contactSheet(p, { opp: id, slot: p.def ? '' : slot, places, onSaved: re, onSwap: () => pickC(slot) }); };
  $('#owho', el) && ($('#owho', el).onclick = () => (o.contact ? editC('main') : CT.contactSheet({}, { opp: id, slot: 'main', places, onSaved: re })));
  $$('[data-ce]', el).forEach(r => { r.onclick = () => editC(r.dataset.ce); r.onkeydown = e => { if (e.key === 'Enter') editC(r.dataset.ce); }; });
  $$('[data-cp]', el).forEach(b => b.onclick = e => { e.stopPropagation(); pickC(b.dataset.cp); });
  $$('.sx-ln[data-ce] a', el).forEach(a => a.addEventListener('click', e => e.stopPropagation()));
  $('#ocadd', el) && ($('#ocadd', el).onclick = () => CT.contactSheet({}, { opp: id, slot: !o.contact_id ? 'main' : !o.site_contact_id ? 'site' : '', places, onSaved: re }));
  // 209: אנשים בעסקה עם תג תפקיד (lib/contacts.js). בלי 209 בשרת — נשארות שלוש השורות שלמעלה
  { const rb = $('#oren', el); if (rb) rb.onclick = () => import('../lib/rename.js').then(m => m.renameItem('opp', id, o.title)).then(v => { if (v) re(); }); }   // 479
  CT.renderOppPeople?.($('#oppl', el), { opp: id, canEdit: canC, stage: o.stage, clientIds: [o.client_id, parentOrg?.id, ...endIds].filter(Boolean), siteId: o.site_id, tags, places, payer: finC?.def ? finC : null, onChange: re,
    mine: o.owner_id === me(), slots: [o.contact_id, o.site_contact_id, o.finance_contact_id] });   // ui172: לבדיקת "קריאה בלבד" של נציג
  // איש קשר מהפרסום: נפתח לעריכה לפני שמירה (לא אומת). מקבל החלטה לא נקבע אוטומטית כאיש הקשר הראשי
  $('#ocsave', el) && ($('#ocsave', el).onclick = () => { const x = o.src?.contact || {};
    CT.contactSheet({ name: x.name || '', role: x.role || '', phone: x.phone || '', email: x.email || '', source_url: x.source_url || '' },
      { opp: id, slot: CT.guessLayer(x.role) === 'decision' ? '' : 'main', places, onSaved: re, title: 'שמירת איש קשר מהפרסום' }); });
  $('#omqp', el) && ($('#omqp', el).onclick = () => morningPick(id, re));   // 402: קישור ידני למסמך מורנינג (שותפים)
  $('#oest', el) && ($('#oest', el).onclick = async () => { const v = await ask('פוטנציאל משוער (₪, לפני מע״מ)', { value: o.est_value ?? '', optional: true }); if (v === null) return; const n = Number(String(v).replace(/[^\d.]/g, '')); upd({ est_value: v.trim() ? n : null }); });
  // 439: מבני האתר של הליד (או כל המבנים באתרים שבכרטיס) לבחירה בגיליון ההצעה
  const qCtx = x => ({ B: [...BLD.values()].filter(b => !o.site_id || b.site?.id === o.site_id).sort(bSort), sel: x ? QB.get(x.id) || [] : [] });
  $('#oq', el) && ($('#oq', el).onclick = () => (ro ? toast(MISS_TOAST.not_assigned, 2400) : quoteSheet(o, null, re, qCtx(null))));
  // 474: הצעה שחוברה לליד הלא נכון. שותף או אחראי הליד (השרת אוכף)
  $$('[data-nh]', el).forEach(b => b.onclick = () => import('../lib/quotefix.js').then(m => m.notHere(id, qs.map(x => ({ quote: x.id, t: [x.doc_no ? 'הצעה ' + x.doc_no : 'הצעה', x.amount_net != null ? nis(x.amount_net) : '', x.sent_at ? dm(day10(x.sent_at)) : ''].filter(Boolean).join(' · ') })), re)));
  // נציג: לחיצה על הצעה = הקובץ (PDF במורנינג או החוברת המעוצבת), בלי עריכה
  $$('[data-qo]', el).forEach(b => b.onclick = async () => { const x = qs.find(z => z.id === b.dataset.qo); if (!x) return;
    if (/^https:\/\//i.test(x.url || '')) return void window.open(x.url, '_blank', 'noopener');
    const u = await (await import('../lib/timeline.js')).quoteLink({ qid: x.id, path: x.file_path || '' });
    if (!u) return toast('אין קובץ מצורף להצעה הזו', 2400);
    sheet(`<h3>${esc(x.doc_no ? 'הצעה ' + x.doc_no : 'הצעה')}</h3><a class="btn primary wide" href="${esc(u)}" target="_blank" rel="noopener">לפתוח את ההצעה</a><div class="row-btns sx-btns"><button class="btn ghost" data-close>סגירה</button></div>`); });
  $$('[data-q]', el).forEach(b => b.onclick = () => (ro ? toast(MISS_TOAST.not_assigned, 2400) : quoteSheet(o, qs.find(x => x.id === b.dataset.q), re, qCtx(qs.find(x => x.id === b.dataset.q)))));
  // 438: חשבונית נשלחה ללקוח
  const invSet = async (p, msg) => { if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
    const { error } = await sb.rpc('invoice_mark_set', { p_opp: id, ...p }); if (error) return toast(errText(error, 'לא נשמר'), 3000, 'error');
    toast(msg, 1400, 'success'); re(); };
  $$('[data-inv]', el).forEach(b => b.onclick = () => { const yes = b.dataset.inv === '1'; if (yes === !!INV?.m?.sent) return;
    invSet(yes ? { p_sent: true, p_on: today() } : { p_sent: false }, yes ? 'נשלחה · ממתין לתשלום' : 'סומן: לא נשלחה'); });
  $('#oinvd', el) && ($('#oinvd', el).onchange = e => e.target.value && invSet({ p_sent: true, p_on: e.target.value, p_paid: INV.m.paid_on && INV.m.paid_on >= e.target.value ? INV.m.paid_on : null }, 'התאריך עודכן'));
  $('#oinvp', el) && ($('#oinvp', el).onclick = () => invSet({ p_sent: true, p_on: INV.m.sent_on, p_paid: INV.m.paid_on ? null : today() }, INV.m.paid_on ? 'חזר לממתין לתשלום' : 'סומן: שולם'));
  // 002b726: איש מכירות לא מכניס note ישירות ל-opp_events. הערה עוברת ב-opp_log_activity (kind=note) דרך אותו גיליון
  $$('[data-add]', el).forEach(b => b.onclick = () => logSheet(c, { act: h.act, after: re }, 'note'));
  $$('[data-fud]', el).forEach(b => b.onclick = async () => { if (lead && isOpen(o) && !ro) return markDone(c, after);   // סבב 1: "בוצע" = "מה הלאה?" (opp_follow סוגר את המשימה)
    const { error: e } = await sb.from('opp_events').update({ done_at: new Date().toISOString() }).eq('id', b.dataset.fud); if (e) return toast(errText(e, 'לא נשמר')); re(); });
}

// 201: "הלקוח מאשר" (opp_client_ok): הנציג מדווח, מוציא ההצעות מקבל push ומאשר את ההצעה. השלב לא משתנה
function clientOkSheet(c, after) {
  sheet(`<h3>הלקוח מאשר</h3><div class="sx-subh">${esc(c.title)}</div>
    <label class="field">איך אישר (רשות)<input id="cokn" maxlength="300" placeholder="למשל: במייל, בטלפון"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="cokok">שלח לאישור</button></div>`, (sh, close) => {
    $('#cokok', sh).onclick = async () => {
      if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
      const b = $('#cokok', sh); b.disabled = true;
      const r = await rpc('opp_client_ok', { p_opp: c.id, p_note: $('#cokn', sh).value.trim() || null }); b.disabled = false;
      if (r.nofn) return toast(NA, 2600);
      if (r.error) return toast(errText(r.error, 'לא נשלח'), 3000, 'error');
      if (r.data?.ok === false) return toast(r.data.missing?.[0]?.label || 'לא נשלח', 2800, 'error');
      close(); haptic('success'); toast('נשלח לאישור ההצעה', 1800, 'success'); after?.();
    };
  });
}

// סיור אפיון = בקשה אחת לתפעול (db/188 opp_act request_survey). 203: גם "קבע סיור אפיון" מהתור מגיע לכאן — התיאום, המועד והסוקר אצל תפעול.
// שני שדות רשות: "מתי נוח ללקוח" ו"תנאי גישה". נשמרים כ"הערות לאפיון" של האתר (site_briefs, brief) בשורות עם תווית,
// כך שהם מוצגים לתפעול במסך האתר ובבית של מנהל התפעול (home.js surveyAsks). בלי שינוי שרת
const SV_WHEN = 'מתי נוח ללקוח', SV_ACC = 'תנאי גישה';
const svBrief = ({ when, access } = {}) => [when && `${SV_WHEN}: ${when}`, access && `${SV_ACC}: ${access}`].filter(Boolean).join('\n');
async function requestSurvey(c, S) {
  if (!navigator.onLine) return { ok: false, msg: 'דורש קליטה' };
  const br = svBrief(S);
  const { data, error } = await sb.rpc('opp_act', { p_opp: c.id, p_action: 'request_survey', p_payload: { ck: uid(), ...(br ? { brief: br } : {}) } });
  if (error) return { ok: false, msg: errText(error, 'לא נשלח') };
  if (data?.ok === false) { const m = data.missing || []; return { ok: false, msg: m.map(x => SURVEY_MISS[x?.code || x] || x?.label || x?.code).join(' · ') || 'לא נשלח' }; }
  return { ok: true, data, dup: !!data?.survey?.dup, slug: data?.survey?.slug };
}
// 393: "בקש אפיון" = תאריך + שעה + הערה, לאישור טל (survey-req.js). שרת בלי 393 → הגיליון הקודם (בקשה לתפעול בלי מועד)
async function surveyReqSheet(c, h) {
  const { data: has } = await sb.rpc('survey_req_count').then(r => r, () => ({ data: null }));
  if (has !== null && has !== undefined) return import('./survey-req.js').then(m => m.requestSheet({ id: c.id, title: c.title }, () => h.stage?.('סיור אפיון: עבר לתפעול')));
  return surveyReqSheetOld(c, h);
}
async function surveyReqSheetOld(c, h) {
  if (!navigator.onLine) return toast('סיור אפיון דורש קליטה', 2400, 'error');
  const { data: o } = await sb.from('opportunities').select(OPP_COLS + ',clients!opportunities_client_id_fkey(name),contact:contact_id(name,phone),sites(name,address)').eq('id', c.id).maybeSingle();
  if (!o) return toast('ההזדמנות לא נמצאה', 2400, 'error');
  const sc = o.site_contact_id ? (await sb.from('contacts').select('name,phone').eq('id', o.site_contact_id).maybeSingle()).data : null;
  const k = sc || o.contact || o.src?.contact || {};
  const cl = o.clients?.name || (typeof o.src?.client_pending === 'string' ? o.src.client_pending : '');
  // טופס ליד חדש שומר "אתר או כתובת" ב-sites.name (address ריק): בלי כתובת — שם האתר
  const adr = String(o.sites?.address || o.src?.address || o.src?.asset || o.sites?.name || '').trim();
  const L = [['לקוח', esc(cl)], ['איש קשר', [esc(k.name || ''), k.phone ? `<bdi dir="ltr" class="mono">${esc(k.phone)}</bdi>` : ''].filter(Boolean).join(' · ')], ['כתובת', esc(adr)], ['שירות', esc(o.service || '')]];
  sheet(`<h3>סיור אפיון</h3><div class="muted small">${esc(short(o.title))} · לתפעול · מועד וסוקר נקבעים שם</div>
    <div class="sx-blk">${L.map(([l, v]) => `<div class="sx-ln"><span class="grow muted">${l}</span>${v ? `<b>${v}</b>` : '<span class="muted">לא צוין</span>'}</div>`).join('')}</div>
    <label class="field">${SV_WHEN} (רשות)<input id="rsw" maxlength="200" placeholder="למשל: בקרים, לא בימי שישי" autocomplete="off"></label>
    <label class="field">${SV_ACC} (רשות)<input id="rsa" maxlength="300" placeholder="חניה, אישור כניסה, גג, מפתח" autocomplete="off"></label>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="rsok">שלח לתפעול</button></div>`, (sh, close) => {
    $('#rsok', sh).onclick = async () => {
      const b = $('#rsok', sh); b.disabled = true;
      const r = await requestSurvey(c, { when: $('#rsw', sh).value.trim(), access: $('#rsa', sh).value.trim() });
      b.disabled = false;
      if (!r.ok) return toast(r.msg, 3000, 'error');
      close();
      toast(r.dup ? 'הבקשה לסיור אפיון כבר אצל תפעול' : 'סיור אפיון: הבקשה נשלחה לתפעול', 4200, 'success');
      if (r.slug) { const a = document.createElement('a'); a.className = 'undo'; a.href = '#/site/' + encodeURIComponent(r.slug); a.textContent = 'לאתר'; $('#toast').append(a); }
      h.stage?.('סיור אפיון: נשלח לתפעול');
    };
  });
}

async function createProject(o, eng, then = null) {
  const { data, error } = await sb.rpc('opp_create_project', { o: o.id, engagement: eng });
  if (error) { toast(errText(error, 'הפרויקט לא נפתח')); return false; }
  if (then) await then(data);   // rc184: סימון פיילוט בתחילת עבודה על הפרויקט שנפתח
  toast(eng === 'פיילוט' ? 'נפתח פרויקט פיילוט' : 'נפתח פרויקט בתפעול', 2200, 'success');
  location.hash = '#/p/' + data; return true;
}
async function pickOrg(o, upd, re) {
  if (!isRep()) return pickOrder(o, upd);   // 202b: שותף — מזמין מתוך קבוצות / חברות, חברה חסרה בשורה אחת
  const { data: cl } = await sb.from('clients').select('id,name').order('name').limit(1000);
  sheet(`<h3>לקוח משלם</h3><label class="field">שם<input id="pgo" list="pgol" autocomplete="off" value="${esc(o.clients?.name || '')}"><datalist id="pgol">${(cl || []).map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label>
    <small class="muted">שם שלא קיים: נפתח ארגון חדש</small><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pgok">שמירה</button></div>`, (sh, close) => {
    $('#pgok', sh).onclick = async () => { const n = $('#pgo', sh).value.trim(); if (!n) return;
      let c = (cl || []).find(x => x.name.trim() === n);
      // איש מכירות (db/188): בלי כתיבה ישירה ללקוחות. rep_lead_client מקשר לקוח שהוא רואה, אחרת השם ממתין לשותף
      if (isRep()) { if (!navigator.onLine) return toast('דורש קליטה', 2400, 'error');
        const { data, error } = await sb.rpc('rep_lead_client', { p_opp: o.id, p_name: n });
        if (error) return toast(errText(error, 'לא נשמר'));
        if (data?.ok === false) return toast((data.missing || []).map(m => m.label || m.code).join(', ') || 'לא נשמר');
        close(); toast(data?.linked ? 'הלקוח שויך' : 'נשמר · שותף יקשר את הלקוח', 2400, 'success'); return re(); }
      if (!c) { const { data, error } = await sb.from('clients').insert({ name: n }).select('id').single(); if (error) return toast(errText(error, 'לא נשמר')); c = data; }
      close(); upd({ client_id: c.id }, 'הארגון עודכן'); };
  });
}
// 202b: המזמין = client_id (החברה שמוציאה הזמנה ומקבלת חשבונית). אתר שנבחר כאן מביא את החברה שלו
async function pickOrder(o, upd) {
  const CT = await import('../lib/contacts.js');
  let pick = null;
  sheet(`<h3>מזמין</h3><label class="field">חברה או קבוצה<input id="pgo" value="${esc(o.clients?.name || '')}" placeholder="שם החברה"></label>
    <small class="muted">החברה שמוציאה את הזמנת העבודה ומקבלת את החשבונית</small><div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="pgok">שמירה</button></div>`, (sh, close) => {
    CT.orgField($('#pgo', sh), { kinds: ['group', 'company', 'site'], add: 'company', onPick: x => { pick = x?.client || null; } });
    $('#pgok', sh).onclick = () => { if (!pick) return toast('בחרו מהרשימה, או "חברה חדשה"'); close(); upd({ client_id: pick.id }, 'המזמין עודכן'); };
  });
}
// הצעה שנרשמה ידנית (עד שמורנינג נמשך ישירות). 203: גלוי רק סכום, תאריך ומצב; מספר מסמך, תוקף, קישור והערה ב"עוד פרטים". "נשלחה" מנסה לקדם ל"הצעה נשלחה" דרך השער.
// שדות ההצעה = כתיבה ישירה (RLS). "אושרה" לא נכתבת ישירות: היא חלק משער "הצעה אושרה" (opp_set_stage won עם ראיה), ולכן עוברת לשם
// סבב הפישוט: הצעה חדשה = סכום + מספר במורנינג + תאריך. "סטטוס" לא נשאל (נשלחה), ומספר המסמך כאן ולא בגיליון שער שני אחרי השמירה
function quoteSheet(o, x, re, ctx = null) {
  if (isRep()) return toast(MISS_TOAST.quotes_avihai_only, 2400, 'light');   // db/190: קריאה בלבד
  x = x || { status: 'sent', sent_at: today() };
  const lead = (o.type || 'lead') === 'lead', PRE = ['new', 'contact', 'survey_wait', 'spec_done', 'sub_quote', 'pilot_done'];
  sheet(`<h3>${x.id ? 'הצעת מחיר' : 'הצעה חדשה'}</h3>
    <label class="field">סכום לפני מע״מ<input id="qa" inputmode="decimal" dir="ltr" value="${x.amount_net ?? ''}"></label>
    ${x.id ? '' : `<label class="field">מספר ההצעה במורנינג<input id="qn" inputmode="numeric" value="" dir="ltr" autocomplete="off"></label>`}
    <label class="field">נשלחה<input type="date" id="qs" value="${day10(x.sent_at)}"></label>
    ${ctx?.B?.length ? `<div class="field" id="qbw">מבנים בהצעה<div class="chips" id="qb" role="group" aria-label="מבנים בהצעה, אפשר כמה">${ctx.B.map(b => `<button type="button" class="chip" data-b="${b.id}" aria-pressed="${(x.id ? ctx.sel : ctx.B.length === 1 ? [b.id] : []).includes(b.id)}">${esc(b.name || b.code || 'מבנה')}</button>`).join('')}</div></div>` : ''}
    ${x.id && !lead ? `<div class="chips" id="qst">${Object.entries(QST).filter(([k]) => k !== 'approved' || lead || x.status === 'approved').map(([k, l]) => `<button type="button" class="chip" data-s="${k}" aria-pressed="${x.status === k}">${l}</button>`).join('')}</div>` : ''}
    <details class="fold" id="qmore"${x.valid_until || x.url || (x.id && x.doc_no) || x.note ? ' open' : ''}><summary><span class="small muted">עוד פרטים</span></summary><div class="stack">
      ${x.id ? `<label class="field">מס׳ מסמך<input id="qn" value="${esc(x.doc_no || '')}" dir="ltr"></label>` : ''}
      <label class="field">בתוקף עד<input type="date" id="qv" value="${x.valid_until || ''}"></label>
      <label class="field">קישור (חשבונית ירוקה)<input id="qu" value="${esc(x.url || '')}" dir="ltr"></label>
      <label class="field">הערה<input id="qno" value="${esc(x.note || '')}"></label></div></details>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="qok">שמירה</button></div>`, (sh, close) => {
    let st = x.status, bsel = new Set($$('#qb [data-b]', sh).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.b));
    const b0 = [...bsel].sort().join();
    $$('#qb [data-b]', sh).forEach(b => b.onclick = () => { const on = !bsel.has(b.dataset.b); on ? bsel.add(b.dataset.b) : bsel.delete(b.dataset.b); b.setAttribute('aria-pressed', on); });
    $$('#qst [data-s]', sh).forEach(b => b.onclick = () => { st = b.dataset.s; $$('#qst [data-s]', sh).forEach(y => y.setAttribute('aria-pressed', y === b)); });
    $('#qok', sh).onclick = async () => {
      if (!navigator.onLine) return toast('שמירת הצעה דורשת קליטה', 2400, 'error');
      const a = $('#qa', sh).value.replace(/[^\d.]/g, '');
      const appr = lead && st === 'approved' && x.status !== 'approved';   // אישור: נשמרת כנשלחה, והאישור עצמו בשער עם ראיה
      const rw = { opp_id: o.id, amount_net: a ? Number(a) : null, sent_at: $('#qs', sh).value || null, valid_until: $('#qv', sh).value || null, status: appr ? (x.id ? x.status : 'sent') : st, doc_no: $('#qn', sh).value.trim() || null, url: $('#qu', sh).value.trim() || null, note: $('#qno', sh).value.trim() || null, updated_at: new Date().toISOString() };
      const { data: qrow, error } = x.id ? await sb.from('opp_quotes').update(rw).eq('id', x.id).select('id').maybeSingle() : await sb.from('opp_quotes').insert(rw).select('id').single();
      if (error) return errToast(error, 'לא נשמר');
      // 439: מבנים בהצעה (רק כשהבחירה השתנתה)
      const qid = x.id || qrow?.id;
      if (ctx?.B?.length && qid && [...bsel].sort().join() !== b0) { const { error: be } = await sb.rpc('quote_buildings_set', { p_quote: qid, p_buildings: [...bsel] });
        if (be) toast(errText(be, 'ההצעה נשמרה · המבנים לא נשמרו'), 3000, 'error'); }
      await sb.from('opp_events').insert({ opp_id: o.id, kind: 'quote', body: `${x.id ? 'הצעה עודכנה' : 'הצעה נרשמה'}: ${a ? nis(a) : ''} · ${QST[rw.status]}` });
      close();
      const toSent = lead && (['sent', 'waiting'].includes(rw.status)) && PRE.includes(norm(o));
      if (toSent && !(await moveStage(ctxOf(o), 'quote_sent', null)) && appr) return re();
      if (appr) return moveStage({ ...ctxOf(o), stage: toSent ? 'quote_sent' : o.stage }, 'won', re);
      re(); };
  });
}

// בתיק הלקוח / החברה (db/202): ההזדמנויות של הארגון וכל הלקוחות שתחתיו, עם ההצעה האחרונה. ids = מערך (או מזהה אחד)
// 202b: siteIds — גם לידים באתרים של הקבוצה / החברה שהמזמין בהם אחר
export async function clientOpps(box, ids, names = {}, siteIds = []) {
  if (!isAdmin() || !box) return;
  const L = [].concat(ids || []);
  const { data } = await sb.from('opportunities').select(SEL + ',opp_quotes(amount_net,status,sent_at)').or([`client_id.in.(${L.join(',')})`, siteIds.length ? `site_id.in.(${siteIds.join(',')})` : ''].filter(Boolean).join(',')).order('created_at', { ascending: false });
  if (!(data || []).length) { box.innerHTML = ''; return; }
  const q = o => (o.opp_quotes || []).filter(x => x.status !== 'draft').sort((a, b) => String(b.sent_at || '').localeCompare(a.sent_at || ''))[0];
  const right = o => { const x = q(o); return x?.amount_net != null && !isRep() ? `<span class="sx-amt">${amt(x.amount_net)}</span>` : ''; };
  const quoted = data.filter(q).length;
  const one = new Set(data.map(o => o.owner_id || '')).size === 1;   // declutter r2: כולם של אותו בעלים → השם לא חוזר בכל שורה
  const R = data.map(o => row({ ...o, clients: null, owner: one ? null : o.owner }, right(o) ? right(o) + `<span class="pill ${stTone(o)}">${esc(stName(o))}</span>` : '', L.length > 1 && o.client_id !== L[0] && names[o.client_id] ? [names[o.client_id]] : []));   // declutter: שם הלקוח כבר בכותרת התיק
  box.innerHTML = `<section class="stack cl-opps"><div class="sh-row"><h3 class="sh grow">לידים והצעות</h3><span class="count">${data.length}</span>${quoted ? `<small class="muted">${quoted} עם הצעה</small>` : ''}</div><div class="list">${R.slice(0, 5).join('')}</div>${R.length > 5 ? `<details class="fold"><summary><span class="small muted">עוד ${R.length - 5}</span></summary><div class="list">${R.slice(5).join('')}</div></details>` : ''}</section>`;
}
