/** Browser-private drafts. Submissions are not collected by this module. */
const DATABASE = 'codarox-forms';
const STORE = 'drafts';
let dbPromise;
let writeQueue = Promise.resolve();
function database() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Local form history is unavailable.'));
    const req = indexedDB.open(DATABASE, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error || new Error('Unable to open form library.'));
    req.onblocked = () => reject(new Error('Close other Codarox tabs and retry.'));
  }).catch((error) => { dbPromise = undefined; throw error; });
  return dbPromise;
}
async function transaction(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('Form storage failed.'));
    tx.onabort = () => reject(tx.error || new Error('Form storage aborted.'));
    try {
      const req = operation(tx.objectStore(STORE));
      if (req) req.onsuccess = () => { result = req.result; };
    } catch (error) { tx.abort(); reject(error); }
  });
}
const serialize = (action) => {
  const task = writeQueue.then(action);
  writeQueue = task.catch(() => {});
  return task;
};
export async function listForms() {
  const entries = await transaction('readonly', (store) => store.getAll());
  return entries.sort((a, b) => b.updatedAt - a.updatedAt);
}
export function storeForm(record) { return serialize(() => transaction('readwrite', (store) => store.put(record))); }
export function removeForm(id) { return serialize(() => transaction('readwrite', (store) => store.delete(id))); }
