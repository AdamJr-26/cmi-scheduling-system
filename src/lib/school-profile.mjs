/**
 * The school using the app: its name, short name, logo and the levels it
 * offers. Stored as one document in the `settings` collection
 * (_id: 'school-profile'), so it is part of every backup file.
 */
export const PROFILE_ID = 'school-profile';
export const APP_NAME = 'Class Scheduler';

export const LEVELS = [
  { value: 'college', label: 'College' },
  { value: 'shs', label: 'Senior High' },
];

export const DEFAULT_PROFILE = {
  name: '',
  shortName: '',
  logo: '', // data: URL, or '' for the default icon
  levels: ['college', 'shs'],
};

/** Clean up and check a profile. Returns { profile, errors }. */
export function validateProfile(input = {}) {
  const errors = [];
  const src = { ...DEFAULT_PROFILE, ...(input || {}) };
  const name = String(src.name || '').trim().slice(0, 120);
  const shortName = String(src.shortName || '').trim().slice(0, 20);
  const logo = typeof src.logo === 'string' && (src.logo === '' || src.logo.startsWith('data:image/')) ? src.logo : '';
  const levels = LEVELS.map((l) => l.value).filter((v) => (Array.isArray(src.levels) ? src.levels : []).includes(v));
  if (!name) errors.push("Enter your school's name.");
  if (!levels.length) errors.push('Choose at least one level your school offers.');
  return { profile: { name, shortName, logo, levels }, errors };
}

/** The saved profile (or the defaults, with no name yet). */
export async function loadProfile(db) {
  const saved = await db.collection('settings').findOne({ _id: PROFILE_ID });
  if (!saved) return { ...DEFAULT_PROFILE };
  const { _id, updatedAt, ...stored } = saved;
  return { ...DEFAULT_PROFILE, ...validateProfile(stored).profile, name: String(stored.name || '').trim() };
}
