// Review before publishing: shows exactly what becomes public (the same data share.json
// will contain), lets you pick photos and the date, then publishes or exports.
import { db } from '../db.js';
import { h, add, icon, toast, confirmDialog, makeMap, L, routeLayer, photoIcon, fitPoints } from '../ui.js';
import { t, replayText } from '../i18n.js';
import { buildShare } from '../share-build.js';
import { newShareId } from '../share-core.js';
import { photosOf, blobUrl } from '../photos.js';
import { getSettings, siteBase } from '../settings.js';
import { publishToGitHub, unpublishFromGitHub, downloadZip, downloadBlob } from '../publish.js';
import { segmentsLatLng } from '../geo.js';
import { exportVideo, pickMime } from '../replay/exporter.js';
import { loadFonts } from '../replay/player.js';

export async function render(el, id) {
  const run = await db.get('runs', id);
  if (!run) return;
  const settings = getSettings();
  const zones = settings.zones;
  let photos = await photosOf(id);
  if (run.showDate == null) run.showDate = settings.showDateDefault;

  const mapEl = h('div.map', { style: { height: '46vh', minHeight: '280px' } });
  const summary = h('p.small.muted');
  const photoBox = h('div.review-photos');
  const shareList = h('div.stack');
  const status = h('p.small.muted.hidden');
  const bar = h('div.progress.hidden', h('i'));

  add(el, 
    h('div.page-head',
      h('a.muted.small', { href: `#/run/${id}`, style: { textDecoration: 'none' } }, '← ', run.title || t('run.untitled')),
      h('h1', t('review.title')),
      h('p.muted', t('review.lead')),
    ),
    zones.length ? null : h('div.banner', { style: { marginBottom: '14px' } }, h('span', icon('shield'), ' ', t('review.noZones')), h('a.btn.small', { href: '#/settings' }, t('review.setZones'))),
    h('h2', { style: { margin: '6px 0 10px' } }, t('review.route')),
    mapEl,
    summary,
  );

  const map = makeMap(mapEl, { tiles: run.tiles || settings.tiles });
  const original = L.layerGroup().addTo(map);
  for (const s of segmentsLatLng(run.points)) L.polyline(s, { color: '#6b645a', weight: 2, opacity: 0.45, dashArray: '3 6', interactive: false }).addTo(original);
  for (const z of zones) L.circle([z.lat, z.lng], { radius: z.radius, color: '#c8553d', weight: 2, fillColor: '#c8553d', fillOpacity: 0.15 }).bindTooltip(z.name).addTo(map);
  const pub = L.layerGroup().addTo(map);
  fitPoints(map, run.points);

  let current = null;
  async function refresh() {
    const built = await buildShare(id, {});
    current = built;
    pub.clearLayers();
    const pts = built.share.route.map(([lat, lng, , , s]) => ({ lat, lng, s }));
    routeLayer(pts).addTo(pub);
    for (const p of built.share.photos) L.marker([p.lat, p.lng], { icon: photoIcon(null, 16), interactive: false }).addTo(pub);
    const r = built.report;
    summary.textContent = [
      r.removed ? t('review.removed', { n: r.removed }) : null,
      `${built.share.route.length} pts · ${built.share.photos.length} ${t('stat.photos')}`,
      t('review.exif'),
    ].filter(Boolean).join(' · ');
    drawPhotos(r.excluded);
  }

  function drawPhotos(excluded) {
    const why = new Map(excluded.map((e) => [e.id, e.reason]));
    photoBox.replaceChildren(...photos.map((p) => {
      const reason = why.get(p.id);
      const forced = reason === 'zone' || reason === 'unplaced';
      const cb = h('input', { type: 'checkbox', checked: p.public !== false && !forced, disabled: forced, 'aria-label': p.comment || p.name });
      cb.addEventListener('change', async () => { p.public = cb.checked; await db.put('photos', p); refresh(); });
      return h('label', cb, h('img', { src: blobUrl(p.id + 't', p.thumb), alt: '' }), forced ? h('span.why', t(`review.excluded.${reason}`)) : null);
    }));
  }

  const dateCb = h('input', { type: 'checkbox', checked: run.showDate });
  dateCb.addEventListener('change', async () => { run.showDate = dateCb.checked; await db.put('runs', run); refresh(); });

  add(el, 
    h('section', { style: { marginTop: '22px' } },
      h('h2', { style: { marginBottom: '10px' } }, t('review.photos')),
      photos.length ? photoBox : h('p.muted.small', t('run.noPhotos')),
    ),
    h('section.card.stack', { style: { marginTop: '22px' } },
      h('label.check', dateCb, t('review.showDate')),
      h('div.row',
        h('a.btn', { href: `share.html?preview=${encodeURIComponent(id)}`, target: '_blank', rel: 'noopener' }, icon('eye'), t('review.preview')),
      ),
      h('hr.rule'),
      h('div.row',
        h('button.btn.primary', { on: { click: publishGh } }, icon('upload'), t('review.publishGh')),
        h('button.btn', { on: { click: zip } }, icon('download'), t('review.zip')),
      ),
      status, bar,
      shareList,
    ),
    h('section.card.stack', { style: { marginTop: '14px' } },
      h('h3', icon('film'), ' ', t('review.video')),
      h('div.row',
        h('button.btn.small', { on: { click: () => video('landscape') } }, t('review.landscape')),
        h('button.btn.small', { on: { click: () => video('portrait') } }, t('review.portrait')),
      ),
      h('p.small.muted', pickMime() ? `${pickMime().split(';')[0]}` : 'MediaRecorder not supported'),
    ),
  );

  const setProgress = (msg, frac) => {
    status.classList.toggle('hidden', !msg);
    bar.classList.toggle('hidden', frac == null);
    status.textContent = msg || '';
    bar.firstChild.style.width = `${Math.round((frac || 0) * 100)}%`;
  };

  async function existingShare() {
    return (await db.byIndex('shares', 'runId', id)).sort((a, b) => b.publishedAt - a.publishedAt)[0];
  }

  async function publishGh() {
    const cfg = getSettings().publish;
    if (!cfg.owner || !cfg.repo || !cfg.token) { toast(t('review.ghMissing'), 5000); return; }
    const prev = await existingShare();
    const shareId = prev?.id || newShareId();
    try {
      setProgress(t('review.publishing', { i: 0, n: current.files.length }), 0);
      await publishToGitHub(cfg, shareId, current.files, (i, n) => setProgress(t('review.publishing', { i, n }), i / n), prev?.files || []);
      const url = `${siteBase()}share.html?id=${shareId}`;
      await db.put('shares', { id: shareId, runId: id, url, publishedAt: Date.now(), files: current.files.map((f) => f.name), target: 'github' });
      setProgress(null);
      toast(t('review.published'), 5000);
      drawShares();
    } catch (e) {
      setProgress(null);
      toast(String(e.message || e), 6000);
    }
  }

  async function zip() {
    const prev = await existingShare();
    const shareId = prev?.id || newShareId();
    await downloadZip(shareId, current.files);
    if (!prev) await db.put('shares', { id: shareId, runId: id, url: `${siteBase()}share.html?id=${shareId}`, publishedAt: Date.now(), files: current.files.map((f) => f.name), target: 'zip' });
    drawShares();
  }

  async function video(preset) {
    try {
      await loadFonts();
      const images = new Map();
      await Promise.all(current.files.filter((f) => f.name.endsWith('.jpg')).map(async (f) => {
        images.set(f.name, await createImageBitmap(f.blob));
      }));
      setProgress(t('review.videoTiles'), 0);
      const { blob, ext } = await exportVideo(current.share, images, replayText(), {
        preset,
        onProgress: (f, phase) => setProgress(phase === 'tiles' ? t('review.videoTiles') : t('review.videoRec', { p: Math.round(f * 100) }), f),
      });
      setProgress(null);
      downloadBlob(blob, `${(run.title || 'run').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`);
    } catch (e) {
      setProgress(null);
      toast(String(e.message || e), 6000);
    }
  }

  async function drawShares() {
    const list = (await db.byIndex('shares', 'runId', id)).sort((a, b) => b.publishedAt - a.publishedAt);
    shareList.replaceChildren(...list.map((s) => {
      const input = h('input', { type: 'text', readOnly: true, value: s.url });
      return h('div.stack', { style: { gap: '6px' } },
        h('div.small.muted', `${t('review.history')} · ${new Date(s.publishedAt).toLocaleString()} · ${s.target}`),
        h('div.url-box', input,
          h('button.btn.small', { on: { click: async () => { try { await navigator.clipboard.writeText(s.url); } catch { input.select(); document.execCommand('copy'); } toast(t('review.copied')); } } }, t('review.copy')),
          s.target === 'github' ? h('button.btn.small.danger', { on: { click: async () => {
            if (!(await confirmDialog(t('review.confirmUnpublish'), { danger: true, okLabel: t('review.unpublish') }))) return;
            try { await unpublishFromGitHub(getSettings().publish, s.id, s.files); await db.del('shares', s.id); drawShares(); }
            catch (e) { toast(String(e.message || e), 6000); }
          } } }, t('review.unpublish')) : h('button.btn.small.ghost', { on: { click: async () => { await db.del('shares', s.id); drawShares(); } } }, t('common.delete')),
        ),
      );
    }));
  }

  await refresh();
  drawShares();
  return () => map.remove();
}
