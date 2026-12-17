// Public share page. ?id=<shareId> loads shares/<id>/share.json (published);
// ?preview=<runId> builds the same package from this device's data (nothing uploaded).
import { setLang, getLang, t, applyI18n, formatDate, replayText } from './i18n.js';
import { h, add, icon } from './ui-lite.js';
import { formatDuration, formatPace } from './geo.js';
import { ReplayPlayer, loadImages, loadFonts } from './replay/player.js';
import { tileSource } from './tiles.js';
import { GamePlayer, loadGameFont, exportGameVideo } from './game/player.js';
import { buildGameScene } from './game/road.js';

const params = new URLSearchParams(location.search);
const main = document.getElementById('main');
const LANG_KEY = 'rws.shareLang';
let state = null; // { share, resolve, preview }
let player = null;
const MODE_KEY = 'rws.shareMode';
let mode = ['game', 'map'].includes(params.get('mode')) ? params.get('mode') : (localStorage.getItem(MODE_KEY) || 'game');
let gameScene = null;
let gameSceneReady = null; // promise

function initialLang() {
  const q = params.get('lang');
  if (q) return q;
  const saved = localStorage.getItem(LANG_KEY);
  if (saved) return saved;
  try { const s = JSON.parse(localStorage.getItem('rws.settings') || '{}'); if (s.lang) return s.lang; } catch { /* ignore */ }
  return (navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en';
}

function applyLang(l) {
  setLang(l);
  document.querySelectorAll('.lang-toggle button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
}

document.querySelectorAll('.lang-toggle button').forEach((b) => b.addEventListener('click', () => {
  localStorage.setItem(LANG_KEY, b.dataset.lang);
  applyLang(b.dataset.lang);
  if (state) render();
  else applyI18n();
}));

async function load() {
  const id = params.get('id');
  const preview = params.get('preview');
  if (preview) {
    const { buildShare } = await import('./share-build.js');
    const built = await buildShare(preview, { forPreview: true });
    return { share: built.share, resolve: (src) => built.photoUrls.get(src), preview: true };
  }
  if (!id || !/^[0-9a-z]{6,40}$/.test(id)) throw new Error('missing id');
  const base = new URL(`shares/${id}/`, location.href);
  const res = await fetch(new URL('share.json', base));
  if (!res.ok) throw new Error('not found');
  const share = await res.json();
  return { share, resolve: (src) => new URL(src, base).href, preview: false };
}

let images = null;
let imagesReady = null;

function render() {
  const { share, resolve, preview } = state;
  const keep = player && player.mode === mode;
  const wasT = keep ? player.t : 0;
  const wasPlaying = keep && player.playing;
  player?.destroy();
  const game = mode === 'game';
  document.title = `${share.title || t('run.untitled')} — Run With Shintaro`;
  const s = share.stats;

  const canvas = h('canvas', { 'aria-label': share.title || 'replay' });
  const overlay = h('button.start-overlay', { type: 'button' }, h('span.disc', icon('play')), h('span.lbl', t('share.tapToStart')));
  const stage = h(`div.stage${game ? '.game' : ''}`, canvas, wasT > 0 ? null : overlay);
  const modeBtn = (m, label) => h('button', { type: 'button', 'aria-pressed': String(mode === m), on: { click: () => { if (mode === m) return; mode = m; localStorage.setItem(MODE_KEY, m); render(); } } }, label);
  const modes = h('div.mode-toggle', { role: 'group', 'aria-label': t('share.mode') }, modeBtn('game', t('share.modeGame')), modeBtn('map', t('share.modeMap')));
  const saveBtn = game ? h('button.btn.small', { type: 'button' }, icon('download'), h('span', t('share.saveVideo'))) : null;
  const playBtn = h('button.btn.icon', { type: 'button', 'aria-label': t('share.play') }, icon('play'));
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'seek' });
  const seekWrap = h('div.seek-wrap', seek);
  const time = h('span.time', '0:00');
  const speed = h('select', { 'aria-label': t('share.speed') }, [0.5, 1, 1.5, 2].map((v) => h('option', { value: v, selected: v === 1 }, `${v}×`)));
  const fsBtn = h('button.btn.icon', { type: 'button', 'aria-label': t('share.fullscreen'), title: t('share.fullscreen') }, icon('fullscreen'));

  const diary = share.photos.length ? h('section.diary',
    h('h2', t('share.diary')),
    h('div.polaroids', share.photos.map((p, i) => h('button.polaroid', { type: 'button', on: { click: () => { seekToPhoto(i); stage.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } },
      h('img', { src: resolve(p.src), alt: p.comment || `${t('share.photo')} ${i + 1}`, loading: 'lazy', width: p.w, height: p.h }),
      p.comment ? h('p.c', p.comment) : null,
      h('div.m', h('span', `${(p.along / 1000).toFixed(2)} km`), h('span', formatDuration(p.e * 1000))),
    )))) : null;

  main.replaceChildren();
  add(main,
    preview ? h('div.preview-flag', t('share.preview')) : null,
    h('section.cover',
      h('div.eyebrow', t('share.by', { name: share.author || 'Shintaro' })),
      h('h1', share.title || t('run.untitled')),
      share.date ? h('p.muted', formatDate(share.date)) : null,
      h('div.rule'),
      h('div.stats',
        h('div.stat', h('div.label', t('stat.distance')), h('div.value', (s.distance / 1000).toFixed(2), h('span.unit', 'km'))),
        h('div.stat', h('div.label', t('stat.time')), h('div.value', formatDuration(s.time * 1000))),
        h('div.stat', h('div.label', t('stat.pace')), h('div.value', formatPace(s.pace), h('span.unit', '/km'))),
        h('div.stat', h('div.label', t('stat.photos')), h('div.value', share.photos.length)),
      ),
      share.comment ? h('p.comment', share.comment) : null,
    ),
    modes,
    stage,
    h('div.controls', playBtn, seekWrap, time, speed, fsBtn, saveBtn),
    diary,
    h('footer.s-foot', h('span', t('share.madeWith')), h('span', `Map: ${tileSource(share.tiles).text}`)),
  );

  if (game) {
    player = new GamePlayer(canvas, gameScene);
    if (!gameScene) ensureGameScene().then((sc) => { if (player instanceof GamePlayer) player.setScene(sc); });
  } else {
    player = new ReplayPlayer(canvas, share, { text: replayText(), images: images || new Map() });
  }
  player.mode = mode;
  window.__player = player; // for automated checks
  const drawTicks = () => {
    seekWrap.querySelectorAll('.tick').forEach((x) => x.remove());
    const times = game ? player.photoTimes : player.tl.photoTimes;
    for (const pt of times) seekWrap.append(h('span.tick', { style: { left: `${(pt / player.duration) * 100}%` } }));
  };
  drawTicks();
  player.addEventListener('ready', drawTicks);
  if (wasT) player.seek(wasT);
  if (saveBtn) saveBtn.addEventListener('click', () => saveVideo(saveBtn));

  const updateTime = () => {
    seek.value = String(Math.round((player.t / player.duration) * 1000));
    time.textContent = `${formatDuration(player.t * 1000)} / ${formatDuration(player.duration * 1000)}`;
  };
  const updateState = () => {
    playBtn.replaceChildren(icon(player.playing ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', t(player.playing ? 'share.pause' : 'share.play'));
  };
  player.addEventListener('time', updateTime);
  player.addEventListener('state', updateState);
  updateTime();

  const start = () => { overlay.remove(); player.play(); };
  overlay.addEventListener('click', start);
  canvas.addEventListener('click', () => player.toggle());
  playBtn.addEventListener('click', () => { overlay.remove(); player.toggle(); });
  seek.addEventListener('input', () => { overlay.remove(); player.seek((Number(seek.value) / 1000) * player.duration); });
  speed.addEventListener('change', () => player.setSpeed(Number(speed.value)));
  fsBtn.addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.().catch(() => {}); });
  document.addEventListener('keydown', onKey);

  function seekToPhoto(i) {
    if (game) {
      if (!gameScene) return;
      const j = gameScene.photos.findIndex((p) => p.idx === i);
      if (j >= 0) { overlay.remove(); player.seek(Math.max(0, gameScene.photoTimes[j] - 0.55)); if (!player.playing) player.play(); }
      return;
    }
    const ph = player.tl.phases.find((p) => p.type === 'photo' && p.photo.idx === i);
    if (ph) { overlay.remove(); player.seek(ph.t0 + 0.75); if (!player.playing) player.play(); }
  }
  if (wasPlaying) player.play();
  applyI18n(main);
}

/** Builds the game scene once the photos are loaded (photos → pixel art). */
function ensureGameScene() {
  if (!gameSceneReady) {
    gameSceneReady = (async () => {
      await Promise.all([imagesReady, loadGameFont()]);
      gameScene = await buildGameScene(state.share, images || new Map(), { title: state.share.title || t('run.untitled') });
      window.__gameScene = gameScene;
      return gameScene;
    })();
  }
  return gameSceneReady;
}

let saving = false;
async function saveVideo(btn) {
  if (saving) return;
  saving = true;
  const label = btn.querySelector('span');
  btn.disabled = true;
  try {
    const sc = await ensureGameScene();
    const { blob, ext } = await exportGameVideo(sc, { onProgress: (f) => { label.textContent = t('share.recording', { p: Math.round(f * 100) }); } });
    const a = h('a', { href: URL.createObjectURL(blob), download: `run-with-shintaro-${new Date().toISOString().slice(0, 10)}.${ext}` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    window.__lastVideo = { size: blob.size, type: blob.type };
  } catch (e) {
    console.warn(e);
    alert(t('share.videoFailed'));
  } finally {
    saving = false;
    btn.disabled = false;
    label.textContent = t('share.saveVideo');
  }
}

function onKey(e) {
  if (!player || e.target.closest('input, select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); document.querySelector('.start-overlay')?.remove(); player.toggle(); }
  if (e.code === 'ArrowRight') player.seek(player.t + 5);
  if (e.code === 'ArrowLeft') player.seek(player.t - 5);
}

(async () => {
  applyLang(initialLang());
  applyI18n();
  try {
    state = await load();
  } catch (e) {
    console.warn(e);
    main.replaceChildren(h('div.not-found', icon('pin'), h('p', t('share.notFound')), h('a.btn', { href: './' }, t('brand'))));
    return;
  }
  loadFonts().then(() => player?.requestRender());
  imagesReady = loadImages(state.share, state.resolve).then((m) => { images = m; });
  render();
  await imagesReady;
  if (player && !(player instanceof GamePlayer)) player.setImages(images);
})();
