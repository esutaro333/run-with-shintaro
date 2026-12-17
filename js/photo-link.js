// Linking photos to a run's route. Pure functions.
// A photo carries what was read from EXIF ({ takenAt, exifLat, exifLng }) and, once linked,
// { along, lat, lng, placement } where along is the distance (m) along the route.
import { cumulative, nearestOnTrack, distanceAtTime, pointAtDistance } from './geo.js';

export const GPS_SNAP_MAX_M = 250;      // a geotagged photo farther than this from the route is not snapped
export const TIME_TOLERANCE_MS = 10 * 60 * 1000; // photos up to 10 min before/after the run still match by time

/**
 * Decides where a photo sits on the route.
 * Priority: EXIF GPS (snapped to the route) → capture time (interpolated) → none (manual).
 * `tzOffsetMin` shifts the capture time, for cameras whose clock is off or in another zone.
 */
export function linkPhoto(photo, points, cum = cumulative(points), { tzOffsetMin = 0 } = {}) {
  if (!points.length) return { placement: 'none' };
  if (photo.exifLat != null && photo.exifLng != null) {
    const near = nearestOnTrack(points, cum, photo.exifLat, photo.exifLng);
    if (near && near.dist <= GPS_SNAP_MAX_M) {
      const p = pointAtDistance(points, cum, near.along);
      return { placement: 'gps', along: near.along, lat: p.lat, lng: p.lng, offRoute: near.dist };
    }
  }
  if (photo.takenAt != null) {
    const t = photo.takenAt + tzOffsetMin * 60000;
    const along = distanceAtTime(points, cum, t, TIME_TOLERANCE_MS);
    if (along != null) {
      const p = pointAtDistance(points, cum, along);
      return { placement: 'time', along, lat: p.lat, lng: p.lng };
    }
  }
  return { placement: 'none' };
}

/** Manual placement: the user tapped (lat,lng) on the map; snap it to the route. */
export function placeManually(points, cum, lat, lng) {
  const near = nearestOnTrack(points, cum, lat, lng);
  const p = pointAtDistance(points, cum, near.along);
  return { placement: 'manual', along: near.along, lat: p.lat, lng: p.lng };
}
