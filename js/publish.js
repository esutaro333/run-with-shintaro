// Publishing a share: (1) commit the files to a GitHub repository in one commit with the
// Git Data API (free; any static host that deploys from that repo then serves them), or
// (2) download a ZIP to upload anywhere.
import { makeZip } from './zip.js';

const API = 'https://api.github.com';

async function gh(path, token, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg += ' ' + (await res.json()).message; } catch { /* ignore */ }
    throw new Error(`GitHub: ${msg}`);
  }
  return res.status === 204 ? null : res.json();
}

function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

const enc = encodeURIComponent;

/** Applies tree changes [{path, blob} | {path, delete:true}] as one commit. */
async function commit(cfg, changes, message, onProgress = () => {}) {
  const { owner, repo, branch, token } = cfg;
  const base = `/repos/${enc(owner)}/${enc(repo)}`;
  const ref = await gh(`${base}/git/ref/heads/${enc(branch)}`, token);
  const parent = await gh(`${base}/git/commits/${ref.object.sha}`, token);
  const tree = [];
  let i = 0;
  for (const c of changes) {
    onProgress(++i, changes.length);
    if (c.delete) { tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null }); continue; }
    const b = await gh(`${base}/git/blobs`, token, { method: 'POST', body: JSON.stringify({ content: await blobToBase64(c.blob), encoding: 'base64' }) });
    tree.push({ path: c.path, mode: '100644', type: 'blob', sha: b.sha });
  }
  const newTree = await gh(`${base}/git/trees`, token, { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
  const newCommit = await gh(`${base}/git/commits`, token, { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [ref.object.sha] }) });
  await gh(`${base}/git/refs/heads/${enc(branch)}`, token, { method: 'PATCH', body: JSON.stringify({ sha: newCommit.sha }) });
  return newCommit.sha;
}

const dirOf = (cfg) => (cfg.dir || 'shares').replace(/^\/+|\/+$/g, '');

/** Publishes (or republishes) a share. `stale` lists file names of an earlier version to remove. */
export async function publishToGitHub(cfg, shareId, files, onProgress, stale = []) {
  if (!cfg.owner || !cfg.repo || !cfg.token) throw new Error('GitHub settings are incomplete');
  const names = new Set(files.map((f) => f.name));
  const changes = files.map((f) => ({ path: `${dirOf(cfg)}/${shareId}/${f.name}`, blob: f.blob }))
    .concat(stale.filter((n) => !names.has(n)).map((n) => ({ path: `${dirOf(cfg)}/${shareId}/${n}`, delete: true })));
  return commit(cfg, changes, `Publish run share ${shareId}`, onProgress);
}

export async function unpublishFromGitHub(cfg, shareId, fileNames) {
  const changes = fileNames.map((n) => ({ path: `${dirOf(cfg)}/${shareId}/${n}`, delete: true }));
  return commit(cfg, changes, `Remove run share ${shareId}`);
}

export async function testGitHub(cfg) {
  const r = await gh(`/repos/${enc(cfg.owner)}/${enc(cfg.repo)}`, cfg.token);
  return { private: r.private, permissions: r.permissions };
}

export async function downloadZip(shareId, files) {
  const entries = [];
  for (const f of files) entries.push({ name: `${shareId}/${f.name}`, data: new Uint8Array(await f.blob.arrayBuffer()) });
  const zip = new Blob([makeZip(entries)], { type: 'application/zip' });
  downloadBlob(zip, `share-${shareId}.zip`);
}

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
