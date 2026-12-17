// Ten stand-in "photos" of an early-morning run, drawn in code (so the demo works offline
// and without real photos). Upload your own photos on the page to replace them.

const W = 800, H = 600;

function sky(x, top, bottom, sun = null) {
  const g = x.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (sun) { x.fillStyle = sun.c; x.beginPath(); x.arc(sun.x, sun.y, sun.r, 0, Math.PI * 2); x.fill(); }
}
function houses(x, y, n, seed, cols) {
  for (let i = 0; i < n; i++) {
    const w = 90 + ((i * 37 + seed) % 50), h = 70 + ((i * 53 + seed) % 50), hx = i * (W / n) - 10;
    x.fillStyle = cols[i % cols.length]; x.fillRect(hx, y - h, w, h);
    x.fillStyle = ['#7a3b2e', '#3d4a5c', '#5b5048'][i % 3];
    x.beginPath(); x.moveTo(hx - 8, y - h); x.lineTo(hx + w / 2, y - h - 34); x.lineTo(hx + w + 8, y - h); x.fill();
    x.fillStyle = 'rgba(255,240,200,.75)'; x.fillRect(hx + 18, y - h + 20, 18, 16); x.fillRect(hx + w - 36, y - h + 20, 18, 16);
  }
}
function pole(x, px, y) {
  x.fillStyle = '#5d5a55'; x.fillRect(px, y - 330, 12, 330); x.fillRect(px - 30, y - 300, 72, 8);
  x.strokeStyle = 'rgba(40,40,40,.6)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, y - 290); x.quadraticCurveTo(px / 2, y - 260, px, y - 296); x.quadraticCurveTo(px + 300, y - 250, W, y - 280); x.stroke();
}
function road(x, y, c = '#77736d') { x.fillStyle = c; x.beginPath(); x.moveTo(W * 0.35, y); x.lineTo(W * 0.65, y); x.lineTo(W, H); x.lineTo(0, H); x.fill(); }
function trees(x, y, n, col, seed = 1) {
  for (let i = 0; i < n; i++) {
    const tx = ((i * 97 + seed * 31) % W), r = 40 + ((i * 13 + seed) % 30);
    x.fillStyle = '#5a4030'; x.fillRect(tx - 5, y - r, 10, r);
    x.fillStyle = col; x.beginPath(); x.arc(tx, y - r - 10, r, 0, Math.PI * 2); x.fill();
  }
}

const SCENES = [
  { label: '朝焼けの住宅街', en: 'Dawn streets', comment: 'まだ誰もいない住宅街。空がオレンジ。', draw(x) {
    sky(x, '#f7b27a', '#fde3c2', { x: 620, y: 300, r: 60, c: '#fff4d6' });
    houses(x, 440, 6, 3, ['#e9dccb', '#d9c7b3', '#efe6d8']); pole(x, 170, 600); road(x, 440);
    x.fillStyle = '#fff'; for (let i = 0; i < 5; i++) x.fillRect(W / 2 - 4, 460 + i * 30, 8, 16);
  } },
  { label: '踏切', en: 'Railway crossing', comment: 'カンカンカン…電車待ち。', draw(x) {
    sky(x, '#a9cbe4', '#e8f1f6'); houses(x, 420, 5, 9, ['#d8d2c8', '#c9c2b6']);
    x.fillStyle = '#6f6b66'; x.fillRect(0, 430, W, 170);
    x.fillStyle = '#4a3a30'; for (let i = 0; i < 14; i++) x.fillRect(i * 60, 470, 30, 70);
    x.fillStyle = '#9aa0a6'; x.fillRect(0, 480, W, 8); x.fillRect(0, 525, W, 8);
    x.fillStyle = '#333'; x.fillRect(560, 200, 14, 260);
    for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? '#111' : '#f2d01e'; x.fillRect(340 + i * 22, 380, 22, 12); }
    x.fillStyle = '#e8352b'; x.beginPath(); x.arc(545, 230, 18, 0, 7); x.fill(); x.beginPath(); x.arc(590, 230, 18, 0, 7); x.fill();
    x.fillStyle = '#111'; x.save(); x.translate(567, 175); x.rotate(0.6); x.fillRect(-60, -6, 120, 12); x.rotate(-1.2); x.fillRect(-60, -6, 120, 12); x.restore();
  } },
  { label: '商店街', en: 'Shopping street', comment: 'シャッター街も朝はきれい。', draw(x) {
    sky(x, '#c6d6e2', '#eef2f3');
    for (let i = 0; i < 8; i++) { x.fillStyle = ['#c9b79c', '#b7a48a', '#d6c6ad'][i % 3]; x.fillRect(i * 100, 160, 96, 300); x.fillStyle = '#8d8a85'; x.fillRect(i * 100 + 8, 300, 80, 150); x.fillStyle = 'rgba(0,0,0,.1)'; for (let k = 0; k < 10; k++) x.fillRect(i * 100 + 8, 300 + k * 15, 80, 2); }
    x.fillStyle = 'rgba(200,210,220,.5)'; x.fillRect(0, 120, W, 40);
    for (let i = 0; i < 7; i++) { x.fillStyle = '#d64a35'; x.beginPath(); x.ellipse(60 + i * 115, 210, 16, 24, 0, 0, 7); x.fill(); x.fillStyle = '#222'; x.fillRect(52 + i * 115, 184, 16, 4); }
    x.fillStyle = '#a49c90'; x.fillRect(0, 460, W, 140);
  } },
  { label: '川沿いの土手', en: 'River bank', comment: '土手の上は風が気持ちいい。', draw(x) {
    sky(x, '#8fc0e8', '#dff0fa', { x: 150, y: 140, r: 40, c: '#fffbe8' });
    x.fillStyle = '#9fb7c6'; x.fillRect(0, 300, W, 40);
    x.fillStyle = '#6aa0c8'; x.fillRect(0, 340, W, 110);
    x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 3; for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo((i * 53) % W, 360 + (i % 4) * 22); x.lineTo((i * 53) % W + 30, 360 + (i % 4) * 22); x.stroke(); }
    x.fillStyle = '#7fae5a'; x.beginPath(); x.moveTo(0, 450); x.lineTo(W, 430); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    x.fillStyle = '#c9b48a'; x.beginPath(); x.moveTo(0, 520); x.lineTo(W, 500); x.lineTo(W, 545); x.lineTo(0, 565); x.fill();
  } },
  { label: '神社の参道', en: 'Shrine approach', comment: '鳥居の前で一礼。', draw(x) {
    sky(x, '#b9d3c4', '#eef4ea'); trees(x, 470, 12, '#3f6e45', 4);
    x.fillStyle = '#cfc6b4'; x.beginPath(); x.moveTo(W * 0.42, 420); x.lineTo(W * 0.58, 420); x.lineTo(W * 0.8, H); x.lineTo(W * 0.2, H); x.fill();
    x.fillStyle = '#c8402e'; x.fillRect(300, 210, 22, 230); x.fillRect(478, 210, 22, 230); x.fillRect(262, 200, 276, 22); x.fillRect(285, 245, 230, 14);
    x.fillStyle = '#2b2422'; x.fillRect(255, 188, 290, 14);
  } },
  { label: '桜並木のお濠', en: 'Moat with cherry trees', comment: 'お濠に花びらが浮いていた。', draw(x) {
    sky(x, '#f6dbe3', '#fdf1f3');
    x.fillStyle = '#d9d0c4'; for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) x.fillRect(i * 96 + (r % 2) * 48, 330 + r * 22, 92, 20);
    x.fillStyle = '#7d9fb3'; x.fillRect(0, 418, W, 182);
    for (let i = 0; i < 46; i++) { x.fillStyle = `rgba(240,${160 + (i % 3) * 15},${185 + (i % 2) * 10},.9)`; x.beginPath(); x.arc((i * 137) % W, 200 + (i * 71) % 150, 28 + (i % 4) * 9, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(255,220,230,.9)'; for (let i = 0; i < 60; i++) x.fillRect((i * 89) % W, 440 + (i * 53) % 150, 5, 3);
  } },
  { label: '高架下', en: 'Under the tracks', comment: '高架の下を電車がゴーッ。', draw(x) {
    sky(x, '#b8c4cc', '#e4e8ea');
    x.fillStyle = '#8b8f93'; x.fillRect(0, 140, W, 70); x.fillStyle = '#6d7175'; for (let i = 0; i < 5; i++) x.fillRect(60 + i * 180, 210, 46, 260);
    x.fillStyle = '#2f8a53'; x.fillRect(80, 90, 520, 46); x.fillStyle = '#d8e6ec'; for (let i = 0; i < 12; i++) x.fillRect(96 + i * 42, 100, 30, 18);
    x.fillStyle = '#5e5a56'; x.fillRect(0, 470, W, 130); x.fillStyle = '#fff'; for (let i = 0; i < 8; i++) x.fillRect(i * 110, 530, 60, 8);
  } },
  { label: '公園の池', en: 'Park pond', comment: 'カモが三羽、のんびり。', draw(x) {
    sky(x, '#a8d4ef', '#e6f4fb'); trees(x, 330, 9, '#4f8a4a', 7);
    x.fillStyle = '#6fa64f'; x.fillRect(0, 330, W, 270);
    x.fillStyle = '#5c93c0'; x.beginPath(); x.ellipse(400, 450, 330, 100, 0, 0, 7); x.fill();
    x.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(300 + i * 90, 440 + i * 12, 16, 9, 0, 0, 7); x.fill(); }
  } },
  { label: '坂の上の街並み', en: 'City from the hill', comment: '坂を登りきったらビルの海。', draw(x) {
    sky(x, '#f5c98f', '#fbe9cf', { x: 520, y: 210, r: 55, c: '#fff1cf' });
    for (let i = 0; i < 16; i++) { const h = 120 + ((i * 71) % 180); x.fillStyle = ['#9aa3ab', '#b3b9bf', '#8a939b'][i % 3]; x.fillRect(i * 52, 420 - h, 46, h); x.fillStyle = 'rgba(255,240,200,.6)'; for (let k = 0; k < h / 24; k++) x.fillRect(i * 52 + 8, 430 - h + k * 24, 30, 6); }
    x.fillStyle = '#7b8a63'; x.beginPath(); x.moveTo(0, 470); x.lineTo(W, 400); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    x.fillStyle = '#8c8780'; x.beginPath(); x.moveTo(250, H); x.lineTo(520, 420); x.lineTo(580, 410); x.lineTo(420, H); x.fill();
  } },
  { label: 'ゴールの自販機', en: 'Vending machine at the finish', comment: 'ゴール！ごほうびの缶コーヒー。', draw(x) {
    sky(x, '#9cc6e6', '#eaf4fa', { x: 140, y: 120, r: 45, c: '#fffbe8' }); houses(x, 430, 4, 5, ['#e1d6c6', '#d4c8b4']);
    x.fillStyle = '#e8e4dc'; x.fillRect(470, 180, 190, 300); x.fillStyle = '#2d6fc0'; x.fillRect(470, 180, 190, 40);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { x.fillStyle = ['#d8452f', '#f2b134', '#3a8f4c', '#6b4a2f', '#2d6fc0', '#e8e8e8'][(i + r) % 6]; x.fillRect(484 + i * 29, 236 + r * 52, 20, 34); }
    x.fillStyle = '#333'; x.fillRect(500, 410, 130, 34);
    x.fillStyle = '#8a857e'; x.fillRect(0, 480, W, 120);
  } },
];

export function samplePhotos() {
  return SCENES.map((s) => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    s.draw(c.getContext('2d'));
    return { img: c, label: s.label, labelEn: s.en, comment: s.comment };
  });
}

// the sample run: around the Imperial Palace (same as the app's sample)
export const SAMPLE_ROUTE = [
  [35.67752, 139.75331], [35.67712, 139.75080], [35.67689, 139.74843], [35.67760, 139.74640], [35.67912, 139.74490],
  [35.68130, 139.74390], [35.68335, 139.74340], [35.68520, 139.74400], [35.68700, 139.74500], [35.68880, 139.74660],
  [35.69040, 139.74890], [35.69150, 139.75180], [35.69140, 139.75470], [35.69050, 139.75760], [35.68880, 139.75960],
  [35.68690, 139.76100], [35.68500, 139.76170], [35.68300, 139.76120], [35.68100, 139.76000], [35.67920, 139.75820],
  [35.67800, 139.75600], [35.67752, 139.75331],
];
