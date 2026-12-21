// מיקום מדויק מכתובת (db/461, אביחי 20/12): כותבים כתובת או מדביקים קישור מגוגל מפות / וויז / נקודות ציון → סיכה על מפה שאפשר לגרור → ניווט בוויז ובגוגל.
// רכיב אחד לפתיחת ליד, לכרטיס הליד ולאפיון. לשירותי החיפוש נשלחת הכתובת בלבד, בלי שם לקוח.
import { sb, icon, $, $$, esc, toast, sheet, navUrls } from './core.js';
import { errText } from './audit.js';
import { loadStreets, suggest } from './streets.js';

const IL = (a, b) => a > 29 && a < 34 && b > 34 && b < 36;
const G32 = '0123456789bcdefghjkmnpqrstuvwxyz';
function geohash(h) {   // waze.com/ul/h<geohash>
  let la = [-90, 90], lo = [-180, 180], ev = true;
  for (const c of h) { const n = G32.indexOf(c); if (n < 0) return null; for (let i = 4; i >= 0; i--) { const r = ev ? lo : la, m = (r[0] + r[1]) / 2; r[(n >> i) & 1 ? 0 : 1] = m; ev = !ev; } }
  return [(la[0] + la[1]) / 2, (lo[0] + lo[1]) / 2];
}
export function parsePoint(t) {
  let s = String(t || '').trim(); try { s = decodeURIComponent(s); } catch { /* */ }
  const g = /waze\.com\/ul\/h([0-9b-hjkmnp-z]{6,12})/i.exec(s); if (g) { const p = geohash(g[1].toLowerCase()); if (p && IL(...p)) return { lat: p[0], lng: p[1] }; }
  for (const re of [/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|destination|daddr)=(?:loc:)?(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /ll\.(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /^(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})$/]) {
    const m = re.exec(s); if (m && IL(+m[1], +m[2])) return { lat: +m[1], lng: +m[2] };
  }
  return null;
}
const far = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lng - b.lng) * 94000);
const nom = async q => (await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=4&countrycodes=il&accept-language=he&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(7000) })).json())
  .map(x => { const a = x.address || {}, st = [a.road, a.house_number].filter(Boolean).join(' '), city = a.city || a.town || a.village || a.municipality || ''; return { lat: +x.lat, lng: +x.lon, label: [x.name && x.name !== a.road ? x.name : '', st, city].filter(Boolean).join(', ') || x.display_name, exact: !!a.house_number || !!(x.name && x.name !== a.road && x.name !== city) }; });
const pho = async q => ((await (await fetch(`https://photon.komoot.io/api/?limit=4&lat=31.8&lon=34.9&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(7000) })).json()).features || []).filter(f => f.properties?.countrycode === 'IL')
  .map(f => { const p = f.properties; return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: [p.name, [p.street, p.housenumber].filter(Boolean).join(' '), p.city].filter(Boolean).filter((v, i, A) => A.indexOf(v) === i).join(', '), exact: !!p.housenumber || !!p.osm_value && p.osm_key !== 'highway' && p.osm_key !== 'place' }; });
// hit = כל המילים שנכתבו (בלי מספרים) מופיעות בתוצאה. "קניון עזריאלי הרצליה" החזיר קניון במודיעין: בלי hit לא נועצים לבד, שואלים
const words = t => String(t || '').replace(/[-־–,.'"׳״/]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^\d/.test(w));
export const hitOf = (q, label) => { const L = words(label); return words(q).filter(w => !['רח', 'רחוב', 'שדרות', 'שד', 'דרך', 'ישראל'].includes(w)).every(w => L.some(x => x === w || x === 'ה' + w || 'ה' + x === w)); };
export async function findPlaces(q) {
  const clean = s => s.replace(/רח['׳]\s*|רחוב\s+/g, '').replace(/\s*(קומה|דירה|כניסה)\s+\S+/g, '').replace(/\s+/g, ' ').trim();
  const run = async t => (await Promise.all([nom(t).catch(() => null), pho(t).catch(() => null)]));
  let [a, b] = await run(clean(q)); if (a === null && b === null) throw new Error('offline');
  if (!(a || []).length && !(b || []).length && /,/.test(q)) [a, b] = await run(clean(q.split(',').slice(1).join(',')));   // "מגדל X, רחוב 3 עיר": בלי שם המקום
  const out = [];
  for (const x of [...(a || []), ...(b || [])].filter(x => x.label && IL(x.lat, x.lng)).map(x => ({ ...x, hit: hitOf(clean(q), x.label) })).sort((m, n) => n.hit - m.hit || n.exact - m.exact)) if (!out.some(y => far(x, y) < 60 || y.label === x.label)) out.push(x);
  return out.slice(0, 5);
}
export async function loadLeaflet() {
  if (window.L) return window.L;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
  await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
  return window.L;
}
export const navRow = (lat, lng, text) => { const u = navUrls(lat, lng, text); return u ? `<div class="pl-nav"><a class="btn ghost sm" href="${esc(u.waze)}" target="_blank" rel="noopener">${icon('pin', 16)} Waze</a><a class="btn ghost sm" href="${esc(u.maps)}" target="_blank" rel="noopener">Google Maps</a></div>` : ''; };

// input = שדה הכתובת. auto: מחפש לבד כשמסיימים לכתוב. מחזיר { get, reset }
export function placeField(box, input, { lat = null, lng = null, auto = true, onSet = () => {} } = {}) {
  let St = [], Pl = [], typed = 0, tm = 0, cur = -1; let close = () => {};
  let P = lat && lng ? { lat: +lat, lng: +lng } : null, map = null, mk = null, lastQ = P ? input.value.trim() : '', seq = 0;
  box.innerHTML = `<div class="pl"><button type="button" class="chip sm" data-pf>${icon('pin', 15)} איתור במפה</button><div class="pl-s" role="status"></div><div class="list pl-l"></div><div class="mapbox pl-m" hidden></div><div class="pl-k"></div></div>`;
  const say = t => { $('.pl-s', box).textContent = t; }, list = h => { $('.pl-l', box).innerHTML = h; };
  const put = async (p, { zoom = 17, quiet = false } = {}) => {
    P = { lat: p.lat, lng: p.lng }; $('.pl-k', box).innerHTML = navRow(P.lat, P.lng); if (!quiet) say('זה המקום? אפשר לגרור את הסיכה לנקודה המדויקת'); onSet(P); await show([P.lat, P.lng], zoom, true); };
  const show = async (c, zoom, pin) => {
    const m = $('.pl-m', box); let L; try { L = await loadLeaflet(); } catch { return say(P ? 'המיקום נשמר. המפה לא נטענה' : 'המפה לא נטענה'); }
    if (!box.isConnected) return; m.hidden = false;
    if (!map) { map = L.map(m, { zoomControl: true, attributionControl: true }).setView(c, zoom);
      const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map), sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' });
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip sm pl-sat'; b.textContent = 'לוויין'; b.onclick = e => { e.stopPropagation(); const on = map.hasLayer(sat); map.removeLayer(on ? sat : osm); (on ? osm : sat).addTo(map); b.textContent = on ? 'לוויין' : 'מפה'; }; m.append(b); L.DomEvent.disableClickPropagation(b);
      map.on('click', e => { mark(e.latlng); moved(); }); }
    else map.setView(c, zoom);
    const mark = ll => { if (mk) mk.setLatLng(ll); else { mk = L.marker(ll, { draggable: true, autoPan: true, icon: L.divIcon({ className: 'pl-pin', iconSize: [40, 48], iconAnchor: [20, 46], html: '<svg width="40" height="48" viewBox="0 0 40 48" aria-hidden="true"><path d="M20 46C20 46 36 29 36 18A16 16 0 1 0 4 18C4 29 20 46 20 46Z" fill="#4d7c00" stroke="#fff" stroke-width="3"/><circle cx="20" cy="18" r="6" fill="#fff"/></svg>' }) }).addTo(map); mk.on('dragend', moved); } };
    const moved = () => { const q = mk.getLatLng(); P = { lat: q.lat, lng: q.lng }; $('.pl-k', box).innerHTML = navRow(P.lat, P.lng); say('הסיכה במקום'); onSet(P); };
    map._mark = mark; if (pin) mark(c); setTimeout(() => map.invalidateSize(), 200);
  };
  const find = async () => {
    clearTimeout(tm); typed++; close(); input.value = input.value.replace(/\s+,/g, ','); const q = input.value.trim(); if (!q) { input.focus(); return; } if (!navigator.onLine) return say('איתור צריך קליטה');
    lastQ = q; const my = ++seq, ok = () => my === seq && box.isConnected; list(''); say('מאתר…');
    const pt = parsePoint(q);
    if (pt) { await put(pt); return nameIt(pt); }
    if (/^https?:\/\//i.test(q)) {
      const { data } = await sb.functions.invoke('place-link', { body: { url: q } }).then(r => r, () => ({})); if (!ok()) return;
      if (data?.lat) { await put(data); if (data.name) input.value = data.name; else await nameIt(data); lastQ = input.value.trim(); return; }
      if (!data?.name) return say('לא הצלחתי לפתוח את הקישור. אפשר לכתוב את הכתובת'); input.value = data.name; return find();
    }
    let R; try { R = await findPlaces(q); } catch { if (ok()) say('החיפוש לא זמין כרגע. אפשר לנעוץ במפה'); R = null; } if (!ok()) return;
    if (!R?.length) { if (R) say('לא נמצא. אפשר להדביק קישור מגוגל מפות או מוויז, או לנעוץ במפה'); return show(P ? [P.lat, P.lng] : [31.6, 34.9], P ? 16 : 8, !!P); }
    const sure = R[0].hit, num = /\d/.test(q) && !R[0].exact;
    if (sure) { await put(R[0], { zoom: num ? 16 : 17 }); if (!ok()) return; say(num ? `נמצא הרחוב, לא המספר: ${R[0].label}. לגרור את הסיכה למקום` : `נמצא: ${R[0].label}. אפשר לגרור את הסיכה לנקודה המדויקת`); }
    else say('לא בטוח. לאיזה מקום התכוונת? אם אף אחד לא מתאים, לכתוב רחוב ועיר');
    const rest = sure ? R.slice(1).filter(x => x.hit).slice(0, 3) : R, at = sure ? 1 : 0;
    if (rest.length) { R = sure ? [R[0], ...rest] : R; list(rest.map((x, i) => `<button type="button" class="lrow" data-r="${i + at}"><span class="grow small">${esc(x.label)}</span></button>`).join(''));
      $$('[data-r]', box).forEach(b => b.onclick = () => { const x = R[+b.dataset.r]; list(''); put(x); say(`נבחר: ${x.label}`); }); }
  };
  // הודבק קישור / נקודה: השדה מקבל כתובת שאפשר לקרוא
  const nameIt = async p => { try { const a = (await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&accept-language=he&lat=${p.lat}&lon=${p.lng}`, { signal: AbortSignal.timeout(6000) })).json()).address || {};
    const t = [[a.road, a.house_number].filter(Boolean).join(' '), a.city || a.town || a.village].filter(Boolean).join(', '); if (t && box.isConnected) { input.value = t; lastQ = t; } } catch { /* נשאר מה שהודבק */ } };
  $('[data-pf]', box).onclick = find;
  // השלמה: רחובות מהמאגר שבאפליקציה מיד, ומקומות בשם (קניון, מגדל) ממפות אחרי רגע של הפסקה בהקלדה
  const sug = document.createElement('div'); sug.className = 'list pl-sug'; sug.hidden = true; sug.setAttribute('role', 'listbox'); $('.pl', box).prepend(sug);
  input.setAttribute('autocomplete', 'off'); input.setAttribute('role', 'combobox');
  close = () => { sug.hidden = true; cur = -1; input.setAttribute('aria-expanded', 'false'); };
  const choose = i => { const x = [...St, ...Pl][i]; if (!x) return; typed++; clearTimeout(tm); close(); seq++; list('');
    if (x.lat) { input.value = x.label; lastQ = x.label; put(x); say(`נבחר: ${x.label}`); return; }
    input.value = x.text; lastQ = x.num ? '' : x.text;
    if (x.num) return find();
    const at = x.street.length; input.value = `${x.street} , ${x.city}`; input.focus(); try { input.setSelectionRange(at + 1, at + 1); } catch { /* */ } say('מה מספר הבית? אם אין, ללחוץ "איתור במפה"'); };
  const paint = () => { const L = [...St, ...Pl]; sug.innerHTML = L.map((x, i) => `<button type="button" class="lrow" role="option" aria-selected="${i === cur}" data-s="${i}"><span class="mic">${icon('pin', 16)}</span><span class="grow"><b>${esc(x.lat ? x.label.split(',')[0] : x.street + (x.num ? ' ' + x.num : ''))}</b><small>${esc(x.lat ? x.label.split(',').slice(1).join(',').trim() : x.city)}</small></span></button>`).join(''); sug.hidden = !L.length || document.activeElement !== input; input.setAttribute('aria-expanded', String(!sug.hidden)); };
  const type = async () => {
    const q = input.value.trim(), my = ++typed; clearTimeout(tm); cur = -1;
    if (q.length < 2 || /^https?:|^-?\d+\.\d+/.test(q)) { St = []; Pl = []; return close(); }
    try { const DB = await loadStreets(); if (my !== typed) return; St = suggest(DB, q, 5); } catch { St = []; }
    Pl = Pl.filter(x => hitOf(q, x.label)); paint();
    if (q.length < 3 || !navigator.onLine || /\d/.test(q) && St.length) return;
    tm = setTimeout(async () => { const R = await pho(q).catch(() => []); if (my !== typed || !box.isConnected) return; Pl = R.filter(x => x.exact && !/^\d/.test(x.label)).filter((x, i, A) => A.findIndex(y => y.label === x.label) === i).slice(0, 3); paint(); }, 350);
  };
  input.addEventListener('input', type); input.addEventListener('focus', () => { loadStreets().catch(() => {}); if (input.value.trim() && input.value.trim() !== lastQ) type(); });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', e => { if (sug.hidden) return; const n = St.length + Pl.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; paint(); } else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); e.stopImmediatePropagation(); choose(cur); } else if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  sug.addEventListener('pointerdown', e => e.preventDefault()); sug.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) choose(+b.dataset.s); });
  if (auto) input.addEventListener('change', () => { const q = input.value.trim(); if (q && q !== lastQ && !/ ,/.test(q) && (q.length > 5 || parsePoint(q))) find(); });
  if (P) put(P, { quiet: true });
  return { get: () => P && { ...P, address: /^https?:/i.test(input.value) || parsePoint(input.value) ? null : input.value.trim() || null }, reset: () => { seq++; P = null; lastQ = input.value.trim(); list(''); say(''); $('.pl-k', box).innerHTML = ''; $('.pl-m', box).hidden = true; }, find };
}

// גיליון קביעת מיקום. save(P) מחזיר שגיאה או null
export function placeSheet({ title, address = '', lat = null, lng = null }, save, after = () => {}) {
  if (!navigator.onLine) return toast('המפה דורשת קליטה');
  sheet(`<h3>מיקום${title ? ' · ' + esc(title) : ''}</h3><label class="field">כתובת, או קישור מגוגל מפות או מוויז<input id="pla" autocomplete="off" value="${esc(address || '')}" placeholder="למשל: הברזל 3, תל אביב" enterkeyhint="search"></label><div id="plb"></div>
    <div class="row-btns"><button class="btn ghost" data-close>ביטול</button><button class="btn primary" id="plok"${lat ? '' : ' disabled'}>שמירת המיקום</button></div>`, (sh, close) => {
    const ok = $('#plok', sh), F = placeField($('#plb', sh), $('#pla', sh), { lat, lng, onSet: () => { ok.disabled = false; } });
    $('#pla', sh).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); F.find(); } };
    if (!lat && address) F.find();
    ok.onclick = async () => { const p = F.get(); if (!p || ok.disabled) return; ok.disabled = true;
      const e = await save(p); if (e) { ok.disabled = false; return toast(errText(e, 'המיקום לא נשמר, נסו שוב'), 3000, 'error'); }
      close(); toast('המיקום נשמר', 1800, 'success'); after(p); };
  });
}

// שורת מיקום בכרטיס הליד: כתובת, וויז, גוגל, עריכה. אין מיקום: כפתור אחד
export async function placeRow(box, o, { edit = false, onChange = () => {} } = {}) {
  if (!box) return; let s = null;
  if (o.site_id && navigator.onLine) s = (await sb.from('sites').select('id,name,address,lat,lng,classification').eq('id', o.site_id).maybeSingle().then(r => r, () => ({}))).data || null;
  if (!box.isConnected) return;
  const lat = s?.lat || o.src?.lat || null, lng = s?.lng || o.src?.lng || null, adr = s?.address || o.src?.address || (/[א-ת]{2,}.*\s\d{1,4}(\s|,|$)/.test(s?.name || '') ? s.name : ''), lock = s?.classification === 'restricted';
  if (!lat && !adr && !edit) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="pl-row"><span class="mic${lat ? ' ok' : ''}">${icon('pin', 18)}</span><span class="grow"><b>${esc(adr || (lat ? 'מיקום על המפה' : 'אין כתובת'))}</b>${lat ? '' : '<small>אין מיקום מדויק</small>'}</span>${edit && !lock ? `<button type="button" class="chip sm" data-ple>${lat ? 'עריכה' : 'איתור'}</button>` : ''}</div>${navRow(lat, lng, lat ? '' : adr)}`;
  const b = $('[data-ple]', box); if (b) b.onclick = () => placeSheet({ address: adr, lat, lng }, async p => (await sb.rpc('opp_place_set', { p_opp: o.id, p_lat: p.lat, p_lng: p.lng, p_address: p.address })).error, p => { o.src = { ...(o.src || {}), lat: p.lat, lng: p.lng, address: p.address || adr }; placeRow(box, o, { edit, onChange }); onChange(); });
}
