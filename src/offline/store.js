/**
 * The offline database: every collection lives in memory and is saved to
 * this browser's IndexedDB after each change. Like an Excel file, it can be
 * saved to / opened from a backup file (see src/pages/data.js).
 *
 * Versioned (src/lib/data-format.mjs): saved data and backups record their
 * data format; older ones are upgraded step by step when opened (a safety
 * copy of the browser data is kept first), newer ones are refused with
 * "please update the app".
 */
import {
  APP_VERSION,
  BACKUP_KIND,
  COLLECTIONS,
  DATA_FORMAT,
  NewerFormatError,
  backupFormat,
  migrateData,
} from '@/lib/data-format.mjs';

export { COLLECTIONS };
export const FORMAT = BACKUP_KIND;

const DB_NAME = 'cmi-scheduler';
const STORE = 'data';
const KEY = 'db';

const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
const freshMeta = (patch = {}) => ({
  initialized: false,
  updatedAt: null,
  lastBackupAt: null,
  changesSinceBackup: 0,
  dataFormat: DATA_FORMAT,
  appVersion: APP_VERSION,
  ...patch,
});

const state = {
  data: empty(),
  meta: freshMeta(),
  // saved by a newer version of the app: explain it, never overwrite it
  blocked: null,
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

/** Load the saved database once (no-op on the server), upgrading it if needed. */
export function whenReady() {
  if (!ready) {
    ready = (async () => {
      if (!hasIDB()) return;
      try {
        const saved = await idb('readonly', (s) => s.get(KEY));
        if (!saved?.data) return;
        const format = Number(saved.meta?.dataFormat) || 1;
        if (format > DATA_FORMAT) {
          state.blocked = new NewerFormatError(format, saved.meta?.appVersion).message;
          return;
        }
        let data = saved.data;
        if (format < DATA_FORMAT) {
          // keep the data exactly as it was before upgrading it
          await idb('readwrite', (s) => s.put({ ...saved, keptAt: new Date().toISOString() }, `${KEY}-before-format-${DATA_FORMAT}`));
          data = migrateData(saved.data, format).data;
        }
        state.data = { ...empty(), ...data };
        state.meta = { ...freshMeta(), ...saved.meta, dataFormat: DATA_FORMAT, appVersion: APP_VERSION };
        if (format < DATA_FORMAT || saved.meta?.appVersion !== APP_VERSION) await persistNow();
      } catch (error) {
        console.error('[offline] could not read saved data', error);
      }
    })();
  }
  return ready;
}

function persistSoon() {
  if (!hasIDB() || state.blocked) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 150);
}

export async function persistNow() {
  if (!hasIDB() || state.blocked) return;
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
    blocked: state.blocked,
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
    // `version` is what backups made before versioning used for the format
    version: DATA_FORMAT,
    dataFormat: DATA_FORMAT,
    appVersion: APP_VERSION,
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

/**
 * Replace everything with a backup file's contents, upgrading older backups.
 * Throws if it isn't a backup, or was made by a newer version of the app.
 */
export async function importBackup(file, { isSample = false } = {}) {
  if (!file || file.format !== FORMAT || typeof file.data !== 'object' || file.data === null) {
    throw new Error("This file isn't a Class Scheduler backup.");
  }
  const { data } = migrateData(file.data, backupFormat(file), { appVersion: file.appVersion });
  state.data = { ...empty(), ...data };
  state.blocked = null;
  state.meta = freshMeta({
    ...state.meta,
    initialized: true,
    updatedAt: new Date().toISOString(),
    changesSinceBackup: 0,
    lastBackupAt: isSample ? null : file.savedAt || null,
    dataFormat: DATA_FORMAT,
    appVersion: APP_VERSION,
  });
  await persistNow();
  notify();
}

/** Erase everything (start a new, empty file). */
export async function resetAll({ initialized = true } = {}) {
  state.data = empty();
  state.blocked = null;
  state.meta = freshMeta({ initialized, updatedAt: new Date().toISOString() });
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
