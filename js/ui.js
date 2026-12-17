// Small DOM helpers, icons, toasts, dialogs and Leaflet map setup shared by the views.
import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import { tileSource } from './tiles.js';
import { getSettings } from './settings.js';
import { t } from './i18n.js';
import { segmentsLatLng } from './geo.js';

export { L };

export { h, icon, add } from './ui-lite.js';
import { h, icon } from './ui-lite.js';

export function toast(msg, ms = 2800) {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) { wrap = h('div.toast-wrap', { role: 'status', 'aria-live': 'polite' }); document.body.append(wrap); }
  const el = h('div.toast', msg);
  wrap.append(el);
  setTimeout(() => el.remove(), ms);
}

export function confirmDialog(message, { okLabel = t('common.ok'), danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog', h('div.dlg-body', h('p', message), h('div.dlg-actions',
      h('button.btn.ghost', { on: { click: () => { dlg.close(); resolve(false); } } }, t('common.cancel')),
      h(`button.btn.${danger ? 'danger' : 'primary'}`, { on: { click: () => { dlg.close(); resolve(true); } } }, okLabel),
    )));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(false); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function pickFiles({ accept = '', multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
    input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

// ---------- maps ----------
export function makeMap(el, { center = [35.681, 139.767], zoom = 13, tiles } = {}) {
  const src = tileSource(tiles || getSettings().tiles);
  const map = L.map(el, { zoomControl: true, attributionControl: true, center, zoom, maxZoom: src.maxZoom });
  L.tileLayer(src.url, { maxZoom: src.maxZoom, minZoom: src.minZoom, attribution: src.attribution, crossOrigin: true }).addTo(map);
  map.attributionControl.setPrefix(false);
  // maps inside views that were just inserted need a size recalculation
  let removed = false;
  setTimeout(() => { if (!removed && el.isConnected) map.invalidateSize(); }, 50);
  // leaving a view mid-animation (pan/zoom/fitBounds) must not throw from a removed map
  const remove = map.remove.bind(map);
  map.remove = () => {
    if (removed) return map;
    removed = true;
    try { map.stop(); map.off(); } catch { /* ignore */ }
    try { remove(); } catch { /* ignore */ }
    return map;
  };
  return map;
}

export const ROUTE_STYLE = { color: '#c8553d', weight: 5, opacity: 0.95, lineJoin: 'round', lineCap: 'round' };
export const CASING_STYLE = { color: '#ffffff', weight: 9, opacity: 0.9, lineJoin: 'round', lineCap: 'round' };

/** Draws a run's points (segments kept apart) with a white casing. Returns the layer group. */
export function routeLayer(points, style = {}) {
  const segs = segmentsLatLng(points);
  const g = L.layerGroup();
  for (const s of segs) L.polyline(s, CASING_STYLE).addTo(g);
  for (const s of segs) L.polyline(s, { ...ROUTE_STYLE, ...style }).addTo(g);
  return g;
}

export function photoIcon(url, size = 34) {
  return L.divIcon({ className: 'pin', html: url ? `<img src="${url}" alt="">` : '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

export function fitPoints(map, points, pad = 30) {
  if (!points.length) return;
  map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [pad, pad] });
}

/** Tiny SVG thumbnail of a route for lists. */
export function routeSvg(latlngs, size = 64) {
  if (latlngs.length < 2) return h('span');
  let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
  for (const [la, ln] of latlngs) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, ln); e = Math.max(e, ln); }
  const kx = Math.cos(((s + n) / 2) * Math.PI / 180);
  const spanX = (e - w) * kx || 1e-6, spanY = n - s || 1e-6;
  const sc = (size - 12) / Math.max(spanX, spanY);
  const ox = (size - spanX * sc) / 2, oy = (size - spanY * sc) / 2;
  const d = latlngs.map(([la, ln], i) => `${i ? 'L' : 'M'}${(ox + (ln - w) * kx * sc).toFixed(1)},${(oy + (n - la) * sc).toFixed(1)}`).join('');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.classList.add('mini');
  svg.innerHTML = `<path d="${d}" fill="none" stroke="#c8553d" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  return svg;
}

export function statBlock(label, value, unit = '') {
  return h('div.stat', h('div.label', label), h('div.value', value, unit ? h('span.unit', unit) : null));
}
