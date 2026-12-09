// הקלטה קולית לשדה טקסט (עברית). כפתור מיקרופון אחרי השדה; מדברים, והטקסט נוסף לסוף השדה.
// בלי תמיכה בדפדפן (Firefox, חלק מ-WebView) — לא מוצג כלום. משותף לאפיון (specs.js) ולתיעוד שיחה (sales.js).
import { icon, toast } from './core.js';

const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const micOk = () => !!SR();

export function addMic(t) {
  const R = SR();
  if (!R || !t) return null;
  const mic = document.createElement('button'); mic.type = 'button'; mic.className = 'chip sm vmic';
  mic.innerHTML = icon('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3', 16); mic.setAttribute('aria-label', 'הקלטה');
  t.insertAdjacentElement('afterend', mic);
  mic.onclick = () => { try { const r = new R(); r.lang = 'he-IL'; r.interimResults = false; mic.classList.add('on');
    r.onresult = e => { const x = [...e.results].map(z => z[0].transcript).join(' '); t.value = (t.value ? t.value.trimEnd() + ' ' : '') + x;
      if (typeof t.oninput === 'function') t.oninput({ target: t }); else t.dispatchEvent(new Event('input', { bubbles: true })); };
    r.onend = () => mic.classList.remove('on'); r.onerror = () => { mic.classList.remove('on'); toast('ההקלטה לא זמינה כרגע'); }; r.start(); } catch { toast('ההקלטה לא זמינה כרגע'); } };
  return mic;
}
