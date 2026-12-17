// Game-style run video: a behind-the-runner pseudo-3D road, like an arcade racer on foot.
// - the road bends where the real route turned
// - each photo becomes the horizon (as pixel art) of its stretch and pops up as a postcard
// - roadside objects (poles, trees, buildings, water) come from each photo's colours and scene type
// - a mini map shows the real route
// draw(L, scene, t) paints the low-res 320×180 world; hud(O, scene, t) paints text and the
// postcard on the full-size canvas. Both are deterministic in t, so the same code plays
// live and records to video.
import {
  clamp01, ease, rand, rgb, shade, mix, runnerBack, ditherBlend, dotText, windowBox,
  fmtTime, fmtPace, pixelate, analyze, normaliseRoute, routeAt,
} from './pixel.js';

export const LW = 320, LH = 180;
export const INTRO = 2.2, OUTRO = 3.4;
const PER_PHOTO = 1.6;                 // seconds of running per photo
const MAX_PHOTOS = 16;
const SEGS_PER_SEC = 36;               // road speed

const HORIZON = 78;
const K = 150;          // projection scale
const CAMH = 0.55;      // camera height (world units)
const ROADW = 1.0;      // half road width
const DRAW = 70;        // segments drawn ahead

// ---------- scene ----------

/** Evenly picks at most max items, keeping the first and last. */
function pickEven(list, max) {
  if (list.length <= max) return list;
  return Array.from({ length: max }, (_, k) => list[Math.round((k * (list.length - 1)) / (max - 1))]);
}

function fallbackPhoto() {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 240;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 170);
  g.addColorStop(0, '#7fb6e6'); g.addColorStop(1, '#dcefff');
  x.fillStyle = g; x.fillRect(0, 0, 320, 240);
  x.fillStyle = '#9cbf8a'; x.beginPath(); x.moveTo(0, 170);
  for (let i = 0; i <= 320; i += 20) x.lineTo(i, 150 - Math.sin(i / 40) * 14 - Math.sin(i / 13) * 4);
  x.lineTo(320, 240); x.lineTo(0, 240); x.fill();
  x.fillStyle = '#7d9e6f'; x.fillRect(0, 180, 320, 60);
  return c;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Builds the game scene from a share package (share.json) and its loaded images.
 * Photos are turned into pixel art here, once.
 */
export async function buildGameScene(share, images, { title } = {}) {
  const rt = (share.route || []).filter((r) => isFinite(r[0]) && isFinite(r[1]));
  const latlngs = rt.length > 1 ? rt.map((r) => [r[0], r[1]])
    : Array.from({ length: 40 }, (_, k) => { const a = (k / 39) * Math.PI * 1.7; return [35 + Math.sin(a) * 0.01, 139 + Math.cos(a) * 0.008]; });
  const route = normaliseRoute(latlngs);
  const dists = rt.length > 1 ? rt.map((r) => r[2] || 0) : null;
  const sAt = (along) => { // route fraction (normalised arc length) at a distance along the route
    if (!dists) return 0.5;
    if (along <= dists[0]) return 0;
    for (let i = 1; i < dists.length; i++) if (along <= dists[i]) { const f = (along - dists[i - 1]) / ((dists[i] - dists[i - 1]) || 1); return route.s[i - 1] + (route.s[i] - route.s[i - 1]) * f; }
    return 1;
  };

  const list = pickEven(share.photos
    .map((p, idx) => ({ ...p, idx, img: images.get(p.src) }))
    .filter((p) => p.img)
    .sort((a, b) => a.along - b.along), MAX_PHOTOS);

  const photos = [];
  for (const p of list) {
    const a = analyze(p.img);
    photos.push({
      ...a, idx: p.idx, comment: p.comment || '', f: sAt(p.along || 0),
      pixSky: pixelate(p.img, 176, 46, { colors: 24, crop: { y0: 0, y1: 0.72 } }),
      post: pixelate(p.img, 160, 120, { colors: 48 }),
    });
    await tick();
  }
  if (!photos.length) {
    const img = fallbackPhoto();
    photos.push({ ...analyze(img), idx: -1, comment: '', f: 0.5, synthetic: true, pixSky: pixelate(img, 176, 46, { colors: 24, crop: { y0: 0, y1: 0.72 } }) });
  }
  const n = photos.length;
  const run = Math.min(28, Math.max(12, n * PER_PHOTO));
  // time → route fraction: each photo's place is passed in the middle of its stretch
  const knots = [[0, 0]];
  photos.forEach((p, i) => { if (!p.synthetic) knots.push([(i + 0.5) / n, Math.max(p.f, knots.at(-1)[1] + 0.001)]); });
  knots.push([1, Math.max(1, knots.at(-1)[1])]);
  const scene = {
    photos, route, knots, run, segs: Math.round(run * SEGS_PER_SEC),
    duration: INTRO + run + OUTRO,
    title: title ?? share.title ?? '',
    distanceKm: (share.stats?.distance || 0) / 1000,
    timeSec: share.stats?.time || 0,
  };
  scene.photoTimes = photos.filter((p) => !p.synthetic).map((p, i) => INTRO + ((i + 0.5) / n) * run);
  return scene;
}

/** Route fraction at a running fraction u (0..1). */
function routeF(scene, u) {
  const k = scene.knots;
  for (let i = 1; i < k.length; i++) if (u <= k[i][0]) { const f = (u - k[i - 1][0]) / ((k[i][0] - k[i - 1][0]) || 1); return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * f; }
  return 1;
}

/** Where we are at time t: intro / run (photo i, local 0..1) / outro. */
export function phaseAt(scene, t) {
  const n = scene.photos.length;
  if (t < INTRO) return { phase: 'intro', p: t / INTRO, i: 0, local: 0, run: 0 };
  if (t >= INTRO + scene.run) return { phase: 'outro', p: (t - INTRO - scene.run) / OUTRO, i: n - 1, local: 1, run: 1 };
  const run = (t - INTRO) / scene.run;
  const x = run * n;
  const i = Math.min(n - 1, Math.floor(x));
  return { phase: 'run', i, local: x - i, run };
}

function statsAt(scene, t) {
  const ph = phaseAt(scene, t);
  const f = Math.min(1, routeF(scene, ph.run));
  return { km: scene.distanceKm * f, sec: scene.timeSec * f };
}

// ---------- road geometry ----------

function camZ(scene, t) {
  if (t < INTRO) return 0;
  const v = scene.segs / scene.run;
  if (t < INTRO + scene.run) return (t - INTRO) * v;
  const o = Math.min(1.4, t - INTRO - scene.run);
  return scene.segs + v * (o - (o * o) / 2.8);
}

/** Curvature per segment from the route's turns (cached on the scene). */
function curves(scene) {
  if (scene._curves) return scene._curves;
  const total = scene.segs + DRAW + 60;
  const c = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    const f = routeF(scene, Math.min(1, k / scene.segs));
    const a0 = routeAt(scene.route, f).ang, a1 = routeAt(scene.route, Math.min(1, f + 0.02)).ang;
    let d = a1 - a0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    c[k] = Math.max(-0.006, Math.min(0.006, d * 0.01));
  }
  const s = new Float32Array(total);
  for (let k = 0; k < total; k++) { let a = 0, n = 0; for (let j = -12; j <= 12; j++) { const q = k + j; if (q >= 0 && q < total) { a += c[q]; n++; } } s[k] = a / n; }
  scene._curves = s;
  return s;
}

function project(scene, t) {
  const cz = camZ(scene, t);
  const base = Math.floor(cz), frac = cz - base;
  const cv = curves(scene);
  const nodes = [];
  let x = 0, dx = -cv[Math.min(cv.length - 1, base)] * frac;
  for (let n = 0; n <= DRAW; n++) {
    nodes.push({ z: n + 1 - frac, x, seg: base + n });
    dx += cv[Math.min(cv.length - 1, base + n)];
    x += dx;
  }
  return { nodes, cz };
}

function centerAt(nodes, z) {
  for (let i = 0; i < nodes.length - 1; i++) if (z <= nodes[i + 1].z) { const a = nodes[i], b = nodes[i + 1]; const f = (z - a.z) / (b.z - a.z); return a.x + (b.x - a.x) * f; }
  return nodes.at(-1).x;
}

// ---------- drawing ----------

export function draw(L, scene, t) {
  const ph = phaseAt(scene, t);
  const n = scene.photos.length;
  const cur = scene.photos[ph.i], prev = scene.photos[Math.max(0, ph.i - 1)];
  const { nodes, cz } = project(scene, t);
  const cv = curves(scene);

  // backdrop: the photo as the horizon, shifting with the bends
  let bend = 0; for (let k = 0, e = Math.min(cv.length, Math.floor(cz)); k < e; k++) bend += cv[k];
  const bx = Math.max(-32, Math.min(0, -16 - bend * 900));
  L.imageSmoothingEnabled = false;
  L.fillStyle = rgb(cur.sky); L.fillRect(0, 0, LW, HORIZON);
  if (ph.phase === 'run' && ph.i > 0 && ph.local < 0.12) ditherBlend(L, prev.pixSky, cur.pixSky, ph.local / 0.12, bx, HORIZON - 92, 352, 92);
  else L.drawImage(cur.pixSky, bx, HORIZON - 92, 352, 92);

  // ground and road, one scanline at a time
  const grassBase = mix(cur.ground, [96, 150, 78], cur.type === 'city' ? 0.35 : 0.6);
  const g1 = rgb(grassBase), g2 = rgb(shade(grassBase, 0.88));
  const water = cur.type === 'water';
  const wa = rgb(mix(cur.mid, [70, 120, 170], 0.6)), wb = rgb(mix(cur.mid, [90, 140, 190], 0.6));
  const rc = cur.palette[2] || [110, 110, 110];
  const r1 = rgb(mix(rc, [118, 116, 112], 0.75)), r2 = rgb(mix(rc, [108, 106, 102], 0.75));
  for (let y = HORIZON + 1; y < LH; y++) {
    const z = (CAMH * K) / (y - HORIZON);
    const alt = Math.floor((cz + z) / 3) % 2 === 0;
    const scale = K / z;
    const cx = LW / 2 - centerAt(nodes, z) * scale;
    const w = ROADW * scale;
    L.fillStyle = alt ? g1 : g2; L.fillRect(0, y, LW, 1);
    if (water) { L.fillStyle = alt ? wa : wb; L.fillRect(0, y, Math.max(0, cx - w * 2.6), 1); }
    L.fillStyle = alt ? '#e9e4dc' : '#c8553d'; L.fillRect(Math.round(cx - w * 1.12), y, Math.round(w * 2.24), 1);
    L.fillStyle = alt ? r1 : r2; L.fillRect(Math.round(cx - w), y, Math.round(w * 2), 1);
    if (alt) { L.fillStyle = '#f4f1ea'; L.fillRect(Math.round(cx - w * 0.03), y, Math.max(1, Math.round(w * 0.06)), 1); }
  }

  // roadside objects, far to near
  const sprites = [];
  const gates = new Map();
  for (let k = 1; k <= n; k++) gates.set(Math.round((k / n) * scene.segs) - 2, k === n ? 'goal' : 'gate');
  for (let i = nodes.length - 1; i >= 1; i--) {
    const nd = nodes[i];
    const sIdx = nd.seg;
    const photoAtSeg = scene.photos[Math.min(n - 1, Math.floor((sIdx / scene.segs) * n))];
    const R = rand(sIdx * 13 + 5);
    if (sIdx % 6 === 0) sprites.push({ z: nd.z, x: nd.x, side: 1, kind: 'pole' });
    if (sIdx % 4 === 2) sprites.push({ z: nd.z, x: nd.x, side: R() < 0.5 ? -1 : 1, kind: photoAtSeg.type, p: photoAtSeg, r: R() });
    if (sIdx % 4 === 0 && photoAtSeg.type !== 'water') sprites.push({ z: nd.z, x: nd.x, side: R() < 0.5 ? -1 : 1, kind: R() < 0.5 ? 'bush' : photoAtSeg.type, p: photoAtSeg, r: R(), far: true });
    if (gates.has(sIdx)) sprites.push({ z: nd.z, x: nd.x, kind: gates.get(sIdx) });
  }
  for (const s of sprites) drawSprite(L, s);

  // runner
  const lean = (centerAt(nodes, 3) - centerAt(nodes, 1)) * 30;
  const stride = cz / 4.2;
  runnerBack(L, LW / 2 + Math.max(-6, Math.min(6, -lean)), LH - 6, stride % 1, 1.1);

  if (ph.phase === 'run' && ph.i > 0 && ph.local < 0.06) { L.fillStyle = `rgba(255,255,255,${0.7 * (1 - ph.local / 0.06)})`; L.fillRect(0, 0, LW, LH); }
  if (ph.phase === 'intro') { L.fillStyle = 'rgba(10,8,20,0.35)'; L.fillRect(0, 0, LW, LH); }
}

function drawSprite(L, s) {
  const scale = K / s.z;
  if (scale < 4) return;
  const cx = LW / 2 - s.x * scale;
  const yb = HORIZON + CAMH * scale;
  const unit = scale / 40;
  const X = (v) => Math.round(v), U = (v) => Math.max(1, Math.round(v * unit));
  if (s.kind === 'gate' || s.kind === 'goal') {
    const half = ROADW * 1.25 * scale;
    L.fillStyle = '#5a4030'; L.fillRect(X(cx - half), X(yb - 70 * unit), U(4), U(70)); L.fillRect(X(cx + half - 4 * unit), X(yb - 70 * unit), U(4), U(70));
    L.fillStyle = s.kind === 'goal' ? '#ffd23f' : '#d4563c'; L.fillRect(X(cx - half), X(yb - 72 * unit), X(half * 2), U(12));
    L.fillStyle = '#fff'; for (let k = 0; k < 8; k++) L.fillRect(X(cx - half + (k + 0.3) * (half / 4)), X(yb - 68 * unit), U(5), U(4));
    return;
  }
  const off = s.side * ROADW * (s.kind === 'pole' ? 1.35 : s.far ? 3.4 : 2.1) * scale;
  const x = cx + off;
  switch (s.kind) {
    case 'pole':
      L.fillStyle = '#6b665f'; L.fillRect(X(x), X(yb - 80 * unit), U(3), U(80));
      L.fillStyle = '#58534d'; L.fillRect(X(x - 7 * unit), X(yb - 74 * unit), U(17), U(2));
      break;
    case 'bush': {
      const c = mix(s.p.ground, [80, 130, 70], 0.6);
      L.fillStyle = rgb(c); L.fillRect(X(x - 10 * unit), X(yb - 10 * unit), U(20), U(10));
      L.fillStyle = rgb(shade(c, 1.18)); L.fillRect(X(x - 6 * unit), X(yb - 10 * unit), U(8), U(3));
      break;
    }
    case 'green': {
      const c = mix(s.p.palette[2] || [70, 120, 60], [70, 130, 70], 0.55);
      L.fillStyle = '#5a4030'; L.fillRect(X(x - 2 * unit), X(yb - 22 * unit), U(4), U(22));
      L.fillStyle = rgb(c); L.fillRect(X(x - 14 * unit), X(yb - 52 * unit), U(28), U(32));
      L.fillStyle = rgb(shade(c, 1.2)); L.fillRect(X(x - 9 * unit), X(yb - 50 * unit), U(12), U(10));
      if (s.p.sakura) { L.fillStyle = '#f6c3d2'; L.fillRect(X(x - 14 * unit), X(yb - 52 * unit), U(28), U(14)); }
      break;
    }
    case 'city': {
      const h = 60 + s.r * 70;
      const c = s.p.palette[1 + Math.floor(s.r * 3)] || [130, 130, 130];
      L.fillStyle = rgb(mix(c, [150, 150, 150], 0.4)); L.fillRect(X(x - 18 * unit), X(yb - h * unit), U(36), U(h));
      L.fillStyle = 'rgba(255,235,170,0.7)'; for (let wy = 8; wy < h - 6; wy += 10) for (let wx = -13; wx < 14; wx += 9) L.fillRect(X(x + wx * unit), X(yb - (h - wy) * unit), U(4), U(4));
      break;
    }
    case 'water':
      L.fillStyle = '#7a6f66'; L.fillRect(X(x - 14 * unit), X(yb - 10 * unit), U(28), U(2)); L.fillRect(X(x - 12 * unit), X(yb - 10 * unit), U(2), U(10)); L.fillRect(X(x + 10 * unit), X(yb - 10 * unit), U(2), U(10));
      break;
    default: {
      const c = mix(s.p.palette[3] || [200, 190, 170], [215, 200, 180], 0.5);
      L.fillStyle = rgb(c); L.fillRect(X(x - 16 * unit), X(yb - 30 * unit), U(32), U(30));
      L.fillStyle = rgb(mix(s.p.palette[0] || [80, 60, 50], [120, 60, 50], 0.5)); L.fillRect(X(x - 19 * unit), X(yb - 40 * unit), U(38), U(10));
      L.fillStyle = 'rgba(255,240,200,0.8)'; L.fillRect(X(x - 9 * unit), X(yb - 22 * unit), U(6), U(6));
    }
  }
}

// ---------- overlay: HUD, postcard, texts ----------

/** Splits text into at most `max` lines of about `per` characters (Japanese has no spaces). */
function wrap(text, per, max) {
  const out = [];
  let rest = text.replace(/\s+/g, ' ').trim();
  while (rest && out.length < max) {
    if (rest.length <= per) { out.push(rest); rest = ''; break; }
    let cut = rest.lastIndexOf(' ', per);
    if (cut < per * 0.5) cut = per;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out[out.length - 1] = out.at(-1).slice(0, per - 1) + '…';
  return out;
}

function postcard(O, p, i, n, local, u, W) {
  const tin = clamp01((local - 0.2) / 0.1), tout = clamp01((local - 0.88) / 0.08);
  if (tin <= 0 || tout >= 1) return;
  const pop = ease(tin);
  const iw = u * 112, ih = u * 84, pad = u * 4, foot = u * 13;
  const cw = iw + pad * 2, ch = ih + pad + foot;
  O.save();
  O.globalAlpha = pop * (1 - tout);
  O.translate(W - u * 82 + tout * u * 60, u * 71);
  O.rotate(((i % 2 ? 1 : -1) * 3.5 * Math.PI) / 180);
  const s = 0.7 + 0.3 * pop + Math.sin(tin * Math.PI) * 0.06;
  O.scale(s, s);
  O.fillStyle = 'rgba(0,0,0,0.35)'; O.fillRect(-cw / 2 + u * 2.5, -ch / 2 + u * 3, cw, ch);
  O.fillStyle = '#fbf7ee'; O.fillRect(-cw / 2, -ch / 2, cw, ch);
  O.imageSmoothingEnabled = false;
  O.drawImage(p.post, -iw / 2, -ch / 2 + pad, iw, ih);
  O.strokeStyle = 'rgba(0,0,0,0.12)'; O.lineWidth = u * 0.5; O.strokeRect(-iw / 2, -ch / 2 + pad, iw, ih);
  dotText(O, `PHOTO ${i + 1}/${n}`, -cw / 2 + pad, ch / 2 - foot + u * 2.5, u * 7.5, '#c8553d', 'left', null);
  dotText(O, '★', cw / 2 - pad, ch / 2 - foot + u * 2, u * 8, '#e0a32e', 'right', null);
  O.restore();
}

export function hud(O, scene, t) {
  const u = O.canvas.width / LW;
  const W = O.canvas.width;
  const ph = phaseAt(scene, t);
  const { km, sec } = statsAt(scene, t);
  const n = scene.photos.length;
  const real = !scene.photos[0].synthetic;
  const pace = scene.distanceKm ? scene.timeSec / scene.distanceKm : 0;
  if (ph.phase !== 'intro') {
    windowBox(O, u * 4, u * 4, u * 86, u * 38, u * 0.8, 'rgba(10,10,30,0.7)');
    dotText(O, `TIME  ${fmtTime(sec)}`, u * 10, u * 9, u * 8.5);
    dotText(O, `DIST  ${km.toFixed(2)}km`, u * 10, u * 20, u * 8.5, '#ffe066');
    dotText(O, `PACE  ${fmtPace(pace)}`, u * 10, u * 31, u * 8.5, '#9fe0ff');
    if (real) dotText(O, `PHOTO ${ph.i + 1}/${n}`, W - u * 6, u * 8, u * 8, '#fff', 'right');
    miniMap(O, scene, routeF(scene, ph.phase === 'outro' ? 1 : ph.run), W - u * 52, LH * u - u * 52, u * 46, u);
  }
  if (ph.phase === 'run' && real) {
    const p = scene.photos[ph.i];
    if (ph.i > 0 && ph.local < 0.22) {
      O.globalAlpha = 1 - clamp01((ph.local - 0.14) / 0.08);
      dotText(O, 'CHECKPOINT!', W / 2, u * 50, u * 18, '#ffe066', 'center');
      O.globalAlpha = 1;
    }
    postcard(O, p, ph.i, n, ph.local, u, W);
    if (p.comment && ph.local > 0.3 && ph.local < 0.92) {
      const lines = wrap(p.comment, 15, 3);
      const k = clamp01((ph.local - 0.3) / 0.25);
      let left = Math.ceil(lines.join('').length * k);
      const bw = u * (Math.max(...lines.map((l) => l.length)) * 8.5 + 14);
      const top = 150 - lines.length * 11;
      windowBox(O, u * 6, u * top, bw, u * (lines.length * 11 + 12), u * 0.8, 'rgba(10,10,30,0.8)');
      lines.forEach((l, j) => { const s = l.slice(0, Math.max(0, left)); left -= l.length; if (s) dotText(O, s, u * 13, u * (top + 6 + j * 11), u * 8.5); });
    }
  }
  if (ph.phase === 'intro') {
    dotText(O, 'RUN WITH SHINTARO', W / 2, u * 22, u * 12, '#ffe066', 'center');
    if (scene.title) dotText(O, scene.title.length > 22 ? scene.title.slice(0, 21) + '…' : scene.title, W / 2, u * 40, u * 10, '#fff', 'center');
    const c = ph.p < 0.3 ? '3' : ph.p < 0.55 ? '2' : ph.p < 0.8 ? '1' : 'GO!';
    dotText(O, c, W / 2, u * 70, u * 34, c === 'GO!' ? '#7ee081' : '#fff', 'center');
  }
  if (ph.phase === 'outro') {
    O.globalAlpha = clamp01(ph.p * 3);
    dotText(O, 'FINISH', W / 2, u * 34, u * 28, '#ffe066', 'center');
    windowBox(O, u * 64, u * 78, W - u * 128, u * 46, u);
    dotText(O, `${scene.distanceKm.toFixed(2)} km   ${fmtTime(scene.timeSec)}`, W / 2, u * 86, u * 11, '#fff', 'center');
    dotText(O, `AVG ${fmtPace(pace)}/km${real ? `   PHOTO ×${n}` : ''}`, W / 2, u * 104, u * 8.5, '#9fe0ff', 'center');
    O.globalAlpha = 1;
  }
}

function miniMap(O, scene, f, x, y, size, u) {
  O.fillStyle = 'rgba(10,10,30,0.65)'; O.fillRect(x - u * 3, y - u * 3, size + u * 6, size + u * 6);
  O.strokeStyle = 'rgba(255,255,255,0.85)'; O.lineWidth = u * 0.9;
  O.beginPath();
  scene.route.pts.forEach(([a, b], i) => { const X = x + a * size, Y = y + b * size; i ? O.lineTo(X, Y) : O.moveTo(X, Y); });
  O.stroke();
  O.fillStyle = '#ffd23f';
  for (const p of scene.photos) if (!p.synthetic) { const q = routeAt(scene.route, p.f); O.fillRect(x + q.x * size - u, y + q.y * size - u, u * 2, u * 2); }
  const p = routeAt(scene.route, f);
  O.fillStyle = '#ff5a3c'; O.fillRect(x + p.x * size - u * 2, y + p.y * size - u * 2, u * 4, u * 4);
}

/** Paints one full frame at time t: the low-res world upscaled, then the overlay. */
export function renderGameFrame(O, lo, scene, t) {
  const L = lo.getContext('2d');
  L.setTransform(1, 0, 0, 1, 0, 0);
  draw(L, scene, t);
  O.imageSmoothingEnabled = false;
  O.drawImage(lo, 0, 0, O.canvas.width, O.canvas.height);
  hud(O, scene, t);
}
