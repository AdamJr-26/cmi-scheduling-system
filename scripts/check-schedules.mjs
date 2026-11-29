/**
 * Checks every saved schedule for conflicts:
 *   - a teacher, room or section in two classes at the same time
 *   - a part-time teacher scheduled outside their preferred days/times
 * and lists classes that break the School rules (days, hours, breaks,
 * daily and hours-in-a-row limits, longest class).
 *
 *   npm run check:schedules
 *
 * Uses MONGODB_URI from .env.local (falls back to the local MongoDB server).
 * Read-only: it never changes the database.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { hoursForDay, loadRules, toMinutes as hhmmToMin } from '../src/lib/school-rules.mjs';

function readEnvLocal() {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
  );
}
const MONGODB_URI =
  process.env.MONGODB_URI ||
  readEnvLocal().MONGODB_URI ||
  'mongodb://127.0.0.1:27017/cmi_scheduler_system';

const toMin = (label) => {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(String(label).trim());
  if (!m) return NaN;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};
const hhmm = (v) => {
  const [h, m] = String(v).split(':').map(Number);
  return h * 60 + (m || 0);
};
const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

await mongoose.connect(MONGODB_URI);
const db = mongoose.connection.db;
const [schedules, teachers, subjects, courses, rooms] = await Promise.all(
  ['schedules', 'teachers', 'subjects', 'courses', 'rooms'].map((c) => db.collection(c).find().toArray())
);
const rules = await loadRules(db);
await mongoose.disconnect();

const name = new Map([
  ...teachers.map((t) => [String(t._id), `${t.firstName} ${t.lastName}`]),
  ...subjects.map((s) => [String(s._id), s.code.toUpperCase()]),
  ...courses.map((c) => [String(c._id), c.code.toUpperCase()]),
  ...rooms.map((r) => [String(r._id), r.code.toUpperCase()]),
]);
const teacherById = new Map(teachers.map((t) => [String(t._id), t]));

// every class meeting, flattened
const meetings = [];
for (const doc of schedules) {
  for (const d of doc.schedules || []) {
    for (const t of d.times || []) {
      const sections = t.courses?.length
        ? t.courses.map((c) => `${name.get(String(c._id)) || c.code}${c.year}${c.section}`)
        : [`${name.get(String(doc.course))}${doc.yearSec?.year}${doc.yearSec?.section}`];
      meetings.push({
        semester: doc.semester,
        day: d.day,
        start: toMin(t.start),
        end: toMin(t.end),
        label: `${name.get(String(doc.subject))} ${DAY[d.day]} ${t.start}-${t.end}`,
        teacher: String(doc.teacher),
        room: d.room?._id ? String(d.room._id) : null,
        sections,
        docId: String(doc._id),
      });
    }
  }
}

const problems = [];
const overlaps = (a, b) => a.semester === b.semester && a.day === b.day && a.start < b.end && b.start < a.end;
for (let i = 0; i < meetings.length; i++) {
  for (let j = i + 1; j < meetings.length; j++) {
    const a = meetings[i];
    const b = meetings[j];
    if (!overlaps(a, b) || a.docId === b.docId) continue;
    if (a.teacher === b.teacher) problems.push(`Teacher ${name.get(a.teacher)}: ${a.label} overlaps ${b.label}`);
    if (a.room && a.room === b.room) problems.push(`Room ${name.get(a.room)}: ${a.label} overlaps ${b.label}`);
    for (const s of a.sections) {
      if (b.sections.includes(s)) problems.push(`Section ${s}: ${a.label} overlaps ${b.label}`);
    }
  }
}
for (const m of meetings) {
  if (!(m.end > m.start)) problems.push(`Invalid time: ${m.label}`);
  const t = teacherById.get(m.teacher);
  if (t?.type === 'part-time' && t.preferredDayTimes?.length) {
    const ok = t.preferredDayTimes.some((p) => p.day === m.day && m.start >= hhmm(p.start) && m.end <= hhmm(p.end));
    if (!ok) problems.push(`Part-time ${name.get(m.teacher)} outside available hours: ${m.label}`);
  }
}

// ---- School rules
const ruleIssues = [];
const perDay = new Map(); // 'teacher|sem|day' or 'section|sem|day' -> [[start,end]]
const addDay = (key, m) => perDay.set(key, [...(perDay.get(key) || []), [m.start, m.end]]);
for (const m of meetings) {
  if (!rules.days.includes(m.day)) ruleIssues.push(`Not a school day: ${m.label} (${m.sections.join(', ')})`);
  const { open, close } = hoursForDay(rules, m.day);
  if (m.start < open || m.end > close) ruleIssues.push(`Outside school hours: ${m.label} (${m.sections.join(', ')})`);
  for (const b of rules.breaks) {
    if (b.days.includes(m.day) && m.start < hhmmToMin(b.end) && hhmmToMin(b.start) < m.end) {
      ruleIssues.push(`During ${b.name}: ${m.label} (${m.sections.join(', ')})`);
    }
  }
  if (m.end - m.start > rules.maxClassHours * 60) {
    ruleIssues.push(`Longer than ${rules.maxClassHours}h: ${m.label} (${m.sections.join(', ')})`);
  }
  addDay(`Teacher ${name.get(m.teacher)}|${m.semester}|${m.day}`, m);
  for (const sec of m.sections) addDay(`Section ${sec}|${m.semester}|${m.day}`, m);
}
for (const [key, list] of perDay) {
  const [who, sem, day] = key.split('|');
  const total = list.reduce((n, [a, b]) => n + (b - a), 0);
  const limit = (who.startsWith('Teacher') ? rules.teacherMaxHoursPerDay : rules.sectionMaxHoursPerDay) * 60;
  if (total > limit) ruleIssues.push(`${who} has ${total / 60}h on ${DAY[day]} (sem ${sem}), over the ${limit / 60}h daily limit`);
  if (who.startsWith('Teacher')) {
    const sorted = [...list].sort((a, b) => a[0] - b[0]);
    let [runStart, runEnd] = sorted[0];
    let longest = 0;
    for (const [a, b] of sorted.slice(1)) {
      if (a <= runEnd) runEnd = Math.max(runEnd, b);
      else {
        longest = Math.max(longest, runEnd - runStart);
        [runStart, runEnd] = [a, b];
      }
    }
    longest = Math.max(longest, runEnd - runStart);
    if (longest > rules.teacherMaxConsecutiveHours * 60) {
      ruleIssues.push(`${who} teaches ${longest / 60}h in a row on ${DAY[day]} (sem ${sem}), over the ${rules.teacherMaxConsecutiveHours}h limit`);
    }
  }
}

const bySemester = schedules.reduce((acc, s) => ({ ...acc, [s.semester]: (acc[s.semester] || 0) + 1 }), {});
console.log(`Checked ${meetings.length} class meetings in ${schedules.length} schedules (${Object.entries(bySemester).map(([k, v]) => `sem ${k}: ${v}`).join(', ')}).`);
if (!problems.length) {
  console.log('No conflicts found.');
} else {
  console.log(`${problems.length} problem(s):`);
  for (const p of problems.slice(0, 50)) console.log('  - ' + p);
  if (problems.length > 50) console.log(`  ...and ${problems.length - 50} more`);
  process.exitCode = 1;
}
if (!ruleIssues.length) {
  console.log('Every class follows the School rules.');
} else {
  console.log(`${ruleIssues.length} class(es) don't follow the School rules (change them in the scheduler, or adjust the rules):`);
  const kinds = new Map();
  for (const p of ruleIssues) {
    const kind = p.startsWith('During ')
      ? p.slice(0, p.indexOf(':'))
      : p.includes('daily limit')
      ? 'Over a daily limit'
      : p.includes('in a row')
      ? 'Too many hours in a row'
      : p.slice(0, p.indexOf(':'));
    kinds.set(kind, (kinds.get(kind) || 0) + 1);
  }
  for (const [kind, n] of kinds) console.log(`    ${n} × ${kind}`);
  console.log('  First ones:');
  for (const p of ruleIssues.slice(0, 30)) console.log('  - ' + p);
  if (ruleIssues.length > 30) console.log(`  ...and ${ruleIssues.length - 30} more`);
  process.exitCode = 1;
}
