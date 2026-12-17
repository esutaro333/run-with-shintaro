// Creating runs from GPX files and the built-in sample.
import { db, uid } from './db.js';
import { parseGpx } from './gpx.js';
import { trackDistance, movingTime, haversine } from './geo.js';
import { linkPhoto } from './photo-link.js';
import { cumulative } from './geo.js';

export async function importGpx(file) {
  const { name, points, hasTime } = parseGpx(await file.text());
  if (points.length < 2) throw new Error('no points');
  if (!hasTime) {
    // estimate times at 6:00/km so the replay and stats still work
    let t = Date.now() - 3600e3;
    points[0].t = t;
    for (let i = 1; i < points.length; i++) { t += (haversine(points[i - 1], points[i]) / 1000) * 360e3; points[i].t = Math.round(t); }
  }
  const run = {
    id: uid(), source: 'gpx', title: name || file.name.replace(/\.gpx$/i, ''), comment: '',
    startedAt: points[0].t, endedAt: points.at(-1).t, points,
    distance: trackDistance(points), movingTime: movingTime(points), createdAt: Date.now(), timesEstimated: !hasTime,
  };
  await db.put('runs', run);
  return run;
}

// A loop around the Imperial Palace moat (皇居ラン), counter-clockwise from Sakuradamon.
const PALACE = [
  [35.67752, 139.75331], [35.67712, 139.75080], [35.67689, 139.74843], [35.67760, 139.74640], [35.67912, 139.74490],
  [35.68130, 139.74390], [35.68335, 139.74340], [35.68520, 139.74400], [35.68700, 139.74500], [35.68880, 139.74660],
  [35.69040, 139.74890], [35.69150, 139.75180], [35.69140, 139.75470], [35.69050, 139.75760], [35.68880, 139.75960],
  [35.68690, 139.76100], [35.68500, 139.76170], [35.68300, 139.76120], [35.68100, 139.76000], [35.67920, 139.75820],
  [35.67800, 139.75600], [35.67752, 139.75331],
];

const SAMPLE_PHOTOS = [
  { f: 0.02, label: '桜田門', en: 'Sakuradamon', sky: ['#f7d9b5', '#e9a27b'], ground: '#5b6b4e', comment: { ja: 'スタートは桜田門。朝の空気がつめたい。', en: 'Starting at Sakuradamon. Crisp morning air.' }, kind: 'gate' },
  { f: 0.27, label: '半蔵門', en: 'Hanzomon', sky: ['#d9e7ef', '#9fc1d6'], ground: '#4d5e4a', comment: { ja: 'ゆるい上り坂。ここが一番きつい。', en: 'A gentle climb — the toughest part.' }, kind: 'wall' },
  { f: 0.4, label: '千鳥ヶ淵', en: 'Chidorigafuchi', sky: ['#fbe3ea', '#f3b6c5'], ground: '#7a8c6a', comment: { ja: 'お濠の水面に冬の光。春は桜でいっぱいになる。', en: 'Winter light on the moat. In spring it fills with cherry blossoms.' }, kind: 'water' },
  { f: 0.62, label: '竹橋', en: 'Takebashi', sky: ['#e8eef2', '#b5c8d4'], ground: '#5f6a70', comment: { ja: '首都高の下をくぐる。東京らしい景色。', en: 'Under the expressway. Very Tokyo.' }, kind: 'city' },
  { f: 0.8, label: '和田倉噴水公園', en: 'Wadakura Fountain', sky: ['#fff0d6', '#f5c98c'], ground: '#6d7f5b', comment: { ja: '丸の内のビルが朝日に光っていた。', en: 'Marunouchi towers glowing in the sunrise.' }, kind: 'city' },
];

function densify(latlngs, stepM = 9) {
  const out = [];
  for (let i = 1; i < latlngs.length; i++) {
    const a = { lat: latlngs[i - 1][0], lng: latlngs[i - 1][1] }, b = { lat: latlngs[i][0], lng: latlngs[i][1] };
    const n = Math.max(1, Math.round(haversine(a, b) / stepM));
    for (let k = 0; k < n; k++) out.push({ lat: a.lat + (b.lat - a.lat) * (k / n), lng: a.lng + (b.lng - a.lng) * (k / n) });
  }
  out.push({ lat: latlngs.at(-1)[0], lng: latlngs.at(-1)[1] });
  return out;
}

async function drawScene(p, lang) {
  const c = document.createElement('canvas');
  c.width = 1200; c.height = 900;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 900);
  g.addColorStop(0, p.sky[0]); g.addColorStop(1, p.sky[1]);
  x.fillStyle = g; x.fillRect(0, 0, 1200, 900);
  // sun
  x.fillStyle = 'rgba(255,250,235,.85)';
  x.beginPath(); x.arc(880, 230, 90, 0, Math.PI * 2); x.fill();
  // far hills / buildings
  x.fillStyle = 'rgba(70,80,90,.25)';
  if (p.kind === 'city') for (let i = 0; i < 12; i++) x.fillRect(40 + i * 95, 360 - (i * 53 % 180), 70, 400);
  else { x.beginPath(); x.moveTo(0, 520); for (let i = 0; i <= 12; i++) x.lineTo(i * 100, 470 - Math.sin(i * 1.3) * 40); x.lineTo(1200, 900); x.lineTo(0, 900); x.fill(); }
  // ground / water
  x.fillStyle = p.ground; x.fillRect(0, 600, 1200, 300);
  if (p.kind === 'water') {
    x.fillStyle = 'rgba(120,160,190,.85)'; x.fillRect(0, 650, 1200, 250);
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 3;
    for (let i = 0; i < 14; i++) { x.beginPath(); x.moveTo(60 + i * 80, 700 + (i % 3) * 50); x.lineTo(110 + i * 80, 700 + (i % 3) * 50); x.stroke(); }
    x.fillStyle = 'rgba(240,170,190,.8)';
    for (let i = 0; i < 40; i++) { x.beginPath(); x.arc((i * 137) % 1200, 380 + (i * 71) % 220, 26 + (i % 4) * 8, 0, Math.PI * 2); x.fill(); }
  }
  if (p.kind === 'gate' || p.kind === 'wall') {
    x.fillStyle = '#d9d2c3';
    for (let r = 0; r < 5; r++) for (let i = 0; i < 9; i++) x.fillRect(80 + i * 120 + (r % 2) * 60, 440 + r * 34, 112, 30);
    if (p.kind === 'gate') { x.fillStyle = '#3b3430'; x.fillRect(440, 300, 320, 150); x.fillStyle = '#5a4a3e'; x.beginPath(); x.moveTo(400, 310); x.lineTo(600, 240); x.lineTo(800, 310); x.fill(); }
  }
  // label like a stamp
  x.font = '600 56px "Shippori Mincho", serif';
  x.fillStyle = 'rgba(255,255,255,.92)';
  x.fillText(lang === 'ja' ? p.label : p.en, 60, 840);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
}

export async function createSample(lang = 'ja') {
  const base = densify(PALACE);
  const start = new Date(); start.setHours(6, 40, 0, 0); start.setDate(start.getDate() - 1);
  let t = start.getTime();
  const points = [];
  for (let i = 0; i < base.length; i++) {
    const p = base[i];
    // a little GPS wobble and pace variation (about 5:40/km)
    const wob = Math.sin(i * 0.7) * 0.000012;
    if (i > 0) t += (haversine(base[i - 1], p) / 1000) * (330e3 + Math.sin(i / 40) * 25e3);
    points.push({ lat: p.lat + wob, lng: p.lng - wob, t: Math.round(t), s: 0 });
  }
  const run = {
    id: uid(), source: 'sample',
    title: lang === 'ja' ? '皇居をひとまわり' : 'Around the Imperial Palace',
    comment: lang === 'ja' ? 'サンプルのランです。写真の位置や公開前の確認を試せます。' : 'A sample run to try photo placement and the publishing review.',
    startedAt: points[0].t, endedAt: points.at(-1).t, points,
    distance: trackDistance(points), movingTime: movingTime(points), createdAt: Date.now(),
  };
  await db.put('runs', run);
  const cum = cumulative(points);
  const { resizeImage } = await import('./photos.js');
  for (const sp of SAMPLE_PHOTOS) {
    const at = points[Math.floor(sp.f * (points.length - 1))];
    const blob = await drawScene(sp, lang);
    const thumb = await resizeImage(blob, 480, 0.8);
    const photo = {
      id: uid(), runId: run.id, name: `${sp.en}.jpg`, addedAt: Date.now(), blob, thumb: thumb.blob, w: 1200, h: 900,
      takenAt: at.t, timeSource: 'exif', exifLat: at.lat + 0.0001, exifLng: at.lng, comment: sp.comment[lang] || sp.comment.ja, public: true,
    };
    Object.assign(photo, linkPhoto(photo, points, cum));
    await db.put('photos', photo);
  }
  return run;
}
