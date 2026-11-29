/**
 * School rules ("patakaran") that the auto-scheduler must follow.
 * Stored as one document in the `settings` collection (_id: 'school-rules').
 * Pure module: used by the API, the settings page and scripts.
 */

export const RULES_ID = 'school-rules';

// the timetables show 6:00 AM - 6:00 PM in 30-minute rows
export const EARLIEST = '06:00';
export const LATEST = '18:00';

export const DEFAULT_RULES = {
  days: [1, 2, 3, 4, 5, 6], // 1 = Monday ... 7 = Sunday
  open: '07:00',
  close: '18:00',
  // days with their own hours, e.g. [{ day: 3, open: '08:00', close: '12:00' }]
  dayHours: [],
  breaks: [{ name: 'Lunch break', start: '12:00', end: '13:00', days: [1, 2, 3, 4, 5, 6] }],
  teacherMaxHoursPerDay: 6,
  teacherMaxConsecutiveHours: 4,
  sectionMaxHoursPerDay: 8,
  maxClassHours: 3,
};

export const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const cleanDays = (days) =>
  [...new Set((Array.isArray(days) ? days : []).map(Number))]
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    .sort((a, b) => a - b);

const hoursValue = (value, fallback, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return { value: fallback, ok: false };
  return { value: Math.round(n * 2) / 2, ok: n >= min && n <= max };
};

/** Fill in defaults and check every rule. Returns { rules, errors }. */
export function validateRules(input = {}) {
  const errors = [];
  const src = { ...DEFAULT_RULES, ...(input || {}) };
  const onGrid = (t) => toMinutes(t) !== null && toMinutes(t) % 30 === 0;
  const inRange = (t) => toMinutes(t) >= toMinutes(EARLIEST) && toMinutes(t) <= toMinutes(LATEST);

  const days = cleanDays(src.days);
  if (!days.length) errors.push('Choose at least one school day.');

  const open = String(src.open);
  const close = String(src.close);
  if (!onGrid(open) || !onGrid(close)) errors.push('Opening and closing times must be on the half hour.');
  else if (!inRange(open) || !inRange(close)) errors.push('School hours must be between 6:00 AM and 6:00 PM.');
  else if (toMinutes(close) - toMinutes(open) < 60) errors.push('School must be open at least one hour.');

  const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const seenDays = new Set();
  const dayHours = (Array.isArray(src.dayHours) ? src.dayHours : [])
    .map((h) => ({ day: Number(h?.day), open: String(h?.open || ''), close: String(h?.close || '') }))
    .filter((h) => days.includes(h.day) && !seenDays.has(h.day) && seenDays.add(h.day))
    .sort((a, b) => a.day - b.day);
  for (const h of dayHours) {
    if (!onGrid(h.open) || !onGrid(h.close)) errors.push(`${DAY[h.day]} hours: times must be on the half hour.`);
    else if (!inRange(h.open) || !inRange(h.close)) errors.push(`${DAY[h.day]} hours: must be between 6:00 AM and 6:00 PM.`);
    else if (toMinutes(h.close) - toMinutes(h.open) < 60) errors.push(`${DAY[h.day]} hours: school must be open at least one hour.`);
  }
  const hoursOf = (day) => dayHours.find((h) => h.day === day) || { open, close };

  const breaks = (Array.isArray(src.breaks) ? src.breaks : []).map((b, i) => {
    const item = {
      name: String(b?.name || `Break ${i + 1}`).trim().slice(0, 40) || `Break ${i + 1}`,
      start: String(b?.start || ''),
      end: String(b?.end || ''),
      days: cleanDays(b?.days?.length ? b.days : days),
    };
    if (!onGrid(item.start) || !onGrid(item.end)) {
      errors.push(`${item.name}: times must be on the half hour.`);
    } else if (toMinutes(item.end) <= toMinutes(item.start)) {
      errors.push(`${item.name}: must end after it starts.`);
    } else if (
      item.days.length &&
      item.days.every((d) => toMinutes(item.end) <= toMinutes(hoursOf(d).open) || toMinutes(item.start) >= toMinutes(hoursOf(d).close))
    ) {
      errors.push(`${item.name}: must be inside school hours.`);
    }
    if (!item.days.length) errors.push(`${item.name}: choose at least one day.`);
    return item;
  });

  const limits = {
    teacherMaxHoursPerDay: hoursValue(src.teacherMaxHoursPerDay, DEFAULT_RULES.teacherMaxHoursPerDay, 1, 12),
    teacherMaxConsecutiveHours: hoursValue(src.teacherMaxConsecutiveHours, DEFAULT_RULES.teacherMaxConsecutiveHours, 1, 12),
    sectionMaxHoursPerDay: hoursValue(src.sectionMaxHoursPerDay, DEFAULT_RULES.sectionMaxHoursPerDay, 1, 12),
    maxClassHours: hoursValue(src.maxClassHours, DEFAULT_RULES.maxClassHours, 1, 5),
  };
  if (!limits.teacherMaxHoursPerDay.ok) errors.push('Teacher hours per day must be 1 to 12.');
  if (!limits.teacherMaxConsecutiveHours.ok) errors.push('Teacher hours in a row must be 1 to 12.');
  if (!limits.sectionMaxHoursPerDay.ok) errors.push('Section hours per day must be 1 to 12.');
  if (!limits.maxClassHours.ok) errors.push('Longest class must be 1 to 5 hours.');

  return {
    rules: {
      days,
      open,
      close,
      dayHours,
      breaks,
      teacherMaxHoursPerDay: limits.teacherMaxHoursPerDay.value,
      teacherMaxConsecutiveHours: limits.teacherMaxConsecutiveHours.value,
      sectionMaxHoursPerDay: limits.sectionMaxHoursPerDay.value,
      maxClassHours: limits.maxClassHours.value,
    },
    errors,
  };
}

/** Read the saved rules (or the defaults) from a MongoDB database handle. */
export async function loadRules(db) {
  const saved = await db.collection('settings').findOne({ _id: RULES_ID });
  if (!saved) return DEFAULT_RULES;
  const { _id, updatedAt, ...stored } = saved;
  return validateRules(stored).rules;
}

/** Opening and closing time (minutes) for one day, with its own hours if set. */
export function hoursForDay(rules, day) {
  const own = (rules.dayHours || []).find((h) => h.day === day);
  return { open: toMinutes(own?.open || rules.open), close: toMinutes(own?.close || rules.close) };
}

/** The rules in the shape the solver takes (minutes). */
export function rulesToSolverOptions(rules) {
  // the solver gets the widest hours; a day with shorter hours is closed
  // (like a break) outside them
  const hours = rules.days.map((d) => ({ day: d, ...hoursForDay(rules, d) }));
  const dayStart = Math.min(...hours.map((h) => h.open));
  const dayEnd = Math.max(...hours.map((h) => h.close));
  const closed = hours.flatMap((h) => [
    ...(h.open > dayStart ? [{ name: 'School closed', days: [h.day], start: dayStart, end: h.open }] : []),
    ...(h.close < dayEnd ? [{ name: 'School closed', days: [h.day], start: h.close, end: dayEnd }] : []),
  ]);
  return {
    days: rules.days,
    dayStart,
    dayEnd,
    breaks: [
      ...rules.breaks.map((b) => ({ name: b.name, days: b.days, start: toMinutes(b.start), end: toMinutes(b.end) })),
      ...closed,
    ],
    teacherMaxPerDay: rules.teacherMaxHoursPerDay * 60,
    teacherMaxConsecutive: rules.teacherMaxConsecutiveHours * 60,
    sectionMaxPerDay: rules.sectionMaxHoursPerDay * 60,
    maxClassMinutes: rules.maxClassHours * 60,
  };
}
