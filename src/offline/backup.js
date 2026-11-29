// "File menu" actions: save / open a backup file, sample data, start over.
import { exportBackup, importBackup, markBackedUp, resetAll } from './store';

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

/** Download everything as a .json backup file. */
export function downloadBackup() {
  const blob = new Blob([JSON.stringify(exportBackup())], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Class-Scheduler-backup_${stamp()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  markBackedUp();
}

/** Replace everything with the contents of a backup file the user picked. */
export async function openBackupFile(file) {
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file isn't a Class Scheduler backup.");
  }
  await importBackup(parsed);
}

/** Replace everything with the sample school (teachers, subjects, rooms, courses). */
export async function loadSampleData() {
  const res = await window.fetch('/sample-data.json', { cache: 'no-store' }).catch(() => null);
  const file = res && res.ok ? await res.json() : null;
  if (!file) throw new Error('The sample data could not be loaded.');
  await importBackup(file, { isSample: true });
}

export async function startEmpty() {
  await resetAll({ initialized: true });
}
