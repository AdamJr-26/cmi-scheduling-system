/**
 * The offline database: every collection lives in memory and is saved to
 * this browser's IndexedDB after each change. Like an Excel file, it can be
 * saved to / opened from a backup file (see src/pages/data.js).
 */

export const COLLECTIONS = ['teachers', 'subjects', 'rooms', 'courses', 'schedules', 'settings'];
export const FORMAT = 'cmi-scheduler-backup';
export const FORMAT_VERSION = 1;

const DB_NAME = 'cmi-scheduler';
const STORE = 'data';
const KEY = 'db';

const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []]));

const state = {
  data: empty(),
  meta: { initialized: false, updatedAt: null, lastBackupAt: null, changesSinceBackup: 0 },
};
const listeners = new Set();
let ready = null;
let saveTimer = null;

const hasIDB = () => typeof indexedDB !== 'undefined';

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, fn) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(req?.result);
    };
    tx.onerror = () => reject(tx.error);
  });
}

/** Load the saved database once (no-op on the server). */
export function whenReady() {
  if (!ready) {
    ready = (async () => {
      if (!hasIDB()) return;
      try {
        const saved = await idb('readonly', (s) => s.get(KEY));
        if (saved?.data) {
          state.data = { ...empty(), ...saved.data };
          state.meta = { ...state.meta, ...saved.meta };
        }
      } catch (error) {
        console.error('[offline] could not read saved data', error);
      }
    })();
  }
  return ready;
}

function persistSoon() {
  if (!hasIDB()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 150);
}

export async function persistNow() {
  if (!hasIDB()) return;
  clearTimeout(saveTimer);
  try {
    await idb('readwrite', (s) => s.put({ data: state.data, meta: state.meta }, KEY));
  } catch (error) {
    console.error('[offline] could not save', error);
  }
}

const notify = () => listeners.forEach((fn) => fn(getMeta()));

/** The live array of a collection (the mongoose shim edits it in place). */
export function collection(name) {
  if (!state.data[name]) state.data[name] = [];
  return state.data[name];
}

/** Call after any write. */
export function markChanged() {
  state.meta.initialized = true;
  state.meta.updatedAt = new Date().toISOString();
  state.meta.changesSinceBackup += 1;
  persistSoon();
  notify();
}

export function getMeta() {
  return {
    ...state.meta,
    counts: Object.fromEntries(COLLECTIONS.map((c) => [c, state.data[c]?.length || 0])),
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Everything, as a backup file's contents. */
export function exportBackup() {
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    app: 'Class Scheduler',
    savedAt: new Date().toISOString(),
    data: state.data,
  };
}

export function markBackedUp() {
  state.meta.lastBackupAt = new Date().toISOString();
  state.meta.changesSinceBackup = 0;
  persistSoon();
  notify();
}

/** Replace everything with a backup file's contents. Throws if it isn't one. */
export async function importBackup(file, { isSample = false } = {}) {
  if (!file || file.format !== FORMAT || typeof file.data !== 'object') {
    throw new Error("This file isn't a Class Scheduler backup.");
  }
  if (file.version > FORMAT_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  state.data = { ...empty() };
  for (const c of COLLECTIONS) {
    state.data[c] = Array.isArray(file.data[c]) ? file.data[c] : [];
  }
  state.meta = { ...state.meta, initialized: true, updatedAt: new Date().toISOString(), changesSinceBackup: 0, lastBackupAt: isSample ? null : file.savedAt || null };
  await persistNow();
  notify();
}

/** Erase everything (start a new, empty file). */
export async function resetAll({ initialized = true } = {}) {
  state.data = empty();
  state.meta = { initialized, updatedAt: new Date().toISOString(), lastBackupAt: null, changesSinceBackup: 0 };
  await persistNow();
  notify();
}

/** Ask the browser not to clear this site's storage on its own. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) {
      return (await navigator.storage.persisted()) || (await navigator.storage.persist());
    }
  } catch {
    /* not supported */
  }
  return false;
}
