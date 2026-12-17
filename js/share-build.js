// Turns a stored run into publishable files: share.json + metadata-free JPEGs.
import { db } from './db.js';
import { buildShareData } from './share-core.js';
import { resizeImage, photosOf } from './photos.js';
import { getSettings } from './settings.js';

export const PUBLISH_MAX = 1600;

/**
 * @param runId
 * @param opts { showDate, includeIds:Set|null (photo ids to publish), forPreview }
 * @returns { share, files:[{name, blob}], report, photoUrls:Map(src→objectURL) }
 */
export async function buildShare(runId, opts = {}) {
  const run = await db.get('runs', runId);
  if (!run) throw new Error('run not found');
  const photos = await photosOf(runId);
  const s = getSettings();
  const { share, photoPlan, report } = buildShareData(run, photos, {
    zones: s.zones,
    showDate: opts.showDate ?? run.showDate ?? s.showDateDefault,
    author: s.author,
    tiles: run.tiles || s.tiles,
    includePhoto: opts.includeIds ? (p) => opts.includeIds.has(p.id) : undefined,
  });
  const files = [];
  const photoUrls = new Map();
  const byId = new Map(photos.map((p) => [p.id, p]));
  for (const { src, id } of photoPlan) {
    const ph = byId.get(id);
    const { blob, w, h } = await resizeImage(ph.blob, PUBLISH_MAX, 0.82);
    const meta = share.photos.find((p) => p.src === src);
    meta.w = w; meta.h = h;
    files.push({ name: src, blob });
    if (opts.forPreview) photoUrls.set(src, URL.createObjectURL(blob));
  }
  files.unshift({ name: 'share.json', blob: new Blob([JSON.stringify(share)], { type: 'application/json' }) });
  return { share, files, report, photoUrls, run };
}
