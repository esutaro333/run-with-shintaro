// Replay timeline: turns a share package into a deterministic function of playback time.
// stateAt(t) depends only on t, so live playback and frame-by-frame video export render
// exactly the same pictures. Pure: no DOM.
import { bearing } from '../geo.js';

export const DEFAULTS = {
  introHold: 2.2,     // s: title over the whole route
  introZoom: 1.6,     // s: fly from overview down to the runner
  photoHold: 5.2,     // s: per photo, fades included
  photoFade: 0.7,
  gapTime: 1.2,       // s: camera hop over a part hidden by a privacy zone
  outroZoom: 1.6,
  outroHold: 4.5,
  followZoom: 16,
};

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - Math.cos(Math.PI * x) / 2);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Unpacks the compact route [[lat,lng,d,e,s], ...] into objects. */
export function unpackRoute(route) {
  return route.map(([lat, lng, d, e, s]) => ({ lat, lng, d, e, s: s ?? 0 }));
}

/** Seconds of movement for a given visible distance: short runs stay watchable, long ones do not drag. */
export function moveDuration(meters) {
  const km = meters / 1000;
  return Math.min(150, Math.max(18, 12 + km * 5.5));
}

export function buildTimeline(share, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const pts = unpackRoute(share.route || []);
  if (pts.length < 2) throw new Error('route too short');

  // Contiguous visible ranges (segments) in distance coordinates.
  const ranges = [];
  let start = 0;
  for (let i = 1; i <= pts.length; i++) {
    if (i === pts.length || pts[i].s !== pts[start].s) {
      if (i - 1 > start) ranges.push({ i0: start, i1: i - 1, d0: pts[start].d, d1: pts[i - 1].d });
      start = i;
    }
  }
  const visible = ranges.reduce((a, r) => a + (r.d1 - r.d0), 0);
  const speed = visible / moveDuration(visible); // metres of route per playback second at cruise

  // Photos sorted by position; a photo in a hidden gap is pulled to the nearest visible point.
  const photos = (share.photos || [])
    .map((p, idx) => ({ ...p, idx, along: snapToRanges(p.along, ranges) }))
    .sort((a, b) => a.along - b.along || a.idx - b.idx);

  const phases = [];
  let t = 0;
  const push = (ph) => { ph.t0 = t; t += ph.dur; ph.t1 = t; phases.push(ph); };

  push({ type: 'intro', dur: o.introHold + o.introZoom, d: ranges[0].d0 });
  let pi = 0;
  ranges.forEach((r, ri) => {
    if (ri > 0) push({ type: 'gap', dur: o.gapTime, dFrom: ranges[ri - 1].d1, dTo: r.d0 });
    let d = r.d0;
    // photos exactly at the start of the range
    while (pi < photos.length && photos[pi].along <= d + 0.01 && photos[pi].along <= r.d1) push({ type: 'photo', dur: o.photoHold, d, photo: photos[pi++] });
    while (d < r.d1 - 0.01) {
      const next = pi < photos.length && photos[pi].along <= r.d1 ? photos[pi].along : r.d1;
      const len = next - d;
      // ease in/out makes the average speed lower; stretch a little to keep cruise speed.
      if (len > 0.01) push({ type: 'move', dur: Math.max(0.6, (len / speed) * 1.3), d0: d, d1: next });
      d = next;
      while (pi < photos.length && photos[pi].along <= d + 0.01 && photos[pi].along <= r.d1) push({ type: 'photo', dur: o.photoHold, d, photo: photos[pi++] });
    }
  });
  while (pi < photos.length) push({ type: 'photo', dur: o.photoHold, d: ranges.at(-1).d1, photo: photos[pi++] });
  push({ type: 'outro', dur: o.outroZoom + o.outroHold, d: ranges.at(-1).d1 });

  const tl = {
    share, pts, ranges, photos, phases, duration: t, opts: o,
    dStart: ranges[0].d0, dEnd: ranges.at(-1).d1,
    stateAt: (time) => stateAt(tl, time),
    /** Start times of each photo, for chapter markers on the seek bar. */
    photoTimes: phases.filter((p) => p.type === 'photo').map((p) => p.t0),
  };
  return tl;
}

function snapToRanges(d, ranges) {
  let best = ranges[0].d0, bestDiff = Infinity;
  for (const r of ranges) {
    if (d >= r.d0 && d <= r.d1) return d;
    for (const edge of [r.d0, r.d1]) {
      const diff = Math.abs(edge - d);
      if (diff < bestDiff) { bestDiff = diff; best = edge; }
    }
  }
  return best;
}

/** Index of the phase active at time t (binary search). */
function phaseAt(phases, t) {
  let lo = 0, hi = phases.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (phases[mid].t0 <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Position, elapsed time and heading at distance d along the published route. */
export function sampleAt(pts, d) {
  let lo = 0, hi = pts.length - 1;
  if (d <= pts[0].d) lo = hi = 0;
  else if (d >= pts[hi].d) lo = hi;
  else {
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pts[mid].d <= d) lo = mid; else hi = mid - 1;
    }
  }
  const a = pts[lo];
  let b = pts[Math.min(lo + 1, pts.length - 1)];
  if (b.s !== a.s) b = a;
  const span = b.d - a.d;
  const f = span > 0 ? clamp01((d - a.d) / span) : 0;
  // heading from a short look-ahead so the runner arrow does not jitter
  let k = lo + 1;
  while (k < pts.length - 1 && pts[k].s === a.s && pts[k].d - a.d < 25) k++;
  const ahead = pts[Math.min(k, pts.length - 1)];
  return {
    lat: a.lat + (b.lat - a.lat) * f,
    lng: a.lng + (b.lng - a.lng) * f,
    e: a.e + (b.e - a.e) * f,
    index: lo,
    heading: ahead.s === a.s && ahead !== a ? bearing(a, ahead) : null,
  };
}

export function stateAt(tl, time) {
  const t = Math.max(0, Math.min(tl.duration, time));
  const ph = tl.phases[phaseAt(tl.phases, t)];
  const local = t - ph.t0;
  const o = tl.opts;
  const st = {
    t, phase: ph.type, d: 0, overview: 0, titleAlpha: 0, summaryAlpha: 0,
    photo: null, runnerAlpha: 1, progress: tl.duration ? t / tl.duration : 0,
  };
  switch (ph.type) {
    case 'intro':
      st.d = ph.d;
      st.overview = 1 - ease((local - o.introHold) / o.introZoom);
      st.titleAlpha = 1 - clamp01((local - o.introHold + 0.3) / 0.6);
      st.runnerAlpha = clamp01((local - o.introHold) / o.introZoom);
      break;
    case 'move':
      st.d = ph.d0 + (ph.d1 - ph.d0) * ease(local / ph.dur);
      break;
    case 'gap': {
      const f = ease(local / ph.dur);
      st.d = f < 0.5 ? ph.dFrom : ph.dTo;
      st.gap = { from: ph.dFrom, to: ph.dTo, f };
      st.runnerAlpha = Math.abs(1 - 2 * f);
      break;
    }
    case 'photo': {
      st.d = ph.d;
      const fadeIn = clamp01(local / o.photoFade);
      const fadeOut = clamp01((ph.dur - local) / o.photoFade);
      st.photo = { photo: ph.photo, p: local / ph.dur, alpha: Math.min(fadeIn, fadeOut), local };
      break;
    }
    case 'outro':
      st.d = ph.d;
      st.overview = ease(local / o.outroZoom);
      st.summaryAlpha = clamp01((local - o.outroZoom + 0.2) / 0.8);
      st.runnerAlpha = 1 - st.overview * 0.6;
      break;
  }
  const s = sampleAt(tl.pts, st.d);
  st.lat = s.lat; st.lng = s.lng; st.e = s.e; st.heading = s.heading; st.index = s.index;
  if (st.gap) {
    // during a hop the camera glides between the two ends; nothing in between is drawn
    const a = sampleAt(tl.pts, st.gap.from), b = sampleAt(tl.pts, st.gap.to);
    st.cam = { lat: a.lat + (b.lat - a.lat) * st.gap.f, lng: a.lng + (b.lng - a.lng) * st.gap.f };
  } else {
    st.cam = { lat: st.lat, lng: st.lng };
  }
  // distance shown to viewers: real distance run so far, from the start of the real run
  st.distance = st.d;
  return st;
}
