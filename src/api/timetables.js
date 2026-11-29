import teacher from '@/lib/model/data-access/Teacher';
import getDb from '@/lib/model/get-db';
import { loadRules } from '@/lib/school-rules.mjs';
import { successResponse, errorResponse } from '@/utils/response.utils';

const SEMESTERS = ['1', '2', 'summer'];
const BY = ['teachers', 'rooms'];
const toMinutes = (label) => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP]M)\s*$/i.exec(String(label || ''));
  if (!m) return null;
  return (
    ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 +
    Number(m[2])
  );
};

/**
 * GET /api/timetables?by=teachers|rooms&semester=1|2|summer
 * Every teacher's (or room's) weekly classes, flattened for printing and
 * downloading. Includes teachers/rooms with no classes (meetings: []).
 */
export const handler = async (req, res) => {
  if (req.method !== 'GET') {
    return errorResponse(
      req,
      res,
      'Method not allowed',
      405,
      'MethodNotAllowed'
    );
  }
  try {
    const by = BY.includes(req.query.by) ? req.query.by : 'teachers';
    const semester = SEMESTERS.includes(String(req.query.semester))
      ? String(req.query.semester)
      : '1';
    const { Teacher, Subject, Room, Course, Schedule } = teacher;
    const [teachers, subjects, rooms, courses, schedules, rules] =
      await Promise.all([
        Teacher.find(
          {},
          { firstName: 1, lastName: 1, type: 1, teacherId: 1 }
        ).lean(),
        Subject.find({}, { code: 1, name: 1, units: 1 }).lean(),
        Room.find({}, { code: 1, name: 1, level: 1 }).lean(),
        Course.find({}, { code: 1 }).lean(),
        Schedule.find({ semester }).lean(),
        getDb().then(loadRules),
      ]);

    const byId = (list) => new Map(list.map((d) => [String(d._id), d]));
    const teacherById = byId(teachers);
    const subjectById = byId(subjects);
    const roomById = byId(rooms);
    const courseById = byId(courses);
    const teacherName = (t) =>
      t ? `${t.firstName} ${t.lastName}` : 'Unknown teacher';
    const sectionName = (courseId, year, section) =>
      `${(courseById.get(String(courseId))?.code || '?').toUpperCase()} ${year}${String(section || '').toUpperCase()}`;

    const groups = new Map(
      (by === 'teachers'
        ? [...teachers].sort((a, b) =>
            teacherName(a).localeCompare(teacherName(b))
          )
        : [...rooms].sort((a, b) => a.code.localeCompare(b.code))
      ).map((d) => [
        String(d._id),
        by === 'teachers'
          ? {
              id: String(d._id),
              name: teacherName(d),
              detail: d.type === 'part-time' ? 'Part-time' : 'Full-time',
              meetings: [],
            }
          : {
              id: String(d._id),
              name: d.code.toUpperCase(),
              detail: [
                d.name,
                { shs: 'Senior High', college: 'College' }[d.level] || 'Shared',
              ]
                .filter(Boolean)
                .join(' · '),
              meetings: [],
            },
      ])
    );

    for (const doc of schedules) {
      const subject = subjectById.get(String(doc.subject));
      const t = teacherById.get(String(doc.teacher));
      for (const day of doc.schedules || []) {
        const roomId = day.room?._id ? String(day.room._id) : null;
        const room = roomId ? roomById.get(roomId) : null;
        for (const time of day.times || []) {
          const start = toMinutes(time.start);
          const end = toMinutes(time.end);
          if (start === null || end === null) continue;
          const sections = time.courses?.length
            ? time.courses.map((c) => sectionName(c._id, c.year, c.section))
            : [
                sectionName(
                  doc.course,
                  doc.yearSec?.year,
                  doc.yearSec?.section
                ),
              ];
          const meeting = {
            day: day.day,
            start,
            end,
            subject: (subject?.code || '?').toUpperCase(),
            subjectName: subject?.name || '',
            sections: [...new Set(sections)],
            room: room
              ? room.code.toUpperCase()
              : day.room?.code?.toUpperCase() || '',
            teacher: teacherName(t),
          };
          const group = groups.get(
            by === 'teachers' ? String(doc.teacher) : roomId
          );
          if (!group) continue;
          // merged classes are stored once per section: show them once
          const same = group.meetings.find(
            (m) =>
              m.day === meeting.day &&
              m.start === meeting.start &&
              m.subject === meeting.subject &&
              m.teacher === meeting.teacher
          );
          if (same)
            same.sections = [
              ...new Set([...same.sections, ...meeting.sections]),
            ];
          else group.meetings.push(meeting);
        }
      }
    }

    const list = [...groups.values()].map((g) => ({
      ...g,
      meetings: g.meetings.sort((a, b) => a.day - b.day || a.start - b.start),
      minutes: g.meetings.reduce((n, m) => n + m.end - m.start, 0),
    }));
    return successResponse(req, res, { by, semester, rules, groups: list });
  } catch (error) {
    return errorResponse(req, res, error.message, 400, error.name);
  }
};

export default handler;
