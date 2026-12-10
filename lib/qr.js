// QR (ISO/IEC 18004) לכתובת קצרה: מצב בתים, תיקון שגיאות M, גרסאות 1–10 (עד 213 בתים). בלי ספרייה חיצונית.
// משמש למדבקות הציוד (#/eq/print): הטלפון סורק במצלמה הרגילה ונפתח כרטיס הכלי. נבדק מול CIDetector של macOS (RELEASE_rc190).
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];       // תיקון לבלוק, רמה M, גרסה 1..10
const BLK = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];                  // מספר בלוקים
const TOT = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];  // סך מילות קוד
const ALN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function rsDivisor(n) {
  const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1;
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); }
  return r;
}
function rsRem(data, div) {
  const r = div.map(() => 0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
  return r;
}

// מחזיר מטריצה [y][x] של true = כהה
export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let v = 0;
  for (; v < 10; v++) { const cap = (TOT[v] - ECC[v] * BLK[v]) * 8; if (4 + (v < 9 ? 8 : 16) + bytes.length * 8 <= cap) break; }
  if (v === 10) throw new Error('QR: הטקסט ארוך מדי');
  const ver = v + 1, size = 17 + ver * 4, nData = TOT[v] - ECC[v] * BLK[v];
  // ביטים: מצב בתים, אורך, נתונים, סיום, ריפוד
  const bits = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, nData * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < nData; p ^= 1) data.push(p ? 0x11 : 0xec);
  // בלוקים + תיקון, שזורים
  const nb = BLK[v], ec = ECC[v], shortLen = Math.floor(TOT[v] / nb), nShort = nb - TOT[v] % nb, div = rsDivisor(ec);
  const blocks = []; let k = 0;
  for (let i = 0; i < nb; i++) { const len = shortLen - ec + (i < nShort ? 0 : 1); const d = data.slice(k, k + len); k += len; blocks.push({ d, e: rsRem(d, div) }); }
  const cw = [];
  for (let i = 0; i < shortLen - ec + 1; i++) blocks.forEach(b => { if (i < b.d.length) cw.push(b.d[i]); });
  for (let i = 0; i < ec; i++) blocks.forEach(b => cw.push(b.e[i]));
  // תבניות קבועות
  const M = Array.from({ length: size }, () => new Array(size).fill(false)), F = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, on) => { M[y][x] = on; F[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const al = ALN[v], na = al.length;
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const format = mask => {
    const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, g(i));
    set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i));
    set(8, size - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, on); set(c, a, on); }
  }
  // נתונים בזיגזג
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!F[y][x] && i < cw.length * 8) { M[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  // מסכה: בוחרים את זו עם הקנס הנמוך
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
  const flip = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && MASK[m](x, y)) M[y][x] = !M[y][x]; };
  const penalty = () => {
    let p = 0, dark = 0;
    const line = get => { let run = 1, s = ''; for (let a = 0; a < size; a++) { s += get(a) ? '1' : '0'; if (a && get(a) === get(a - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
      p += 40 * ((s.match(/(?=10111010000|00001011101)/g) || []).length); };
    for (let y = 0; y < size; y++) line(x => M[y][x]);
    for (let x = 0; x < size; x++) line(y => M[y][x]);
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
    M.forEach(r => r.forEach(c => { if (c) dark++; }));
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = 0, bestP = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } flip(m); }
  flip(best); format(best);
  return M;
}

// SVG עם שוליים שקטים של 4 מודולים. מודול כהה = נתיב אחד (קל להדפסה)
export function qrSvg(text, { label = '' } = {}) {
  const M = qrMatrix(text), n = M.length, q = 4; let d = '';
  M.forEach((r, y) => r.forEach((on, x) => { if (on) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges" role="img" aria-label="${label.replace(/[<>"&]/g, '')}"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
