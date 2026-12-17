// Pattern B: behind-the-runner pseudo-3D road, like an arcade racer but on foot.
// The road bends where the real route turned; the horizon is the current photo as pixel art;
// roadside objects (utility poles, trees, buildings, water) come from the photo's scene type.
import { LW, LH, INTRO, RUN, OUTRO, phaseAt, statsAt, rand, rgb, shade, mix, px, runnerBack, ditherBlend, dotText, windowBox, fmtTime, fmtPace, ease, clamp01, routeAt } from './common.js';

const HORIZON = 78;
const K = 150;          // projection scale
const CAMH = 0.55;      // camera height (world units)
const ROADW = 1.0;      // half road width
const DRAW = 70;        // segments drawn ahead
const RUN_SEGS = 520;   // segments covered while running

function camZ(t) {
  if (t < INTRO) return 0;
  const v = RUN_SEGS / RUN;
  if (t < INTRO + RUN) return (t - INTRO) * v;
  const o = Math.min(1.4, t - INTRO - RUN);
  return RUN_SEGS + v * (o - (o * o) / 2.8);
}

/** Curvature per segment from the route's turns (cached on the scene). */
function curves(scene) {
  if (scene._curves) return scene._curves;
  const total = RUN_SEGS + DRAW + 60;
  const c = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    const f = Math.min(1, k / RUN_SEGS);
    const a0 = routeAt(scene.route, f).ang, a1 = routeAt(scene.route, Math.min(1, f + 0.02)).ang;
    let d = a1 - a0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    c[k] = Math.max(-0.006, Math.min(0.006, d * 0.01));
  }
  // smooth
  const s = new Float32Array(total);
  for (let k = 0; k < total; k++) { let a = 0, n = 0; for (let j = -12; j <= 12; j++) { const q = k + j; if (q >= 0 && q < total) { a += c[q]; n++; } } s[k] = a / n; }
  scene._curves = s;
  return s;
}

/** Lateral road centre at each drawn segment ahead of the camera. */
function project(scene, t) {
  const cz = camZ(t);
  const base = Math.floor(cz), frac = cz - base;
  const cv = curves(scene);
  const nodes = [];
  let x = 0, dx = -cv[base] * frac;
  for (let n = 0; n <= DRAW; n++) {
    const z = n + 1 - frac;
    nodes.push({ z, x, seg: base + n });
    dx += cv[Math.min(cv.length - 1, base + n)];
    x += dx;
  }
  return { nodes, cz, base };
}

function centerAt(nodes, z) {
  for (let i = 0; i < nodes.length - 1; i++) if (z <= nodes[i + 1].z) { const a = nodes[i], b = nodes[i + 1]; const f = (z - a.z) / (b.z - a.z); return a.x + (b.x - a.x) * f; }
  return nodes.at(-1).x;
}

export const road = {
  id: 'road',
  draw(L, scene, t) {
    const ph = phaseAt(scene, t);
    const cur = scene.photos[ph.i], prev = scene.photos[Math.max(0, ph.i - 1)];
    const { nodes, cz } = project(scene, t);
    const cv = curves(scene);

    // backdrop: the photo as the horizon, shifting with the bends
    let bend = 0; for (let k = 0; k < Math.floor(cz); k++) bend += cv[k];
    const bx = Math.max(-32, Math.min(0, -16 - bend * 900));
    L.imageSmoothingEnabled = false;
    if (ph.phase === 'run' && ph.i > 0 && ph.local < 0.12) ditherBlend(L, prev.pixSky, cur.pixSky, ph.local / 0.12, bx, HORIZON - 92, 352, 92);
    else L.drawImage(cur.pixSky, bx, HORIZON - 92, 352, 92);

    // ground and road, one scanline at a time (crisp pixels)
    const grassBase = mix(cur.ground, [96, 150, 78], cur.type === 'city' ? 0.35 : 0.6);
    const g1 = rgb(grassBase), g2 = rgb(shade(grassBase, 0.88));
    const water = cur.type === 'water';
    const wa = rgb(mix(cur.mid, [70, 120, 170], 0.6)), wb = rgb(mix(cur.mid, [90, 140, 190], 0.6));
    const r1 = rgb(mix(cur.palette[2] || [110, 110, 110], [118, 116, 112], 0.75)), r2 = rgb(mix(cur.palette[2] || [110, 110, 110], [108, 106, 102], 0.75));
    for (let y = HORIZON + 1; y < LH; y++) {
      const z = (CAMH * K) / (y - HORIZON);
      const seg = Math.floor(cz + z);
      const alt = Math.floor((cz + z) / 3) % 2 === 0;
      const scale = K / z;
      const cx = LW / 2 - centerAt(nodes, z) * scale;
      const w = ROADW * scale;
      L.fillStyle = alt ? g1 : g2; L.fillRect(0, y, LW, 1);
      if (water) { L.fillStyle = alt ? wa : wb; L.fillRect(0, y, Math.max(0, cx - w * 2.6), 1); }
      L.fillStyle = alt ? '#e9e4dc' : '#c8553d'; L.fillRect(Math.round(cx - w * 1.12), y, Math.round(w * 2.24), 1);
      L.fillStyle = alt ? r1 : r2; L.fillRect(Math.round(cx - w), y, Math.round(w * 2), 1);
      if (alt) { L.fillStyle = '#f4f1ea'; L.fillRect(Math.round(cx - w * 0.03), y, Math.max(1, Math.round(w * 0.06)), 1); }
      void seg;
    }

    // roadside objects, far to near
    const sprites = [];
    const n = scene.photos.length;
    for (let i = nodes.length - 1; i >= 1; i--) {
      const nd = nodes[i];
      const sIdx = nd.seg;
      const photoAtSeg = scene.photos[Math.min(n - 1, Math.floor((sIdx / RUN_SEGS) * n))];
      const R = rand(sIdx * 13 + 5);
      if (sIdx % 6 === 0) sprites.push({ z: nd.z, x: nd.x, side: 1, kind: 'pole' });
      if (sIdx % 4 === 2) sprites.push({ z: nd.z, x: nd.x, side: R() < 0.5 ? -1 : 1, kind: photoAtSeg.type, p: photoAtSeg, r: R() });
      // checkpoint gates at each photo boundary
      for (let k = 1; k <= n; k++) if (sIdx === Math.round((k / n) * RUN_SEGS) - 2) sprites.push({ z: nd.z, x: nd.x, kind: k === n ? 'goal' : 'gate' });
    }
    for (const s of sprites) drawSprite(L, s);

    // runner
    const lean = (centerAt(nodes, 3) - centerAt(nodes, 1)) * 30;
    const stride = cz / 4.2;
    runnerBack(L, LW / 2 + Math.max(-6, Math.min(6, -lean)), LH - 6, stride % 1, 1.1);

    if (ph.phase === 'run' && ph.i > 0 && ph.local < 0.06) { L.fillStyle = `rgba(255,255,255,${0.7 * (1 - ph.local / 0.06)})`; L.fillRect(0, 0, LW, LH); }
    if (ph.phase === 'intro') { L.fillStyle = 'rgba(10,8,20,0.35)'; L.fillRect(0, 0, LW, LH); }
  },

  hud(O, scene, t) {
    const u = O.canvas.width / LW;
    const W = O.canvas.width;
    const ph = phaseAt(scene, t);
    const { km, sec } = statsAt(scene, t);
    const n = scene.photos.length;
    const pace = scene.timeSec / scene.distanceKm;
    if (ph.phase !== 'intro') {
      windowBox(O, u * 4, u * 4, u * 86, u * 38, u * 0.8, 'rgba(10,10,30,0.7)');
      dotText(O, `TIME  ${fmtTime(sec)}`, u * 10, u * 9, u * 8.5);
      dotText(O, `DIST  ${km.toFixed(2)}km`, u * 10, u * 20, u * 8.5, '#ffe066');
      dotText(O, `PACE  ${fmtPace(pace)}`, u * 10, u * 31, u * 8.5, '#9fe0ff');
      const p = scene.photos[ph.i];
      dotText(O, `AREA ${ph.i + 1}  ${p.label}`, W - u * 6, u * 8, u * 8, '#fff', 'right');
      // mini map with the real route
      miniMap(O, scene, ph.phase === 'outro' ? 1 : ph.run, W - u * 52, LH * u - u * 52, u * 46, u);
    }
    if (ph.phase === 'run' && ph.local < 0.22 && ph.i > 0) {
      const a = 1 - clamp01((ph.local - 0.14) / 0.08);
      O.globalAlpha = a;
      dotText(O, 'CHECKPOINT!', W / 2, u * 52, u * 18, '#ffe066', 'center');
      dotText(O, scene.photos[ph.i].label, W / 2, u * 74, u * 11, '#fff', 'center');
      O.globalAlpha = 1;
    }
    if (ph.phase === 'run' && ph.local > 0.25 && ph.local < 0.9 && scene.photos[ph.i].comment) {
      // left of the runner, wrapped to two lines so it never covers him
      const c = scene.photos[ph.i].comment, per = 14;
      const lines = c.length > per ? [c.slice(0, Math.ceil(c.length / 2)), c.slice(Math.ceil(c.length / 2))] : [c];
      const bw = u * (Math.max(...lines.map((l) => l.length)) * 8.5 + 14);
      windowBox(O, u * 6, u * (150 - lines.length * 11), bw, u * (lines.length * 11 + 12), u * 0.8, 'rgba(10,10,30,0.78)');
      lines.forEach((l, k) => dotText(O, l, u * 13, u * (156 - lines.length * 11 + k * 11), u * 8.5));
    }
    if (ph.phase === 'intro') {
      dotText(O, 'RUN WITH SHINTARO', W / 2, u * 22, u * 12, '#ffe066', 'center');
      dotText(O, scene.title, W / 2, u * 40, u * 10, '#fff', 'center');
      const c = ph.p < 0.3 ? '3' : ph.p < 0.55 ? '2' : ph.p < 0.8 ? '1' : 'GO!';
      dotText(O, c, W / 2, u * 70, u * 34, c === 'GO!' ? '#7ee081' : '#fff', 'center');
    }
    if (ph.phase === 'outro') {
      O.globalAlpha = clamp01(ph.p * 3);
      dotText(O, 'FINISH', W / 2, u * 34, u * 28, '#ffe066', 'center');
      windowBox(O, u * 64, u * 78, W - u * 128, u * 46, u);
      dotText(O, `${scene.distanceKm.toFixed(2)} km   ${fmtTime(scene.timeSec)}`, W / 2, u * 86, u * 11, '#fff', 'center');
      dotText(O, `AVG ${fmtPace(pace)}/km   PHOTO ×${n}`, W / 2, u * 104, u * 8.5, '#9fe0ff', 'center');
      O.globalAlpha = 1;
    }
  },
};

function drawSprite(L, s) {
  const scale = K / s.z;
  if (scale < 4) return;
  const cx = LW / 2 - s.x * scale;
  const yb = HORIZON + CAMH * scale;
  const unit = scale / 40; // px per "sprite unit"
  const X = (v) => Math.round(v), U = (v) => Math.max(1, Math.round(v * unit));
  if (s.kind === 'gate' || s.kind === 'goal') {
    const half = ROADW * 1.25 * scale;
    L.fillStyle = '#5a4030'; L.fillRect(X(cx - half), X(yb - 70 * unit), U(4), U(70)); L.fillRect(X(cx + half - 4 * unit), X(yb - 70 * unit), U(4), U(70));
    L.fillStyle = s.kind === 'goal' ? '#ffd23f' : '#d4563c'; L.fillRect(X(cx - half), X(yb - 72 * unit), X(half * 2), U(12));
    L.fillStyle = '#fff'; for (let k = 0; k < 8; k++) L.fillRect(X(cx - half + (k + 0.3) * (half / 4)), X(yb - 68 * unit), U(5), U(4));
    return;
  }
  const off = s.side * ROADW * (s.kind === 'pole' ? 1.35 : 2.1) * scale;
  const x = cx + off;
  switch (s.kind) {
    case 'pole':
      L.fillStyle = '#6b665f'; L.fillRect(X(x), X(yb - 80 * unit), U(3), U(80));
      L.fillStyle = '#58534d'; L.fillRect(X(x - 7 * unit), X(yb - 74 * unit), U(17), U(2));
      break;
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
      L.fillStyle = rgb(shade(mix(s.p.palette[0] || [80, 60, 50], [120, 60, 50], 0.5), 1)); L.fillRect(X(x - 19 * unit), X(yb - 40 * unit), U(38), U(10));
      L.fillStyle = 'rgba(255,240,200,0.8)'; L.fillRect(X(x - 9 * unit), X(yb - 22 * unit), U(6), U(6));
    }
  }
}

function miniMap(O, scene, f, x, y, size, u) {
  O.fillStyle = 'rgba(10,10,30,0.65)'; O.fillRect(x - u * 3, y - u * 3, size + u * 6, size + u * 6);
  O.strokeStyle = 'rgba(255,255,255,0.85)'; O.lineWidth = u * 0.9;
  O.beginPath();
  scene.route.pts.forEach(([px2, py], i) => { const X = x + px2 * size, Y = y + py * size; i ? O.lineTo(X, Y) : O.moveTo(X, Y); });
  O.stroke();
  const p = routeAt(scene.route, f);
  O.fillStyle = '#ff5a3c'; O.fillRect(x + p.x * size - u * 2, y + p.y * size - u * 2, u * 4, u * 4);
}
