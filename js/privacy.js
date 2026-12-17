// Privacy zones: circles (e.g. around home) whose route points are never published.
// Pure functions.
import { haversine } from './geo.js';

export function inZone(lat, lng, zones) {
  if (lat == null || lng == null) return null;
  for (const z of zones || []) {
    if (haversine({ lat, lng }, { lat: z.lat, lng: z.lng }) <= z.radius) return z;
  }
  return null;
}

/**
 * Removes every point inside a zone. Where a cut happens in the middle of the run the
 * line is split into a new segment, so the published line never bridges across a zone.
 * Extra fields on points (cumulative distance, elapsed time...) are kept untouched, so
 * published stats still describe the real run.
 *
 * Returns { points, removed, cuts } where cuts are the zones that removed anything.
 */
export function applyZones(points, zones) {
  if (!zones?.length) return { points: points.slice(), removed: 0, cuts: [] };
  const out = [];
  const cuts = new Set();
  let removed = 0;
  let segOut = 0;
  let prevKeptSeg = null; // original segment of the last kept point
  let gap = false;
  for (const p of points) {
    const z = inZone(p.lat, p.lng, zones);
    if (z) { removed++; cuts.add(z); gap = true; continue; }
    const origSeg = p.s ?? 0;
    if (out.length && (gap || origSeg !== prevKeptSeg)) segOut++;
    out.push({ ...p, s: segOut });
    prevKeptSeg = origSeg;
    gap = false;
  }
  return { points: out, removed, cuts: [...cuts] };
}
