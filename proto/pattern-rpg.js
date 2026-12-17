// Pattern C: top-down RPG adventure. The real route shape becomes a dirt path through a
// pixel world; each photo grows its own area around the path (houses for streets, woods for
// green photos, ponds for water, cherry trees for pink). At each photo the hero stops and an
// event window shows the photo as pixel art with an RPG-style message.
import { LW, LH, INTRO, RUN, phaseAt, statsAt, rand, rgb, shade, mix, px, hero, dotText, windowBox, fmtTime, clamp01, routeAt } from './common.js';

const T = 16;           // tile size
const MW = 52, MH = 40; // map size in tiles
const WALK = 0.58;      // share of each photo's time spent walking (the rest is the event)

function stopF(i, n) { return (i + 0.92) / n; }

function build(scene) {
  if (scene._rpg) return scene._rpg;
  const n = scene.photos.length;
  const grid = Array.from({ length: MH }, () => new Array(MW).fill('g'));
  const toTile = (f) => { const p = routeAt(scene.route, f); return { x: 4 + p.x * (MW - 9), y: 4 + p.y * (MH - 9), ang: p.ang }; };
  // path
  for (let f = 0; f <= 1; f += 0.0015) {
    const p = toTile(f);
    const tx = Math.round(p.x), ty = Math.round(p.y);
    if (grid[ty]?.[tx]) grid[ty][tx] = 'p';
  }
  const objects = [];
  const free = (x, y, r = 1) => { for (let yy = y - r; yy <= y + r; yy++) for (let xx = x - r; xx <= x + r; xx++) if (!grid[yy] || grid[yy][xx] === undefined || grid[yy][xx] !== 'g') return false; return true; };
  // areas around each photo stop
  scene.photos.forEach((ph, i) => {
    const s = toTile(stopF(i, n));
    const R = rand(i * 977 + 3);
    if (ph.type === 'water') {
      const ox = s.x + (R() < 0.5 ? -4 : 4), oy = s.y + (R() < 0.5 ? -3 : 3);
      for (let y = -3; y <= 3; y++) for (let x = -5; x <= 5; x++) if ((x * x) / 25 + (y * y) / 9 <= 1) { const gx = Math.round(ox + x), gy = Math.round(oy + y); if (grid[gy]?.[gx] === 'g') grid[gy][gx] = 'w'; }
    }
    const count = ph.type === 'green' ? 26 : ph.type === 'city' ? 10 : 12;
    for (let k = 0; k < count * 3 && count > 0; k++) {
      const x = Math.round(s.x + (R() - 0.5) * 14), y = Math.round(s.y + (R() - 0.5) * 12);
      if (!free(x, y, ph.type === 'city' || ph.type === 'street' ? 1 : 0)) continue;
      if (ph.type === 'city' || (ph.type === 'street' && R() < 0.6)) { objects.push({ kind: 'house', x, y, c: ph.palette[2 + Math.floor(R() * 3)] || [180, 80, 60], tall: ph.type === 'city' }); for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) grid[yy][xx] = 'o'; }
      else { objects.push({ kind: ph.sakura ? 'sakura' : 'tree', x, y, c: mix(ph.palette[2] || [70, 120, 60], [60, 130, 60], 0.6) }); grid[y][x] = 'o'; }
    }
    objects.push({ kind: 'spot', x: Math.round(s.x), y: Math.round(s.y), i });
  });
  // sprinkle trees and flowers everywhere else
  const R = rand(4242);
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(R() * MW), y = Math.floor(R() * MH);
    if (!free(x, y, 0)) continue;
    if (R() < 0.55) { objects.push({ kind: 'tree', x, y, c: [70, 128, 66] }); grid[y][x] = 'o'; } else grid[y][x] = 'f';
  }
  // render the static map once
  const map = document.createElement('canvas');
  map.width = MW * T; map.height = MH * T;
  const m = map.getContext('2d');
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) tile(m, grid, x, y);
  objects.sort((a, b) => a.y - b.y).forEach((o) => object(m, o));
  scene._rpg = { map, toTile };
  return scene._rpg;
}

function tile(m, grid, x, y) {
  const c = grid[y][x];
  const X = x * T, Y = y * T;
  const R = rand(x * 31 + y * 17);
  m.fillStyle = (x + y) % 2 ? '#78b45a' : '#74b057'; m.fillRect(X, Y, T, T);
  m.fillStyle = '#5f9a46'; for (let k = 0; k < 3; k++) m.fillRect(X + Math.floor(R() * 14), Y + Math.floor(R() * 14), 2, 1);
  if (c === 'p') {
    m.fillStyle = '#d7bf8a'; m.fillRect(X, Y, T, T);
    m.fillStyle = '#c2a874'; for (let k = 0; k < 4; k++) m.fillRect(X + Math.floor(R() * 14), Y + Math.floor(R() * 14), 2, 2);
    // soften edges toward grass
    m.fillStyle = '#9cb767';
    if (grid[y - 1]?.[x] && grid[y - 1][x] !== 'p') m.fillRect(X, Y, T, 1);
    if (grid[y + 1]?.[x] && grid[y + 1][x] !== 'p') m.fillRect(X, Y + T - 1, T, 1);
    if (grid[y][x - 1] && grid[y][x - 1] !== 'p') m.fillRect(X, Y, 1, T);
    if (grid[y][x + 1] && grid[y][x + 1] !== 'p') m.fillRect(X + T - 1, Y, 1, T);
  } else if (c === 'w') {
    m.fillStyle = '#4f8fce'; m.fillRect(X, Y, T, T);
    m.fillStyle = '#8cc3ef'; m.fillRect(X + 2 + Math.floor(R() * 6), Y + 4 + Math.floor(R() * 8), 5, 1);
    m.fillStyle = '#e8dcb5';
    if (grid[y - 1]?.[x] !== 'w') m.fillRect(X, Y, T, 2);
    if (grid[y + 1]?.[x] !== 'w') m.fillRect(X, Y + T - 2, T, 2);
    if (grid[y][x - 1] !== 'w') m.fillRect(X, Y, 2, T);
    if (grid[y][x + 1] !== 'w') m.fillRect(X + T - 2, Y, 2, T);
  } else if (c === 'f') {
    const col = ['#ffffff', '#ffd23f', '#ff8fa8'][Math.floor(R() * 3)];
    m.fillStyle = col; m.fillRect(X + 4, Y + 5, 2, 2); m.fillRect(X + 10, Y + 9, 2, 2); m.fillRect(X + 6, Y + 11, 2, 2);
  }
}

function object(m, o) {
  const X = o.x * T, Y = o.y * T;
  if (o.kind === 'tree' || o.kind === 'sakura') {
    m.fillStyle = 'rgba(0,0,0,0.2)'; m.fillRect(X + 3, Y + 12, 10, 3);
    m.fillStyle = '#6b4a2f'; m.fillRect(X + 7, Y + 9, 3, 6);
    m.fillStyle = o.kind === 'sakura' ? '#f2a7bd' : rgb(o.c); m.fillRect(X + 2, Y + 1, 12, 9); m.fillRect(X + 4, Y - 1, 8, 12);
    m.fillStyle = o.kind === 'sakura' ? '#ffd3df' : rgb(shade(o.c, 1.25)); m.fillRect(X + 4, Y + 1, 5, 3);
  } else if (o.kind === 'house') {
    const bx = X - T, by = Y - T;
    const h = o.tall ? 34 : 26;
    m.fillStyle = 'rgba(0,0,0,0.2)'; m.fillRect(bx + 4, by + 44, 42, 4);
    m.fillStyle = o.tall ? '#c9cdd2' : '#efe6d6'; m.fillRect(bx + 4, by + 46 - h, 40, h);
    m.fillStyle = rgb(mix(o.c, o.tall ? [90, 100, 120] : [170, 70, 55], 0.5)); m.fillRect(bx + 2, by + 40 - h, 44, o.tall ? 6 : 12);
    m.fillStyle = '#5b4636'; m.fillRect(bx + 21, by + 36, 7, 10);
    m.fillStyle = '#9fd3f0'; m.fillRect(bx + 9, by + 32, 7, 6); m.fillRect(bx + 33, by + 32, 7, 6);
    if (o.tall) { m.fillRect(bx + 9, by + 22, 7, 5); m.fillRect(bx + 33, by + 22, 7, 5); }
  } else if (o.kind === 'spot') {
    m.fillStyle = '#fff6d0'; m.fillRect(X + 3, Y + 3, 10, 10);
    m.fillStyle = '#d4563c'; m.fillRect(X + 5, Y + 5, 6, 6);
  }
}

/** Hero's position along the route at time t (stops at each photo for the event). */
function heroF(scene, t) {
  const n = scene.photos.length;
  const ph = phaseAt(scene, t);
  if (ph.phase === 'intro') return { f: 0, walking: false, ph };
  if (ph.phase === 'outro') return { f: 1, walking: false, ph };
  const f0 = ph.i === 0 ? 0 : stopF(ph.i - 1, n), f1 = stopF(ph.i, n);
  const w = clamp01(ph.local / WALK);
  return { f: f0 + (f1 - f0) * w, walking: ph.local < WALK, ph, event: ph.local >= WALK ? (ph.local - WALK) / (1 - WALK) : null };
}

export const rpg = {
  id: 'rpg',
  draw(L, scene, t) {
    const { map, toTile } = build(scene);
    const { f, walking, ph, event } = heroF(scene, t);
    const p = toTile(Math.min(1, f));
    const hx = p.x * T, hy = p.y * T;
    const camX = Math.max(0, Math.min(map.width - LW, Math.round(hx - LW / 2 + 8)));
    const camY = Math.max(0, Math.min(map.height - LH, Math.round(hy - LH / 2 + 8)));
    L.imageSmoothingEnabled = false;
    L.drawImage(map, -camX, -camY);
    // water shimmer
    const ah = Math.cos(p.ang), av = Math.sin(p.ang);
    let dir = Math.abs(ah) > Math.abs(av) ? (ah < 0 ? 1 : 2) : (av < 0 ? 3 : 0);
    if (!walking) dir = 3;
    const step = walking ? Math.floor(t * 6) % 2 : 0;
    hero(L, Math.round(hx - camX - 8), Math.round(hy - camY - 12), dir, step);
    if (event != null && event < 0.25) { // "!" bubble
      L.fillStyle = '#fff'; L.fillRect(Math.round(hx - camX - 3), Math.round(hy - camY - 28), 8, 11);
      L.fillStyle = '#d4563c'; L.fillRect(Math.round(hx - camX), Math.round(hy - camY - 26), 2, 5); L.fillRect(Math.round(hx - camX), Math.round(hy - camY - 20), 2, 2);
    }
    // event window with the photo as pixel art
    if (event != null && event >= 0.12) {
      const ph2 = scene.photos[ph.i];
      const open = clamp01((event - 0.12) / 0.1);
      const w = 152, h = Math.round(116 * open);
      const x = (LW - w) >> 1, y = 8 + ((116 - h) >> 1);
      L.fillStyle = '#10122a'; L.fillRect(x, y, w, h);
      L.fillStyle = '#fff'; L.fillRect(x + 2, y + 2, w - 4, 1); L.fillRect(x + 2, y + h - 3, w - 4, 1); L.fillRect(x + 2, y + 2, 1, h - 4); L.fillRect(x + w - 3, y + 2, 1, h - 4);
      if (open === 1) L.drawImage(ph2.pixCard, x + 4, y + 4, 144, 108);
    }
    if (ph.phase === 'intro') { L.fillStyle = `rgba(8,8,24,${0.7 * (1 - clamp01((ph.p - 0.75) / 0.25))})`; L.fillRect(0, 0, LW, LH); }
    if (ph.phase === 'outro') { L.fillStyle = `rgba(8,8,24,${0.5 * clamp01(ph.p * 3)})`; L.fillRect(0, 0, LW, LH); }
  },

  hud(O, scene, t) {
    const u = O.canvas.width / LW;
    const W = O.canvas.width;
    const { ph, event } = heroF(scene, t);
    const { km, sec } = statsAt(scene, t);
    const n = scene.photos.length;
    if (ph.phase === 'run') {
      windowBox(O, u * 4, u * 4, u * 70, u * 26, u * 0.8);
      dotText(O, `しんたろう`, u * 10, u * 8, u * 7.5);
      dotText(O, `${km.toFixed(2)}km  ${fmtTime(sec)}`, u * 10, u * 18, u * 7.5, '#ffe066');
    }
    if (event != null && event >= 0.22) {
      const p = scene.photos[ph.i];
      windowBox(O, u * 6, u * 128, W - u * 12, u * 46, u * 0.8);
      const place = /^PHOTO \d+$/.test(p.label) ? `スポット${ph.i + 1}` : p.label;
      const line1 = `しんたろうは ${place}に ついた！`;
      const line2 = p.comment ? `「${p.comment}」` : '';
      const k = clamp01((event - 0.22) / 0.5);
      const total = line1.length + line2.length;
      const shown = Math.ceil(total * k);
      dotText(O, line1.slice(0, shown), u * 14, u * 135, u * 9, '#fff', 'left', null);
      if (shown > line1.length) dotText(O, line2.slice(0, shown - line1.length), u * 14, u * 151, u * 9, '#fff', 'left', null);
      if (k >= 1 && Math.floor(t * 3) % 2 === 0) dotText(O, '▼', W - u * 18, u * 162, u * 7, '#fff', 'left', null);
    }
    if (ph.phase === 'intro') {
      const a = 1 - clamp01((ph.p - 0.75) / 0.25);
      O.globalAlpha = a;
      dotText(O, 'RUN WITH SHINTARO', W / 2, u * 36, u * 16, '#ffe066', 'center');
      dotText(O, '〜 きょうの ぼうけん 〜', W / 2, u * 62, u * 10, '#fff', 'center');
      dotText(O, scene.title, W / 2, u * 82, u * 9, '#ccd', 'center');
      if (Math.floor(t * 3) % 2 === 0) dotText(O, '▶ はじめから', W / 2, u * 120, u * 10, '#fff', 'center');
      O.globalAlpha = 1;
    }
    if (ph.phase === 'outro') {
      O.globalAlpha = clamp01(ph.p * 3);
      windowBox(O, u * 50, u * 26, W - u * 100, u * 120, u);
      dotText(O, 'ぼうけんの きろく', W / 2, u * 34, u * 11, '#ffe066', 'center', null);
      const rows = [['きょり', `${scene.distanceKm.toFixed(2)} km`], ['じかん', fmtTime(scene.timeSec)], ['しゃしん', `${n} まい`], ['けいけんち', `+${Math.round(scene.distanceKm * 100)}`]];
      rows.forEach(([a, b], i) => { dotText(O, a, u * 70, u * (54 + i * 14), u * 9, '#fff', 'left', null); dotText(O, b, W - u * 70, u * (54 + i * 14), u * 9, '#fff', 'right', null); });
      if (ph.p > 0.35) dotText(O, 'しんたろうの レベルが あがった！', W / 2, u * 116, u * 9, '#7ee081', 'center', null);
      O.globalAlpha = 1;
    }
  },
};
