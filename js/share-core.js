// Builds the public share package from a run. Pure (no DOM): the exact data that will be
// published, so the review screen and tests look at the same thing.
import { cumulative, elapsedAt, simplify, trackDistance, movingTime, pace } from './geo.js';
import { applyZones, inZone } from './privacy.js';

export const SHARE_VERSION = 1;

/** Random, unguessable id for share URLs (base36, ~62 bits). */
export function newShareId(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 12; i++) s += Math.floor(rand() * 36).toString(36);
  return s;
}

/**
 * @param run      { title, comment, startedAt, points, tiles? }
 * @param photos   [{ id, along, lat, lng, comment, public, placement }]
 * @param options  { zones, showDate, author, tiles, simplifyTol, includePhoto(id)->bool }
 * @returns { share, photoPlan, report }
 *   share.photos[i].src is a file name; photoPlan maps it back to the local photo id.
 */
export function buildShareData(run, photos, options = {}) {
  const { zones = [], showDate = true, author = 'Shintaro', tiles = 'gsi-pale', simplifyTol = 2.5 } = options;
  const pts = run.points || [];
  const cum = cumulative(pts);
  const el = elapsedAt(pts);
  const annotated = pts.map((p, i) => ({ lat: p.lat, lng: p.lng, s: p.s ?? 0, d: cum[i], e: el[i] / 1000 }));
  const { points: kept, removed, cuts } = applyZones(annotated, zones);
  const simple = simplify(kept, simplifyTol);
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const route = simple.map((p) => [r6(p.lat), r6(p.lng), Math.round(p.d * 10) / 10, Math.round(p.e * 10) / 10, p.s]);

  const distance = run.distance ?? trackDistance(pts);
  const time = run.movingTime ?? movingTime(pts);

  const photoPlan = [];
  const excluded = [];
  const sharePhotos = [];
  const sorted = photos.filter((p) => p.along != null).sort((a, b) => a.along - b.along);
  for (const ph of sorted) {
    const zone = inZone(ph.lat, ph.lng, zones);
    const wanted = options.includePhoto ? options.includePhoto(ph) : ph.public !== false;
    if (!wanted) { excluded.push({ id: ph.id, reason: 'unchecked' }); continue; }
    if (zone) { excluded.push({ id: ph.id, reason: 'zone', zone: zone.name }); continue; }
    const src = `p${String(sharePhotos.length + 1).padStart(2, '0')}.jpg`;
    // elapsed time at the photo's position on the real route
    let e = 0;
    for (let i = 0; i < annotated.length; i++) { if (annotated[i].d <= ph.along) e = annotated[i].e; else break; }
    sharePhotos.push({ src, along: Math.round(ph.along), lat: r6(ph.lat), lng: r6(ph.lng), e: Math.round(e), comment: ph.comment || '' });
    photoPlan.push({ src, id: ph.id });
  }
  for (const ph of photos.filter((p) => p.along == null)) excluded.push({ id: ph.id, reason: 'unplaced' });

  const d = run.startedAt ? new Date(run.startedAt) : null;
  const share = {
    v: SHARE_VERSION,
    title: run.title || '',
    comment: run.comment || '',
    author,
    date: showDate && d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null,
    stats: { distance: Math.round(distance), time: Math.round(time / 1000), pace: pace(distance, time) && Math.round(pace(distance, time)) },
    tiles,
    route,
    photos: sharePhotos,
  };
  return {
    share,
    photoPlan,
    report: { pointsIn: pts.length, pointsOut: route.length, removed, zonesUsed: cuts.map((z) => z.name), excluded },
  };
}
