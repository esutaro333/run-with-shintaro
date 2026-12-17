// Live replay player: owns a canvas, advances time with requestAnimationFrame and calls
// renderFrame(). Exporter (exporter.js) drives the same renderFrame frame-by-frame.
import { buildTimeline } from './timeline.js';
import { renderFrame } from './renderer.js';
import { TileCache } from './tilemap.js';
import { tileSource } from '../tiles.js';

export async function loadImages(share, resolve) {
  const images = new Map();
  await Promise.all(share.photos.map((p) => new Promise((res) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { images.set(p.src, img); res(); };
    img.onerror = () => res();
    img.src = resolve(p.src);
  })));
  return images;
}

export async function loadFonts() {
  if (!document.fonts?.load) return;
  const fams = ['600 20px "Shippori Mincho"', '20px "Zen Kaku Gothic New"', '20px "Klee One"'];
  await Promise.race([Promise.all(fams.map((f) => document.fonts.load(f, 'あA1'))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
}

export class ReplayPlayer extends EventTarget {
  /**
   * @param canvas
   * @param share   share package
   * @param opts    { resolve(src)→url, text, images? }
   */
  constructor(canvas, share, opts) {
    super();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.share = share;
    this.tl = buildTimeline(share);
    const src = tileSource(share.tiles);
    this.tl.tilesMax = src.maxZoom;
    this.t = 0;
    this.speed = 1;
    this.playing = false;
    this.text = { ...opts.text, photoCount: share.photos.length };
    this.assets = {
      tiles: new TileCache(share.tiles, () => this.requestRender()),
      images: opts.images || new Map(),
      text: this.text,
      attribution: src.text,
    };
    this._raf = null;
    this._dirty = true;
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
    this.resize();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  get duration() { return this.tl.duration; }

  setText(text) { Object.assign(this.text, text); this.requestRender(); }
  setImages(images) { this.assets.images = images; this.requestRender(); }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.requestRender();
  }

  requestRender() { this._dirty = true; }

  play() {
    if (this.t >= this.duration) this.t = 0;
    this.playing = true;
    this._last = performance.now();
    this.dispatchEvent(new Event('state'));
  }

  pause() { this.playing = false; this.dispatchEvent(new Event('state')); }
  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t) { this.t = Math.max(0, Math.min(this.duration, t)); this.requestRender(); this.dispatchEvent(new Event('time')); }
  setSpeed(s) { this.speed = s; }

  _loop(now) {
    if (this.playing) {
      const dt = Math.min(0.1, (now - this._last) / 1000);
      this._last = now;
      this.t += dt * this.speed;
      if (this.t >= this.duration) { this.t = this.duration; this.playing = false; this.dispatchEvent(new Event('state')); this.dispatchEvent(new Event('ended')); }
      this._dirty = true;
      this.dispatchEvent(new Event('time'));
    }
    // the runner pulses even while paused, so keep drawing at a gentle rate
    if (this._dirty || now - (this._lastDraw || 0) > 120) {
      this.state = renderFrame(this.ctx, this.tl, this.t, this.assets);
      this._dirty = false;
      this._lastDraw = now;
    }
    this._raf = requestAnimationFrame(this._loop);
  }

  destroy() { cancelAnimationFrame(this._raf); this._ro.disconnect(); }
}
