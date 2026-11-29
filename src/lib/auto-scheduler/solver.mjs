/**
 * Automatic timetabling for one semester.
 *
 * Pure function: give it plain data (courses, subjects, teachers, rooms and the
 * semester's existing schedules) and it returns new schedules in the same
 * shape the app stores, plus a report of what could not be placed and why.
 *
 * Hard rules (never broken):
 *   - a teacher, a room and a section are never in two classes at once
 *     (existing schedules are kept and count as busy time)
 *   - part-time teachers only teach inside their preferred day/time windows
 *   - classes stay inside the chosen school days and hours
 *   - SHS sections use rooms for SHS/all levels, college sections college/all
 *   - one teacher per subject per section, at most one meeting per day
 * Soft preferences (scored): spread a section's and a teacher's load across
 * days, keep a section's day compact, start earlier, reuse the section's room,
 * share work between a subject's teachers.
 *
 * It is a greedy search with many randomised restarts (hardest subjects first)
 * and keeps the best result, so the same input always gives the same output.
 */

const SLOT = 30; // minutes
const SLOTS_PER_DAY = (24 * 60) / SLOT;
const DAYS = 7; // 1 = Monday ... 7 = Sunday

// ------------------------------------------------------------------ time utils
export function labelToMinutes(label) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP]M)\s*$/i.exec(String(label || ''));
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
}
export function minutesToLabel(minutes) {
  const h24 = Math.floor(minutes / 60);
  const mm = String(minutes % 60).padStart(2, '0');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${h24 >= 12 ? 'PM' : 'AM'}`;
}
export function hhmmToMinutes(value) {
  const [h, m] = String(value || '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
}
const id = (value) => String(value?._id ?? value);

// ------------------------------------------------------------------ occupancy
class Calendar {
  constructor() {
    this.busy = new Map(); // key -> Uint8Array(DAYS * SLOTS_PER_DAY)
  }
  grid(key) {
    let g = this.busy.get(key);
    if (!g) {
      g = new Uint8Array(DAYS * SLOTS_PER_DAY);
      this.busy.set(key, g);
    }
    return g;
  }
  static range(day, start, end) {
    const base = (day - 1) * SLOTS_PER_DAY;
    return [base + Math.floor(start / SLOT), base + Math.ceil(end / SLOT)];
  }
  isFree(key, day, start, end) {
    const g = this.busy.get(key);
    if (!g) return true;
    const [a, b] = Calendar.range(day, start, end);
    for (let i = a; i < b; i++) if (g[i]) return false;
    return true;
  }
  book(key, day, start, end) {
    const g = this.grid(key);
    const [a, b] = Calendar.range(day, start, end);
    for (let i = a; i < b; i++) g[i] = 1;
  }
  minutesOn(key, day) {
    const g = this.busy.get(key);
    if (!g) return 0;
    let n = 0;
    const base = (day - 1) * SLOTS_PER_DAY;
    for (let i = 0; i < SLOTS_PER_DAY; i++) n += g[base + i];
    return n * SLOT;
  }
  // distance in minutes from [start,end) to the nearest booked slot that day
  gapTo(key, day, start, end) {
    const g = this.busy.get(key);
    if (!g) return null;
    const base = (day - 1) * SLOTS_PER_DAY;
    let best = null;
    for (let i = 0; i < SLOTS_PER_DAY; i++) {
      if (!g[base + i]) continue;
      const s = i * SLOT;
      const d = s >= end ? s - end : s + SLOT <= start ? start - (s + SLOT) : 0;
      if (best === null || d < best) best = d;
    }
    return best;
  }
  // length in minutes of the unbroken block [start,end) would join that day
  runAround(key, day, start, end) {
    const g = this.busy.get(key);
    const base = (day - 1) * SLOTS_PER_DAY;
    const a = Math.floor(start / SLOT);
    const b = Math.ceil(end / SLOT);
    let before = 0;
    let after = 0;
    if (g) {
      for (let i = a - 1; i >= 0 && g[base + i]; i--) before++;
      for (let i = b; i < SLOTS_PER_DAY && g[base + i]; i++) after++;
    }
    return (before + (b - a) + after) * SLOT;
  }
  clone() {
    const c = new Calendar();
    for (const [k, g] of this.busy) c.busy.set(k, g.slice());
    return c;
  }
}

// ------------------------------------------------------------------ random
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ------------------------------------------------------------------ patterns
// Ways to split `minutes` of weekly class time into meetings on separate days.
function meetingPatterns(minutes, allowedDays) {
  const days = [...allowedDays].sort((a, b) => a - b);
  const patterns = [];
  const add = (dayList, each) => {
    if (dayList.every((d) => days.includes(d)) && each % SLOT === 0) {
      patterns.push({ days: dayList, minutes: each });
    }
  };
  if (minutes >= 120 && minutes % 2 === 0) {
    // twice a week, at least one day apart (MW, TTh, WF, MTh, TF, ...)
    for (const a of days) {
      for (const gap of [2, 3]) add([a, a + gap], minutes / 2);
    }
  }
  if (minutes <= 240) for (const d of days) add([d], minutes); // one long class
  if (minutes >= 180 && minutes % 3 === 0) {
    for (const a of days) add([a, a + 2, a + 4], minutes / 3); // MWF, TThS
  }
  return patterns;
}

// ------------------------------------------------------------------ main
/**
 * @param {object} input
 * @param {string} input.semester            '1' | '2' | 'summer' ...
 * @param {object[]} input.courses            course documents
 * @param {object[]} input.subjects           subject documents
 * @param {object[]} input.teachers           teacher documents
 * @param {object[]} input.rooms              room documents
 * @param {object[]} input.schedules          ALL schedule documents of the semester
 * @param {string[]} [input.courseIds]        limit to these courses (default all)
 * @param {number[]} [input.days]             school days, 1=Mon..7=Sun (default Mon-Sat)
 * @param {number} [input.dayStart]           minutes from midnight (default 7:00 AM)
 * @param {number} [input.dayEnd]             minutes from midnight (default 6:00 PM)
 * @param {boolean} [input.oneDay]           keep subjects set to "Auto" on one day a week
 *                                            (a subject's own meetingsPerWeek always wins)
 * @param {number} [input.timeBudgetMs]       search time (default 2500 ms)
 * @param {number} [input.seed]
 */
export function autoSchedule(input) {
  const {
    semester,
    courses,
    subjects,
    teachers,
    rooms,
    schedules,
    courseIds = null,
    oneDay = false,
    days = [1, 2, 3, 4, 5, 6],
    dayStart = 7 * 60,
    dayEnd = 18 * 60,
    timeBudgetMs = 2500,
    maxRestarts = 60,
    seed = 7,
    // school rules (see src/lib/school-rules.mjs), all in minutes
    breaks = [], // [{ name, days:[1..7], start, end }]
    teacherMaxPerDay = 6 * 60,
    teacherMaxConsecutive = 4 * 60,
    sectionMaxPerDay = 8 * 60,
    maxClassMinutes = 3 * 60,
  } = input;

  const subjectById = new Map(subjects.map((s) => [id(s), s]));
  const teacherById = new Map(teachers.map((t) => [id(t), t]));
  const allowedDays = new Set(days);
  const startedAt = Date.now();

  // ---- availability windows per teacher: day -> [[start, end], ...]
  const windowsOf = new Map();
  for (const t of teachers) {
    const w = new Map();
    if (t.type === 'part-time' && t.preferredDayTimes?.length) {
      for (const p of t.preferredDayTimes) {
        if (!allowedDays.has(p.day)) continue;
        const s = Math.max(hhmmToMinutes(p.start), dayStart);
        const e = Math.min(hhmmToMinutes(p.end), dayEnd);
        if (e > s) w.set(p.day, [...(w.get(p.day) || []), [s, e]]);
      }
    } else {
      for (const d of allowedDays) w.set(d, [[dayStart, dayEnd]]);
    }
    windowsOf.set(id(t), w);
  }
  const hitsBreak = (day, start, end) =>
    breaks.some((b) => b.days.includes(day) && start < b.end && b.start < end);
  const teacherAllows = (tid, day, start, end) =>
    (windowsOf.get(tid)?.get(day) || []).some(([s, e]) => start >= s && end <= e);

  // ---- base calendar from existing schedules + how much each task already has
  const base = new Calendar();
  const scheduledMinutes = new Map(); // taskKey -> minutes
  const existingDoc = new Map(); // taskKey -> { doc, days:Set }
  const sectionKey = (courseId, year, section) => `s:${courseId}:${year}:${section}`;
  const taskKey = (courseId, year, section, subjectId) =>
    `${courseId}:${year}:${section}:${subjectId}`;
  const sectionRoomUse = new Map(); // sectionKey -> Map(roomId -> minutes)

  for (const doc of schedules) {
    const docSection = sectionKey(id(doc.course), String(doc.yearSec?.year), doc.yearSec?.section);
    const key = taskKey(id(doc.course), String(doc.yearSec?.year), doc.yearSec?.section, id(doc.subject));
    const entry = existingDoc.get(key) || { doc, days: new Set() };
    for (const daySched of doc.schedules || []) {
      entry.days.add(daySched.day);
      for (const time of daySched.times || []) {
        const s = labelToMinutes(time.start);
        const e = labelToMinutes(time.end);
        if (s === null || e === null || e <= s) continue;
        base.book(`t:${id(doc.teacher)}`, daySched.day, s, e);
        if (daySched.room?._id) base.book(`r:${id(daySched.room._id)}`, daySched.day, s, e);
        const sections = time.courses?.length
          ? time.courses.map((c) => sectionKey(id(c._id), String(c.year), c.section))
          : [docSection];
        for (const sk of sections) {
          base.book(sk, daySched.day, s, e);
          if (daySched.room?._id) {
            const use = sectionRoomUse.get(sk) || new Map();
            use.set(id(daySched.room._id), (use.get(id(daySched.room._id)) || 0) + (e - s));
            sectionRoomUse.set(sk, use);
          }
        }
        scheduledMinutes.set(key, (scheduledMinutes.get(key) || 0) + (e - s));
      }
    }
    existingDoc.set(key, entry);
  }

  // ---- what needs scheduling
  const tasks = [];
  const report = { alreadyScheduled: 0, notInScope: 0 };
  const unplaced = [];
  for (const course of courses) {
    if (courseIds && !courseIds.includes(id(course))) continue;
    const level = course.type === 'shs' ? 'shs' : 'college';
    // regular rooms of this level first; shared "all" rooms (labs, AVR) last
    const roomsForLevel = rooms
      .filter((r) => !r.level || r.level === 'all' || r.level === level)
      .sort((a, b) => (a.level === level ? 0 : 1) - (b.level === level ? 0 : 1));
    for (const ys of course.yearSections || []) {
      const sem = (ys.semesterSubjects || []).find((s) => s.semester === semester);
      for (const ref of sem?.subjects || []) {
        const subject = subjectById.get(id(ref._id ?? ref));
        if (!subject) continue;
        const year = String(ys.year);
        const key = taskKey(id(course), year, ys.section, id(subject));
        const needed = subject.units * 60 - (scheduledMinutes.get(key) || 0);
        const label = {
          course: course.code,
          courseName: course.name,
          year: ys.year,
          section: ys.section,
          subject: subject.code,
          subjectName: subject.name,
        };
        if (needed <= 0) {
          report.alreadyScheduled++;
          continue;
        }
        const existing = existingDoc.get(key);
        let teacherIds = existing
          ? [id(existing.doc.teacher)] // keep the teacher already teaching it
          : (subject.assignedTeachers || []).map((a) => id(a.teacher)).filter((t) => teacherById.has(t));
        if (!teacherIds.length) {
          unplaced.push({ ...label, minutesMissing: needed, reason: 'No teacher is assigned to this subject. Assign one on the Subjects page.' });
          continue;
        }
        tasks.push({
          key,
          label,
          course,
          year: ys.year,
          section: ys.section,
          subject,
          minutes: needed,
          partial: !!existing,
          existing,
          teacherIds,
          rooms: roomsForLevel,
          sectionKey: sectionKey(id(course), year, ys.section),
          usedDays: existing ? existing.days : new Set(),
        });
      }
    }
  }

  const noTeacherCount = unplaced.length;

  // how hard each task is: fewer teacher hours available = harder
  for (const task of tasks) {
    let freedom = 0;
    for (const tid of task.teacherIds) {
      for (const list of windowsOf.get(tid)?.values() || []) {
        for (const [s, e] of list) freedom += e - s;
      }
    }
    task.freedom = freedom / Math.max(1, task.minutes);
    // days a week: the subject's own setting, else the "one day" option;
    // classes already partly scheduled just fill in the rest
    task.meetings = task.partial ? 0 : Number(task.subject.meetingsPerWeek) || (oneDay ? 1 : 0);
    task.patterns = meetingPatterns(task.minutes, allowedDays).filter(
      (p) =>
        !p.days.some((d) => task.usedDays.has(d)) &&
        p.minutes <= maxClassMinutes &&
        (!task.meetings || p.days.length === task.meetings)
    );
  }

  // ---- one greedy pass
  function placeTask(task, cal, load, relax = {}) {
    let best = null;
    for (const tid of task.teacherIds) {
      const tKey = `t:${tid}`;
      for (const pattern of task.patterns) {
        for (let start = dayStart; start + pattern.minutes <= dayEnd; start += SLOT) {
          const end = start + pattern.minutes;
          let ok = true;
          let score = 0;
          for (const day of pattern.days) {
            if (!relax.availability && !teacherAllows(tid, day, start, end)) { ok = false; break; }
            if (!relax.rules && hitsBreak(day, start, end)) { ok = false; break; }
            if (!relax.teacher && !cal.isFree(tKey, day, start, end)) { ok = false; break; }
            if (!relax.section && !cal.isFree(task.sectionKey, day, start, end)) { ok = false; break; }
            const sectionDay = cal.minutesOn(task.sectionKey, day);
            const teacherDay = cal.minutesOn(tKey, day);
            if (!relax.rules) {
              // school rules: daily limits and a rest after too many hours in a row
              if (sectionDay + pattern.minutes > sectionMaxPerDay) { ok = false; break; }
              if (teacherDay + pattern.minutes > teacherMaxPerDay) { ok = false; break; }
              if (cal.runAround(tKey, day, start, end) > teacherMaxConsecutive) { ok = false; break; }
            }
            score += sectionDay / 60 + teacherDay / 60;
            if (teacherDay + pattern.minutes > teacherMaxPerDay * 0.8) score += 2;
            const gap = cal.gapTo(task.sectionKey, day, start, end);
            if (gap !== null) score += gap / 60;
            score += (start - dayStart) / 240;
          }
          if (!ok) continue;
          // compare patterns fairly: average per meeting day, not the sum
          score /= pattern.days.length;
          // a room free on every meeting day; prefer the section's usual room
          let room = null;
          if (relax.room) room = task.rooms[0] || null;
          else {
            const usual = sectionRoomUse.get(task.sectionKey);
            const candidates = usual
              ? [...task.rooms].sort((a, b) => (usual.get(id(b)) || 0) - (usual.get(id(a)) || 0))
              : task.rooms;
            room = candidates.find((r) => pattern.days.every((d) => cal.isFree(`r:${id(r)}`, d, start, end))) || null;
          }
          if (!room) continue;
          if (sectionRoomUse.get(task.sectionKey)?.get(id(room))) score -= 1;
          if (room.level === 'all') score += 0.75; // keep shared labs/AVR free
          score += (load.get(tid) || 0) / 600; // share work between teachers
          if (pattern.days.length === 1 && task.minutes >= 180) score += 4; // prefer split classes
          if (!best || score < best.score) best = { score, tid, pattern, start, end, room };
        }
      }
    }
    return best;
  }

  function run(order) {
    const cal = base.clone();
    const load = new Map();
    const placed = [];
    const failed = [];
    let penalty = 0;
    for (const task of order) {
      const choice = placeTask(task, cal, load);
      if (!choice) {
        failed.push(task);
        continue;
      }
      for (const day of choice.pattern.days) {
        cal.book(`t:${choice.tid}`, day, choice.start, choice.end);
        cal.book(task.sectionKey, day, choice.start, choice.end);
        cal.book(`r:${id(choice.room)}`, day, choice.start, choice.end);
      }
      load.set(choice.tid, (load.get(choice.tid) || 0) + task.minutes);
      penalty += choice.score;
      placed.push({ task, choice });
    }
    const missing = failed.reduce((n, t) => n + t.minutes, 0);
    return { placed, failed, missing, penalty, cal };
  }

  // ---- restarts: hardest first, with random tie-breaking
  const random = rng(seed);
  let best = null;
  for (let attempt = 0; attempt < maxRestarts; attempt++) {
    const jitter = attempt === 0 ? 0 : 0.6;
    const order = tasks
      .map((t) => ({ t, k: t.freedom * (1 + jitter * random()) - t.minutes / 600 }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.t);
    const result = run(order);
    if (
      !best ||
      result.missing < best.missing ||
      (result.missing === best.missing && result.penalty < best.penalty)
    ) {
      best = result;
    }
    if (best.missing === 0 && attempt >= 5) break;
    if (Date.now() - startedAt > timeBudgetMs) break;
  }
  best = best || { placed: [], failed: [], cal: base };

  // who teaches it, and how full their week is (for the preview)
  function teacherSummary(tid, cal) {
    const t = teacherById.get(tid);
    let availableMinutes = 0;
    for (const list of windowsOf.get(tid)?.values() || []) {
      for (const [s, e] of list) availableMinutes += e - s;
    }
    let bookedMinutes = 0;
    for (const day of allowedDays) bookedMinutes += cal.minutesOn(`t:${tid}`, day);
    return {
      id: tid,
      name: `${t.firstName} ${t.lastName}`,
      type: t.type,
      bookedMinutes,
      availableMinutes,
    };
  }

  // ---- explain what could not be placed
  for (const task of best.failed) {
    const fits = (relax) => !!placeTask(task, best.cal, new Map(), relax);
    let reason;
    if (!task.rooms.length) {
      reason = `There are no rooms for ${task.course.type === 'shs' ? 'Senior High' : 'College'} (or "all" levels). Add one on the Rooms page.`;
    } else if (!task.patterns.length && task.meetings) {
      const each = task.minutes / task.meetings;
      const many = `${task.meetings} day${task.meetings > 1 ? 's' : ''} a week`;
      reason =
        each > maxClassMinutes
          ? `Set to meet ${many}, but that makes each class ${each / 60}h, longer than the "longest class" rule (${maxClassMinutes / 60}h). Change it on the Subjects page or in School rules.`
          : `Its ${task.minutes / 60} hours can’t be split evenly into ${many} on the school days. Change "Meetings per week" on the Subjects page.`;
    } else if (!task.patterns.length) {
      reason = task.partial
        ? 'Its existing class days leave no free day for the remaining hours.'
        : 'The school days and the "longest class" rule leave no way to split this subject’s hours.';
    } else if (!fits({ teacher: true, section: true, room: true, rules: true })) {
      reason = 'The teacher’s available hours (part-time days/times) are too short for this subject.';
    } else if (!fits({ teacher: true, section: true, room: true })) {
      reason = 'School rules (breaks or hours) leave no time inside the teacher’s available hours.';
    } else if (fits({ teacher: true })) {
      reason = 'The teacher is already fully booked at every time that fits.';
    } else if (fits({ room: true })) {
      reason = 'No room is free at the times that fit.';
    } else if (fits({ section: true })) {
      reason = 'This section’s timetable is already full at the times that fit.';
    } else if (fits({ rules: true })) {
      reason = 'School rules (daily limits or hours in a row) block every time that fits.';
    } else {
      reason = 'No time works for the teacher, a room and the section together.';
    }
    unplaced.push({
      ...task.label,
      minutesMissing: task.minutes,
      reason,
      teachers: task.teacherIds.map((tid) => teacherSummary(tid, best.cal)),
    });
  }

  // ---- turn placements into schedule documents (the app's format)
  const created = [];
  const extended = [];
  const placedSummary = [];
  for (const { task, choice } of best.placed) {
    const teacher = teacherById.get(choice.tid);
    const daySchedules = choice.pattern.days.map((day) => ({
      day,
      room: { _id: choice.room._id, code: choice.room.code },
      times: [
        {
          start: minutesToLabel(choice.start),
          end: minutesToLabel(choice.end),
          courses: [
            {
              _id: task.course._id,
              code: task.course.code,
              name: task.course.name,
              year: task.year,
              section: task.section,
            },
          ],
        },
      ],
    }));
    if (task.existing) {
      extended.push({ _id: task.existing.doc._id, schedules: daySchedules, isCompleted: true });
    } else {
      created.push({
        teacher: teacher._id,
        subject: task.subject._id,
        course: task.course._id,
        semester,
        isCompleted: true,
        yearSec: { year: task.year, section: task.section },
        schedules: daySchedules,
      });
    }
    placedSummary.push({
      ...task.label,
      teacher: `${teacher.firstName} ${teacher.lastName}`,
      meetings: daySchedules.map((d) => ({
        day: d.day,
        start: d.times[0].start,
        end: d.times[0].end,
        room: choice.room.code,
      })),
    });
  }

  unplaced.sort((a, b) =>
    `${a.course}${a.year}${a.section}${a.subject}`.localeCompare(`${b.course}${b.year}${b.section}${b.subject}`)
  );
  return {
    created,
    extended,
    placed: placedSummary,
    unplaced,
    stats: {
      // tasks the solver tried + subjects skipped for having no teacher
      toSchedule: tasks.length + noTeacherCount,
      placed: best.placed.length,
      unplaced: unplaced.length,
      alreadyScheduled: report.alreadyScheduled,
      searchMs: Date.now() - startedAt,
    },
  };
}
