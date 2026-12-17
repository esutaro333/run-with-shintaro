// IndexedDB: everything stays on this device until you publish.
// Stores: runs, photos (blobs, index runId), courses, shares, drafts (the run being recorded).
const DB_NAME = 'run-with-shintaro';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('runs')) db.createObjectStore('runs', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' }).createIndex('runId', 'runId');
      if (!db.objectStoreNames.contains('courses')) db.createObjectStore('courses', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('shares')) db.createObjectStore('shares', { keyPath: 'id' }).createIndex('runId', 'runId');
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function store(name, mode = 'readonly') {
  return (await open()).transaction(name, mode).objectStore(name);
}

export const db = {
  get: async (s, id) => wrap((await store(s)).get(id)),
  all: async (s) => wrap((await store(s)).getAll()),
  put: async (s, v) => wrap((await store(s, 'readwrite')).put(v)),
  del: async (s, id) => wrap((await store(s, 'readwrite')).delete(id)),
  byIndex: async (s, index, key) => wrap((await store(s)).index(index).getAll(key)),
  clear: async (s) => wrap((await store(s, 'readwrite')).clear()),
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Deletes a run with its photos and share records. */
export async function deleteRun(id) {
  for (const p of await db.byIndex('photos', 'runId', id)) await db.del('photos', p.id);
  await db.del('runs', id);
}

/** Ask the browser not to evict our data under storage pressure. */
export async function persistStorage() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* ignore */ }
}
