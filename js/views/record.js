import { tracker } from '../tracker.js';
import { db } from '../db.js';
import { h, add, icon, toast, confirmDialog, makeMap, L, CASING_STYLE, ROUTE_STYLE, statBlock } from '../ui.js';
import { t } from '../i18n.js';
import { formatDuration, formatKm, formatPace, pace, segmentsLatLng, haversine } from '../geo.js';

export async function render(el) {
  const courses = (await db.all('courses')).sort((a, b) => b.createdAt - a.createdAt);
  const draft = tracker.state === 'idle' ? await db.get('drafts', 'current') : null;
  if (draft && draft.points?.length) tracker.restore(draft);

  const preselected = localStorage.getItem('rws.course') || '';
  localStorage.removeItem('rws.course');
  const select = h('select', { 'aria-label': t('record.course') },
    h('option', { value: '' }, t('record.noCourse')),
    courses.map((c) => h('option', { value: c.id, selected: c.id === (tracker.courseId || preselected) }, `${c.name} (${formatKm(c.distance, 1)} km)`)),
  );

  const clock = h('div.big', '0:00');
  const dist = h('span', '0.00');
  const curPace = h('span', `--'--"`);
  const avgPace = h('span', `--'--"`);
  const gps = h('span.gps-status', h('span.dot'), h('span.txt', t('record.gpsWaiting')));
  const statePill = h('span.state-pill.hidden', t('record.paused'));
  const controls = h('div.rec-controls');
  const mapEl = h('div.map.rec-map');

  add(el, h('div.rec-wrap',
    h('div.spread', h('h1', t('record.title')), gps),
    courses.length ? h('label.field', t('record.course'), select) : null,
    mapEl,
    h('section.card.rec-clock',
      statePill,
      clock,
      h('div.stats',
        h('div.stat', h('div.label', t('stat.distance')), h('div.value', dist, h('span.unit', 'km'))),
        h('div.stat', h('div.label', t('stat.currentPace')), h('div.value', curPace)),
        h('div.stat', h('div.label', t('stat.pace')), h('div.value', avgPace)),
      ),
    ),
    controls,
    h('p.muted.small', { style: { textAlign: 'center' } }, t('record.keepOn')),
  ));

  const map = makeMap(mapEl, { zoom: 16 });
  const casing = L.layerGroup().addTo(map);
  const line = L.layerGroup().addTo(map);
  let courseLayer = null;
  const me = L.marker([35.681, 139.767], { icon: L.divIcon({ className: 'runner-dot', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false });
  const accCircle = L.circle([35.681, 139.767], { radius: 10, color: '#2f4858', weight: 1, fillOpacity: 0.08, interactive: false });
  let centred = false;

  function showCourse() {
    courseLayer?.remove();
    const c = courses.find((x) => x.id === select.value);
    if (!c) return;
    courseLayer = L.polyline(c.points, { color: '#2f4858', weight: 4, opacity: 0.55, dashArray: '8 8' }).addTo(map);
    if (!tracker.lastFix) map.fitBounds(courseLayer.getBounds(), { padding: [20, 20] });
  }
  select.addEventListener('change', showCourse);
  showCourse();

  function drawTrack() {
    casing.clearLayers(); line.clearLayers();
    for (const s of segmentsLatLng(tracker.points)) {
      L.polyline(s, CASING_STYLE).addTo(casing);
      L.polyline(s, ROUTE_STYLE).addTo(line);
    }
  }

  function recentPace() {
    // pace over the last ~200 m of the current segment
    const pts = tracker.points;
    if (pts.length < 2) return null;
    let d = 0, i = pts.length - 1;
    while (i > 0 && pts[i - 1].s === pts[i].s && d < 200) { d += haversine(pts[i - 1], pts[i]); i--; }
    return pace(d, pts.at(-1).t - pts[i].t);
  }

  function updateControls() {
    const st = tracker.state;
    statePill.classList.toggle('hidden', st !== 'paused');
    select.disabled = st !== 'idle';
    controls.replaceChildren();
    if (st === 'idle') {
      controls.append(h('button.btn.primary', { on: { click: onStart } }, icon('play'), t('record.start')));
    } else {
      controls.append(
        st === 'running'
          ? h('button.btn.ink', { on: { click: () => tracker.pause() } }, icon('pause'), t('record.pause'))
          : h('button.btn.primary', { on: { click: () => tracker.resume() } }, icon('play'), t('record.resume')),
        h('button.btn', { on: { click: onFinish } }, icon('stop'), t('record.finish')),
      );
    }
  }

  function tick() {
    clock.textContent = formatDuration(tracker.movingMs);
    dist.textContent = formatKm(tracker.distance);
    avgPace.textContent = formatPace(pace(tracker.distance, tracker.movingMs));
    curPace.textContent = tracker.state === 'running' ? formatPace(recentPace()) : `--'--"`;
  }

  function onFix(e) {
    const f = e.detail;
    const ll = [f.lat, f.lng];
    me.setLatLng(ll).addTo(map);
    accCircle.setLatLng(ll).setRadius(f.acc).addTo(map);
    if (!centred || tracker.state === 'running') { map.setView(ll, centred ? map.getZoom() : 17, { animate: centred }); centred = true; }
    const q = f.acc <= 15 ? 'good' : f.acc <= 40 ? 'fair' : 'bad';
    gps.className = `gps-status ${q}`;
    gps.querySelector('.txt').textContent = t('record.gpsAcc', { m: Math.round(f.acc) });
    drawTrack();
  }

  function onError(e) {
    const code = e.detail?.code;
    gps.className = 'gps-status bad';
    gps.querySelector('.txt').textContent = code === 1 ? t('record.gpsDenied') : t('record.gpsWaiting');
    if (code === 1) toast(t('record.gpsDenied'), 5000);
  }

  function onStart() {
    if (!('geolocation' in navigator)) { toast(t('record.gpsUnavailable')); return; }
    tracker.start(select.value || null);
  }

  async function onFinish() {
    tracker.pause();
    if (!(await confirmDialog(t('record.confirmFinish'), { okLabel: t('record.finish') }))) return;
    const run = tracker.finish();
    if (run.points.length < 2) { toast(t('record.tooShort'), 4000); return; }
    await db.put('runs', run);
    location.hash = `#/run/${run.id}`;
  }

  const onChange = () => { updateControls(); tick(); };
  tracker.addEventListener('change', onChange);
  tracker.addEventListener('fix', onFix);
  tracker.addEventListener('gpserror', onError);
  tracker.warmUp();
  if (tracker.lastFix) onFix({ detail: tracker.lastFix });
  drawTrack();
  if (tracker.points.length) map.fitBounds(L.latLngBounds(tracker.points.map((p) => [p.lat, p.lng])), { padding: [30, 30] });
  updateControls();
  tick();
  const timer = setInterval(tick, 500);

  return () => {
    clearInterval(timer);
    tracker.removeEventListener('change', onChange);
    tracker.removeEventListener('fix', onFix);
    tracker.removeEventListener('gpserror', onError);
    // stop watching GPS when leaving the screen without a run in progress (saves battery)
    if (tracker.state === 'idle') tracker.stop();
    map.remove();
  };
}
