// Photo import: reads capture time and GPS from EXIF, stores a resized copy on the device,
// and links each photo to the run's route.
import * as exifr from '../vendor/exifr/exifr.mjs';
import { db, uid } from './db.js';
import { cumulative } from './geo.js';
import { linkPhoto } from './photo-link.js';
import { getSettings } from './settings.js';

const STORE_MAX = 2048;  // long edge kept on the device
const THUMB_MAX = 480;

export async function readMeta(file) {
  const out = { takenAt: null, exifLat: null, exifLng: null, timeSource: null };
  try {
    const m = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, iptc: false, icc: false, jfif: false, ihdr: false });
    if (m) {
      const dt = m.DateTimeOriginal || m.CreateDate || m.DateTime;
      if (dt instanceof Date && !isNaN(dt)) { out.takenAt = dt.getTime(); out.timeSource = 'exif'; }
      if (isFinite(m.latitude) && isFinite(m.longitude) && !(m.latitude === 0 && m.longitude === 0)) {
        out.exifLat = m.latitude; out.exifLng = m.longitude;
      }
    }
  } catch { /* no EXIF */ }
  if (out.takenAt == null && file.lastModified) { out.takenAt = file.lastModified; out.timeSource = 'file'; }
  return out;
}

/** Decodes (honouring EXIF orientation), downsizes and re-encodes as JPEG. Re-encoding drops all metadata. */
export async function resizeImage(blob, max, quality = 0.85) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const out = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  return { blob: out, w, h };
}

/** Imports files for a run. Returns the saved photo records. */
export async function addPhotos(run, files, onProgress = () => {}) {
  const cum = cumulative(run.points || []);
  const { photoTzOffsetMin } = getSettings();
  const saved = [];
  let i = 0;
  for (const file of files) {
    onProgress(++i, files.length);
    try {
      const meta = await readMeta(file);
      const big = await resizeImage(file, STORE_MAX, 0.86);
      const thumb = await resizeImage(big.blob, THUMB_MAX, 0.8);
      const photo = {
        id: uid(), runId: run.id, name: file.name, addedAt: Date.now(),
        blob: big.blob, thumb: thumb.blob, w: big.w, h: big.h,
        ...meta, comment: '', public: true,
      };
      Object.assign(photo, linkPhoto(photo, run.points || [], cum, { tzOffsetMin: photoTzOffsetMin }));
      await db.put('photos', photo);
      saved.push(photo);
    } catch (e) {
      console.warn('photo import failed', file.name, e);
      saved.push({ error: true, name: file.name });
    }
  }
  return saved;
}

/** Re-runs automatic linking (e.g. after changing the time offset). Manual placements are kept. */
export async function relinkPhotos(run) {
  const cum = cumulative(run.points || []);
  const { photoTzOffsetMin } = getSettings();
  const photos = await db.byIndex('photos', 'runId', run.id);
  for (const p of photos) {
    if (p.placement === 'manual') continue;
    const link = linkPhoto(p, run.points || [], cum, { tzOffsetMin: photoTzOffsetMin });
    for (const k of ['along', 'lat', 'lng', 'offRoute']) delete p[k];
    Object.assign(p, link);
    await db.put('photos', p);
  }
  return photos;
}

export async function photosOf(runId) {
  const list = await db.byIndex('photos', 'runId', runId);
  return list.sort((a, b) => (a.along ?? Infinity) - (b.along ?? Infinity) || (a.takenAt ?? 0) - (b.takenAt ?? 0));
}

const urlCache = new Map();
/** Object URL for a stored blob, reused across renders. */
export function blobUrl(key, blob) {
  if (!blob) return '';
  const hit = urlCache.get(key);
  if (hit && hit.blob === blob) return hit.url;
  if (hit) URL.revokeObjectURL(hit.url);
  const url = URL.createObjectURL(blob);
  urlCache.set(key, { blob, url });
  return url;
}
