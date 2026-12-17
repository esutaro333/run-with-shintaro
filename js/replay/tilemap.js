// A small canvas slippy-map: Web Mercator tiles drawn at fractional zoom. Used by the replay
// so that playback and video export share one drawing path (Leaflet draws DOM, not canvas).
import { tileSource, tileUrl } from '../tiles.js';

const TILE = 256;

export function project(lat, lng, z) {
  const s = TILE * 2 ** z;
  const x = ((lng + 180) / 360) * s;
  const sin = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s;
  return { x, y };
}

/** Zoom at which the bounds fit into w×h with padding (px). */
export function fitZoom(b, w, h, pad = 40, maxZoom = 17) {
  for (let z = maxZoom; z > 2; z -= 0.25) {
    const a = project(b.n, b.w, z), c = project(b.s, b.e, z);
    if (c.x - a.x <= w - pad * 2 && c.y - a.y <= h - pad * 2) return z;
  }
  return 3;
}

export class TileCache {
  constructor(sourceKey, onLoad = () => {}) {
    this.src = tileSource(sourceKey);
    this.map = new Map();
    this.onLoad = onLoad;
  }

  get(z, x, y) {
    const n = 2 ** z;
    if (y < 0 || y >= n) return null;
    x = ((x % n) + n) % n;
    const key = `${z}/${x}/${y}`;
    let e = this.map.get(key);
    if (!e) {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // keeps the canvas exportable to video
      e = { img, ok: false, failed: false };
      img.onload = () => { e.ok = true; this.onLoad(); };
      img.onerror = () => { e.failed = true; };
      img.src = tileUrl(this.src, z, x, y);
      this.map.set(key, e);
    }
    return e;
  }

  /** Resolves when every tile needed for the view is loaded (or failed). For video export. */
  async ensure(views) {
    const pending = [];
    for (const v of views) {
      for (const { z, x, y } of this.tilesFor(v)) {
        const e = this.get(z, x, y);
        if (e && !e.ok && !e.failed) pending.push(new Promise((r) => { e.img.addEventListener('load', r, { once: true }); e.img.addEventListener('error', r, { once: true }); }));
      }
    }
    await Promise.all(pending);
  }

  tilesFor({ lat, lng, zoom, w, h }) {
    const z = Math.max(this.src.minZoom ?? 0, Math.min(this.src.maxZoom, Math.floor(zoom)));
    const scale = 2 ** (zoom - z);
    const c = project(lat, lng, z);
    const halfW = w / 2 / scale, halfH = h / 2 / scale;
    const out = [];
    for (let tx = Math.floor((c.x - halfW) / TILE); tx <= Math.floor((c.x + halfW) / TILE); tx++)
      for (let ty = Math.floor((c.y - halfH) / TILE); ty <= Math.floor((c.y + halfH) / TILE); ty++) out.push({ z, x: tx, y: ty });
    return out;
  }

  /** Draws the map centred on (lat,lng) at fractional zoom. Missing tiles fall back to a parent tile. */
  draw(ctx, { lat, lng, zoom, w, h }) {
    const z = Math.max(this.src.minZoom ?? 0, Math.min(this.src.maxZoom, Math.floor(zoom)));
    const scale = 2 ** (zoom - z);
    const c = project(lat, lng, z);
    const size = TILE * scale;
    const ox = w / 2 - c.x * scale, oy = h / 2 - c.y * scale;
    for (const { x, y } of this.tilesFor({ lat, lng, zoom, w, h })) {
      const dx = ox + x * size, dy = oy + y * size;
      const e = this.get(z, x, y);
      if (e?.ok) { ctx.drawImage(e.img, Math.floor(dx), Math.floor(dy), Math.ceil(size) + 1, Math.ceil(size) + 1); continue; }
      // parent fallback: a blurrier tile is better than a hole
      for (let up = 1; up <= 3 && z - up >= 0; up++) {
        const pz = z - up, k = 2 ** up;
        const px = Math.floor(x / k), py = Math.floor(y / k);
        const n2 = 2 ** pz;
        const key = `${pz}/${((px % n2) + n2) % n2}/${py}`;
        const pe = this.map.get(key);
        if (pe?.ok) {
          const sub = TILE / k;
          ctx.drawImage(pe.img, (x - px * k) * sub, (y - py * k) * sub, sub, sub, Math.floor(dx), Math.floor(dy), Math.ceil(size) + 1, Math.ceil(size) + 1);
          break;
        }
      }
    }
    // returns a projector for overlays drawn in the same view
    return (la, ln) => { const p = project(la, ln, z); return { x: ox + p.x * scale, y: oy + p.y * scale }; };
  }
}
