import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);

test('service worker precaches every app file, and only files that exist', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const shell = eval(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1]);
  for (const f of shell.filter((f) => f !== './')) assert.ok(fs.existsSync(path.join(root, f)), `missing ${f}`);
  const needed = [...walk('js'), ...walk('css')].map((f) => f.split(path.sep).join('/'));
  for (const f of needed) assert.ok(shell.includes(f), `not precached: ${f}`);
});

test('manifest is installable', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '192x192'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(root, i.src)), i.src);
});

test('every i18n key exists in both languages and every t() key used is defined', async () => {
  const src = fs.readFileSync(path.join(root, 'js/i18n.js'), 'utf8');
  const ja = src.slice(src.indexOf('ja: {'), src.indexOf('en: {'));
  const en = src.slice(src.indexOf('en: {'), src.indexOf('let lang'));
  const keys = (s) => new Set([...s.matchAll(/'([\w.]+)':|^\s+(\w+):/gm)].map((m) => m[1] || m[2]));
  const kj = keys(ja), ke = keys(en);
  for (const k of kj) assert.ok(ke.has(k), `en missing ${k}`);
  for (const k of ke) assert.ok(kj.has(k), `ja missing ${k}`);
  const used = new Set();
  for (const f of [...walk('js').filter((f) => !f.endsWith('i18n.js')), 'index.html', 'share.html']) {
    const code = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of code.matchAll(/\bt\('([\w.]+)'/g)) used.add(m[1]);
    for (const m of code.matchAll(/data-i18n(?:-ph|-title)?="([\w.]+)"/g)) used.add(m[1]);
    for (const m of code.matchAll(/'data-i18n(?:-ph|-title)?': '([\w.]+)'/g)) used.add(m[1]);
  }
  for (const k of used) assert.ok(kj.has(k), `undefined key ${k}`);
});
