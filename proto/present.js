// Presentation page: three players, one per pattern, sharing a scene built from the photos.
import { LW, LH, DURATION, makeScene, loadUserPhotos } from './common.js';
import { samplePhotos, SAMPLE_ROUTE } from './samples.js';
import { sideScroller } from './pattern-side.js';
import { road } from './pattern-road.js';
import { rpg } from './pattern-rpg.js';

const HW = 1280, HH = 720;

const PATTERNS = [
  { p: sideScroller, tag: 'A', name: '横スクロール・ドット絵ラン',
    pitch: '写真をドット絵にして背景に。手前の道・電柱・木は写真の色と雰囲気から自動生成。写真ごとにチェックポイントを通過していく、昔の横スクロールゲーム風。',
    pros: ['写真がいちばん大きく、はっきり見える', '「どこを走ったか」が一目で伝わる', 'SNSで見たときに分かりやすい'],
    cons: ['画面構成が毎回ほぼ同じ', '道の曲がりなど実際のコースは反映しない'] },
  { p: road, tag: 'B', name: '疾走感の3Dロード',
    pitch: '後ろから見た主人公が道を駆け抜ける疑似3D。実際のコースの曲がり具合がカーブになり、写真は地平線の景色に。通過するたびにCHECKPOINT!',
    pros: ['いちばんスピード感・爽快感がある', '実際のGPSのカーブを再現', 'タイム・距離・ペース表示が映える'],
    cons: ['写真は遠景なので小さめ', '少し慌ただしく感じるかも'] },
  { p: rpg, tag: 'C', name: 'RPG「きょうの ぼうけん」',
    pitch: '実際のコースの形が、ドット絵の世界の一本道に。写真ごとに町・森・池などのエリアができ、着くたびにイベント窓で写真とコメントが出る。最後は「レベルが あがった！」。',
    pros: ['物語っぽく、コメントが読まれやすい', 'コースの形がそのまま地図になる', 'ゆるくて親しみやすい'],
    cons: ['走っている感（スピード）は弱め', '写真表示のたびに足が止まる'] },
];

let scene = null;
const players = [];

function parseTime(s) {
  const parts = String(s).trim().split(':').map(Number);
  if (parts.some((n) => !isFinite(n))) return 1687;
  return parts.reduce((a, n) => a * 60 + n, 0);
}

function meta() {
  return {
    title: document.getElementById('title').value || 'TODAY\'S RUN',
    distanceKm: Math.max(0.1, parseFloat(document.getElementById('dist').value) || 5),
    timeSec: Math.max(60, parseTime(document.getElementById('time').value)),
  };
}

let photos = null, route = SAMPLE_ROUTE;
function rebuild() {
  scene = makeScene(photos, { ...meta(), route });
  const th = document.getElementById('thumbs');
  th.replaceChildren(...scene.photos.map((p) => { const c = document.createElement('canvas'); c.width = p.pixCard.width; c.height = p.pixCard.height; c.getContext('2d').drawImage(p.pixCard, 0, 0); c.title = p.label; return c; }));
  players.forEach((pl) => pl.reset());
}

class Player {
  constructor(def) {
    this.def = def;
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div class="stage"><canvas width="${HW}" height="${HH}"></canvas></div>
      <div class="bar">
        <button class="btn play" type="button">▶ 再生</button>
        <input type="range" min="0" max="${DURATION}" step="0.01" value="0" aria-label="シーク">
        <span class="t">0.0 / ${DURATION}s</span>
        <button class="btn shu rec" type="button">MP4で保存</button>
      </div>
      <div class="body">
        <h3><small>PATTERN ${def.tag}</small>${def.name}</h3>
        <p>${def.pitch}</p>
        <div class="cols">
          <div><h4>◎ いいところ</h4><ul>${def.pros.map((x) => `<li>${x}</li>`).join('')}</ul></div>
          <div><h4>△ 気になるところ</h4><ul>${def.cons.map((x) => `<li>${x}</li>`).join('')}</ul></div>
        </div>
      </div>`;
    document.getElementById('cards').append(card);
    this.card = card;
    this.hi = card.querySelector('canvas');
    this.O = this.hi.getContext('2d');
    this.lo = document.createElement('canvas');
    this.lo.width = LW; this.lo.height = LH;
    this.L = this.lo.getContext('2d');
    this.btn = card.querySelector('.play');
    this.seek = card.querySelector('input[type=range]');
    this.tl = card.querySelector('.t');
    this.recBtn = card.querySelector('.rec');
    this.t = 0; this.playing = false;
    this.btn.onclick = () => (this.playing ? this.pause() : this.play());
    this.seek.oninput = () => { this.pause(); this.t = +this.seek.value; this.render(); };
    this.recBtn.onclick = () => this.record();
  }
  reset() { this.pause(); this.t = 0; this.render(); }
  play() {
    if (this.t >= DURATION) this.t = 0;
    this.playing = true; this.btn.textContent = 'Ⅱ 一時停止';
    let last = performance.now();
    const tick = (now) => {
      if (!this.playing) return;
      this.t = Math.min(DURATION, this.t + (now - last) / 1000); last = now;
      this.render();
      if (this.t >= DURATION) { this.pause(); if (this.onEnd) this.onEnd(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  pause() { this.playing = false; this.btn.textContent = '▶ 再生'; }
  render() {
    if (!scene) return;
    const { L, O } = this;
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.clearRect(0, 0, LW, LH);
    this.def.p.draw(L, scene, this.t);
    O.imageSmoothingEnabled = false;
    O.drawImage(this.lo, 0, 0, HW, HH);
    this.def.p.hud(O, scene, this.t);
    this.seek.value = this.t;
    this.tl.textContent = `${this.t.toFixed(1)} / ${DURATION}s`;
  }
  async record() {
    if (!window.MediaRecorder || !this.hi.captureStream) { alert('このブラウザは動画保存に対応していません（Chrome / Edge をお試しください）'); return; }
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const mime = types.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const stream = this.hi.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    this.recBtn.disabled = true; this.recBtn.textContent = '録画中…';
    this.pause(); this.t = 0; this.render();
    rec.start(500);
    await new Promise((r) => { this.onEnd = r; this.play(); });
    this.onEnd = null;
    await new Promise((r) => setTimeout(r, 300));
    rec.stop(); await done;
    const type = rec.mimeType || mime || 'video/webm';
    const blob = new Blob(chunks, { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `run-with-shintaro-${this.def.p.id}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.recBtn.disabled = false; this.recBtn.textContent = 'MP4で保存';
    window.__lastRecording = { size: blob.size, type };
  }
}

async function init() {
  try { await document.fonts.load('16px "DotGothic16"'); } catch { /* offline */ }
  photos = samplePhotos();
  PATTERNS.forEach((d) => players.push(new Player(d)));
  rebuild();
  window.__players = players;
}

document.getElementById('files').onchange = async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  const st = document.getElementById('status');
  st.textContent = ' 読み込み中…';
  photos = await loadUserPhotos(files);
  route = SAMPLE_ROUTE; // makeScene uses the photos' own GPS instead when every photo has it
  rebuild();
  st.textContent = ` ${photos.length}枚を読み込みました`;
};
document.getElementById('sample').onclick = () => { photos = samplePhotos(); route = SAMPLE_ROUTE; rebuild(); };
document.getElementById('apply').onclick = rebuild;

init();
