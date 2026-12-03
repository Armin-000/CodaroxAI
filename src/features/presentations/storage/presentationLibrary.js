/**
 * Presentation outlines are private to this browser profile. Raw uploaded
 * documents and provider responses are never persisted in the library.
 */
const DATABASE = "codarox-presentations";
const STORE = "outlines";
const VERSION = 1;
let dbPromise;

function database() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("Presentation history requires browser storage."));
        return;
      }
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error("Could not open presentation history."));
      request.onblocked = () => reject(new Error("Presentation history is blocked by another open tab."));
    }).catch((error) => {
      dbPromise = undefined;
      throw error;
    });
  }
  return dbPromise;
}

async function transaction(mode, callback) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error("Presentation storage failed."));
    tx.onabort = () => reject(tx.error || new Error("Presentation storage was cancelled."));
    try {
      const request = callback(store);
      if (request) request.onsuccess = () => { result = request.result; };
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

// Serialize writes, including deletions, so a delayed autosave cannot restore
// a just-deleted presentation.
let writeQueue = Promise.resolve();
function serializeWrite(callback) {
  const job = writeQueue.then(callback);
  writeQueue = job.catch(() => {});
  return job;
}

export async function listPresentations() {
  const decks = await transaction("readonly", (store) => store.getAll());
  return decks.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function storePresentation(record) {
  return serializeWrite(() => transaction("readwrite", (store) => store.put(record)));
}

export function removePresentation(id) {
  return serializeWrite(() => transaction("readwrite", (store) => store.delete(id)));
}
