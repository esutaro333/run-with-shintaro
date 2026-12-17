// Geometry and run statistics. Pure functions: no DOM, testable in Node.
// A track point is { t, lat, lng, s? } where t is epoch ms and s is a segment number
// (a new segment starts after a pause, or where the privacy filter cut the line).

const R = 6371008.8; // mean Earth radius in metres
const rad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const seg = (p) => p.s ?? 0;

/** Cumulative distance (m) at every point. Distance is not added across segment breaks. */
export function cumulative(points) {
  const out = new Array(points.length);
  let d = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && seg(points[i]) === seg(points[i - 1])) d += haversine(points[i - 1], points[i]);
    out[i] = d;
  }
  return out;
}

export function trackDistance(points) {
  return points.length ? cumulative(points)[points.length - 1] : 0;
}

/** Moving time in ms: sum of each segment's duration (pauses excluded). */
export function movingTime(points) {
  let total = 0;
  let start = null;
  for (let i = 0; i < points.length; i++) {
    if (start === null) start = points[i].t;
    const last = i === points.length - 1 || seg(points[i + 1]) !== seg(points[i]);
    if (last) { total += points[i].t - start; start = null; }
  }
  return total;
}

/** Moving elapsed time (ms) at every point: the clock a runner sees, which stops while paused. */
export function elapsedAt(points) {
  const out = new Array(points.length);
  let acc = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && seg(points[i]) === seg(points[i - 1])) acc += points[i].t - points[i - 1].t;
    out[i] = acc;
  }
  return out;
}

/** Seconds per km, or null when there is no distance. */
export function pace(distanceM, timeMs) {
  if (!distanceM || distanceM < 1 || !timeMs) return null;
  return timeMs / 1000 / (distanceM / 1000);
}

export function runStats(run) {
  const pts = run.points || [];
  const distance = run.distance ?? trackDistance(pts);
  const time = run.movingTime ?? movingTime(pts);
  return { distance, time, pace: pace(distance, time) };
}

// ---------- formatting ----------
export function formatDuration(ms, { forceHours = false } = {}) {
  if (ms == null || !isFinite(ms)) return '--:--';
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 || forceHours ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function formatPace(secPerKm) {
  if (secPerKm == null || !isFinite(secPerKm)) return "--'--\"";
  const total = Math.round(secPerKm);
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return `${m}'${s}"`;
}

export function formatKm(m, digits = 2) {
  return ((m || 0) / 1000).toFixed(digits);
}

// ---------- interpolation along a track ----------
function lerp(a, b, f) { return a + (b - a) * f; }

/** Binary search: last index i with arr[i] <= v. */
function lastLE(arr, v) {
  let lo = 0, hi = arr.length - 1;
  if (v <= arr[0]) return 0;
  if (v >= arr[hi]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Position at a distance along the track. `cum` from cumulative(). */
export function pointAtDistance(points, cum, d) {
  if (!points.length) return null;
  const i = lastLE(cum, d);
  const j = Math.min(i + 1, points.length - 1);
  const span = cum[j] - cum[i];
  const f = span > 0 ? Math.min(1, Math.max(0, (d - cum[i]) / span)) : 0;
  return {
    lat: lerp(points[i].lat, points[j].lat, f),
    lng: lerp(points[i].lng, points[j].lng, f),
    index: i,
    f,
  };
}

/** Interpolates any numeric per-point array (e.g. elapsed time) at a distance. */
export function valueAtDistance(cum, values, d) {
  const i = lastLE(cum, d);
  const j = Math.min(i + 1, cum.length - 1);
  const span = cum[j] - cum[i];
  const f = span > 0 ? Math.min(1, Math.max(0, (d - cum[i]) / span)) : 0;
  return lerp(values[i], values[j], f);
}

/** Distance along the track at an epoch time, or null if outside the run. */
export function distanceAtTime(points, cum, t, toleranceMs = 0) {
  if (!points.length) return null;
  if (t < points[0].t - toleranceMs || t > points[points.length - 1].t + toleranceMs) return null;
  const times = points.map((p) => p.t);
  const i = lastLE(times, t);
  const j = Math.min(i + 1, points.length - 1);
  const span = points[j].t - points[i].t;
  const f = span > 0 ? Math.min(1, Math.max(0, (t - points[i].t) / span)) : 0;
  return lerp(cum[i], cum[j], f);
}

/**
 * Nearest point on the track to (lat,lng): projects onto each segment using a local
 * equirectangular approximation (accurate to well under a metre at running scales).
 */
export function nearestOnTrack(points, cum, lat, lng) {
  if (!points.length) return null;
  const kx = Math.cos(rad(lat)) * 111320;
  const ky = 110540;
  let best = { dist: Infinity, along: 0, index: 0 };
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const ax = (a.lng - lng) * kx, ay = (a.lat - lat) * ky;
    if (i === points.length - 1 || seg(points[i + 1]) !== seg(a)) {
      const dd = Math.hypot(ax, ay);
      if (dd < best.dist) best = { dist: dd, along: cum[i], index: i };
      continue;
    }
    const b = points[i + 1];
    const bx = (b.lng - lng) * kx, by = (b.lat - lat) * ky;
    const vx = bx - ax, vy = by - ay;
    const len2 = vx * vx + vy * vy;
    const f = len2 > 0 ? Math.min(1, Math.max(0, -(ax * vx + ay * vy) / len2)) : 0;
    const dd = Math.hypot(ax + vx * f, ay + vy * f);
    if (dd < best.dist) best = { dist: dd, along: lerp(cum[i], cum[i + 1], f), index: i };
  }
  return best;
}

export function bounds(points) {
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (const p of points) {
    if (p.lat < s) s = p.lat; if (p.lat > n) n = p.lat;
    if (p.lng < w) w = p.lng; if (p.lng > e) e = p.lng;
  }
  return { s, w, n, e };
}

/** Bearing in degrees from a to b (0 = north, clockwise). */
export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Douglas–Peucker simplification within each segment. Keeps every extra field on the
 * kept points. `tol` in metres.
 */
export function simplify(points, tol = 3) {
  if (points.length < 3) return points.slice();
  const out = [];
  let start = 0;
  for (let i = 1; i <= points.length; i++) {
    if (i === points.length || seg(points[i]) !== seg(points[start])) {
      out.push(...dp(points.slice(start, i), tol));
      start = i;
    }
  }
  return out;
}

function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const lat0 = pts[0].lat;
  const kx = Math.cos(rad(lat0)) * 111320, ky = 110540;
  const xy = pts.map((p) => [p.lng * kx, p.lat * ky]);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const [x1, y1] = xy[a], [x2, y2] = xy[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const [x, y] = xy[i];
      const d = len > 0 ? Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / len : Math.hypot(x - x1, y - y1);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Splits a points array into arrays of [lat,lng] per segment (for drawing polylines). */
export function segmentsLatLng(points) {
  const out = [];
  let cur = null, curSeg = null;
  for (const p of points) {
    if (cur === null || seg(p) !== curSeg) { cur = []; out.push(cur); curSeg = seg(p); }
    cur.push([p.lat, p.lng]);
  }
  return out;
}

/** Distance of a course given as [[lat,lng], ...]. */
export function courseDistance(latlngs) {
  let d = 0;
  for (let i = 1; i < latlngs.length; i++) {
    d += haversine({ lat: latlngs[i - 1][0], lng: latlngs[i - 1][1] }, { lat: latlngs[i][0], lng: latlngs[i][1] });
  }
  return d;
}

/** Per-kilometre splits: [{ km, time (ms), pace (s/km), partial }]. The last one may be partial. */
export function splits(points) {
  const cum = cumulative(points);
  const el = elapsedAt(points);
  const out = [];
  let lastD = 0, lastT = 0, k = 1;
  for (let i = 1; i < points.length; i++) {
    while (cum[i] >= k * 1000) {
      const f = cum[i] > cum[i - 1] ? (k * 1000 - cum[i - 1]) / (cum[i] - cum[i - 1]) : 1;
      const tk = el[i - 1] + (el[i] - el[i - 1]) * f;
      out.push({ km: k, time: tk - lastT, pace: (tk - lastT) / 1000, partial: false });
      lastD = k * 1000; lastT = tk; k++;
    }
  }
  const restD = (cum.at(-1) ?? 0) - lastD;
  if (restD > 50) { const tt = (el.at(-1) ?? 0) - lastT; out.push({ km: k, time: tt, pace: tt / 1000 / (restD / 1000), partial: true, distance: restD }); }
  return out;
}
