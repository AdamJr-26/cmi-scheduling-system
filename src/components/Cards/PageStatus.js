import StatusCards, { useOverview } from './StatusCards';
import useSchoolProfile from '../School/useSchoolProfile';

// '12 College · 8 Senior High', only for the levels this school offers
function useLevelNote() {
  const { levels } = useSchoolProfile();
  return (counts, extra = '') =>
    counts
      ? [...(levels.length > 1 ? levels.map((l) => `${counts[l.value] ?? 0} ${l.label}`) : []), extra].filter(Boolean).join(' · ')
      : '';
}

// Status cards for each page, built from /api/overview.

function semesterCard(label, sem) {
  if (!sem) return { label, value: undefined };
  if (!sem.sections) {
    return { label, value: 'No subjects', note: 'No section has subjects this semester.', tone: 'info' };
  }
  const allDone = sem.done === sem.sections;
  return {
    label,
    value: `${sem.done} of ${sem.sections}`,
    progress: sem.done / sem.sections,
    note: allDone
      ? 'All sections are fully scheduled.'
      : `${sem.subjectsMissing} subject${sem.subjectsMissing === 1 ? '' : 's'} still need classes${
          sem.inProgress ? ` · ${sem.inProgress} section${sem.inProgress === 1 ? '' : 's'} in progress` : ''
        }. Try Auto-schedule.`,
    tone: allDone ? 'good' : sem.done || sem.inProgress ? 'warn' : 'bad',
  };
}

export function SubjectsStatus() {
  const { overview, isLoading } = useOverview();
  const levelNote = useLevelNote();
  const s = overview?.subjects;
  return (
    <StatusCards
      isLoading={isLoading}
      cards={[
        {
          label: 'Subjects',
          value: s?.total,
          note: levelNote(s),
          tone: s && !s.total ? 'warn' : 'info',
        },
        {
          label: 'Without a teacher',
          value: s?.withoutTeacher,
          note: !s
            ? ''
            : s.withoutTeacher
            ? "Can't be scheduled until a teacher is assigned. Edit the subject to add one."
            : 'Every subject has a teacher.',
          tone: s && s.withoutTeacher ? 'bad' : 'good',
        },
        {
          label: 'Not in any course',
          value: s?.notInCourse,
          note: !s
            ? ''
            : s.notInCourse
            ? "Won't be scheduled. Add it to a course's semester on the Courses page."
            : 'Every subject is used by a course.',
          tone: s && s.notInCourse ? 'warn' : 'good',
        },
      ]}
    />
  );
}

export function RoomsStatus() {
  const { overview, isLoading } = useOverview();
  const levelNote = useLevelNote();
  const r = overview?.rooms;
  return (
    <StatusCards
      isLoading={isLoading}
      cards={[
        {
          label: 'Rooms',
          value: r?.total,
          note: levelNote(r, r ? `${r.shared} shared` : ''),
          tone: r && !r.total ? 'warn' : 'info',
        },
        {
          label: 'In use',
          value: r ? `${r.inUse} of ${r.total}` : undefined,
          progress: r?.total ? r.inUse / r.total : 0,
          note: r ? 'Rooms with at least one class this school year.' : '',
          tone: 'info',
        },
        {
          label: 'Not in use',
          value: r ? r.total - r.inUse : undefined,
          note: !r
            ? ''
            : r.total - r.inUse
            ? 'Free for more classes. Auto-schedule uses them when needed.'
            : 'Every room has classes.',
          tone: 'info',
        },
      ]}
    />
  );
}

export function CoursesStatus() {
  const { overview, isLoading } = useOverview();
  const levelNote = useLevelNote();
  const c = overview?.courses;
  return (
    <StatusCards
      isLoading={isLoading}
      cards={[
        {
          label: 'Courses',
          value: c?.total,
          note: levelNote(c),
          tone: c && !c.total ? 'warn' : 'info',
        },
        {
          label: 'Sections',
          value: c?.sections,
          note: c ? 'Year-level sections across all courses.' : '',
          tone: 'info',
        },
        semesterCard('1st sem scheduled', overview?.semesters?.['1']),
        semesterCard('2nd sem scheduled', overview?.semesters?.['2']),
      ]}
    />
  );
}

export function SchedulerStatus() {
  const { overview, isLoading } = useOverview();
  const semesters = overview?.semesters;
  return (
    <StatusCards
      isLoading={isLoading}
      cards={[
        semesterCard('1st semester', semesters?.['1']),
        semesterCard('2nd semester', semesters?.['2']),
        semesterCard('Summer', semesters?.summer),
        {
          label: 'Class schedules saved',
          value: overview?.schedules,
          note: overview
            ? overview.schedules
              ? 'One per subject per section. Run npm run check:schedules to verify there are no conflicts.'
              : 'Nothing scheduled yet. Click Auto-schedule to start.'
            : '',
          tone: overview && !overview.schedules ? 'warn' : 'info',
        },
      ]}
    />
  );
}
