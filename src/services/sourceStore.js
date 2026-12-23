/**
 * Lightweight IndexedDB store for full study-set source texts.
 *
 * Keeping large source texts in IndexedDB frees localStorage (~5 MB limit) for
 * compact metadata, decks, and progress. Every operation fails safely and
 * returns a fallback value when IndexedDB is unavailable (e.g. private mode or
 * non-browser environments).
 */

const DB_NAME = 'ai-reviewer-sources';
const DB_VERSION = 1;
const STORE_NAME = 'sources';

let dbPromise = null;
const confirmedIds = new Set();

export function isIndexedDbAvailable() {
  return typeof indexedDB !== 'undefined';
}

export function isSourcePersistedInIdb(id) {
  return confirmedIds.has(id);
}

function openDb() {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          resolve(null);
        };
      } catch {
        dbPromise = null;
        resolve(null);
      }
    });
  }
  return dbPromise;
}

/** Save a set's full source text to IndexedDB. Returns true on success. */
export async function saveSourceText(id, text) {
  if (!id || typeof text !== 'string' || !text) return false;
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(text, id);
      tx.oncomplete = () => {
        confirmedIds.add(id);
        resolve(true);
      };
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** Load a set's full source text from IndexedDB (null if missing/unavailable). */
export async function loadSourceText(id) {
  if (!id) return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : null;
        if (val !== null) confirmedIds.add(id);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Remove one set's source text from IndexedDB. */
export async function deleteSourceText(id) {
  confirmedIds.delete(id);
  if (!id) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Clear all stored source texts from IndexedDB. */
export async function clearAllSourceTexts() {
  confirmedIds.clear();
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
