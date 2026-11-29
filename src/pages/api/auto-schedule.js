import mongoose from 'mongoose';
import teacher from '@/lib/model/data-access/Teacher';
import getDb from '@/lib/model/get-db';
import { autoSchedule, hhmmToMinutes } from '@/lib/auto-scheduler/solver.mjs';
import { loadRules, rulesToSolverOptions } from '@/lib/school-rules.mjs';
import { successResponse, errorResponse } from '@/utils/response.utils';

const SEMESTERS = ['1', '2', 'summer'];

/**
 * POST /api/auto-schedule
 * body: {
 *   semester: '1' | '2' | 'summer',
 *   level?: 'college' | 'shs',  // only this level's courses (default all levels)
 *   courseId?: string,          // one course, or every course when omitted
 *   oneDay?: boolean,           // keep "Auto" subjects on one day a week
 *   days?: number[],            // 1=Mon..7=Sun, default from School rules
 *   start?: 'HH:MM', end?: 'HH:MM',  // default from School rules
 *   apply?: boolean             // false = preview only (default)
 * }
 * Breaks and daily/consecutive limits always come from the saved School rules.
 * Existing schedules are never moved; only missing class hours are added.
 */
export const handler = async (req, res) => {
  if (req.method !== 'POST') {
    return errorResponse(req, res, 'Method not allowed', 405, 'MethodNotAllowed');
  }
  try {
    const rules = await loadRules(await getDb());
    const ruleOptions = rulesToSolverOptions(rules);
    const { semester, level = null, courseId = null, oneDay = false, days = rules.days, start, end, apply = false } = req.body || {};

    // hours default to the School rules (widest day; days with their own
    // hours are closed outside them)
    const dayStart = start ? hhmmToMinutes(start) : ruleOptions.dayStart;
    const dayEnd = end ? hhmmToMinutes(end) : ruleOptions.dayEnd;
    const cleanDays = [...new Set((days || []).map(Number))].filter((d) => d >= 1 && d <= 7);
    if (!SEMESTERS.includes(String(semester))) {
      return errorResponse(req, res, 'Choose a semester.', 400, 'InvalidSemester');
    }
    if (!cleanDays.length) {
      return errorResponse(req, res, 'Choose at least one school day.', 400, 'InvalidDays');
    }
    if (dayStart === null || dayEnd === null || dayEnd - dayStart < 60) {
      return errorResponse(req, res, 'School hours must be at least one hour long.', 400, 'InvalidHours');
    }
    if (level && !['college', 'shs'].includes(level)) {
      return errorResponse(req, res, 'Choose College or Senior High.', 400, 'InvalidLevel');
    }
    if (courseId && !mongoose.isValidObjectId(courseId)) {
      return errorResponse(req, res, 'Unknown course.', 400, 'InvalidCourse');
    }

    // every data-access instance carries all the models
    const { Teacher, Subject, Room, Course, Schedule } = teacher;
    const [courses, subjects, teachers, rooms, schedules] = await Promise.all([
      Course.find().lean(),
      Subject.find().lean(),
      Teacher.find().lean(),
      Room.find().lean(),
      Schedule.find({ semester: String(semester) }).lean(),
    ]);

    const result = autoSchedule({
      semester: String(semester),
      courses,
      subjects,
      teachers,
      rooms,
      schedules,
      courseIds: courseId
        ? [String(courseId)]
        : level
        ? courses.filter((c) => c.type === level).map((c) => String(c._id))
        : null,
      ...ruleOptions,
      oneDay: !!oneDay,
      days: cleanDays,
      dayStart,
      dayEnd,
    });

    let saved = null;
    if (apply) {
      // write like the app's own scheduler does (raw collection, so the
      // section year stays a number, which the status lookups rely on)
      const withIds = (daySchedules) =>
        daySchedules.map((d) => ({
          _id: new mongoose.Types.ObjectId(),
          ...d,
          times: d.times.map((t) => ({ _id: new mongoose.Types.ObjectId(), ...t })),
        }));
      if (result.created.length) {
        await Schedule.collection.insertMany(
          result.created.map((doc) => ({
            _id: new mongoose.Types.ObjectId(),
            ...doc,
            schedules: withIds(doc.schedules),
            __v: 0,
          }))
        );
      }
      for (const ext of result.extended) {
        await Schedule.collection.updateOne(
          { _id: ext._id },
          {
            $push: { schedules: { $each: withIds(ext.schedules) } },
            $set: { isCompleted: ext.isCompleted },
          }
        );
      }
      saved = { created: result.created.length, extended: result.extended.length };
    }

    return successResponse(req, res, {
      stats: result.stats,
      placed: result.placed,
      unplaced: result.unplaced,
      saved,
      rules,
    });
  } catch (error) {
    return errorResponse(req, res, error.message, 400, error.name);
  }
};

export default handler;
