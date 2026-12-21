// מעקב פעילות: פתיחה, כניסה, מעבר מסכים, ודופק "מחובר עכשיו" כל דקה. מזהים (uuid) לא נשמרים — רק סוג המסך.
import { sb, state, syncPush } from './core.js';

const device = () => {
  const u = navigator.userAgent, os = /iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'אחר';
  const inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `${os} · ${inst ? 'מותקנת' : 'דפדפן'}`;
};
let ver = '';
const getVer = async () => { if (!ver) try { ver = ((await caches.keys()).find(k => k.startsWith('edrone-field-v')) || '').replace('edrone-field-', ''); } catch { /* */ } return ver; };
const norm = h => h.replace(/^#\/?/, '').split('/').slice(0, 2).map(s => /^[0-9a-f-]{20,}$/i.test(s) || /^\d+$/.test(s) ? ':id' : s).join('/') || 'בית';

export async function track(kind, route = null) {
  if (!state.user || !navigator.onLine) return;
  try { await sb.from('app_events').insert({ user_id: state.user.id, kind, route, ver: await getVer(), device: device() }); } catch { /* */ }
}
// מדידת הקשות (db/204): שם פעולה קצר בלבד — בלי פרטים אישיים, בלי מזהים ובלי טקסט חופשי. לא מחכים לתשובה
const ACT = /^[a-z0-9:_-]{1,40}$/;
export function act(name) { if (ACT.test(name || '')) track('act', name); }
let last = '', lastAt = 0;
export function view() {
  const r = norm(location.hash); if (r === last && Date.now() - lastAt < 30000) return;
  last = r; lastAt = Date.now(); track('view', r);
}
let started = false, hiddenAt = 0;
export function startTracking(kind = 'open') {
  if (started) return; started = true;
  track(kind); view();
  if (/[?&]src=push\b/.test(location.search)) { act('push:open'); try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* */ } }
  addEventListener('hashchange', view);
  const beat = async () => { if (document.visibilityState !== 'visible' || !state.user) return; try { await sb.rpc('touch', { ver: await getVer(), device: device() }); } catch { /* */ } };
  beat(); setInterval(beat, 60000); syncPush();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    beat(); if (hiddenAt && Date.now() - hiddenAt > 5 * 60000) { track('open'); syncPush(); }   // חזר לאפליקציה אחרי הפסקה = פתיחה
  });
}
