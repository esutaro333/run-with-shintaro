import { db, uid } from '../db.js';
import { h, add, icon, toast, confirmDialog, pickFiles, makeMap, L } from '../ui.js';
import { t, getLang } from '../i18n.js';
import { getSettings, saveSettings } from '../settings.js';
import { TILES } from '../tiles.js';
import { testGitHub, downloadBlob } from '../publish.js';

export async function render(el) {
  const st = getSettings();
  const cleanups = [];

  // --- general
  const tiles = h('select', Object.entries(TILES).map(([k, v]) => h('option', { value: k, selected: k === st.tiles }, v.label[getLang()])));
  tiles.addEventListener('change', () => saveSettings({ tiles: tiles.value }));
  const author = h('input', { type: 'text', value: st.author });
  author.addEventListener('change', () => saveSettings({ author: author.value.trim() || 'Shintaro' }));
  const tz = h('input', { type: 'number', step: 1, value: st.photoTzOffsetMin });
  tz.addEventListener('change', () => saveSettings({ photoTzOffsetMin: Number(tz.value) || 0 }));
  const showDate = h('input', { type: 'checkbox', checked: st.showDateDefault });
  showDate.addEventListener('change', () => saveSettings({ showDateDefault: showDate.checked }));

  add(el, h('div.page-head', h('h1', t('settings.title'))),
    h('section.card.stack',
      h('label.field', t('settings.map'), tiles),
      h('label.field', t('settings.author'), author),
      h('label.field', t('settings.photoTz'), tz, h('span.small', t('settings.photoTzHint'))),
      h('label.check', showDate, t('settings.showDate')),
    ));

  // --- privacy zones
  const zoneList = h('div');
  const zoneMapEl = h('div.map.zone-map');
  const zName = h('input', { type: 'text', value: getLang() === 'ja' ? '自宅' : 'Home' });
  const zRadius = h('input', { type: 'range', min: 100, max: 1000, step: 50, value: 300 });
  const zRadiusLbl = h('span.num', '300 m');
  let center = null;
  add(el, h('section.card.stack', { style: { marginTop: '18px' } },
    h('h2', icon('shield'), ' ', t('settings.zones')),
    h('p.small.muted', t('settings.zonesLead')),
    zoneList,
    h('p.small.muted', t('settings.zoneHint')),
    zoneMapEl,
    h('div.grid-2',
      h('label.field', t('settings.zoneName'), zName),
      h('label.field', h('span', t('settings.radius'), ' ', zRadiusLbl), zRadius),
    ),
    h('div.row',
      h('button.btn.small', { on: { click: () => navigator.geolocation?.getCurrentPosition((p) => setCenter([p.coords.latitude, p.coords.longitude], true), () => toast(t('record.gpsDenied')), { enableHighAccuracy: true, timeout: 10000 }) } }, icon('locate'), t('settings.useHere')),
      h('button.btn.primary.small', { on: { click: addZone } }, icon('plus'), t('settings.addZone')),
    ),
  ));
  const zmap = makeMap(zoneMapEl, { zoom: 12 });
  cleanups.push(() => zmap.remove());
  const zLayer = L.layerGroup().addTo(zmap);
  const draft = L.circle([0, 0], { radius: 300, color: '#c8553d', weight: 2, dashArray: '5 5', fillOpacity: 0.12 });
  function setCenter(ll, pan) { center = ll; draft.setLatLng(ll).setRadius(Number(zRadius.value)).addTo(zmap); if (pan) zmap.setView(ll, 15); }
  zmap.on('click', (e) => setCenter([e.latlng.lat, e.latlng.lng]));
  zRadius.addEventListener('input', () => { zRadiusLbl.textContent = `${zRadius.value} m`; draft.setRadius(Number(zRadius.value)); });
  async function addZone() {
    if (!center) { toast(t('settings.zoneHint')); return; }
    const zones = [...getSettings().zones, { id: uid(), name: zName.value.trim() || 'Zone', lat: center[0], lng: center[1], radius: Number(zRadius.value) }];
    saveSettings({ zones });
    draft.remove(); center = null;
    drawZones();
  }
  function drawZones() {
    const zones = getSettings().zones;
    zLayer.clearLayers();
    zoneList.replaceChildren(...zones.map((z) => {
      L.circle([z.lat, z.lng], { radius: z.radius, color: '#c8553d', weight: 2, fillOpacity: 0.15 }).bindTooltip(z.name).addTo(zLayer);
      return h('div.zone-item', h('span', h('b', z.name), h('span.muted.small', ` · ${z.radius} m`)),
        h('button.btn.small.danger', { on: { click: () => { saveSettings({ zones: getSettings().zones.filter((x) => x.id !== z.id) }); drawZones(); } } }, t('common.delete')));
    }));
    if (zones.length) zmap.fitBounds(L.featureGroup(zLayer.getLayers()).getBounds(), { padding: [30, 30], maxZoom: 15 });
  }
  drawZones();

  // --- publishing
  const p = st.publish;
  const field = (key, label, type = 'text', hint) => {
    const input = h('input', { type, value: p[key] || '', autocomplete: 'off', spellcheck: false });
    input.addEventListener('change', () => saveSettings({ publish: { [key]: input.value.trim() } }));
    return h('label.field', label, input, hint ? h('span.small', hint) : null);
  };
  add(el, h('section.card.stack', { style: { marginTop: '18px' } },
    h('h2', icon('upload'), ' ', t('settings.publish')),
    h('p.small.muted', t('settings.publishLead')),
    h('div.grid-2', field('owner', t('settings.owner')), field('repo', t('settings.repo')), field('branch', t('settings.branch')), field('dir', t('settings.dir'))),
    field('token', t('settings.token'), 'password', 'Fine-grained token: Contents = Read and write (this repository only)'),
    field('siteBase', t('settings.siteBase'), 'url', t('settings.siteBaseHint')),
    h('div.row', h('button.btn.small', { on: { click: async () => {
      try { await testGitHub(getSettings().publish); toast(t('settings.testOk')); } catch (e) { toast(String(e.message || e), 6000); }
    } } }, t('settings.test'))),
  ));

  // --- data & install
  const storage = h('p.small.muted');
  navigator.storage?.estimate?.().then(({ usage, quota }) => {
    const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
    storage.textContent = t('settings.storage', { used: mb(usage || 0), quota: mb(quota || 0) });
  });
  add(el, h('section.card.stack', { style: { marginTop: '18px' } },
    h('h2', t('settings.data')),
    storage,
    h('div.row',
      h('button.btn.small', { on: { click: backup } }, icon('download'), t('settings.backup')),
      h('button.btn.small', { on: { click: restore } }, icon('upload'), t('settings.restore')),
      h('button.btn.small', { on: { click: async () => {
        const ev = window.__installPrompt;
        if (ev) { ev.prompt(); window.__installPrompt = null; } else toast(t('settings.installHint'), 5000);
      } } }, icon('home'), t('settings.install')),
    ),
  ),
  h('section.card.stack', { style: { marginTop: '18px' } },
    h('h2', t('settings.about')),
    h('p.small.muted', 'Run With Shintaro · Leaflet (BSD-2) · exifr (MIT) · 地図: 地理院タイル / © OpenStreetMap contributors'),
  ));

  return () => cleanups.forEach((f) => f());
}

const toDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

async function backup() {
  const data = { app: 'run-with-shintaro', v: 1, exportedAt: Date.now(), settings: { ...getSettings(), publish: { ...getSettings().publish, token: '' } } };
  for (const s of ['runs', 'courses', 'shares']) data[s] = await db.all(s);
  data.photos = [];
  for (const p of await db.all('photos')) data.photos.push({ ...p, blob: await toDataUrl(p.blob), thumb: await toDataUrl(p.thumb) });
  const d = new Date();
  downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `run-with-shintaro-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`);
}

async function restore() {
  const [f] = await pickFiles({ accept: '.json,application/json' });
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'run-with-shintaro') throw new Error('not a backup');
    if (!(await confirmDialog(`${data.runs.length} runs / ${data.photos.length} photos`))) return;
    for (const s of ['runs', 'courses', 'shares']) for (const x of data[s] || []) await db.put(s, x);
    for (const p of data.photos || []) await db.put('photos', { ...p, blob: await (await fetch(p.blob)).blob(), thumb: await (await fetch(p.thumb)).blob() });
    if (data.settings) { const { publish, ...rest } = data.settings; saveSettings({ ...rest, publish: { ...publish, token: getSettings().publish.token } }); }
    toast(t('settings.restored'));
    location.hash = '#/';
  } catch (e) { toast(String(e.message || e), 5000); }
}
