// Course editor: tap the map to add points, drag to move, tap a point to remove it.
import { db, uid } from '../db.js';
import { h, add, icon, toast, confirmDialog, makeMap, L, CASING_STYLE, ROUTE_STYLE } from '../ui.js';
import { t, formatDate } from '../i18n.js';
import { courseDistance, formatKm, formatDuration, formatPace, runStats } from '../geo.js';

export async function render(el, id) {
  const isNew = id === 'new';
  const course = isNew ? { id: uid(), name: '', points: [], createdAt: Date.now() } : await db.get('courses', id);
  if (!course) { location.hash = '#/courses'; return; }
  let pts = course.points.map((p) => [...p]);
  const history = [];

  const name = h('input', { type: 'text', value: course.name, 'data-i18n-ph': 'courses.namePh', 'aria-label': 'Name' });
  const distEl = h('span.num', { style: { fontSize: '26px', fontWeight: 600 } }, '0.00');
  const mapEl = h('div.map');

  add(el, h('div.course-editor.stack',
    h('div.page-head',
      h('a.muted.small', { href: '#/courses', style: { textDecoration: 'none' } }, '← ', t('courses.title')),
      name,
    ),
    h('div.spread', h('div', distEl, h('span.muted', ' km')), h('div.row',
      h('button.btn.small', { on: { click: undo } }, t('courses.undo')),
      h('button.btn.small', { on: { click: () => { if (pts.length > 1) { history.push(pts.map((p) => [...p])); pts.push([...pts[0]]); draw(); } } } }, t('courses.loop')),
      h('button.btn.small', { on: { click: () => { history.push(pts.map((p) => [...p])); pts = []; draw(); } } }, t('courses.clear')),
    )),
    mapEl,
    h('p.small.muted', t('courses.hint')),
    h('div.row',
      h('button.btn.primary', { on: { click: save } }, t('common.save')),
      !isNew ? h('button.btn', { on: { click: async () => { await save(true); localStorage.setItem('rws.course', course.id); location.hash = '#/record'; } } }, icon('run'), t('courses.runIt')) : null,
      !isNew ? h('button.btn.danger', { on: { click: del } }, icon('trash'), t('common.delete')) : null,
    ),
  ));

  const map = makeMap(mapEl, { zoom: 14 });
  const lineLayer = L.layerGroup().addTo(map);
  const vertexLayer = L.layerGroup().addTo(map);

  if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
  else if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => map.setView([p.coords.latitude, p.coords.longitude], 15), () => {}, { timeout: 8000 });

  map.on('click', (e) => { history.push(pts.map((p) => [...p])); pts.push([e.latlng.lat, e.latlng.lng]); draw(); });

  function undo() { if (history.length) { pts = history.pop(); draw(); } }

  function draw() {
    lineLayer.clearLayers(); vertexLayer.clearLayers();
    if (pts.length > 1) { L.polyline(pts, CASING_STYLE).addTo(lineLayer); L.polyline(pts, ROUTE_STYLE).addTo(lineLayer); }
    pts.forEach((p, i) => {
      const closing = i === pts.length - 1 && i > 0 && p[0] === pts[0][0] && p[1] === pts[0][1];
      if (closing) return;
      const m = L.marker(p, { draggable: true, icon: L.divIcon({ className: `vertex${i === 0 ? ' first' : ''}`, iconSize: [16, 16], iconAnchor: [8, 8] }) });
      m.on('dragstart', () => history.push(pts.map((q) => [...q])));
      m.on('drag', (e) => { const ll = e.target.getLatLng(); const wasLoop = isLoop(); pts[i] = [ll.lat, ll.lng]; if (i === 0 && wasLoop) pts[pts.length - 1] = [ll.lat, ll.lng]; redrawLine(); });
      m.on('click', () => { history.push(pts.map((q) => [...q])); pts.splice(i, 1); draw(); });
      m.addTo(vertexLayer);
    });
    redrawLine();
  }
  function isLoop() { return pts.length > 2 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]; }
  function redrawLine() {
    lineLayer.clearLayers();
    if (pts.length > 1) { L.polyline(pts, CASING_STYLE).addTo(lineLayer); L.polyline(pts, ROUTE_STYLE).addTo(lineLayer); }
    distEl.textContent = formatKm(courseDistance(pts));
  }

  async function save(silent) {
    if (pts.length < 2) { toast(t('courses.needPoints')); return; }
    course.name = name.value.trim() || formatDate(Date.now(), { weekday: false });
    course.points = pts;
    course.distance = courseDistance(pts);
    await db.put('courses', course);
    if (silent !== true) { toast(t('run.saved')); if (isNew) location.hash = `#/course/${course.id}`; }
  }

  async function del() {
    if (!(await confirmDialog(t('courses.confirmDelete'), { danger: true, okLabel: t('common.delete') }))) return;
    await db.del('courses', course.id);
    location.hash = '#/courses';
  }

  draw();

  // runs on this course, fastest first
  if (!isNew) {
    const runs = (await db.all('runs')).filter((r) => r.courseId === course.id).sort((a, b) => runStats(a).time - runStats(b).time);
    if (runs.length) {
      add(el, h('section.card', { style: { marginTop: '18px' } },
        h('h3', { style: { marginBottom: '8px' } }, t('courses.runs')),
        h('table.run-table', h('tbody', runs.map((r, i) => {
          const s = runStats(r);
          return h('tr',
            h('td', h('a', { href: `#/run/${r.id}` }, formatDate(r.startedAt, { weekday: false })), i === 0 ? h('span.pb', t('compare.pb')) : null),
            h('td.n', formatDuration(s.time)),
            h('td.n', formatPace(s.pace)),
          );
        }))),
      ));
    }
  }

  return () => map.remove();
}
