import { db, uid, deleteRun } from '../db.js';
import { h, add, icon, toast, confirmDialog, pickFiles, makeMap, L, routeLayer, photoIcon, fitPoints, statBlock } from '../ui.js';
import { t, formatDate, formatTime } from '../i18n.js';
import { runStats, formatKm, formatDuration, formatPace, cumulative, splits, courseDistance, simplify } from '../geo.js';
import { addPhotos, photosOf, relinkPhotos, blobUrl } from '../photos.js';
import { placeManually } from '../photo-link.js';
import { inZone } from '../privacy.js';
import { getSettings } from '../settings.js';
import { toGpx } from '../gpx.js';
import { downloadBlob } from '../publish.js';

export async function render(el, id) {
  const run = await db.get('runs', id);
  if (!run) { add(el, h('div.card', h('p', 'Not found'), h('a', { href: '#/' }, t('common.back')))); return; }
  let photos = await photosOf(id);
  const s = runStats(run);
  const cum = cumulative(run.points);
  const zones = getSettings().zones;
  const save = async () => { await db.put('runs', run); };

  // ---- header
  const title = h('input.title-input', { type: 'text', value: run.title || '', 'data-i18n-ph': 'run.titlePh', 'aria-label': 'Title' });
  title.addEventListener('change', async () => { run.title = title.value.trim(); await save(); toast(t('run.saved')); });
  const comment = h('textarea.hand', { rows: 2, 'data-i18n-ph': 'run.commentPh', 'aria-label': 'Comment' }, run.comment || '');
  comment.addEventListener('change', async () => { run.comment = comment.value.trim(); await save(); toast(t('run.saved')); });

  const course = run.courseId ? await db.get('courses', run.courseId) : null;
  const previewUrl = `share.html?preview=${encodeURIComponent(id)}`;

  add(el, 
    h('div.page-head',
      h('a.muted.small', { href: '#/', style: { textDecoration: 'none' } }, '← ', t('nav.home')),
      h('div.eyebrow', `${formatDate(run.startedAt)} · ${formatTime(run.startedAt)}`),
      title,
      comment,
      course ? h('p.small.muted', `${t('run.course')}: `, h('a', { href: `#/course/${course.id}` }, course.name)) : null,
      h('div.row',
        h('a.btn.primary', { href: previewUrl, target: '_blank', rel: 'noopener' }, icon('play'), t('run.replay')),
        h('a.btn', { href: `#/run/${id}/review` }, icon('share'), t('run.share')),
      ),
    ),
    h('section.card', h('div.stats',
      statBlock(t('stat.distance'), formatKm(s.distance), 'km'),
      statBlock(t('stat.time'), formatDuration(s.time)),
      statBlock(t('stat.pace'), formatPace(s.pace), '/km'),
      statBlock(t('stat.photos'), String(photos.length)),
    )),
  );

  const mapEl = h('div.map.detail-map', { style: { marginTop: '14px' } });
  add(el, mapEl);
  const map = makeMap(mapEl);
  routeLayer(run.points).addTo(map);
  const startIcon = L.divIcon({ className: 'pin num-pin', html: 'S', iconSize: [26, 26], iconAnchor: [13, 13] });
  const goalIcon = L.divIcon({ className: 'pin num-pin', html: 'G', iconSize: [26, 26], iconAnchor: [13, 13] });
  L.marker([run.points[0].lat, run.points[0].lng], { icon: startIcon, interactive: false }).addTo(map);
  L.marker([run.points.at(-1).lat, run.points.at(-1).lng], { icon: goalIcon, interactive: false }).addTo(map);
  for (const z of zones) L.circle([z.lat, z.lng], { radius: z.radius, color: '#c8553d', weight: 1.5, dashArray: '4 4', fillOpacity: 0.06, interactive: false }).addTo(map);
  const pinLayer = L.layerGroup().addTo(map);
  fitPoints(map, run.points);

  function drawPins() {
    pinLayer.clearLayers();
    for (const p of photos) {
      if (p.along == null) continue;
      L.marker([p.lat, p.lng], { icon: photoIcon(blobUrl(p.id + 't', p.thumb)) }).on('click', () => editPhoto(p)).addTo(pinLayer);
    }
  }

  // ---- splits
  const sp = splits(run.points);
  if (sp.length > 1) {
    const full = sp.filter((x) => !x.partial);
    const best = Math.min(...full.map((x) => x.pace));
    const max = Math.max(...sp.map((x) => x.pace));
    const min = Math.min(...sp.map((x) => x.pace));
    add(el, h('section.card', { style: { marginTop: '14px' } },
      h('h3', { style: { marginBottom: '10px' } }, t('run.splits')),
      h('div.splits', sp.map((x) => h(`div.split${x.pace === best ? '.fast' : ''}`,
        h('span.num', x.partial ? `${(x.distance / 1000).toFixed(1)}` : x.km),
        h('span.bar', h('i', { style: { width: `${30 + 70 * (max === min ? 1 : (max - x.pace) / (max - min))}%` } })),
        h('span.num', { style: { textAlign: 'right' } }, formatPace(x.pace)),
      ))),
    ));
  }

  // ---- photos
  const grid = h('div.photo-grid');
  const progress = h('p.small.muted.hidden');
  const dz = h('div.drop-zone', icon('camera'), h('p.small', t('run.noPhotos')));
  const addBtn = h('button.btn.primary', { on: { click: async () => importFiles(await pickFiles({ accept: 'image/*', multiple: true })) } }, icon('plus'), t('run.addPhotos'));
  const relinkBtn = h('button.btn.small.ghost', { on: { click: async () => { await relinkPhotos(run); photos = await photosOf(id); drawGrid(); drawPins(); toast(t('run.saved')); } } }, t('run.relink'));

  add(el, h('section', { style: { marginTop: '26px' } },
    h('div.spread', { style: { marginBottom: '12px' } }, h('h2', t('run.photos')), h('div.row', relinkBtn, addBtn)),
    progress, grid, dz,
  ));

  async function importFiles(files) {
    files = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!files.length) return;
    progress.classList.remove('hidden');
    const res = await addPhotos(run, files, (i, n) => { progress.textContent = t('run.importing', { i, n }); });
    progress.classList.add('hidden');
    const ok = res.filter((r) => !r.error);
    if (res.length > ok.length) toast(t('run.importFailed'));
    toast(t('run.imported', { n: ok.length, a: ok.filter((p) => p.placement !== 'none').length }), 4000);
    photos = await photosOf(id);
    drawGrid(); drawPins();
  }

  ['dragenter', 'dragover'].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'dragleave' && e.relatedTarget && el.contains(e.relatedTarget)) return; dz.classList.remove('over'); }));
  el.addEventListener('drop', (e) => importFiles([...(e.dataTransfer?.files || [])]));

  function drawGrid() {
    dz.classList.toggle('hidden', photos.length > 0);
    grid.replaceChildren(...photos.map((p) => {
      const z = inZone(p.lat, p.lng, zones);
      return h('div.photo-card',
        h('div.ph', { on: { click: () => editPhoto(p) }, role: 'button', tabindex: 0, 'aria-label': p.name },
          h('img', { src: blobUrl(p.id + 't', p.thumb), alt: p.comment || p.name, loading: 'lazy' }),
          h(`span.chip.badge.${p.placement || 'none'}`, t(`run.placed.${p.placement || 'none'}`)),
        ),
        h('div.cap', p.comment || ''),
        h('div.where',
          h('span', p.along != null ? `${formatKm(p.along)} km` : '—'),
          z ? h('span.chip.none', icon('shield'), t('run.inZone')) : p.public === false ? h('span.chip', '🔒') : null,
        ),
      );
    }));
  }

  // ---- photo editor
  function editPhoto(p) {
    const cmt = h('textarea.hand', { rows: 2, 'aria-label': t('run.commentPhoto'), placeholder: t('run.commentPhoto') }, p.comment || '');
    const pub = h('input', { type: 'checkbox', checked: p.public !== false });
    const chip = h(`span.chip.${p.placement || 'none'}`, t(`run.placed.${p.placement || 'none'}`));
    const mapBox = h('div.map');
    let pending = null;
    const dlg = h('dialog.ph-editor', h('div.dlg-body',
      h('img.big', { src: blobUrl(p.id, p.blob), alt: '' }),
      h('div.spread', h('span.small.muted', p.takenAt ? `${formatDate(p.takenAt)} ${formatTime(p.takenAt)}` : p.name), chip),
      cmt,
      h('label.check', pub, t('run.public')),
      h('p.small.muted', t('run.placeHint')),
      mapBox,
      h('div.dlg-actions',
        h('button.btn.danger.small', { on: { click: async () => {
          if (!(await confirmDialog(t('common.delete') + '?', { danger: true, okLabel: t('common.delete') }))) return;
          await db.del('photos', p.id); photos = photos.filter((x) => x.id !== p.id); dlg.close(); drawGrid(); drawPins();
        } } }, t('common.delete')),
        h('span', { style: { flex: 1 } }),
        h('button.btn.ghost', { on: { click: () => dlg.close() } }, t('common.cancel')),
        h('button.btn.primary', { on: { click: async () => {
          p.comment = cmt.value.trim();
          p.public = pub.checked;
          if (pending) Object.assign(p, pending);
          await db.put('photos', p);
          photos = await photosOf(id);
          dlg.close(); drawGrid(); drawPins();
        } } }, t('common.save')),
      ),
    ));
    dlg.addEventListener('close', () => { m.remove(); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
    const m = makeMap(mapBox);
    routeLayer(run.points).addTo(m);
    const marker = L.marker(p.along != null ? [p.lat, p.lng] : [run.points[0].lat, run.points[0].lng], { icon: photoIcon(blobUrl(p.id + 't', p.thumb), 40) });
    if (p.along != null) { marker.addTo(m); m.setView([p.lat, p.lng], 16); } else fitPoints(m, run.points);
    m.on('click', (e) => {
      pending = placeManually(run.points, cum, e.latlng.lat, e.latlng.lng);
      marker.setLatLng([pending.lat, pending.lng]).addTo(m);
      chip.className = 'chip manual';
      chip.textContent = t('run.placed.manual');
    });
    setTimeout(() => m.invalidateSize(), 100);
  }

  drawGrid();
  drawPins();

  // ---- more actions
  add(el, h('section.row', { style: { marginTop: '30px' } },
    h('button.btn.small', { on: { click: () => downloadBlob(new Blob([toGpx(run)], { type: 'application/gpx+xml' }), `${(run.title || 'run').replace(/[\\/:*?"<>|]/g, '_')}.gpx`) } }, icon('download'), t('run.exportGpx')),
    h('button.btn.small', { on: { click: async () => {
      const latlngs = simplify(run.points.map((p) => ({ ...p, s: 0 })), 8).map((p) => [p.lat, p.lng]);
      const c = { id: uid(), name: run.title || formatDate(run.startedAt), points: latlngs, distance: courseDistance(latlngs), createdAt: Date.now() };
      await db.put('courses', c);
      run.courseId = c.id; await save();
      location.hash = `#/course/${c.id}`;
    } } }, icon('courses'), t('run.saveAsCourse')),
    h('button.btn.small.danger', { on: { click: async () => {
      if (!(await confirmDialog(t('run.confirmDelete'), { danger: true, okLabel: t('common.delete') }))) return;
      await deleteRun(id); location.hash = '#/';
    } } }, icon('trash'), t('run.delete')),
  ));

  return () => map.remove();
}
