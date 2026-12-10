// הודעה ללקוח = טיוטה בלבד (rc189). המערכת מנסחת, האדם עורך ושולח בעצמו מהטלפון, ורק אז מסמן "נשלח".
// שום דבר לא יוצא ללקוח לבד: אין כאן קריאה לשרת שולח. onSent נקרא רק אחרי לחיצה מפורשת על "נשלח".
import { $, esc, sheet, toast } from './core.js';
import { shareLink, shareFile } from './share.js';

// draftSend({ title, text, url?, file?: () => Promise<Blob|File>, fileName?, onSent(via) })
// via: 'link' (נשלח טקסט / קישור) או 'pdf' (נשלח קובץ)
export function draftSend({ title, text, url = '', file = null, fileName = 'E-Drone.pdf', alt = null, onSent }) {
  return new Promise(res => {
    let done = false;
    sheet(`<h3>${esc(title)}</h3>
      <textarea id="cmtxt" rows="5" dir="rtl">${esc(text)}</textarea>
      ${url ? `<div class="small muted cm-url"><bdi dir="ltr">${esc(url)}</bdi></div>` : ''}
      <div class="row-btns" id="cmgo"><button class="btn ghost" id="cmc">ביטול</button><button class="btn primary" id="cms">${file ? 'שיתוף הקובץ' : 'שיתוף'}</button></div>
      ${alt ? `<button class="btn ghost block" id="cmalt">${esc(alt.label)}</button>` : ''}
      <div class="row-btns" id="cmok" hidden><button class="btn ghost" id="cmno">עוד לא</button><button class="btn primary" id="cmyes">נשלח</button></div>`, (sh, cls) => {
      const asked = () => { $('#cmgo', sh).hidden = true; const a = $('#cmalt', sh); if (a) a.hidden = true; $('#cmok', sh).hidden = false; };
      $('#cmc', sh).onclick = () => { cls(); res(null); };
      $('#cms', sh).onclick = async e => {
        const b = e.currentTarget; if (b.disabled) return; b.disabled = true;
        const t = $('#cmtxt', sh).value.trim();
        try {
          if (file) await shareFile(await file(), fileName, title, t, { btn: b, link: url });
          else if (url) await shareLink(url, title, t);
          else if (navigator.share) { try { await navigator.share({ title, text: t }); } catch (x) { if (x?.name === 'AbortError') return; throw x; } }
          else { await navigator.clipboard.writeText(t); toast('ההודעה הועתקה'); }
          asked();
        } catch (er) { toast(er?.message || 'השיתוף לא נפתח'); } finally { b.disabled = false; }
      };
      const a = $('#cmalt', sh); if (a) a.onclick = async () => { a.disabled = true; try { if (await alt.run()) { cls(); res(null); } } finally { a.disabled = false; } };
      $('#cmno', sh).onclick = () => { cls(); res(null); };
      $('#cmyes', sh).onclick = async e => {
        if (done) return; done = true; e.currentTarget.disabled = true;
        try { await onSent?.(file ? 'pdf' : 'link', $('#cmtxt', sh).value.trim()); cls(); res(file ? 'pdf' : 'link'); }
        catch (er) { done = false; e.currentTarget.disabled = false; toast(er?.message || 'לא נשמר — נסו שוב'); }
      };
    });
  });
}
