import test from 'node:test';
import assert from 'node:assert/strict';
import * as geo from '../js/geo.js';
import { applyZones, inZone } from '../js/privacy.js';
import { linkPhoto, placeManually } from '../js/photo-link.js';
import { buildTimeline } from '../js/replay/timeline.js';
import { parseGpx, toGpx } from '../js/gpx.js';
import { makeZip, crc32 } from '../js/zip.js';
import { buildShareData, newShareId } from '../js/share-core.js';

// A straight run due north from Tokyo Station: 1 point every ~11.1 m, 1 point every 3 s.
const T0 = Date.UTC(2026, 11, 17, 22, 0, 0);
function northRun(n = 300, segBreakAt = null) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    pts.push({ lat: 35.681 + i * 0.0001, lng: 139.767, t: T0 + i * 3000 + (segBreakAt != null && i >= segBreakAt ? 60000 : 0), s: segBreakAt != null && i >= segBreakAt ? 1 : 0 });
  }
  return pts;
}

test('haversine: 0.001° of latitude ≈ 111 m', () => {
  const d = geo.haversine({ lat: 35, lng: 139 }, { lat: 35.001, lng: 139 });
  assert.ok(Math.abs(d - 111.2) < 0.5, String(d));
});

test('distance and moving time ignore pauses', () => {
  const pts = northRun(101, 51);
  const total = geo.trackDistance(pts);
  // 100 gaps minus the one across the pause = 99 × 11.12 m
  assert.ok(Math.abs(total - 99 * 11.12) < 3, String(total));
  // 100 steps × 3 s minus the step across the pause = 99 × 3 s; the 60 s pause is excluded
  assert.equal(geo.movingTime(pts), 99 * 3000);
  const el = geo.elapsedAt(pts);
  assert.equal(el.at(-1), 99 * 3000);
});

test('pace and formatting', () => {
  assert.equal(geo.pace(5000, 25 * 60 * 1000), 300);
  assert.equal(geo.formatPace(300), `5'00"`);
  assert.equal(geo.formatPace(null), `--'--"`);
  assert.equal(geo.formatDuration(3723000), '1:02:03');
  assert.equal(geo.formatDuration(83000), '1:23');
  assert.equal(geo.formatKm(12345), '12.35');
});

test('nearestOnTrack projects onto the line', () => {
  const pts = northRun(50);
  const cum = geo.cumulative(pts);
  // 20 m east of the 10th point
  const r = geo.nearestOnTrack(pts, cum, pts[10].lat, pts[10].lng + 20 / (111320 * Math.cos(35.681 * Math.PI / 180)));
  assert.ok(Math.abs(r.dist - 20) < 0.5, String(r.dist));
  assert.ok(Math.abs(r.along - cum[10]) < 0.5);
});

test('simplify keeps endpoints and drops collinear points', () => {
  const pts = northRun(100);
  const s = geo.simplify(pts, 2);
  assert.equal(s.length, 2);
  assert.equal(s[0], pts[0]);
  assert.equal(s[1], pts.at(-1));
});

test('privacy zone removes points near home and splits mid-run cuts', () => {
  const pts = northRun(300);
  const home = { name: 'home', lat: pts[0].lat, lng: pts[0].lng, radius: 200 };
  const shop = { name: 'shop', lat: pts[150].lat, lng: pts[150].lng, radius: 50 };
  const { points, removed, cuts } = applyZones(pts, [home, shop]);
  assert.ok(points.every((p) => !inZone(p.lat, p.lng, [home, shop])));
  assert.ok(removed > 18 + 8, String(removed));
  assert.equal(cuts.length, 2);
  // the cut around the shop starts a new segment
  assert.deepEqual([...new Set(points.map((p) => p.s))], [0, 1]);
  // the first published point is at least 200 m from home
  assert.ok(geo.haversine(points[0], home) > 200);
});

test('photo linking: GPS snap, then time, then none', () => {
  const pts = northRun(300);
  const cum = geo.cumulative(pts);
  const byGps = linkPhoto({ exifLat: pts[100].lat, exifLng: pts[100].lng + 0.0003, takenAt: null }, pts, cum);
  assert.equal(byGps.placement, 'gps');
  assert.ok(Math.abs(byGps.along - cum[100]) < 1);
  const byTime = linkPhoto({ takenAt: pts[200].t + 1500 }, pts, cum);
  assert.equal(byTime.placement, 'time');
  assert.ok(Math.abs(byTime.along - (cum[200] + cum[201]) / 2) < 0.5);
  // far-off GPS but valid time falls back to time
  const fallback = linkPhoto({ exifLat: 34, exifLng: 135, takenAt: pts[50].t }, pts, cum);
  assert.equal(fallback.placement, 'time');
  // camera clock 9 h off fixed by the offset
  const off = linkPhoto({ takenAt: pts[50].t - 9 * 3600e3 }, pts, cum, { tzOffsetMin: 540 });
  assert.equal(off.placement, 'time');
  assert.equal(linkPhoto({ takenAt: T0 - 86400e3 }, pts, cum).placement, 'none');
  const manual = placeManually(pts, cum, pts[30].lat, pts[30].lng + 0.001);
  assert.equal(manual.placement, 'manual');
  assert.ok(Math.abs(manual.along - cum[30]) < 1);
});

test('share data never contains points or photos inside a zone, nor clock times', () => {
  const pts = northRun(300);
  const cum = geo.cumulative(pts);
  const home = { name: 'home', lat: pts[0].lat, lng: pts[0].lng, radius: 300 };
  const photos = [
    { id: 'a', along: cum[5], lat: pts[5].lat, lng: pts[5].lng, comment: 'at home' },
    { id: 'b', along: cum[120], lat: pts[120].lat, lng: pts[120].lng, comment: 'shrine' },
    { id: 'c', along: cum[200], lat: pts[200].lat, lng: pts[200].lng, public: false },
    { id: 'd', along: null },
  ];
  const { share, photoPlan, report } = buildShareData({ title: 't', startedAt: T0, points: pts }, photos, { zones: [home] });
  assert.ok(share.route.every(([lat, lng]) => !inZone(lat, lng, [home])));
  assert.deepEqual(photoPlan.map((p) => p.id), ['b']);
  assert.deepEqual(report.excluded.map((e) => e.reason).sort(), ['unchecked', 'unplaced', 'zone']);
  assert.equal(share.photos[0].src, 'p01.jpg');
  // distance shown is the real total, starting after the hidden part
  assert.ok(share.route[0][2] > 290);
  assert.ok(Math.abs(share.stats.distance - geo.trackDistance(pts)) < 1);
  const json = JSON.stringify(share);
  assert.ok(!json.includes(String(T0)) && !/T\d\d:\d\d/.test(json), 'no timestamps');
  assert.ok(share.route.length < 10, 'straight line simplified');
  const hidden = buildShareData({ title: 't', startedAt: T0, points: pts }, [], { showDate: false }).share;
  assert.equal(hidden.date, null);
  assert.match(newShareId(), /^[0-9a-z]{12}$/);
});

test('timeline: deterministic, stops at photos, hops over hidden parts', () => {
  const pts = northRun(300);
  const shop = { name: 'shop', lat: pts[150].lat, lng: pts[150].lng, radius: 50 };
  const cum = geo.cumulative(pts);
  const { share } = buildShareData({ title: 't', startedAt: T0, points: pts }, [
    { id: 'x', along: cum[60], lat: pts[60].lat, lng: pts[60].lng, comment: 'hi' },
    { id: 'y', along: cum[250], lat: pts[250].lat, lng: pts[250].lng },
  ], { zones: [shop] });
  const tl = buildTimeline(share);
  const types = tl.phases.map((p) => p.type);
  assert.deepEqual(types, ['intro', 'move', 'photo', 'move', 'gap', 'move', 'photo', 'move', 'outro']);
  assert.equal(tl.photoTimes.length, 2);
  // same t → same state
  assert.deepEqual(tl.stateAt(7.3), tl.stateAt(7.3));
  // during a photo phase the runner is stopped at the photo
  const ph = tl.phases[2];
  const s = tl.stateAt((ph.t0 + ph.t1) / 2);
  assert.equal(s.photo.photo.comment, 'hi');
  assert.ok(Math.abs(s.d - share.photos[0].along) < 1);
  assert.ok(s.photo.alpha === 1);
  // distance only grows
  let prev = -1;
  for (let t = 0; t <= tl.duration; t += 0.25) { const d = tl.stateAt(t).d; assert.ok(d >= prev - 1e-6); prev = d; }
  assert.equal(tl.stateAt(tl.duration).summaryAlpha, 1);
  assert.equal(tl.stateAt(0).titleAlpha, 1);
});

test('gpx round trip', () => {
  const pts = northRun(20, 10);
  const back = parseGpx(toGpx({ title: 'Morning <run>', points: pts }));
  assert.equal(back.name, 'Morning <run>');
  assert.equal(back.points.length, 20);
  assert.ok(back.hasTime);
  assert.equal(back.points[15].s, 1);
  assert.equal(back.points[3].t, pts[3].t);
  const loose = parseGpx('<gpx><rte><rtept lat="35.1" lon="139.2"/><rtept lat="35.2" lon="139.3"></rtept></rte></gpx>');
  assert.equal(loose.points.length, 2);
  assert.equal(loose.hasTime, false);
});

test('zip writer produces a valid archive header and CRC', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = makeZip([{ name: 'a/share.json', data: new TextEncoder().encode('{}') }]);
  const dv = new DataView(z.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  assert.equal(dv.getUint32(z.length - 22, true), 0x06054b50);
});

test('splits per km', () => {
  const pts = northRun(300); // ~3.3 km at 3 s per 11.12 m
  const sp = geo.splits(pts);
  assert.equal(sp.filter((s) => !s.partial).length, 3);
  const expected = (1000 / 11.1195) * 3; // seconds per km
  assert.ok(Math.abs(sp[1].pace - expected) < 1, `${sp[1].pace} vs ${expected}`);
  assert.equal(sp.at(-1).partial, true);
});
