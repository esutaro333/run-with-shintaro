// Video export (experimental). Renders the same frames as the player onto an off-screen
// canvas and records them with MediaRecorder. Chrome records MP4 (H.264) where supported,
// otherwise WebM.
//
// Future: replace MediaRecorder with WebCodecs VideoEncoder + an MP4 muxer to encode
// faster than real time; renderFrame(ctx, tl, t, assets) already renders any t on demand,
// so only this file changes.
import { buildTimeline } from './timeline.js';
import { renderFrame, cameraFor } from './renderer.js';
import { TileCache } from './tilemap.js';
import { tileSource } from '../tiles.js';

export const PRESETS = {
  landscape: { width: 1280, height: 720 },
  portrait: { width: 720, height: 1280 },  // for phone stories
};

export function pickMime() {
  const c = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || null;
}

/**
 * @param share, images (Map src→img), text
 * @param opts { preset, fps, onProgress(fraction, phase), signal }
 * @returns { blob, mime, ext }
 */
export async function exportVideo(share, images, text, opts = {}) {
  const { width, height } = PRESETS[opts.preset || 'landscape'];
  const fps = opts.fps || 30;
  const mime = pickMime();
  if (!mime) throw new Error('MediaRecorder is not supported in this browser');
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const tl = buildTimeline(share);
  const src = tileSource(share.tiles);
  tl.tilesMax = src.maxZoom;
  const tiles = new TileCache(share.tiles);
  const assets = { tiles, images, text: { ...text, photoCount: share.photos.length }, attribution: src.text };

  // 1) preload every tile the camera will need, so no frame shows a hole
  const views = [];
  for (let t = 0; t <= tl.duration; t += 0.4) views.push(cameraFor(tl, tl.stateAt(t), width, height));
  opts.onProgress?.(0, 'tiles');
  await tiles.ensure(views);

  // 2) record in real time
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
      if (opts.signal?.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
      const t = Math.min(tl.duration, (performance.now() - start) / 1000);
      renderFrame(ctx, tl, t, assets);
      track.requestFrame?.();
      opts.onProgress?.(t / tl.duration, 'record');
      if (t >= tl.duration) resolve(); else setTimeout(step, 1000 / fps);
    };
    step();
  }).finally(() => rec.state !== 'inactive' && rec.stop());
  await done;
  const type = mime.split(';')[0];
  return { blob: new Blob(chunks, { type }), mime: type, ext: type === 'video/mp4' ? 'mp4' : 'webm' };
}
