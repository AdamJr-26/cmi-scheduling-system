import teacher from '@/lib/model/data-access/Teacher';
import { successResponse, errorResponse } from '@/utils/response.utils';

const SEMESTERS = ['1', '2', 'summer'];
const toMinutes = (label) => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP]M)\s*$/i.exec(String(label || ''));
  if (!m) return 0;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};

/**
 * GET /api/overview
 * Counts for the status cards at the top of each page.
 */
export const handler = async (req, res) => {
  if (req.method !== 'GET') {
    return errorResponse(req, res, 'Method not allowed', 405, 'MethodNotAllowed');
  }
  try {
    const { Teacher, Subject, Room, Course, Schedule } = teacher;
    const [teachers, subjects, rooms, courses, schedules] = await Promise.all([
      Teacher.find({}, { type: 1 }).lean(),
      Subject.find({}, { type: 1, units: 1, assignedTeachers: 1 }).lean(),
      Room.find({}, { level: 1 }).lean(),
      Course.find({}, { type: 1, yearSections: 1 }).lean(),
      Schedule.find(
        {},
        { teacher: 1, subject: 1, course: 1, semester: 1, yearSec: 1, 'schedules.room': 1, 'schedules.times.start': 1, 'schedules.times.end': 1 }
      ).lean(),
    ]);

    // ---- who/what is used by schedules
    const scheduledTeachers = new Set(schedules.map((s) => String(s.teacher)));
    const usedRooms = new Set();
    const minutesByTask = new Map(); // course:year:section:subject:semester -> minutes
    for (const s of schedules) {
      const key = `${s.course}:${s.yearSec?.year}:${s.yearSec?.section}:${s.subject}:${s.semester}`;
      for (const d of s.schedules || []) {
        if (d.room?._id) usedRooms.add(String(d.room._id));
        for (const t of d.times || []) {
          minutesByTask.set(key, (minutesByTask.get(key) || 0) + Math.max(0, toMinutes(t.end) - toMinutes(t.start)));
        }
      }
    }

    // ---- subjects
    const subjectUnits = new Map(subjects.map((s) => [String(s._id), s.units]));
    const assignedTeacherIds = new Set(
      subjects.flatMap((s) => (s.assignedTeachers || []).map((a) => String(a.teacher)))
    );
    const subjectsInCourses = new Set();

    // ---- sections per semester: done / in progress / not started
    const semesters = Object.fromEntries(
      SEMESTERS.map((sem) => [sem, { sections: 0, done: 0, inProgress: 0, notStarted: 0, subjectsMissing: 0, classes: 0 }])
    );
    let sectionCount = 0;
    for (const course of courses) {
      for (const ys of course.yearSections || []) {
        sectionCount++;
        for (const semSubjects of ys.semesterSubjects || []) {
          const stats = semesters[semSubjects.semester];
          if (!stats || !semSubjects.subjects?.length) continue;
          let complete = 0;
          let started = 0;
          for (const ref of semSubjects.subjects) {
            const subjectId = String(ref._id);
            subjectsInCourses.add(subjectId);
            const have = minutesByTask.get(`${course._id}:${ys.year}:${ys.section}:${subjectId}:${semSubjects.semester}`) || 0;
            const need = (subjectUnits.get(subjectId) || 0) * 60;
            if (have > 0) started++;
            if (need && have >= need) complete++;
            else stats.subjectsMissing++;
          }
          stats.sections++;
          if (complete === semSubjects.subjects.length) stats.done++;
          else if (started) stats.inProgress++;
          else stats.notStarted++;
        }
      }
    }
    for (const s of schedules) {
      if (semesters[s.semester]) semesters[s.semester].classes++;
    }

    const count = (list, test) => list.filter(test).length;
    return successResponse(req, res, {
      teachers: {
        total: teachers.length,
        fullTime: count(teachers, (t) => t.type !== 'part-time'),
        partTime: count(teachers, (t) => t.type === 'part-time'),
        withSchedule: count(teachers, (t) => scheduledTeachers.has(String(t._id))),
        withoutSubjects: count(teachers, (t) => !assignedTeacherIds.has(String(t._id))),
      },
      subjects: {
        total: subjects.length,
        college: count(subjects, (s) => s.type === 'college'),
        shs: count(subjects, (s) => s.type === 'shs'),
        withoutTeacher: count(subjects, (s) => !s.assignedTeachers?.length),
        notInCourse: count(subjects, (s) => !subjectsInCourses.has(String(s._id))),
      },
      rooms: {
        total: rooms.length,
        college: count(rooms, (r) => r.level === 'college'),
        shs: count(rooms, (r) => r.level === 'shs'),
        shared: count(rooms, (r) => !r.level || r.level === 'all'),
        inUse: count(rooms, (r) => usedRooms.has(String(r._id))),
      },
      courses: {
        total: courses.length,
        college: count(courses, (c) => c.type !== 'shs'),
        shs: count(courses, (c) => c.type === 'shs'),
        sections: sectionCount,
      },
      semesters,
      schedules: schedules.length,
    });
  } catch (error) {
    return errorResponse(req, res, error.message, 400, error.name);
  }
};

export default handler;
