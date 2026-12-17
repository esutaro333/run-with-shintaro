// Shared parts of the three game-style prototypes: photo loading, analysis, pixelation,
// the 20-second timeline, sample data, and small pixel-drawing helpers.
// Everything runs in the browser; nothing is sent anywhere.
import * as exifr from '../vendor/exifr/exifr.mjs';

export const LW = 320, LH = 180;      // low-res "game" resolution (upscaled without smoothing)
export const DURATION = 20;           // seconds
export const INTRO = 2.2, OUTRO = 3.2;
export const RUN = DURATION - INTRO - OUTRO;

// ---------- timeline ----------
/** Where we are at time t: intro / run (photo i, local 0..1) / outro. */
export function phaseAt(scene, t) {
  const n = scene.photos.length;
  if (t < INTRO) return { phase: 'intro', p: t / INTRO, i: 0, local: 0, run: 0 };
  if (t >= INTRO + RUN) return { phase: 'outro', p: (t - INTRO - RUN) / OUTRO, i: n - 1, local: 1, run: 1 };
  const run = (t - INTRO) / RUN;
  const x = run * n;
  const i = Math.min(n - 1, Math.floor(x));
  return { phase: 'run', i, local: x - i, run, p: run };
}

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const ease = (x) => 0.5 - Math.cos(Math.PI * clamp01(x)) / 2;
export const lerp = (a, b, f) => a + (b - a) * f;

/** Deterministic pseudo-random from an integer seed. */
export function rand(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtPace(secPerKm) {
  if (!secPerKm || !isFinite(secPerKm)) return `--'--"`;
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`;
}

/** Running stats at time t (distance and clock grow while running). */
export function statsAt(scene, t) {
  const ph = phaseAt(scene, t);
  const f = ph.phase === 'intro' ? 0 : ph.phase === 'outro' ? 1 : ph.run;
  return { km: scene.distanceKm * f, sec: scene.timeSec * f };
}

// ---------- colour helpers ----------
export const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
export const shade = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
export const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

// ---------- photos ----------
function coverDraw(ctx, img, w, h, crop = { y0: 0, y1: 1 }) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const sy = ih * crop.y0, sh = ih * (crop.y1 - crop.y0);
  const s = Math.max(w / iw, h / sh);
  const dw = iw * s, dh = sh * s;
  ctx.drawImage(img, 0, sy, iw, sh, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Downscales a photo to w×h (cover), quantised to a small palette: the photo as pixel art. */
export function pixelate(img, w, h, { colors = 24, crop } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  coverDraw(x, img, w, h, crop);
  const d = x.getImageData(0, 0, w, h);
  const pal = medianCut(d.data, colors);
  for (let i = 0; i < d.data.length; i += 4) {
    let best = 0, bd = Infinity;
    for (let k = 0; k < pal.length; k++) {
      const p = pal[k];
      const dd = (d.data[i] - p[0]) ** 2 + (d.data[i + 1] - p[1]) ** 2 + (d.data[i + 2] - p[2]) ** 2;
      if (dd < bd) { bd = dd; best = k; }
    }
    // a touch more saturation and contrast: reads as "game art" rather than a blurry photo
    const p = pal[best];
    const m = (p[0] + p[1] + p[2]) / 3;
    d.data[i] = Math.min(255, m + (p[0] - m) * 1.25);
    d.data[i + 1] = Math.min(255, m + (p[1] - m) * 1.25);
    d.data[i + 2] = Math.min(255, m + (p[2] - m) * 1.25);
  }
  x.putImageData(d, 0, 0);
  c.palette = pal;
  return c;
}

function medianCut(data, n) {
  const px = [];
  for (let i = 0; i < data.length; i += 4) px.push([data[i], data[i + 1], data[i + 2]]);
  let boxes = [px];
  while (boxes.length < n) {
    boxes.sort((a, b) => b.length - a.length);
    const box = boxes.shift();
    if (box.length < 2) { boxes.push(box); break; }
    let ch = 0, range = -1;
    for (let c = 0; c < 3; c++) {
      let lo = 255, hi = 0;
      for (const p of box) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; }
      if (hi - lo > range) { range = hi - lo; ch = c; }
    }
    box.sort((a, b) => a[ch] - b[ch]);
    boxes.push(box.slice(0, box.length >> 1), box.slice(box.length >> 1));
  }
  return boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((c) => b.reduce((s, p) => s + p[c], 0) / b.length));
}

/**
 * Reads the mood of a photo: sky and ground colours, a palette, and a rough scene type
 * (city / green / water / street) that decides what the game world looks like there.
 */
export function analyze(img) {
  const w = 32, h = 24;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  coverDraw(x, img, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const avg = (y0, y1) => {
    const s = [0, 0, 0]; let n = 0;
    for (let y = Math.floor(y0 * h); y < Math.floor(y1 * h); y++) for (let xx = 0; xx < w; xx++) { const i = (y * w + xx) * 4; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
    return s.map((v) => v / n);
  };
  let green = 0, blue = 0, gray = 0, pink = 0, edges = 0;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = (y * w + xx) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (g > r * 1.08 && g > b * 1.02 && mx > 50) green++;
    if (b > r * 1.12 && b > g * 0.98 && y > h * 0.4) blue++;
    if (mx - mn < 24 && mx > 60 && mx < 225) gray++;
    if (r > 190 && b > 150 && g < r * 0.88) pink++;
    if (xx > 0) { const j = i - 4; edges += Math.abs(r - d[j]) + Math.abs(g - d[j + 1]) + Math.abs(b - d[j + 2]) > 90 ? 1 : 0; }
  }
  const N = w * h;
  const f = { green: green / N, blue: blue / N, gray: gray / N, pink: pink / N, edges: edges / N };
  let type = 'street';
  if (f.blue > 0.16) type = 'water';
  else if (f.green > 0.22) type = 'green';
  else if (f.gray > 0.3 || f.edges > 0.2) type = 'city';
  const pal = pixelate(img, 24, 18, { colors: 6 }).palette.sort((a, b) => lum(a) - lum(b));
  return { sky: avg(0, 0.3), mid: avg(0.35, 0.65), ground: avg(0.72, 1), palette: pal, type, features: f, sakura: f.pink > 0.06 };
}

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** User photos → sorted by capture time (EXIF), with GPS if present. */
export async function loadUserPhotos(files) {
  const out = [];
  for (const f of files.slice(0, 12)) {
    let time = f.lastModified, lat = null, lng = null;
    try {
      const m = await exifr.parse(f, { tiff: true, exif: true, gps: true, xmp: false, iptc: false, icc: false });
      const dt = m?.DateTimeOriginal || m?.CreateDate;
      if (dt instanceof Date) time = dt.getTime();
      if (isFinite(m?.latitude)) { lat = m.latitude; lng = m.longitude; }
    } catch { /* no EXIF */ }
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => null);
    const img = bmp ? bitmapToCanvas(bmp, 900) : await loadImage(URL.createObjectURL(f));
    out.push({ img, time, lat, lng, label: '', comment: '' });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

function bitmapToCanvas(bmp, max) {
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

/** Builds the scene: analysed photos + pixel versions + a route shape for the map-based patterns. */
export function makeScene(photos, meta) {
  const ps = photos.map((p, i) => {
    const a = analyze(p.img);
    return {
      ...p, ...a, idx: i,
      label: p.label || `PHOTO ${i + 1}`,
      pixWide: pixelate(p.img, 176, 75, { colors: 28 }),               // backdrop for the side-scroller (2x = 352×150)
      pixSky: pixelate(p.img, 176, 46, { colors: 24, crop: { y0: 0, y1: 0.72 } }), // horizon for the road (2x = 352×92)
      pixCard: pixelate(p.img, 72, 54, { colors: 32 }),                // event window for the RPG
    };
  });
  // route: GPS of the photos if all have it, else the given route, else a gentle loop
  let route = meta.route;
  if (ps.every((p) => p.lat != null) && ps.length > 1) route = ps.map((p) => [p.lat, p.lng]);
  if (!route) route = Array.from({ length: 40 }, (_, k) => { const a = (k / 39) * Math.PI * 1.7; return [Math.sin(a) * (1 + 0.2 * Math.sin(a * 3)), Math.cos(a) * 0.8]; });
  return { photos: ps, title: meta.title, date: meta.date, distanceKm: meta.distanceKm, timeSec: meta.timeSec, route: normaliseRoute(route) };
}

/** Route as [x,y] in 0..1 with arc-length positions, north up. */
function normaliseRoute(latlngs) {
  const lat0 = latlngs[0][0];
  const k = Math.cos((lat0 * Math.PI) / 180) || 1;
  let pts = latlngs.map(([la, ln]) => [ln * k, -la]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minx = Math.min(...xs), miny = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minx, Math.max(...ys) - miny) || 1;
  pts = pts.map(([x, y]) => [(x - minx) / span, (y - miny) / span]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum.at(-1) || 1;
  return { pts, s: cum.map((c) => c / L) };
}

/** Point and heading on the route at fraction f (0..1). */
export function routeAt(route, f) {
  const { pts, s } = route;
  f = clamp01(f);
  let i = 0;
  while (i < s.length - 2 && s[i + 1] < f) i++;
  const span = s[i + 1] - s[i] || 1;
  const u = (f - s[i]) / span;
  const a = pts[i], b = pts[i + 1] || a;
  return { x: lerp(a[0], b[0], u), y: lerp(a[1], b[1], u), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// ---------- pixel drawing ----------
export function px(ctx, x, y, w = 1, h = 1) { ctx.fillRect(Math.round(x), Math.round(y), w, h); }

/** Bresenham line with square pixels of thickness th. */
export function pline(ctx, x0, y0, x1, y1, th = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    ctx.fillRect(x0 - (th >> 1), y0 - (th >> 1), th, th);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Ordered-dither dissolve between two same-size canvases into ctx at (x,y,w,h). */
export function ditherBlend(ctx, a, b, f, x, y, w, h) {
  const tw = a.width, th = a.height;
  const key = '_blend';
  const tmp = ditherBlend[key] || (ditherBlend[key] = document.createElement('canvas'));
  if (tmp.width !== tw || tmp.height !== th) { tmp.width = tw; tmp.height = th; }
  const tx = tmp.getContext('2d', { willReadFrequently: true });
  const da = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, tw, th);
  const db = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, tw, th);
  for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) {
    if (BAYER4[(yy & 3) * 4 + (xx & 3)] < f) { const i = (yy * tw + xx) * 4; da.data[i] = db.data[i]; da.data[i + 1] = db.data[i + 1]; da.data[i + 2] = db.data[i + 2]; }
  }
  tx.putImageData(da, 0, 0);
  ctx.drawImage(tmp, x, y, w, h);
}

/** Text on the high-res overlay, in the dot font, with a hard drop shadow. */
export function dotText(ctx, s, x, y, size, color = '#fff', align = 'left', shadow = '#1a1420') {
  ctx.font = `${size}px "DotGothic16", "MS Gothic", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  const o = Math.max(1, Math.round(size / 8));
  if (shadow) { ctx.fillStyle = shadow; ctx.fillText(s, x + o, y + o); }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** A retro window box on the overlay. */
export function windowBox(ctx, x, y, w, h, u, fill = 'rgba(16,18,40,0.92)') {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2, u * 0.6);
  ctx.strokeRect(x + u * 0.8, y + u * 0.8, w - u * 1.6, h - u * 1.6);
}

// ---------- the runner (original character: short black hair, vermilion tee, navy shorts) ----------
export const RUNNER = { skin: '#f1c7a0', hair: '#1e1a1a', shirt: '#d4563c', shorts: '#26324d', shoe: '#f4f4f4', band: '#ffffff' };

/** Side view, facing right, feet at (x, y). phase 0..1 of a stride. */
export function runnerSide(ctx, x, y, phase) {
  const a = Math.sin(phase * Math.PI * 2);
  const b = Math.cos(phase * Math.PI * 2);
  const bob = Math.abs(b) * 1.5;
  const hipX = x, hipY = y - 9 - bob;
  const C = RUNNER;
  // back limbs (darker)
  ctx.fillStyle = '#c59a78';
  pline(ctx, hipX, hipY, hipX - a * 4, hipY + 5, 2); pline(ctx, hipX - a * 4, hipY + 5, hipX - a * 3 - 2 + Math.max(0, -a) * 3, hipY + 9, 2);
  ctx.fillStyle = '#c59a78';
  pline(ctx, hipX + 1, hipY - 6, hipX + 1 + a * 3, hipY - 3, 2);
  // legs (front)
  ctx.fillStyle = C.skin;
  pline(ctx, hipX, hipY, hipX + a * 4, hipY + 5, 2);
  pline(ctx, hipX + a * 4, hipY + 5, hipX + a * 3 - 2 + Math.max(0, a) * 3, hipY + 9, 2);
  ctx.fillStyle = C.shoe;
  px(ctx, hipX + a * 3 - 2 + Math.max(0, a) * 3 - 1, hipY + 9, 4, 2);
  px(ctx, hipX - a * 3 - 2 + Math.max(0, -a) * 3 - 1, hipY + 9, 4, 2);
  // shorts + body
  ctx.fillStyle = C.shorts; px(ctx, hipX - 2, hipY - 2, 5, 4);
  ctx.fillStyle = C.shirt; px(ctx, hipX - 2, hipY - 9, 5, 8); px(ctx, hipX + 3, hipY - 8, 1, 5);
  // head
  ctx.fillStyle = C.skin; px(ctx, hipX - 2, hipY - 15, 5, 6);
  ctx.fillStyle = C.hair; px(ctx, hipX - 3, hipY - 16, 6, 3); px(ctx, hipX - 3, hipY - 13, 2, 2);
  ctx.fillStyle = C.band; px(ctx, hipX - 3, hipY - 14, 6, 1);
  ctx.fillStyle = '#222'; px(ctx, hipX + 1, hipY - 12, 1, 1);
  // front arm
  ctx.fillStyle = C.skin;
  pline(ctx, hipX, hipY - 7, hipX - a * 3, hipY - 3, 2);
  pline(ctx, hipX - a * 3, hipY - 3, hipX - a * 3 + 3, hipY - 5, 2);
}

/** Back view (for the road), feet at (x, y). */
export function runnerBack(ctx, x, y, phase, s = 1) {
  const a = Math.sin(phase * Math.PI * 2);
  const bob = Math.abs(Math.cos(phase * Math.PI * 2)) * 2 * s;
  const C = RUNNER;
  const X = (v) => x + v * s, Y = (v) => y - bob + v * s;
  ctx.fillStyle = C.skin;
  px(ctx, X(-4), Y(-10 + Math.max(0, a) * 3), 3 * s, (10 - Math.max(0, a) * 3) * s);
  px(ctx, X(1), Y(-10 + Math.max(0, -a) * 3), 3 * s, (10 - Math.max(0, -a) * 3) * s);
  ctx.fillStyle = C.shoe;
  px(ctx, X(-4), Y(-1 - Math.max(0, a) * 3), 3 * s, 2 * s);
  px(ctx, X(1), Y(-1 - Math.max(0, -a) * 3), 3 * s, 2 * s);
  ctx.fillStyle = C.shorts; px(ctx, X(-5), Y(-14), 10 * s, 5 * s);
  ctx.fillStyle = C.shirt; px(ctx, X(-5), Y(-24), 10 * s, 11 * s);
  ctx.fillStyle = C.skin;
  px(ctx, X(-8), Y(-23 + a * 2), 3 * s, 7 * s);
  px(ctx, X(5), Y(-23 - a * 2), 3 * s, 7 * s);
  ctx.fillStyle = C.skin; px(ctx, X(-3), Y(-30), 6 * s, 6 * s);
  ctx.fillStyle = C.hair; px(ctx, X(-4), Y(-32), 8 * s, 6 * s);
  ctx.fillStyle = C.band; px(ctx, X(-4), Y(-29), 8 * s, 1 * s);
}

/** Top-down RPG hero (16×16 cell), dir: 0 down 1 left 2 right 3 up. */
export function hero(ctx, x, y, dir, step) {
  const C = RUNNER;
  const lg = step ? 1 : -1;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; px(ctx, x + 3, y + 14, 10, 2);
  ctx.fillStyle = C.shoe; px(ctx, x + 5, y + 13 + (lg > 0 ? 0 : -1), 2, 2); px(ctx, x + 9, y + 13 + (lg > 0 ? -1 : 0), 2, 2);
  ctx.fillStyle = C.shorts; px(ctx, x + 5, y + 10, 6, 3);
  ctx.fillStyle = C.shirt; px(ctx, x + 4, y + 6, 8, 5);
  ctx.fillStyle = C.skin; px(ctx, x + 3, y + 7 + lg, 1, 3); px(ctx, x + 12, y + 7 - lg, 1, 3);
  ctx.fillStyle = C.skin; px(ctx, x + 4, y + 1, 8, 6);
  ctx.fillStyle = C.hair;
  if (dir === 3) px(ctx, x + 4, y + 1, 8, 5);
  else { px(ctx, x + 4, y, 8, 3); if (dir === 1) px(ctx, x + 9, y + 2, 3, 3); if (dir === 2) px(ctx, x + 4, y + 2, 3, 3); }
  ctx.fillStyle = C.band; px(ctx, x + 4, y + 2, 8, 1);
  if (dir === 0) { ctx.fillStyle = '#222'; px(ctx, x + 6, y + 4, 1, 1); px(ctx, x + 9, y + 4, 1, 1); }
  if (dir === 1) { ctx.fillStyle = '#222'; px(ctx, x + 5, y + 4, 1, 1); }
  if (dir === 2) { ctx.fillStyle = '#222'; px(ctx, x + 10, y + 4, 1, 1); }
}
