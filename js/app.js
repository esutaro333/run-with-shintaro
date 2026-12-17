// App entry: hash router, tab bar, language toggle, service worker.
import { setLang, getLang, t, applyI18n } from './i18n.js';
import { getSettings, saveSettings } from './settings.js';
import { h, icon } from './ui.js';
import { persistStorage } from './db.js';

const routes = [
  [/^#?\/?$/, () => import('./views/home.js'), 'home'],
  [/^#\/record$/, () => import('./views/record.js'), 'record'],
  [/^#\/run\/([\w-]+)$/, () => import('./views/run.js'), 'home'],
  [/^#\/run\/([\w-]+)\/review$/, () => import('./views/review.js'), 'home'],
  [/^#\/courses$/, () => import('./views/courses.js'), 'courses'],
  [/^#\/course\/([\w-]+)$/, () => import('./views/course-edit.js'), 'courses'],
  [/^#\/compare$/, () => import('./views/compare.js'), 'compare'],
  [/^#\/settings$/, () => import('./views/settings.js'), 'settings'],
];

const TABS = [
  ['home', '#/', 'home'],
  ['courses', '#/courses', 'courses'],
  ['record', '#/record', 'record'],
  ['compare', '#/compare', 'compare'],
  ['settings', '#/settings', 'settings'],
];

let cleanup = null;
let current = null;

function renderTabs(active) {
  const nav = document.getElementById('tabs');
  nav.replaceChildren(...TABS.map(([key, href, ic]) => {
    const a = h(`a${key === 'record' ? '.rec' : ''}`, { href, 'aria-current': key === active ? 'page' : null });
    if (key === 'record') a.append(h('span.rec-bubble', icon(ic)), h('span', t(`nav.${key}`)));
    else a.append(icon(ic), h('span', t(`nav.${key}`)));
    return a;
  }));
}

async function route() {
  const hash = location.hash || '#/';
  const found = routes.find(([re]) => re.test(hash)) || routes[0];
  const [re, load, tab] = found;
  const params = hash.match(re).slice(1);
  renderTabs(tab);
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.warn(e); } }
  cleanup = null;
  const view = document.getElementById('view');
  const mod = await load();
  const token = (current = {});
  view.replaceChildren();
  window.scrollTo(0, 0);
  try {
    const c = await mod.render(view, ...params);
    if (current === token) cleanup = c; else if (typeof c === 'function') c();
  } catch (e) {
    console.error(e);
    view.replaceChildren(h('div.card', h('p', String(e.message || e))));
  }
  applyI18n(view);
}

function applyLang() {
  setLang(getSettings().lang);
  document.querySelectorAll('.lang-toggle button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
  document.querySelector('meta[name=description]').content = t('tagline');
}

document.querySelectorAll('.lang-toggle button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.lang === getLang()) return;
  saveSettings({ lang: b.dataset.lang });
  applyLang();
  route();
}));

applyLang();
window.addEventListener('hashchange', route);
route();
persistStorage();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
}

// keep the install prompt so Settings can offer an "Add to Home screen" button
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });
