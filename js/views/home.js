import { db } from '../db.js';
import { h, add, icon, toast, pickFiles, routeSvg } from '../ui.js';
import { t, getLang } from '../i18n.js';
import { runStats, formatKm, formatDuration, formatPace } from '../geo.js';
import { importGpx, createSample } from '../runs.js';
import { blobUrl } from '../photos.js';

export async function render(el) {
  const runs = (await db.all('runs')).sort((a, b) => b.startedAt - a.startedAt);
  const draft = await db.get('drafts', 'current');
  const photos = await db.all('photos');
  const byRun = new Map();
  for (const p of photos) { if (!byRun.has(p.runId)) byRun.set(p.runId, []); byRun.get(p.runId).push(p); }

  const now = new Date();
  const month = runs.filter((r) => { const d = new Date(r.startedAt); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); });
  const sum = (list) => list.reduce((a, r) => a + runStats(r).distance, 0);

  const gpxBtn = h('button.btn', { on: { click: async () => {
    const [f] = await pickFiles({ accept: '.gpx,application/gpx+xml' });
    if (!f) return;
    try { const run = await importGpx(f); toast(t('gpx.imported')); if (run.timesEstimated) toast(t('gpx.noTime'), 5000); location.hash = `#/run/${run.id}`; }
    catch { toast(t('gpx.failed')); }
  } } }, icon('gpx'), t('home.importGpx'));

  add(el, 
    draft ? h('div.banner', { style: { marginBottom: '14px' } }, h('span', t('home.draft')), h('a.btn.small.primary', { href: '#/record' }, t('home.resumeDraft'))) : null,
    h('section.card.hero',
      h('div.eyebrow', new Date().toLocaleDateString(getLang() === 'ja' ? 'ja-JP' : 'en-GB', { month: 'long', day: 'numeric', weekday: 'long' })),
      h('p.greet', t('home.hello')),
      h('div.totals',
        h('div', h('div.muted.small', t('home.month')), h('div', h('span.num', { style: { fontSize: '28px', fontWeight: 600 } }, formatKm(sum(month), 1)), h('span.muted.small', ' km · ', `${month.length} ${t('stat.runs')}`))),
        h('div', h('div.muted.small', t('home.total')), h('div', h('span.num', { style: { fontSize: '28px', fontWeight: 600 } }, formatKm(sum(runs), 1)), h('span.muted.small', ' km · ', `${runs.length} ${t('stat.runs')}`))),
      ),
      h('div.row', h('a.btn.primary', { href: '#/record' }, icon('run'), t('home.start')), gpxBtn),
    ),
    h('div.spread', { style: { margin: '26px 0 12px' } }, h('h2', t('home.recent'))),
  );

  if (!runs.length) {
    const sampleBtn = h('button.btn', { on: { click: async () => {
      sampleBtn.disabled = true; sampleBtn.textContent = t('common.loading');
      const run = await createSample(getLang());
      location.hash = `#/run/${run.id}`;
    } } }, icon('eye'), t('home.sample'));
    add(el, h('div.card.empty', icon('run'), h('p', t('home.empty')), sampleBtn));
    return;
  }

  const list = h('div.diary');
  for (const r of runs) {
    const s = runStats(r);
    const d = new Date(r.startedAt);
    const ja = getLang() === 'ja';
    const ph = (byRun.get(r.id) || []).sort((a, b) => (a.along ?? 1e12) - (b.along ?? 1e12)).slice(0, 6);
    list.append(h('a.card.entry', { href: `#/run/${r.id}` },
      h('div.date',
        h('div.m', ja ? `${d.getMonth() + 1}月` : d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase()),
        h('div.d', d.getDate()),
        h('div.w', d.toLocaleDateString(ja ? 'ja-JP' : 'en-GB', { weekday: 'short' })),
      ),
      h('div',
        h('div.spread', { style: { alignItems: 'flex-start', flexWrap: 'nowrap' } },
          h('h3', r.title || t('run.untitled')),
          r.points?.length > 1 ? routeSvg(r.points.filter((_, i) => i % 4 === 0).map((p) => [p.lat, p.lng]), 44) : null,
        ),
        h('div.meta',
          h('span', h('b', formatKm(s.distance)), ' km'),
          h('span', h('b', formatDuration(s.time))),
          h('span', h('b', formatPace(s.pace)), ' /km'),
        ),
        r.comment ? h('p.comment', r.comment) : null,
        ph.length ? h('div.thumbs', ph.map((p) => h('img', { src: blobUrl(p.id + 't', p.thumb), alt: '', loading: 'lazy' }))) : null,
      ),
    ));
  }
  add(el, list);
}
