import { useMemo, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import classNames from 'classnames';
import useSchoolProfile from '../School/useSchoolProfile';
import { toast } from 'react-hot-toast';
import {
  MdEditCalendar,
  MdCheckCircle,
  MdInfo,
  MdWarning,
} from 'react-icons/md';
import Link from 'next/link';
import Modal from './Modal';
import { Button } from '../Buttons';

const SEMESTERS = [
  { value: '1', label: '1st sem' },
  { value: '2', label: '2nd sem' },
  { value: 'summer', label: 'Summer' },
];
const LEVELS = [
  { value: '', label: 'All levels' },
  { value: 'college', label: 'College' },
  { value: 'shs', label: 'Senior High' },
];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const timeLabel = (hhmm) => {
  const [hh, mm] = String(hhmm).split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh >= 12 ? 'PM' : 'AM'}`;
};
const fetchJson = (url) => fetch(url).then((r) => r.json());
const hours = (minutes) => `${Math.round((minutes / 60) * 10) / 10}h`;

// Subjects that couldn't be placed, grouped by the teacher(s) who teach them,
// with how much of each teacher's available time is already booked.
function UnplacedByTeacher({ items }) {
  const groups = new Map();
  for (const item of items) {
    const teachers = item.teachers || [];
    const key = teachers.map((t) => t.id).join('+') || 'none';
    const group = groups.get(key) || { teachers, subjects: [] };
    group.subjects.push(item);
    groups.set(key, group);
  }
  return (
    <ul className="flex flex-col gap-2 pl-6">
      {[...groups.values()].map((group, index) => (
        <li key={index} className="flex flex-col gap-1">
          {group.teachers.length ? (
            group.teachers.map((t) => (
              <p
                key={t.id}
                className="flex flex-wrap items-center gap-x-2 text-xs text-warning-800"
              >
                <span className="font-semibold">{t.name}</span>
                <span
                  className={classNames('rounded-full px-2 text-[11px]', {
                    'bg-warning-200': t.type === 'part-time',
                    'bg-success-100 text-success-700': t.type !== 'part-time',
                  })}
                >
                  {t.type === 'part-time' ? 'part-time' : 'full-time'}
                </span>
                <span title="Booked hours this week out of the hours they can teach">
                  {hours(t.bookedMinutes)} booked of {hours(t.availableMinutes)}{' '}
                  available
                </span>
              </p>
            ))
          ) : (
            <p className="text-xs font-semibold text-warning-800">
              No teacher assigned
            </p>
          )}
          <p className="text-xs uppercase text-warning-700">
            {group.subjects
              .map(
                (u) =>
                  `${u.course} ${u.year}${u.section} ${u.subject} (${hours(u.minutesMissing)})`
              )
              .join(', ')}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Fills the missing class hours of a semester automatically.
 * Shows a preview first; nothing is saved until "Save" is clicked.
 */
export default function AutoScheduleModal({ isOpen, onClose }) {
  const { mutate } = useSWRConfig();
  const [semester, setSemester] = useState('1');
  const [level, setLevel] = useState('');
  const { levels: offered } = useSchoolProfile();
  const offers = (value) => offered.some((o) => o.value === value);
  const [courseId, setCourseId] = useState('');
  const [oneDay, setOneDay] = useState(false);
  const { data: rulesResult } = useSWR(
    isOpen ? '/api/school-rules' : null,
    fetchJson
  );
  const rules = rulesResult?.data?.rules;
  const [preview, setPreview] = useState(null);
  const [isWorking, setIsWorking] = useState(false);

  const { data: college } = useSWR(
    isOpen ? '/api/courses?type=college&limit=100&page=1' : null,
    fetchJson
  );
  const { data: shs } = useSWR(
    isOpen ? '/api/courses?type=shs&limit=100&page=1' : null,
    fetchJson
  );
  const courseGroups = useMemo(
    () =>
      [
        {
          level: 'college',
          label: 'College',
          courses: college?.data?.docs || [],
        },
        { level: 'shs', label: 'Senior High', courses: shs?.data?.docs || [] },
      ].filter((g) => offers(g.level) && (!level || g.level === level)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [college, shs, level, offered]
  );

  // days, hours, breaks and limits come from the saved School rules
  const options = {
    semester,
    level: level || undefined,
    courseId: courseId || undefined,
    oneDay,
  };
  const scopeLabel = [
    SEMESTERS.find((s) => s.value === semester)?.label,
    courseId
      ? courseGroups
          .flatMap((g) => g.courses)
          .find((c) => c._id === courseId)
          ?.code?.toUpperCase()
      : LEVELS.find((l) => l.value === level)?.label,
  ]
    .filter(Boolean)
    .join(' · ');
  // any change to the options makes the old preview stale
  const change = (setter) => (value) => {
    setter(value);
    setPreview(null);
  };

  async function run(apply) {
    setIsWorking(true);
    try {
      const res = await fetch('/api/auto-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...options, apply }),
      });
      const result = await res.json();
      if (!result?.success) {
        toast.error(result?.errorMessage || "Couldn't create schedules");
        return;
      }
      if (apply) {
        const { created, extended } = result.data.saved;
        toast.success(`Saved ${created + extended} class schedules`);
        // refresh the statuses and timetables that are on screen
        mutate((key) => {
          const url = Array.isArray(key) ? key[0] : key;
          return (
            typeof url === 'string' &&
            /\/api\/(courses|schedules|rooms|teachers|setup-status)/.test(url)
          );
        });
        setPreview(null);
        onClose();
      } else {
        setPreview(result.data);
      }
    } catch (error) {
      toast.error("Couldn't create schedules");
    } finally {
      setIsWorking(false);
    }
  }

  const reasons = useMemo(() => {
    const groups = new Map();
    for (const item of preview?.unplaced || []) {
      groups.set(item.reason, [...(groups.get(item.reason) || []), item]);
    }
    return [...groups.entries()];
  }, [preview]);

  return (
    <Modal label="Auto-schedule" isOpen={isOpen} onClose={onClose}>
      <p className="-mt-2 text-sm text-gray-500">
        Fills in missing class hours automatically. Existing schedules stay
        where they are. You&apos;ll see a preview before anything is saved, and
        you can still adjust everything in the scheduler afterwards.
      </p>

      <div className="flex flex-col gap-2">
        <p className="font-display font-medium">Semester</p>
        <div className="flex gap-2">
          {SEMESTERS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => change(setSemester)(s.value)}
              className={classNames('tab-sm', {
                'tab-active': semester === s.value,
              })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {offered.length > 1 && (
        <div className="flex flex-col gap-2">
          <p className="font-display font-medium">Level</p>
          <div className="flex gap-2">
            {LEVELS.filter((l) => !l.value || offers(l.value)).map((l) => (
              <button
                key={l.value}
                type="button"
                onClick={() => {
                  change(setLevel)(l.value);
                  setCourseId('');
                }}
                className={classNames('tab-sm', {
                  'tab-active': level === l.value,
                })}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="flex flex-col gap-2">
        <span className="font-display font-medium">Courses</span>
        <select
          value={courseId}
          onChange={(e) => change(setCourseId)(e.target.value)}
          className="rounded-lg border border-ship-gray-200 bg-white p-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
        >
          <option value="">
            {level
              ? `All ${LEVELS.find((l) => l.value === level).label} courses`
              : 'All courses'}
          </option>
          {courseGroups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.code.toUpperCase()} – {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3">
        <input
          type="checkbox"
          checked={oneDay}
          onChange={(e) => change(setOneDay)(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary-500"
        />
        <span className="flex flex-col">
          <span className="font-display text-sm font-medium">
            Keep each subject on one day
          </span>
          <span className="text-xs text-gray-500">
            Don&apos;t split a subject across the week (e.g. one 3-hour class
            instead of 1 hour on Mon, Wed and Fri). Subjects with their own
            &quot;Meetings per week&quot; setting keep it.
          </span>
        </span>
      </label>

      <div className="flex flex-col gap-2 rounded-lg bg-gray-50 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-display font-medium">
            Following your School rules
          </p>
          <Link
            href="/school-rules"
            className="text-xs text-primary-600 hover:underline"
            onClick={onClose}
          >
            Edit rules
          </Link>
        </div>
        {!rules ? (
          <p className="text-xs text-gray-400">Loading rules…</p>
        ) : (
          <ul className="flex flex-col gap-0.5 text-xs text-gray-600">
            <li>
              <b>Days:</b> {rules.days.map((d) => DAY_NAMES[d - 1]).join(', ')}{' '}
              · <b>Hours:</b> {timeLabel(rules.open)}–{timeLabel(rules.close)}
              {(rules.dayHours || []).map((h) => (
                <span key={h.day}>
                  {' '}
                  · <b>{DAY_NAMES[h.day - 1]}:</b> {timeLabel(h.open)}–
                  {timeLabel(h.close)}
                </span>
              ))}
            </li>
            <li>
              <b>Breaks:</b>{' '}
              {rules.breaks.length
                ? rules.breaks
                    .map(
                      (b) =>
                        `${b.name} ${timeLabel(b.start)}–${timeLabel(b.end)}`
                    )
                    .join(', ')
                : 'none'}
            </li>
            <li>
              <b>Limits:</b> teachers ≤ {rules.teacherMaxHoursPerDay}h/day and ≤{' '}
              {rules.teacherMaxConsecutiveHours}h in a row · sections ≤{' '}
              {rules.sectionMaxHoursPerDay}h/day · classes ≤{' '}
              {rules.maxClassHours}h
            </li>
            <li className="text-gray-500">
              Part-time teachers only get classes in their own available days
              and times.
            </li>
          </ul>
        )}
      </div>

      {isWorking && (
        <div className="animate-pop flex items-center gap-3 rounded-lg bg-primary-50 p-4 text-sm text-primary-900">
          <MdEditCalendar
            size={20}
            className="animate-sparkle flex-shrink-0 text-primary-500"
          />
          Working out a timetable… this takes a few seconds.
        </div>
      )}

      {preview && !isWorking && (
        <div className="animate-pop flex flex-col gap-3 rounded-lg border border-gray-200 p-4">
          {preview.stats.toSchedule === 0 ? (
            <p className="flex gap-2 text-sm text-success-700">
              <MdCheckCircle size={18} className="flex-shrink-0" />
              Everything in {scopeLabel} is already scheduled.
            </p>
          ) : (
            <>
              <p className="flex gap-2 text-sm">
                <MdEditCalendar
                  size={18}
                  className="flex-shrink-0 text-primary-500"
                />
                <span>
                  Can schedule <b>{preview.stats.placed}</b> of{' '}
                  <b>{preview.stats.toSchedule}</b> subjects that still need
                  classes in <b>{scopeLabel}</b>
                  {preview.stats.alreadyScheduled
                    ? ` (${preview.stats.alreadyScheduled} were already done).`
                    : '.'}
                </span>
              </p>
              {!!preview.placed.length && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-primary-600">
                    Show the classes it will add
                  </summary>
                  <ul className="mt-2 flex max-h-[180px] flex-col gap-1 overflow-y-auto text-xs text-gray-600">
                    {preview.placed.map((p, i) => (
                      <li key={i}>
                        <b className="uppercase">
                          {p.course} {p.year}
                          {p.section} · {p.subject}
                        </b>{' '}
                        — {p.teacher}:{' '}
                        {p.meetings
                          .map(
                            (m) =>
                              `${DAY_NAMES[m.day - 1]} ${m.start}–${m.end} (${m.room.toUpperCase()})`
                          )
                          .join(', ')}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {reasons.map(([reason, items]) => (
                <div
                  key={reason}
                  className="flex flex-col gap-1 rounded-md bg-warning-100 p-3 text-sm"
                >
                  <p className="flex gap-2 font-medium text-warning-800">
                    <MdWarning size={18} className="flex-shrink-0" />
                    {items.length} couldn&apos;t be placed: {reason}
                  </p>
                  <UnplacedByTeacher items={items} />
                </div>
              ))}
              {!!reasons.length && (
                <p className="flex gap-2 text-xs text-gray-500">
                  <MdInfo size={16} className="flex-shrink-0" />
                  You can fix these by assigning more teachers to the subject,
                  widening a part-time teacher&apos;s hours, adding school days,
                  or placing them by hand in the scheduler.
                </p>
              )}
            </>
          )}
        </div>
      )}

      <div className="mb-1 flex gap-2">
        <Button fullWidth secondary onClick={onClose}>
          Cancel
        </Button>
        {preview && preview.stats.placed > 0 ? (
          <Button fullWidth onClick={() => run(true)} disabled={isWorking}>
            Save {preview.stats.placed} schedules
          </Button>
        ) : (
          <Button
            fullWidth
            onClick={() => run(false)}
            disabled={isWorking || !!preview}
          >
            Preview
          </Button>
        )}
      </div>
    </Modal>
  );
}
