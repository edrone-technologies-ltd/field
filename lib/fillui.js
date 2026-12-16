// משותף ל-#/fill ול-#/lists (410): סגנון, Toast עם "ביטול", וגיליון חיפוש
import { $, $$, esc, sheet, haptic } from './core.js';

export const nb = v => `<bdi dir="ltr">${esc(v)}</bdi>`;
export const dmy = s => s ? `${+s.slice(8, 10)}.${+s.slice(5, 7)}${s.slice(0, 4) === String(new Date().getFullYear()) ? '' : '.' + s.slice(2, 4)}` : '';
export const missTxt = d => (d?.missing || []).map(m => m.label || m.code).join(' · ') || 'לא נשמר';
export const wide = () => document.body.classList.contains('ws');

export function toastUndo(text, fn, ms = 6000) {
  const e = $('#toast'); clearTimeout(toastUndo.h);
  e.innerHTML = `<span class="df-tt">${esc(text)}</span><button type="button" class="df-undo">ביטול</button>`; e.hidden = false; haptic('success');
  e.querySelector('.df-undo').onclick = () => { e.hidden = true; fn(); };
  // toast() אחר שנכנס באמצע מחליף את התוכן: אז הטיימר הזה לא נוגע בו
  const mine = e.firstChild; toastUndo.h = setTimeout(() => { if (e.firstChild === mine) e.hidden = true; }, ms);
}

// rows: [{id, t, s?, hit?}] או פונקציה אסינכרונית של טקסט החיפוש. add: {t, fn(text)}
export function searchSheet(title, { rows, ph = 'חיפוש', empty = 'לא נמצא', add = null, onPick }) {
  sheet(`<h3>${esc(title)}</h3><input type="search" class="df-in" id="dfq" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off"><div class="df-pick" id="dfl"><div class="df-sk"></div><div class="df-sk"></div><div class="df-sk"></div></div>`, (s, close) => {
    const L = $('#dfl', s), q = $('#dfq', s); let seq = 0, tm = 0;
    const draw = async () => {
      const my = ++seq, t = q.value.trim(); let R;
      try { R = typeof rows === 'function' ? await rows(t) : rows.filter(r => !t || (r.t + ' ' + (r.s || '')).includes(t)).slice(0, 60); }
      catch { if (my === seq && L.isConnected) L.innerHTML = '<div class="df-none">לא נטען</div>'; return; }
      if (my !== seq || !L.isConnected) return;
      L.innerHTML = R.map((r, i) => `<button type="button" class="df-po" data-i="${i}"><span class="grow"><b>${esc(r.t)}</b>${r.s ? `<small>${r.sh || esc(r.s)}</small>` : ''}</span>${r.hit ? '<span class="pill ok">מתאים</span>' : ''}</button>`).join('') || (add && t ? '' : `<div class="df-none">${esc(empty)}</div>`);
      if (add && t && !R.some(r => r.t === t)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'df-po'; b.innerHTML = `<span class="grow">${esc(add.t)}: <b>${esc(t)}</b></span>`; b.onclick = async () => { b.disabled = true; const r = await add.fn(t); b.disabled = false; if (r) { close(); onPick(r); } }; L.append(b); }
      $$('[data-i]', L).forEach(b => b.onclick = () => { close(); onPick(R[+b.dataset.i]); });
    };
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(draw, typeof rows === 'function' ? 250 : 0); };
    draw(); if (wide()) q.focus();
  });
}

if (!$('#dfcss')) { const st = document.createElement('style'); st.id = 'dfcss'; st.textContent = `
.df{display:flex;flex-direction:column;gap:var(--s5,20px)}
.df .phead{margin:0}.df .phead.sticky{margin:0 -16px}.df-h1n{font-family:var(--f-mono);font-weight:500;color:var(--muted);font-size:var(--t-h2);margin-inline-start:auto}
.df-g{display:flex;flex-direction:column;gap:8px}.df-g .sh{color:var(--muted);font-size:var(--t-meta);font-weight:600;font-family:inherit;padding-inline:4px}
.df-l{background:var(--card);border-radius:var(--r-lg);box-shadow:var(--sh-card,none);overflow:hidden}
.df .df-l>*+*{border-top:1px solid var(--hair)}
.df-a{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 16px;width:100%;border:0;background:transparent;color:var(--ink);font:inherit;text-align:start;text-decoration:none;cursor:pointer}
.df-a .grow{min-width:0}.df-a b{font-weight:500;overflow-wrap:anywhere}.df-a small{display:block;color:var(--muted);font-size:var(--t-meta);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.df-a .n{font-family:var(--f-mono);font-weight:600;font-size:1rem}.df-a .chev{color:var(--muted);display:grid}
.df-a.on{background:var(--surface-2)}.df-a.fix{color:var(--muted);cursor:default}
.df-r{display:flex;align-items:flex-start;position:relative}
.df-r.open{background:var(--surface-2)}
.df-ck{flex:none;width:48px;height:60px;display:grid;place-items:center;border:0;background:transparent;cursor:pointer;padding:0;color:var(--bg)}
.df-ck i{width:22px;height:22px;border-radius:50%;border:1.5px solid var(--muted);display:grid;place-items:center}.df-ck i svg{opacity:0}
.df-ck[aria-checked=true] i{background:var(--ink);border-color:var(--ink)}.df-ck[aria-checked=true] i svg{opacity:1}
.df-rb{flex:1;min-width:0;padding-inline:16px}.df-ck+.df-rb{padding-inline-start:0}
.df-t{display:flex;align-items:center;gap:8px;width:100%;min-height:60px;padding:8px 0;border:0;background:transparent;color:var(--ink);font:inherit;text-align:start;cursor:pointer}
.df-t b{display:block;font-weight:600;font-size:var(--t-b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.df-t .grow{min-width:0}
.df-t small{display:block;color:var(--muted);font-size:var(--t-meta);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.df-t .chev{color:var(--muted);display:grid;transform:rotate(-90deg)}
.df-r.open .df-t{cursor:default}.df-r.open .df-t b{white-space:normal;overflow-wrap:anywhere}.df-r.open .df-t .chev{display:none}
.df-f{display:flex;flex-wrap:wrap;gap:8px;padding:0 0 12px;align-items:center}
.df-f .was{flex:1 1 100%;margin:0;font-size:.92rem;overflow-wrap:anywhere}
.df .df-f .chip,#sheet .df-chips .chip{min-height:44px;border-radius:12px;font-size:.92rem;display:inline-flex;align-items:center}
.df .df-f .chip{background:var(--card)}
#sheet .df-chips{display:flex;flex-wrap:wrap;gap:8px}#sheet .df-chips .chip[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink);font-weight:600}
.df-q{border:0;background:transparent;color:var(--muted);font:inherit;font-size:.92rem;min-height:44px;padding:0 10px;cursor:pointer;display:inline-flex;align-items:center;text-decoration:none}
.df-q.lnk{margin-inline-start:auto;padding-inline-end:0}
.df-in{min-height:46px;border-radius:12px;border:1px solid var(--line);background:var(--bg-2);color:var(--ink);font:inherit;font-size:1rem;padding:0 12px;min-width:0}
textarea.df-in{padding:12px;min-height:200px;line-height:1.5;resize:vertical;width:100%}#sheet input.df-in{width:100%}
.df-f .df-in{flex:1 1 130px}.df-f .df-in.w{flex:1 1 100%}.df-f .btn{min-height:46px}
.df-err{flex:1 1 100%;color:var(--red,var(--bad));font-size:.9rem;margin:0}.df-rb>.df-err{padding:0 0 12px}
.df-bar0{display:flex;align-items:center;gap:8px;min-height:48px}.df-bar0 .df-in{flex:1}.df-all{display:flex;align-items:center;border:0;background:transparent;color:var(--ink);font:inherit;cursor:pointer;padding:0;padding-inline-end:12px}
.df-all .df-ck{height:48px}
.bar.df-sel{align-items:center;justify-content:flex-start}.bar.df-sel .grow{font-size:1rem}.bar.df-sel .btn.primary{flex:0 1 auto;max-width:none;min-height:var(--tap-lg,52px);padding-inline:24px}
.bar.df-sel .hbtn{flex:none;width:48px;height:48px}
body:has(.bar.df-sel) #app{padding-bottom:120px}body:has(.bar.df-sel) .toast{bottom:calc(100px + var(--safe-b))}
.df-sk{height:56px;background:linear-gradient(90deg,var(--surface-2),var(--card),var(--surface-2))}
.df-none{padding:24px 16px;text-align:center;color:var(--muted)}
.df-pick{display:flex;flex-direction:column;margin-top:10px;max-height:56vh;overflow-y:auto}
.df-po{display:flex;align-items:center;gap:8px;min-height:54px;padding:8px 4px;border:0;border-bottom:1px solid var(--hair);background:transparent;color:var(--ink);font:inherit;text-align:start;cursor:pointer;width:100%}
.df-po b{font-weight:600;overflow-wrap:anywhere}.df-po small{display:block;color:var(--muted);font-size:var(--t-meta)}
.df-nm{margin:0;padding:0;list-style:none;color:var(--muted);font-size:.92rem}.df-nm li{padding:3px 0;overflow-wrap:anywhere}
.df-ss{display:flex;flex-direction:column;gap:14px}
.df-fold summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;color:var(--muted);list-style:none;padding-inline:4px}.df-fold summary::-webkit-details-marker{display:none}
.df-fold summary .chev{display:grid;transform:rotate(-90deg)}.df-fold[open] summary .chev{transform:rotate(90deg)}
.df-mv{display:flex;flex:none}.df-mv button{width:44px;height:44px;border:0;background:transparent;color:var(--ink);cursor:pointer;display:grid;place-items:center}.df-mv button:disabled{opacity:.25}
.df-plus{display:grid;width:28px;height:28px;border-radius:50%;place-items:center;background:var(--lime);color:#0D1116}
.df-done{display:flex;flex-direction:column;align-items:center;gap:16px;padding:40px 16px;text-align:center}.df-done b{font-size:1.1rem}
.toast:has(.df-undo){display:flex;align-items:center;gap:4px;padding-block:2px;padding-inline-end:6px}.toast[hidden]{display:none}
.df-undo{pointer-events:auto;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;min-height:44px;padding:0 12px;cursor:pointer}
.df-tt{overflow-wrap:anywhere}
.df-out{transition:opacity .16s,transform .16s;opacity:0;transform:translateX(12px)}
#dfp .df-in{background:var(--card)}#dfp{max-width:760px;margin:0 auto;padding:18px 28px 80px}#dfp.n{max-width:640px}
body.ws .md-list.df{gap:18px}
@media (prefers-reduced-motion:reduce){.df-out{transition:none}}
.df [disabled]{opacity:.5}
`; document.head.append(st); }
