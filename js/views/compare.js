// Compare: pace and distance over time (two separate single-series charts, never a dual
// axis), a sortable table that doubles as the chart's table view, and a two-run diff.
import { db } from '../db.js';
import { h, add, icon } from '../ui.js';
import { t, formatDate } from '../i18n.js';
import { runStats, formatKm, formatDuration, formatPace } from '../geo.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };

export async function render(el) {
  const all = (await db.all('runs')).sort((a, b) => a.startedAt - b.startedAt);
  const courses = await db.all('courses');
  add(el, h('div.page-head', h('h1', t('compare.title'))));
  if (all.length < 2) { add(el, h('div.card.empty', icon('compare'), h('p', t('compare.empty')))); return; }

  const filter = h('select', { 'aria-label': t('compare.byCourse') },
    h('option', { value: '' }, t('compare.all')),
    courses.filter((c) => all.some((r) => r.courseId === c.id)).map((c) => h('option', { value: c.id }, c.name)));
  const charts = h('div.grid-2');
  const tableBox = h('div.card.table-scroll');
  const diffBox = h('div');
  const picked = new Set();
  add(el, courses.length ? h('div.row', { style: { marginBottom: '14px' } }, h('label.field', { style: { minWidth: '240px' } }, t('compare.byCourse'), filter)) : null, charts, diffBox, tableBox);

  function draw() {
    const runs = all.filter((r) => !filter.value || r.courseId === filter.value);
    const rows = runs.map((r) => ({ r, ...runStats(r) }));
    charts.replaceChildren(
      h('section.card', h('h3', t('compare.trend')), chart(rows, (x) => x.pace, formatPace, { invert: true, kind: 'line' })),
      h('section.card', h('h3', t('compare.distanceTrend')), chart(rows, (x) => x.distance / 1000, (v) => `${v.toFixed(1)} km`, { kind: 'bar' })),
    );
    const bestPace = Math.min(...rows.filter((x) => x.pace).map((x) => x.pace));
    const longest = Math.max(...rows.map((x) => x.distance));
    tableBox.replaceChildren(h('p.small.muted', { style: { marginBottom: '6px' } }, t('compare.pick')), h('table.run-table',
      h('thead', h('tr', h('th', ''), h('th', t('compare.date')), h('th.n', t('stat.distance')), h('th.n', t('stat.time')), h('th.n', t('stat.pace')))),
      h('tbody', [...rows].reverse().map((x) => {
        const cb = h('input', { type: 'checkbox', checked: picked.has(x.r.id), 'aria-label': x.r.title || formatDate(x.r.startedAt) });
        cb.addEventListener('change', () => { if (cb.checked) { picked.add(x.r.id); if (picked.size > 2) picked.delete([...picked][0]); } else picked.delete(x.r.id); draw(); });
        return h(`tr${picked.has(x.r.id) ? '.picked' : ''}`,
          h('td', cb),
          h('td', { style: { whiteSpace: 'nowrap' } }, h('a', { href: `#/run/${x.r.id}` }, formatDate(x.r.startedAt, { weekday: false, year: false })), h('div.small.muted', x.r.title || '')),
          h('td.n', formatKm(x.distance), x.distance === longest ? h('span.pb', '★') : null),
          h('td.n', formatDuration(x.time)),
          h('td.n', formatPace(x.pace), x.pace === bestPace ? h('span.pb', t('compare.pb')) : null),
        );
      })),
    ));
    const pair = rows.filter((x) => picked.has(x.r.id));
    diffBox.replaceChildren();
    if (pair.length === 2) {
      const [a, b] = pair; // older first
      const line = (label, va, vb, fmt, lowerIsBetter) => {
        const d = vb - va;
        const good = lowerIsBetter ? d < 0 : d > 0;
        const txt = d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`;
        return [h('span.h', label), h('span.v', fmt(va)), h('span.v', fmt(vb)), h(`span.d.${d === 0 ? '' : good ? 'good' : 'bad'}`, txt)];
      };
      diffBox.append(h('section.card', { style: { margin: '14px 0' } },
        h('h3', { style: { marginBottom: '10px' } }, t('compare.diff')),
        h('div.diff-grid',
          h('span'), h('span.h', formatDate(a.r.startedAt, { weekday: false, year: false })), h('span.h', formatDate(b.r.startedAt, { weekday: false, year: false })), h('span'),
          line(t('stat.distance'), a.distance, b.distance, (v) => `${formatKm(v)} km`, false),
          line(t('stat.time'), a.time, b.time, (v) => formatDuration(v), true),
          line(t('stat.pace'), a.pace || 0, b.pace || 0, (v) => formatPace(v), true),
        ),
      ));
    }
  }
  filter.addEventListener('change', () => { picked.clear(); draw(); });
  draw();
}

/** One-series chart over run dates. Line for pace (faster = higher), bars for distance. */
function chart(rows, get, fmt, { invert = false, kind = 'line' } = {}) {
  const data = rows.filter((x) => get(x) != null && isFinite(get(x)));
  const W = 560, H = 220, L = 52, R = 14, T = 14, B = 28;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  const wrap = h('div', { style: { position: 'relative' } }, svg);
  if (!data.length) return wrap;
  const vals = data.map(get);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (kind === 'bar') lo = 0;
  const padV = (hi - lo) * 0.12 || 1;
  if (kind !== 'bar') lo -= padV;
  hi += padV;
  const x = (i) => data.length === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (data.length - 1);
  const xb = (i) => L + ((W - L - R) * (i + 0.5)) / data.length;
  const y = (v) => invert ? T + ((v - lo) / (hi - lo)) * (H - T - B) : H - B - ((v - lo) / (hi - lo)) * (H - T - B);
  const grid = s('g', { class: 'grid' });
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3;
    grid.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v) }), s('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v)));
  }
  svg.append(grid);
  const labelIdx = new Set([0, data.length - 1, Math.floor((data.length - 1) / 2)]);
  data.forEach((d, i) => { if (labelIdx.has(i)) svg.append(s('text', { x: kind === 'bar' ? xb(i) : x(i), y: H - 8, 'text-anchor': 'middle' }, new Date(d.r.startedAt).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }))); });
  const tip = h('div', { style: { position: 'absolute', pointerEvents: 'none', background: 'var(--ink)', color: 'var(--paper)', fontSize: '12px', padding: '6px 9px', borderRadius: '8px', display: 'none', whiteSpace: 'nowrap', transform: 'translate(-50%, -120%)' } });
  wrap.append(tip);
  const show = (i, px, py) => {
    const d = data[i];
    tip.textContent = `${formatDate(d.r.startedAt, { weekday: false })} · ${fmt(get(d))}`;
    tip.style.left = `${(px / W) * 100}%`; tip.style.top = `${(py / H) * 100}%`; tip.style.display = 'block';
  };
  const hide = () => { tip.style.display = 'none'; };
  if (kind === 'line') {
    svg.append(s('path', { d: data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(get(d))}`).join(''), fill: 'none', stroke: '#c8553d', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    data.forEach((d, i) => {
      svg.append(s('circle', { cx: x(i), cy: y(get(d)), r: 4.5, fill: '#c8553d', stroke: '#fbf8f1', 'stroke-width': 2 }));
      const hit = s('circle', { cx: x(i), cy: y(get(d)), r: 14, fill: 'transparent' });
      hit.addEventListener('pointerenter', () => show(i, x(i), y(get(d))));
      hit.addEventListener('pointerleave', hide);
      svg.append(hit);
    });
  } else {
    const bw = Math.max(3, Math.min(28, ((W - L - R) / data.length) - 2));
    data.forEach((d, i) => {
      const top = y(get(d)), base = y(0);
      const hgt = Math.max(1, base - top);
      svg.append(s('path', { d: `M${xb(i) - bw / 2},${base}V${top + Math.min(4, hgt)}q0,-4 4,-4h${bw - 8}q4,0 4,4V${base}Z`, fill: '#2f4858' }));
      const hit = s('rect', { x: xb(i) - Math.max(bw, 16) / 2, y: T, width: Math.max(bw, 16), height: H - T - B, fill: 'transparent' });
      hit.addEventListener('pointerenter', () => show(i, xb(i), top));
      hit.addEventListener('pointerleave', hide);
      svg.append(hit);
    });
  }
  return wrap;
}
