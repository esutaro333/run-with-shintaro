// End-to-end check of Run With Shintaro in Chromium. Tile and font hosts are not reachable
// from the test container, so tiles are answered with local stand-in images.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
// Usage: (cd run && python3 -m http.server 8765) & node run/test/e2e.cjs [quick|all]
// 'all' also records a ~30 s video export. Screenshots go to $SHOTS or /tmp/rws-shots.
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(__dirname, 'fixtures');
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const SHOTS = process.env.SHOTS || '/tmp/rws-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const tiles = [0, 1, 2, 3].map((v) => fs.readFileSync(path.join(DIR, `tile${v}.png`)));
const results = [];
const ok = (name, cond, extra = '') => { results.push([cond ? 'PASS' : 'FAIL', name, extra]); console.log(cond ? 'PASS' : 'FAIL', name, extra); };

async function setup(context) {
  await context.route(/cyberjapandata\.gsi\.go\.jp|tile\.openstreetmap\.org/, (route) => {
    const m = route.request().url().match(/\/(\d+)\/(\d+)\/(\d+)\.(png|jpg)/);
    const v = m ? (Number(m[2]) + Number(m[3])) % 4 : 0;
    route.fulfill({ status: 200, contentType: 'image/png', body: tiles[v], headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
}

function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_FAILED/.test(m.text())) bag.push(`console: ${m.text()}`); });
}

(async () => {
  const browser = await chromium.launch();
  const mode = process.argv[2] || 'all';

  // ================= phone =================
  const phone = await browser.newContext({ ...devices['Pixel 7'], geolocation: { latitude: 35.6775, longitude: 139.7533 }, permissions: ['geolocation'], locale: 'ja-JP', acceptDownloads: true });
  await setup(phone);
  const page = await phone.newPage();
  const errors = [];
  watchErrors(page, errors);

  await page.goto(BASE);
  await page.waitForSelector('.hero');
  ok('home renders', true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/01-home-empty.png` });

  // PWA: service worker + manifest
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok('service worker active', sw);
  const manifestOk = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).ok);
  ok('manifest served', manifestOk);

  // sample run
  await page.click('text=サンプルのランを見てみる');
  await page.waitForSelector('.detail-map');
  await page.waitForSelector('.photo-card');
  const runId = page.url().split('/run/')[1];
  const nPhotos = await page.locator('.photo-card').count();
  ok('sample run with 5 photos', nPhotos === 5, `photos=${nPhotos}`);
  const placed = await page.locator('.photo-card .chip.gps').count();
  ok('sample photos auto-placed by GPS', placed === 5, `gps=${placed}`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/02-run-detail.png`, fullPage: true });

  // upload photos: one with EXIF GPS, one without metadata
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=写真を追加')]);
  await chooser.setFiles([path.join(DIR, 'gps-photo.jpg'), path.join(DIR, 'plain.png')]);
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 7, null, { timeout: 15000 });
  const chips = await page.$$eval('.photo-card .chip.badge', (els) => els.map((e) => e.className));
  ok('uploaded EXIF photo placed by GPS', chips.filter((c) => c.includes('gps')).length === 6, chips.join('|'));
  ok('photo without metadata is unplaced', chips.filter((c) => c.includes('none')).length === 1);

  // manual placement of the unplaced photo
  await page.locator('.photo-card .chip.none').locator('..').click();
  await page.waitForSelector('dialog.ph-editor .map');
  await page.waitForTimeout(500);
  const box = await page.locator('dialog.ph-editor .map').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
  await page.fill('dialog.ph-editor textarea', '手動で置いた写真');
  await page.screenshot({ path: `${SHOTS}/03-photo-editor.png` });
  await page.click('dialog.ph-editor >> text=保存');
  await page.waitForFunction(() => !document.querySelector('.photo-card .chip.none'));
  ok('manual placement saved', (await page.locator('.photo-card .chip.manual').count()) === 1);

  // title edit
  await page.fill('input.title-input', '朝の皇居ラン');
  await page.press('input.title-input', 'Tab');

  // settings: add a privacy zone at the start (Sakuradamon)
  await page.goto(BASE + '#/settings');
  await page.waitForSelector('.zone-map');
  await page.evaluate(() => {
    // centre the zone map on the start of the sample run, then click its centre
    const el = document.querySelector('.zone-map');
    el.scrollIntoView();
  });
  await page.waitForTimeout(300);
  // set the map view precisely via the Leaflet instance attached to the container
  await page.evaluate(() => {
    const el = document.querySelector('.zone-map');
    const id = Object.keys(el).find((k) => k.startsWith('_leaflet'));
    window.__zoneMapReady = !!id;
  });
  // use "use my location" (geolocation = Sakuradamon) then add
  await page.click('text=現在地を中心にする');
  await page.waitForTimeout(800);
  await page.click('text=ゾーンを追加');
  await page.waitForSelector('.zone-item');
  ok('privacy zone added', (await page.locator('.zone-item').count()) === 1);
  await page.screenshot({ path: `${SHOTS}/04-settings.png`, fullPage: true });

  // review page
  await page.goto(BASE + `#/run/${runId}/review`);
  await page.waitForSelector('.review-photos label');
  await page.waitForTimeout(800);
  const summary = await page.locator('.page-head ~ p.small.muted, p.small.muted').first().textContent();
  const removedTxt = await page.evaluate(() => [...document.querySelectorAll('p.small.muted')].map((p) => p.textContent).find((t) => t.includes('非公開')) || '');
  ok('review: zone hides route points', /\d+地点を非公開/.test(removedTxt), removedTxt.slice(0, 60));
  const zoneExcluded = await page.locator('.review-photos .why').count();
  ok('review: photo inside zone forced private', zoneExcluded >= 1, `forced=${zoneExcluded}`);
  ok('no stray "null" text on review', !(await page.evaluate(() => /(^|\n)\s*null\s*(\n|$)/.test(document.body.innerText))));
  await page.screenshot({ path: `${SHOTS}/05-review.png`, fullPage: true });

  // ZIP download = the exact published files
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=ZIPでダウンロード')]);
  const zipPath = path.join(SHOTS, 'share.zip');
  await dl.saveAs(zipPath);
  ok('zip downloaded', fs.statSync(zipPath).size > 10000, `${fs.statSync(zipPath).size} bytes`);

  // GitHub publish against a mocked API: one commit with share.json + photos
  const ghCalls = [];
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    ghCalls.push(`${req.method()} ${u.pathname}`);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    if (u.pathname.endsWith('/git/ref/heads/main')) return route.fulfill({ json: { object: { sha: 'c0' } } });
    if (u.pathname.includes('/git/commits/c0')) return route.fulfill({ json: { tree: { sha: 't0' } } });
    if (u.pathname.endsWith('/git/blobs')) return route.fulfill({ status: 201, json: { sha: 'b' + ghCalls.length } });
    if (u.pathname.endsWith('/git/trees')) { page.__tree = body.tree; return route.fulfill({ status: 201, json: { sha: 't1' } }); }
    if (u.pathname.endsWith('/git/commits')) return route.fulfill({ status: 201, json: { sha: 'c1' } });
    if (u.pathname.includes('/git/refs/heads/main')) return route.fulfill({ json: { object: { sha: 'c1' } } });
    return route.fulfill({ status: 404, json: { message: 'nope' } });
  });
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('rws.settings'));
    s.publish = { owner: 'me', repo: 'run', branch: 'main', dir: 'run/shares', token: 'test-token', siteBase: 'https://me.github.io/run/' };
    localStorage.setItem('rws.settings', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('.review-photos label');
  await page.waitForTimeout(500);
  await page.click('text=GitHubに公開');
  await page.waitForSelector('.url-box input[value*="https://me.github.io/run/share.html?id="]', { timeout: 15000 });
  const tree = page.__tree || [];
  ok('github publish: single commit with share files', tree.some((t) => /run\/shares\/[0-9a-z]{12}\/share\.json/.test(t.path)) && tree.filter((t) => t.path.endsWith('.jpg')).length >= 5, `${tree.length} files, calls=${ghCalls.length}`);
  ok('github: ref updated last', ghCalls.at(-1).startsWith('PATCH'));
  await page.screenshot({ path: `${SHOTS}/06-published.png`, fullPage: true });

  // ---- share page in preview mode
  const sp = await phone.newPage();
  watchErrors(sp, errors);
  await sp.goto(BASE + `share.html?preview=${runId}&mode=map`);
  await sp.waitForSelector('.stage canvas');
  await sp.waitForTimeout(1200);
  ok('no stray "null" text on share preview', !(await sp.evaluate(() => /(^|\n)\s*null\s*(\n|$)/.test(document.body.innerText))));
  await sp.screenshot({ path: `${SHOTS}/07-share-cover.png`, fullPage: true });
  await sp.click('.start-overlay');
  await sp.waitForTimeout(2500);
  // jump to the 2nd photo
  const tPhoto = await sp.evaluate(() => window.__player.tl.photoTimes[1] + 2.2);
  await sp.evaluate((t) => { window.__player.pause(); window.__player.seek(t); }, tPhoto);
  await sp.waitForTimeout(700);
  const st = await sp.evaluate(() => ({ phase: window.__player.state.phase, comment: window.__player.state.photo?.photo.comment }));
  ok('replay shows photo at its point', st.phase === 'photo' && !!st.comment, JSON.stringify(st));
  await sp.locator('.stage').screenshot({ path: `${SHOTS}/08-replay-photo.png` });
  await sp.evaluate(() => window.__player.seek(window.__player.tl.photoTimes[1] - 4));
  await sp.waitForTimeout(500);
  await sp.locator('.stage').screenshot({ path: `${SHOTS}/09-replay-moving.png` });
  await sp.evaluate(() => window.__player.seek(window.__player.duration));
  await sp.waitForTimeout(500);
  await sp.locator('.stage').screenshot({ path: `${SHOTS}/10-replay-summary.png` });
  // language switch on the share page
  await sp.click('.lang-toggle button[data-lang=en]');
  await sp.waitForTimeout(500);
  ok('share page switches to English', (await sp.locator('.diary h2').textContent()) === 'Photo diary');
  await sp.evaluate(() => window.__player.seek(1));
  await sp.waitForTimeout(400);
  await sp.locator('.stage').screenshot({ path: `${SHOTS}/11-replay-title-en.png` });
  // the share page must never use the raw route inside the zone
  const leak = await sp.evaluate(() => {
    const z = JSON.parse(localStorage.getItem('rws.settings')).zones[0];
    const R = 6371008.8, rad = (d) => d * Math.PI / 180;
    const dist = (a, b) => { const s = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };
    return window.__player.share.route.filter(([la, ln]) => dist([la, ln], [z.lat, z.lng]) <= z.radius).length;
  });
  ok('published route has no points in the zone', leak === 0, `leak=${leak}`);

  // ---- published page from the ZIP (served as static files)
  const { execSync } = require('child_process');
  execSync(`rm -rf ${ROOT}/shares/_e2e && mkdir -p ${ROOT}/shares/_e2e && cd ${ROOT}/shares/_e2e && python3 -c "import zipfile;zipfile.ZipFile('${zipPath}').extractall('.')"`);
  const shareId = fs.readdirSync(`${ROOT}/shares/_e2e`)[0];
  execSync(`mv ${ROOT}/shares/_e2e/${shareId} ${ROOT}/shares/${shareId} && rmdir ${ROOT}/shares/_e2e`);
  const pub = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'en-US' });
  await setup(pub);
  const pp = await pub.newPage();
  watchErrors(pp, errors);
  await pp.goto(BASE + `share.html?id=${shareId}`);
  await pp.waitForSelector('.polaroid');
  await pp.waitForTimeout(1200);
  const json = JSON.parse(fs.readFileSync(`${ROOT}/shares/${shareId}/share.json`, 'utf8'));
  ok('published share.json loads for a stranger (other browser, no local data)', (await pp.locator('.polaroid').count()) === json.photos.length, `photos=${json.photos.length}`);
  ok('share.json has no clock times', !/T\d\d:\d\d|startedAt|"t":/.test(JSON.stringify(json)));
  // published JPEGs carry no EXIF
  const jpg = fs.readFileSync(`${ROOT}/shares/${shareId}/p01.jpg`);
  ok('published photos have no EXIF', !jpg.includes(Buffer.from('Exif\0\0')) && !jpg.includes(Buffer.from('GPS')));
  await pp.screenshot({ path: `${SHOTS}/12-share-desktop.png`, fullPage: true });
  // game video is the default view for strangers
  ok('game video is the default view', await pp.locator('.stage.game').count() === 1);
  await pp.waitForFunction(() => window.__gameScene, null, { timeout: 15000 });
  const gs = await pp.evaluate(() => ({ n: window.__gameScene.photos.length, d: window.__gameScene.duration, ticks: document.querySelectorAll('.seek-wrap .tick').length }));
  ok('game scene built from the published photos', gs.n === json.photos.length && gs.ticks === gs.n && gs.d > 15 && gs.d < 35, JSON.stringify(gs));
  await pp.click('.start-overlay');
  await pp.waitForTimeout(2500);
  ok('game video plays', await pp.evaluate(() => window.__player.playing && window.__player.t > 1.5));
  for (const [name, f] of [['14-game-intro', 0.06], ['15-game-photo', -1], ['16-game-finish', 0.99]]) {
    await pp.evaluate((f) => { const p = window.__player; p.pause(); p.seek(f < 0 ? window.__gameScene.photoTimes[1] + 0.2 : p.duration * f); }, f);
    await pp.waitForTimeout(300);
    await pp.locator('.stage').screenshot({ path: `${SHOTS}/${name}.png` });
  }
  // a diary photo jumps to its place in the game video
  await pp.locator('.polaroid').nth(2).click();
  await pp.waitForTimeout(400);
  const jt = await pp.evaluate(() => window.__player.t - window.__gameScene.photoTimes[2]);
  ok('diary photo jumps into the game video', jt > -0.7 && jt < 0.6, `dt=${jt.toFixed(2)}`);
  if (mode === 'all') {
    const dl = pp.waitForEvent('download', { timeout: 60000 });
    await pp.click('.controls .btn.small');
    const d = await dl;
    const v = await pp.evaluate(() => window.__lastVideo);
    ok('game video saves as a file', v && v.size > 50000, `${d.suggestedFilename()} ${JSON.stringify(v)}`);
  }
  // switching to the map replay still works
  await pp.click('.mode-toggle button:nth-child(2)');
  await pp.waitForTimeout(800);
  ok('map replay still available', await pp.evaluate(() => !!window.__player.tl));
  await pp.click('.start-overlay');
  await pp.waitForTimeout(6000);
  await pp.locator('.stage').screenshot({ path: `${SHOTS}/13-share-desktop-playing.png` });
  execSync(`rm -rf ${ROOT}/shares/${shareId}`);
  const nf = await pub.newPage();
  await nf.goto(BASE + 'share.html?id=doesnotexist1');
  await nf.waitForSelector('.not-found');
  ok('unknown share id shows not-found', true);

  // ---- recording with simulated GPS: a straight run north with a pause
  await page.unroute('https://api.github.com/**');
  await page.goto(BASE + '#/record');
  await page.waitForSelector('.rec-controls .btn');
  await page.click('.rec-controls .btn.primary');
  let lat = 35.6900, lng = 139.7000;
  const step = async (n) => { for (let i = 0; i < n; i++) { lat += 0.00003; await phone.setGeolocation({ latitude: lat, longitude: lng, accuracy: 6 }); await page.waitForTimeout(400); } };
  await step(24);
  await page.click('.rec-controls >> text=一時停止');
  await page.waitForSelector('.state-pill:not(.hidden)');
  await step(4); // moving while paused must not count
  await page.click('.rec-controls >> text=再開');
  await step(20);
  await page.screenshot({ path: `${SHOTS}/14-recording.png` });
  const distTxt = await page.locator('.rec-clock .stat .value').first().textContent();
  await page.click('.rec-controls >> text=終了');
  await page.click('dialog button.btn.primary');
  await page.waitForSelector('.detail-map');
  const rec = await page.evaluate(async () => {
    const id = location.hash.split('/run/')[1];
    const req = indexedDB.open('run-with-shintaro');
    const db = await new Promise((r) => { req.onsuccess = () => r(req.result); });
    const run = await new Promise((r) => { const g = db.transaction('runs').objectStore('runs').get(id); g.onsuccess = () => r(g.result); });
    return { n: run.points.length, segs: new Set(run.points.map((p) => p.s)).size, distance: run.distance, time: run.movingTime };
  });
  // ~23 + ~19 steps of 3.3 m at 8 m/s; the 4 steps while paused (+ the jump on resume) are excluded
  ok('GPS run recorded with pause as 2 segments', rec.segs === 2 && rec.distance > 100 && rec.distance < 150, JSON.stringify(rec) + ' shown=' + distTxt);

  // ---- course editor
  await page.goto(BASE + '#/course/new');
  await page.waitForSelector('.course-editor .map');
  await page.waitForTimeout(500);
  const cb = await page.locator('.course-editor .map').boundingBox();
  for (const [fx, fy] of [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]]) { await page.mouse.click(cb.x + cb.width * fx, cb.y + cb.height * fy); await page.waitForTimeout(150); }
  await page.click('text=スタートに戻る');
  await page.fill('.course-editor input[type=text]', 'テストコース');
  const cdist = await page.locator('.course-editor .num').first().textContent();
  await page.screenshot({ path: `${SHOTS}/15-course-editor.png` });
  await page.click('.course-editor >> text=保存');
  await page.waitForFunction(() => /course\/(?!new)[\w-]+$/.test(location.hash));
  await page.goto(BASE + '#/courses');
  await page.waitForSelector('.course-item');
  ok('course saved', (await page.locator('.course-item').count()) === 1, `distance ${cdist} km`);

  // ---- compare
  await page.goto(BASE + '#/compare');
  await page.waitForSelector('.run-table');
  const boxes = page.locator('.run-table input[type=checkbox]');
  await boxes.nth(0).check(); await boxes.nth(1).check();
  await page.waitForSelector('.diff-grid');
  ok('compare: diff of two runs', true);
  await page.screenshot({ path: `${SHOTS}/16-compare.png`, fullPage: true });

  // ---- home with runs, English
  await page.goto(BASE + '#/');
  await page.click('.lang-toggle button[data-lang=en]');
  await page.waitForSelector('.entry');
  ok('app switches to English', (await page.locator('.tabs a').first().textContent()).includes('Home'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/17-home-en.png`, fullPage: true });

  // ---- desktop layout
  const desk = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1, locale: 'ja-JP' });
  await setup(desk);
  const dp = await desk.newPage();
  watchErrors(dp, errors);
  await dp.goto(BASE);
  await dp.waitForSelector('.hero');
  await dp.click('text=サンプルのランを見てみる');
  await dp.waitForSelector('.photo-card');
  await dp.waitForTimeout(800);
  await dp.screenshot({ path: `${SHOTS}/18-desktop-run.png` });

  // ---- offline: the installed app opens without network
  await phone.setOffline(true);
  const off = await phone.newPage();
  await off.goto(BASE + '#/');
  await off.waitForSelector('.entry', { timeout: 10000 }).catch(() => {});
  ok('app opens offline (service worker)', (await off.locator('.entry').count()) > 0);
  await phone.setOffline(false);

  // ---- video export (real time; ~30 s for a short route)
  if (mode === 'all') {
    const vp = await desk.newPage();
    await vp.goto(BASE + 'share.html?preview=none');
    const vid = await vp.evaluate(async () => {
      const { exportVideo } = await import('./js/replay/exporter.js');
      const route = []; for (let i = 0; i < 60; i++) route.push([35.68 + i * 0.0002, 139.76, i * 22, i * 8, 0]);
      const share = { v: 1, title: 'Video test', date: '2026-12-17', stats: { distance: 1300, time: 480, pace: 369 }, tiles: 'gsi-pale', route, photos: [] };
      const text = { brand: 'Run With Shintaro', elapsed: 'Elapsed', distance: 'Distance', time: 'Time', pace: 'Pace', photos: 'Photos', photo: 'Photo', thanks: 'Thanks', untitled: '-', formatDate: (s) => s };
      const t0 = performance.now();
      const r = await exportVideo(share, new Map(), text, { preset: 'portrait', fps: 24 });
      return { size: r.blob.size, mime: r.mime, secs: Math.round((performance.now() - t0) / 1000) };
    });
    ok('video export produces a file', vid.size > 50000, JSON.stringify(vid));
  }

  ok('no page errors', errors.length === 0, errors.slice(0, 5).join(' || '));
  await browser.close();
  const failed = results.filter((r) => r[0] === 'FAIL');
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
