// Helpers for the Scheduler page's completion statuses
// (data from /api/courses/status).

// A section's status, treating a semester with no subjects as nothing to do.
export function sectionStatus(yearSec) {
  if (yearSec?.subjectCount === 0) return 'no-subjects';
  return yearSec?.status || 'unscheduled';
}

export const SECTION_STATUS_LABEL = {
  completed: 'Done',
  incomplete: 'In progress',
  unscheduled: 'Not started',
  'no-subjects': 'No subjects',
};

// How many of a semester's sections (that have subjects) are fully scheduled.
export function semesterProgress(semester) {
  const statuses = (semester?.perYearSec || []).map(sectionStatus);
  const needed = statuses.filter((status) => status !== 'no-subjects');
  return {
    total: needed.length,
    done: needed.filter((status) => status === 'completed').length,
    started: needed.some((status) => status !== 'unscheduled'),
  };
}
