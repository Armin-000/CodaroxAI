import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listPresentations, removePresentation, storePresentation } from '../src/features/presentations/storage/presentationLibrary.js';

// In-memory IndexedDB contract for storage logic; runs without browser or npm.
const records = new Map();
const db = {
  objectStoreNames: { contains: () => true },
  close() {},
  transaction() {
    const tx = { oncomplete: null, onerror: null, onabort: null };
    const request = (action) => {
      const req = { result: undefined, onsuccess: null };
      queueMicrotask(() => {
        req.result = action();
        req.onsuccess?.();
        queueMicrotask(() => tx.oncomplete?.());
      });
      return req;
    };
    tx.objectStore = () => ({
      getAll: () => request(() => [...records.values()]),
      put: (record) => request(() => { records.set(record.id, record); return record.id; }),
      delete: (id) => request(() => { records.delete(id); }),
    });
    return tx;
  },
};
globalThis.indexedDB = {
  open() {
    const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  },
};

const deck = (id, timestamp, title) => ({
  id, createdAt: timestamp - 1, updatedAt: timestamp,
  outline: { title, style: 'minimal', slides: [{ title: 'Cover' }, { title: 'Conclusion' }] },
});

test('history loads sorted, saves edits and deletes only requested presentation', async () => {
  assert.deepEqual(await listPresentations(), []);
  await storePresentation(deck('a', 10, 'First'));
  await storePresentation(deck('b', 20, 'Second'));
  assert.deepEqual((await listPresentations()).map((d) => d.id), ['b', 'a']);
  await storePresentation(deck('a', 30, 'Updated'));
  assert.deepEqual((await listPresentations()).map((d) => d.outline.title), ['Updated', 'Second']);
  await removePresentation('b');
  assert.deepEqual((await listPresentations()).map((d) => d.id), ['a']);
});

test('queued writes keep the last update and do not resurrect a deleted presentation', async () => {
  const pending = [
    storePresentation(deck('rapid', 50, 'Original')),
    storePresentation(deck('rapid', 60, 'Edited')),
    removePresentation('rapid'),
  ];
  await Promise.all(pending);
  assert.equal((await listPresentations()).some((entry) => entry.id === 'rapid'), false);
});
