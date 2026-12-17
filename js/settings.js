// Settings live in localStorage on this device. The GitHub token never leaves the device
// except in requests to api.github.com when you press "Publish".
const KEY = 'rws.settings';

const DEFAULTS = {
  lang: (navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en',
  tiles: 'gsi-pale',
  author: 'Shintaro',
  zones: [],               // [{ id, name, lat, lng, radius }]
  photoTzOffsetMin: 0,     // shift applied to photo capture times when matching
  showDateDefault: true,
  autoPause: false,
  // the public site: https://esutaro333.github.io/run-with-shintaro/ (GitHub Pages from main)
  publish: { owner: 'esutaro333', repo: 'run-with-shintaro', branch: 'main', dir: 'shares', token: '', siteBase: '' },
};

let cache = null;

export function getSettings() {
  if (cache) return cache;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
  cache = { ...DEFAULTS, ...saved, publish: { ...DEFAULTS.publish, ...(saved.publish || {}) } };
  return cache;
}

export function saveSettings(patch) {
  const cur = getSettings();
  cache = { ...cur, ...patch, publish: { ...cur.publish, ...(patch.publish || {}) } };
  localStorage.setItem(KEY, JSON.stringify(cache));
  window.dispatchEvent(new CustomEvent('settings', { detail: cache }));
  return cache;
}

/** Where share pages are served: settings value, or this app's own folder. */
export function siteBase() {
  const b = getSettings().publish.siteBase?.trim();
  if (b) return b.endsWith('/') ? b : b + '/';
  return new URL('./', location.href).href;
}
