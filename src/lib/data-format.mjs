/**
 * Versioning of the saved data (in the browser and in backup files).
 *
 * APP_VERSION is the app's release number (package.json "version").
 * DATA_FORMAT is the shape of the saved data. It only goes up when an update
 * changes how data is stored; then add an upgrade step to MIGRATIONS so
 * every older backup and every school's saved data still opens:
 *
 *   MIGRATIONS[1] = (data) => { ...change format 1 data into format 2... ; return data; }
 *
 * and set DATA_FORMAT = 2. Steps run in order (1 -> 2 -> 3 ...). Never edit
 * a released step; add a new one. Then save a backup from the new version
 * into test/backups/ and run `npm run test:backups` (see README, Releasing).
 *
 * Pure module: used by the app and by scripts/test-backups.mjs.
 */

export const APP_VERSION = process.env.APP_VERSION || '0.0.0';
export const DATA_FORMAT = 1;
export const BACKUP_KIND = 'cmi-scheduler-backup'; // kept for older backup files
export const COLLECTIONS = ['teachers', 'subjects', 'rooms', 'courses', 'schedules', 'settings'];

/**
 * Format history
 *   1  (app 1.0.0): teachers, subjects, rooms, courses, schedules, settings
 *      (school rules + school profile). Backups made before versioning
 *      ({ format: 'cmi-scheduler-backup', version: 1 }) are format 1 too.
 */
export const MIGRATIONS = {
  // 1: (data) => data,   // format 1 -> 2, added when format 2 exists
};

export class NewerFormatError extends Error {
  constructor(format, appVersion) {
    super(
      `This data was saved by a newer version of Class Scheduler${appVersion ? ` (${appVersion})` : ''}. ` +
        `Please update the app first (this is version ${APP_VERSION}).`
    );
    this.name = 'NewerFormatError';
    this.format = format;
  }
}

/** The data format of a backup file (older files only have `version`). */
export function backupFormat(file) {
  const n = Number(file?.dataFormat ?? file?.version ?? 1);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** Every collection present and an array. */
export function normalizeCollections(data) {
  const out = {};
  for (const c of COLLECTIONS) out[c] = Array.isArray(data?.[c]) ? data[c] : [];
  return out;
}

/**
 * Upgrade data from `from` to the current format. Returns
 * { data, from, to, steps } and never changes the input.
 * Throws NewerFormatError when the data is newer than this app.
 */
export function migrateData(data, from, { migrations = MIGRATIONS, target = DATA_FORMAT, appVersion } = {}) {
  if (from > target) throw new NewerFormatError(from, appVersion);
  let current = normalizeCollections(JSON.parse(JSON.stringify(data || {})));
  const steps = [];
  for (let n = from; n < target; n++) {
    const step = migrations[n];
    if (typeof step !== 'function') throw new Error(`Missing upgrade step from data format ${n} to ${n + 1}.`);
    current = normalizeCollections(step(current) ?? current);
    steps.push(`${n}->${n + 1}`);
  }
  return { data: current, from, to: target, steps };
}

/** Basic checks that data has the shape the app expects (used by tests). */
export function checkData(data) {
  const problems = [];
  for (const c of COLLECTIONS) if (!Array.isArray(data[c])) problems.push(`${c} is not a list`);
  const needs = { teachers: ['_id', 'firstName'], subjects: ['_id', 'code', 'units'], rooms: ['_id', 'code'], courses: ['_id', 'code', 'yearSections'], schedules: ['_id', 'teacher', 'subject', 'course', 'semester'] };
  for (const [c, fields] of Object.entries(needs)) {
    (data[c] || []).forEach((doc, i) => {
      for (const f of fields) if (doc?.[f] === undefined) problems.push(`${c}[${i}] has no ${f}`);
    });
  }
  return problems;
}
