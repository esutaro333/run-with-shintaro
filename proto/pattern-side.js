// Pattern A: side-scrolling pixel-art run. Each photo, turned into pixel art, becomes the
// backdrop of a "stage"; the street in front (fence, trees, poles, ground) is generated from
// that photo's colours and scene type. Checkpoint signs mark each photo.
import { LW, LH, INTRO, RUN, OUTRO, DURATION, phaseAt, statsAt, rand, rgb, shade, mix, px, pline, runnerSide, ditherBlend, dotText, windowBox, fmtTime, ease, clamp01 } from './common.js';

const SPEED = 92;          // low-res px per second
const RUNNER_X = 78, FEET = 163, GROUND = 150;

function worldX(t) {
  if (t < INTRO) return 0;
  if (t < INTRO + RUN) return (t - INTRO) * SPEED;
  const o = Math.min(OUTRO, t - INTRO - RUN);
  const dec = Math.min(o, 1.2);
  return RUN * SPEED + SPEED * (dec - (dec * dec) / 2.4);
}

export const sideScroller = {
  id: 'side',
  draw(L, scene, t) {
    const ph = phaseAt(scene, t);
    const n = scene.photos.length;
    const cur = scene.photos[ph.i];
    const prev = scene.photos[Math.max(0, ph.i - 1)];
    const wx = worldX(t);

    // backdrop: the photo as pixel art, panning slowly; dithered dissolve into the next stage
    L.imageSmoothingEnabled = false;
    const pan = -Math.round(ph.local * 30);
    if (ph.phase === 'run' && ph.i > 0 && ph.local < 0.14) ditherBlend(L, prev.pixWide, cur.pixWide, ph.local / 0.14, pan, 0, 352, 150);
    else L.drawImage(cur.pixWide, ph.phase === 'outro' ? -30 : pan, 0, 352, 150);

    // mid layer, generated from the photo's palette and type, scrolling at half speed
    midLayer(L, cur, wx * 0.5);

    // ground: grass edge + paving
    const g = cur.ground, dark = cur.palette[0];
    L.fillStyle = rgb(mix(shade(g, 0.8), [90, 140, 70], cur.type === 'green' ? 0.5 : 0.15));
    L.fillRect(0, GROUND, LW, 4);
    const pave = mix(g, [150, 145, 138], 0.6);
    L.fillStyle = rgb(pave); L.fillRect(0, GROUND + 4, LW, LH - GROUND - 4);
    L.fillStyle = rgb(shade(pave, 0.82));
    const off = Math.floor(wx) % 16;
    for (let y = GROUND + 4, row = 0; y < LH; y += 7, row++) {
      L.fillRect(0, y, LW, 1);
      for (let x = -off + (row % 2) * 8; x < LW; x += 16) L.fillRect(x, y, 1, 7);
    }
    L.fillStyle = rgb(shade(dark, 1.3)); L.fillRect(0, LH - 4, LW, 4);

    // utility poles (電柱) and props on the ground plane
    const r0 = Math.floor((wx - 60) / 150);
    for (let k = r0; k < r0 + 4; k++) {
      const x = k * 150 - wx + 40;
      pole(L, x);
      const R = rand(k + 3);
      if (R() < 0.35) vending(L, x + 60);
    }

    // checkpoint signs: one per photo, passing the runner a third of the way into its stage
    for (let i = 0; i < n; i++) {
      const tSign = INTRO + (i + 0.33) * (RUN / n);
      const sx = Math.round(worldX(tSign) - wx + RUNNER_X + 6);
      if (sx > -30 && sx < LW + 30) sign(L, sx, i === n - 1);
    }

    // runner
    const stride = t < INTRO ? 0 : wx / 26;
    L.save(); L.translate(RUNNER_X, FEET); L.scale(2, 2);
    runnerSide(L, 0, 0, stride % 1);
    L.restore();
    // dust puffs
    if (ph.phase === 'run') { L.fillStyle = 'rgba(255,255,255,0.5)'; const d = (stride * 2) % 1; px(L, RUNNER_X - 10 - d * 14, FEET - 1 - d * 3, 2, 2); }

    // falling petals on cherry stages
    if (cur.sakura) { L.fillStyle = '#ffd6e2'; const R = rand(ph.i + 9); for (let k = 0; k < 24; k++) { const x0 = R() * LW, sp = 12 + R() * 18; px(L, (x0 - t * 25 + LW * 2) % LW, (R() * LH + t * sp) % GROUND, 2, 1); } }

    // intro: dark veil; outro: confetti
    if (ph.phase === 'intro') { L.fillStyle = `rgba(10,8,20,${0.55 * (1 - ease((ph.p - 0.7) / 0.3))})`; L.fillRect(0, 0, LW, LH); }
    if (ph.phase === 'outro') {
      const R = rand(77);
      for (let k = 0; k < 70; k++) {
        L.fillStyle = ['#ff5a5a', '#ffd23f', '#4fc3f7', '#7ee081', '#ffffff'][k % 5];
        const x = R() * LW, sp = 30 + R() * 50, y = -10 + (t - INTRO - RUN) * sp - R() * 60;
        if (y > -2 && y < LH) px(L, x + Math.sin(t * 3 + k) * 4, y, 2, 2);
      }
    }
  },

  hud(O, scene, t) {
    const u = O.canvas.width / LW;
    const ph = phaseAt(scene, t);
    const { km, sec } = statsAt(scene, t);
    const n = scene.photos.length;
    if (ph.phase !== 'intro' || ph.p > 0.85) {
      dotText(O, `TIME ${fmtTime(sec)}`, u * 8, u * 6, u * 9);
      dotText(O, `${km.toFixed(2)} km`, u * 8, u * 17, u * 9, '#ffe066');
      dotText(O, `STAGE ${Math.min(n, ph.i + 1)}/${n}`, O.canvas.width - u * 8, u * 6, u * 9, '#fff', 'right');
    }
    // checkpoint numbers on the signs
    const wx = worldX(t);
    for (let i = 0; i < n; i++) {
      const tSign = INTRO + (i + 0.33) * (RUN / n);
      const sx = worldX(tSign) - wx + RUNNER_X + 6;
      if (sx > -30 && sx < LW + 30) dotText(O, i === n - 1 ? 'GOAL' : `${((scene.distanceKm * (i + 0.33)) / n).toFixed(1)}`, (sx + 1) * u, 118 * u, u * 6.5, '#1a1420', 'center', null);
    }
    // caption for the current photo
    if (ph.phase === 'run' && ph.local > 0.08 && ph.local < 0.92) {
      const p = scene.photos[ph.i];
      const text = p.comment || p.label;
      const k = clamp01((ph.local - 0.1) / 0.35);
      const shown = text.slice(0, Math.ceil(text.length * k));
      const w = Math.min(O.canvas.width - u * 120, u * 12 + text.length * u * 9.2);
      windowBox(O, (O.canvas.width - w) / 2, u * 30, w, u * 26, u, 'rgba(20,16,40,0.85)');
      dotText(O, p.label, O.canvas.width / 2, u * 33, u * 7, '#ffe066', 'center', null);
      dotText(O, shown, O.canvas.width / 2, u * 43, u * 9, '#fff', 'center', null);
    }
    if (ph.phase === 'intro') {
      const a = 1 - clamp01((ph.p - 0.8) / 0.2);
      O.globalAlpha = a;
      dotText(O, "TODAY'S RUN", O.canvas.width / 2, u * 40, u * 22, '#ffe066', 'center');
      dotText(O, scene.title, O.canvas.width / 2, u * 72, u * 12, '#fff', 'center');
      if (scene.date) dotText(O, scene.date, O.canvas.width / 2, u * 90, u * 8, '#ddd', 'center');
      if (Math.floor(t * 3) % 2 === 0) dotText(O, '▶ START', O.canvas.width / 2, u * 118, u * 10, '#fff', 'center');
      O.globalAlpha = 1;
    }
    if (ph.phase === 'outro') {
      const a = clamp01(ph.p * 3);
      O.globalAlpha = a;
      dotText(O, 'GOAL!!', O.canvas.width / 2, u * 30, u * 26, '#ffe066', 'center');
      windowBox(O, u * 80, u * 66, O.canvas.width - u * 160, u * 64, u);
      const pace = scene.timeSec / scene.distanceKm;
      const rows = [['きょり', `${scene.distanceKm.toFixed(2)} km`], ['タイム', fmtTime(scene.timeSec)], ['ペース', `${Math.floor(pace / 60)}'${String(Math.round(pace % 60)).padStart(2, '0')}"/km`], ['しゃしん', `${n} まい`]];
      rows.forEach(([k, v], r) => { dotText(O, k, u * 96, u * (74 + r * 13), u * 9); dotText(O, v, O.canvas.width - u * 96, u * (74 + r * 13), u * 9, '#fff', 'right'); });
      O.globalAlpha = 1;
    }
  },
};

function midLayer(L, p, off) {
  const R0 = Math.floor(off / 24);
  const base = p.palette[1] || [60, 60, 60];
  for (let k = R0 - 1; k < R0 + 16; k++) {
    const R = rand(k * 7 + p.idx * 131);
    const x = k * 24 - off;
    if (p.type === 'city') {
      const h = 18 + Math.floor(R() * 26);
      L.fillStyle = rgb(shade(base, 0.9 + R() * 0.3)); L.fillRect(Math.round(x), GROUND - h, 22, h);
      L.fillStyle = 'rgba(255,230,160,0.55)';
      for (let wy = GROUND - h + 3; wy < GROUND - 4; wy += 5) for (let wx2 = 3; wx2 < 20; wx2 += 5) if (R() < 0.5) px(L, x + wx2, wy, 2, 2);
    } else if (p.type === 'green') {
      const r = 7 + Math.floor(R() * 6);
      const c = mix(base, [60, 120, 60], 0.5);
      L.fillStyle = rgb(shade(c, 0.85)); L.fillRect(Math.round(x + 10), GROUND - 10, 3, 10);
      L.fillStyle = rgb(c); blob(L, x + 11, GROUND - 10 - r, r);
      L.fillStyle = rgb(shade(c, 1.25)); blob(L, x + 9, GROUND - 12 - r, r * 0.45);
    } else if (p.type === 'water') {
      L.fillStyle = rgb(mix(base, [80, 130, 170], 0.6)); L.fillRect(Math.round(x), GROUND - 8, 24, 8);
      L.fillStyle = 'rgba(255,255,255,0.6)'; if (R() < 0.6) px(L, x + R() * 18, GROUND - 6 + R() * 4, 4, 1);
      L.fillStyle = '#7a6f66'; L.fillRect(Math.round(x), GROUND - 14, 24, 2); L.fillRect(Math.round(x + 2), GROUND - 14, 2, 6);
    } else {
      L.fillStyle = rgb(mix(base, [200, 190, 170], 0.4)); L.fillRect(Math.round(x), GROUND - 12, 24, 12);
      L.fillStyle = rgb(shade(mix(base, [200, 190, 170], 0.4), 0.8)); for (let b = 0; b < 24; b += 6) L.fillRect(Math.round(x + b), GROUND - 12, 1, 12);
      if (R() < 0.3) { L.fillStyle = '#4f8a4a'; blob(L, x + 12, GROUND - 14, 5); }
    }
  }
}

function blob(L, cx, cy, r) {
  for (let y = -r; y <= r; y++) { const w = Math.round(Math.sqrt(r * r - y * y)); L.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1); }
}

function pole(L, x) {
  x = Math.round(x);
  L.fillStyle = '#6b665f'; L.fillRect(x, 40, 4, 118);
  L.fillStyle = '#58534d'; L.fillRect(x - 8, 50, 20, 2); L.fillRect(x - 5, 58, 14, 2);
  L.fillStyle = 'rgba(30,30,30,0.55)';
  for (let k = 0; k < 150; k += 2) { const y = 51 + Math.round(Math.sin((k / 150) * Math.PI) * 6); L.fillRect(x + 4 + k, y, 2, 1); }
  L.fillStyle = '#e8e2d4'; L.fillRect(x - 1, 96, 6, 10); L.fillStyle = '#2d5aa0'; L.fillRect(x, 98, 4, 2);
}

function vending(L, x) {
  x = Math.round(x);
  L.fillStyle = '#eeeae2'; L.fillRect(x, 124, 18, 32);
  L.fillStyle = '#2d6fc0'; L.fillRect(x, 124, 18, 5);
  const c = ['#d8452f', '#f2b134', '#3a8f4c', '#6b4a2f'];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { L.fillStyle = c[(i + r) % 4]; L.fillRect(x + 2 + i * 4, 131 + r * 7, 3, 5); }
  L.fillStyle = '#333'; L.fillRect(x + 4, 148, 10, 4);
  L.fillStyle = 'rgba(255,255,220,0.25)'; L.fillRect(x - 3, 156, 24, 2);
}

function sign(L, x, goal) {
  L.fillStyle = '#5a4030'; L.fillRect(x, 120, 2, 40);
  L.fillStyle = goal ? '#ffd23f' : '#ffffff'; L.fillRect(x - 12, 112, 26, 14);
  L.fillStyle = '#d4563c'; L.fillRect(x - 12, 112, 26, 2); L.fillRect(x - 12, 124, 26, 2);
}
