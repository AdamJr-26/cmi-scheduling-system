import teacher from '@/lib/model/data-access/Teacher';
import { successResponse, errorResponse } from '@/utils/response.utils';

// Counts used by the dashboard's setup checklist.
export const handler = async (req, res) => {
  if (req.method === 'GET') {
    try {
      // every data-access instance carries all the models
      const { Teacher, Subject, Room, Course, Schedule } = teacher;
      const [teachers, subjects, subjectsWithTeachers, rooms, courses, schedules] =
        await Promise.all([
          Teacher.countDocuments(),
          Subject.countDocuments(),
          Subject.countDocuments({ 'assignedTeachers.0': { $exists: true } }),
          Room.countDocuments(),
          Course.countDocuments(),
          Schedule.countDocuments(),
        ]);
      return successResponse(req, res, {
        teachers,
        subjects,
        subjectsWithTeachers,
        rooms,
        courses,
        schedules,
      });
    } catch (error) {
      return errorResponse(req, res, error.message, 400, error.name);
    }
  }
  return errorResponse(req, res, 'Method not allowed', 405, 'MethodNotAllowed');
};

export default handler;
