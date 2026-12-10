// ויזואליזציה קטנה בלי ספרייה (עיצוב v6, 09/12/2026): קו מגמה, עמודות וטבעת התקדמות.
// מחזיר מחרוזת SVG. עובד באופליין, צבעים מהטוקנים (לא ליים: הליים שמור לפעולה האחת במסך).
// כללים: סדרה אחת לכל גרף (בלי מקרא), בלי צירים ורשת, ציר הזמן משמאל לימין גם ב-RTL, ולכל גרף טקסט חלופי.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nums = a => (a || []).map(Number).filter(Number.isFinite);
const r1 = n => Math.round(n * 10) / 10;
const box = (w, h, label, cls, body, stretch = false) =>
  `<svg class="viz ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"${stretch ? ' preserveAspectRatio="none"' : ''}><title>${esc(label)}</title>${body}</svg>`;

// קו מגמה: הנקודה האחרונה מודגשת. values לפי סדר כרונולוגי (הישן משמאל)
export function spark(values, { w = 120, h = 36, label = '', area = true } = {}) {
  const v = nums(values); if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), pad = 3, span = hi - lo || 1;
  const pts = v.map((y, i) => [r1(pad + i * (w - 2 * pad) / (v.length - 1)), r1(h - pad - (y - lo) * (h - 2 * pad) / span)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join('');
  const [lx, ly] = pts[pts.length - 1];
  const fill = area ? `<path d="${d}L${lx} ${h}L${pts[0][0]} ${h}Z" class="viz-area"/>` : '';
  return box(w, h, label || `מגמה: ${v[0]} עד ${v[v.length - 1]}`, 'viz-spark',
    `${fill}<path d="${d}" class="viz-line" fill="none" vector-effect="non-scaling-stroke"/><circle cx="${lx}" cy="${ly}" r="3" class="viz-dot"/>`, false);
}

// עמודות: hi = אינדקס העמודה המודגשת (ברירת מחדל: האחרונה, למשל "היום"). labels אופציונלי (מתחת לעמודות)
export function bars(values, { w = 160, h = 48, hi = -1, labels = null, label = '' } = {}) {
  const v = (values || []).map(x => Math.max(0, Number(x) || 0)); if (!v.length) return '';
  const top = Math.max(...v) || 1, gap = 2, bw = (w - gap * (v.length - 1)) / v.length, lh = labels ? 14 : 0, ch = h - lh;
  const on = hi < 0 ? v.length + hi : hi;
  const rects = v.map((y, i) => {
    const bh = y ? Math.max(3, r1(y / top * (ch - 2))) : 0, x = r1(i * (bw + gap));
    return (bh ? `<rect x="${x}" y="${r1(ch - bh)}" width="${r1(bw)}" height="${bh}" rx="${Math.min(4, bw / 2)}" class="viz-bar${i === on ? ' on' : ''}"/>` : `<rect x="${x}" y="${ch - 2}" width="${r1(bw)}" height="2" rx="1" class="viz-bar zero"/>`)
      + (labels ? `<text x="${r1(x + bw / 2)}" y="${h - 2}" class="viz-lbl${i === on ? ' on' : ''}" text-anchor="middle">${esc(labels[i] ?? '')}</text>` : '');
  }).join('');
  return box(w, h, label || v.join(', '), 'viz-bars', rects);
}

// טבעת התקדמות: מדד אחד, אחוז במרכז. לא לפילוח (לא עוגה)
export function ring(pct, { size = 56, stroke = 6, label = '', text = null } = {}) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0)), r = (size - stroke) / 2, c = 2 * Math.PI * r, mid = size / 2;
  const t = text ?? `${Math.round(p)}%`;
  return `<svg class="viz viz-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(label || t)}"><title>${esc(label || t)}</title>`
    + `<circle cx="${mid}" cy="${mid}" r="${r1(r)}" class="viz-track" fill="none" stroke-width="${stroke}"/>`
    + (p ? `<circle cx="${mid}" cy="${mid}" r="${r1(r)}" class="viz-val" fill="none" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${r1(c * p / 100)} ${r1(c)}" transform="rotate(-90 ${mid} ${mid})"/>` : '')
    + (t ? `<text x="${mid}" y="${mid}" class="viz-pct" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>` : '') + '</svg>';
}
