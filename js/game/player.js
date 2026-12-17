// Player and video export for the game-style run video. Same events as ReplayPlayer
// ('time', 'state', 'ended') so the share page drives both the same way.
import { LW, LH, renderGameFrame } from './road.js';
import { dotText } from './pixel.js';

export const GAME_W = 1280, GAME_H = 720;

export async function loadGameFont() {
  if (!document.fonts?.load) return;
  await Promise.race([document.fonts.load('16px "DotGothic16"', 'TIMEあ'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
}

function lowCanvas() {
  const c = document.createElement('canvas');
  c.width = LW; c.height = LH;
  return c;
}

export class GamePlayer extends EventTarget {
  constructor(canvas, scene = null) {
    super();
    this.canvas = canvas;
    canvas.width = GAME_W; canvas.height = GAME_H;
    this.ctx = canvas.getContext('2d');
    this.lo = lowCanvas();
    this.scene = scene;
    this.t = 0;
    this.speed = 1;
    this.playing = false;
    this._dirty = true;
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  get duration() { return this.scene?.duration || 20; }
  get photoTimes() { return this.scene?.photoTimes || []; }

  setScene(scene) { this.scene = scene; this.requestRender(); this.dispatchEvent(new Event('ready')); this.dispatchEvent(new Event('time')); }
  requestRender() { this._dirty = true; }

  play() {
    if (!this.scene) { this._wantPlay = true; return; }
    if (this.t >= this.duration) this.t = 0;
    this.playing = true;
    this._last = performance.now();
    this.dispatchEvent(new Event('state'));
  }
  pause() { this._wantPlay = false; this.playing = false; this.dispatchEvent(new Event('state')); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) { this.t = Math.max(0, Math.min(this.duration, t)); this.requestRender(); this.dispatchEvent(new Event('time')); }
  setSpeed(s) { this.speed = s; }

  _loop(now) {
    if (this.scene && this._wantPlay) { this._wantPlay = false; this.play(); }
    if (this.playing) {
      const dt = Math.min(0.1, (now - this._last) / 1000);
      this._last = now;
      this.t += dt * this.speed;
      if (this.t >= this.duration) { this.t = this.duration; this.playing = false; this.dispatchEvent(new Event('state')); this.dispatchEvent(new Event('ended')); }
      this._dirty = true;
      this.dispatchEvent(new Event('time'));
    }
    if (this._dirty) {
      if (this.scene) renderGameFrame(this.ctx, this.lo, this.scene, this.t);
      else this._loading(now);
      this._dirty = !this.scene; // keep animating the loading screen
    }
    this._raf = requestAnimationFrame(this._loop);
  }

  _loading(now) {
    const O = this.ctx, u = GAME_W / LW;
    O.fillStyle = '#14162c'; O.fillRect(0, 0, GAME_W, GAME_H);
    const dots = '.'.repeat(1 + (Math.floor(now / 400) % 3));
    dotText(O, `NOW LOADING${dots}`, GAME_W / 2 - u * 50, GAME_H / 2 - u * 6, u * 11, '#fff', 'left');
  }

  destroy() { cancelAnimationFrame(this._raf); this.playing = false; }
}

export function pickVideoMime() {
  const c = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || null;
}

/**
 * Records the game video in real time on an off-screen canvas (the page's player is untouched).
 * Future: WebCodecs + MP4 muxer to encode faster than real time; renderGameFrame renders any t.
 */
export async function exportGameVideo(scene, { onProgress, signal, fps = 30 } = {}) {
  const mime = pickVideoMime();
  if (!mime) throw new Error('MediaRecorder is not supported in this browser');
  const canvas = document.createElement('canvas');
  canvas.width = GAME_W; canvas.height = GAME_H;
  const ctx = canvas.getContext('2d');
  const lo = lowCanvas();
  renderGameFrame(ctx, lo, scene, 0);
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; });
  rec.start(1000);
  const start = performance.now();
  await new Promise((resolve, reject) => {
    const step = () => {
      if (signal?.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
      const t = Math.min(scene.duration, (performance.now() - start) / 1000);
      renderGameFrame(ctx, lo, scene, t);
      track.requestFrame?.();
      onProgress?.(t / scene.duration);
      if (t >= scene.duration) setTimeout(resolve, 200); else setTimeout(step, 1000 / fps);
    };
    step();
  }).finally(() => rec.state !== 'inactive' && rec.stop());
  await done;
  const type = mime.split(';')[0];
  return { blob: new Blob(chunks, { type }), mime: type, ext: type === 'video/mp4' ? 'mp4' : 'webm' };
}
