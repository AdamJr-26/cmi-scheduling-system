import Head from 'next/head';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import classNames from 'classnames';
import { toast } from 'react-hot-toast';
import { MdAdd, MdDelete, MdInfo, MdRestartAlt } from 'react-icons/md';
import { MainLayout } from '@/components/Layouts';
import { Button } from '@/components/Buttons';
import { SpinnerLoader } from '@/components/Loaders';
import SchoolProfileForm from '@/components/School/SchoolProfileForm';
import useSchoolProfile from '@/components/School/useSchoolProfile';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS = [1, 2, 3, 4, 5];
// the timetables show 6:00 AM - 6:00 PM in 30-minute rows
const TIMES = Array.from({ length: 25 }, (_, i) => 6 * 60 + i * 30).map((m) => ({
  value: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
  label: `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'PM' : 'AM'}`,
}));
const label = (hhmm) => TIMES.find((t) => t.value === hhmm)?.label || hhmm;
const toMin = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
const BREAK_PRESETS = [
  { name: 'Morning recess', start: '09:30', end: '10:00', days: WEEKDAYS },
  { name: 'Afternoon recess', start: '15:00', end: '15:30', days: WEEKDAYS },
  { name: 'Flag ceremony', start: '07:00', end: '07:30', days: [1] },
];
const LIMITS = [
  {
    key: 'teacherMaxHoursPerDay',
    title: 'Teacher hours per day',
    help: 'The most hours of class one teacher can have in a day.',
    max: 12,
  },
  {
    key: 'teacherMaxConsecutiveHours',
    title: 'Teacher hours in a row',
    help: 'After this many hours straight, a teacher gets at least 30 minutes off.',
    max: 12,
  },
  {
    key: 'sectionMaxHoursPerDay',
    title: 'Section hours per day',
    help: 'The most hours of class a section (e.g. BSCS 1A) can have in a day.',
    max: 12,
  },
  {
    key: 'maxClassHours',
    title: 'Longest single class',
    help: 'No class meeting is longer than this. Longer subjects are split across days.',
    max: 5,
  },
];

function DayPicker({ value, onChange, allowed = [1, 2, 3, 4, 5, 6, 7], small }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAY_NAMES.map((name, index) => {
        const day = index + 1;
        const on = value.includes(day);
        const disabled = !allowed.includes(day);
        return (
          <button
            key={name}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((d) => d !== day) : [...value, day].sort((a, b) => a - b))}
            className={classNames('rounded-md border', small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm', {
              'border-primary-500 bg-primary-500 text-white': on && !disabled,
              'border-gray-300 bg-white text-gray-600 hover:bg-gray-50': !on && !disabled,
              'cursor-not-allowed border-gray-200 bg-gray-50 text-gray-300': disabled,
            })}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

function TimeSelect({ value, onChange, ariaLabel }) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-ship-gray-200 bg-white p-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
    >
      {TIMES.map((t) => (
        <option key={t.value} value={t.value}>
          {t.label}
        </option>
      ))}
    </select>
  );
}

function Section({ title, description, children }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-gray-500">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function SchoolRules() {
  const { data, mutate, isLoading } = useSWR('/api/school-rules');
  const school = useSchoolProfile();
  const [rules, setRules] = useState(null);
  const [errors, setErrors] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const saved = data?.data?.rules;

  // start editing from the saved rules once they arrive (one time)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && !rules) setRules(saved);
  }, [saved, rules]);

  const isDirty = useMemo(() => JSON.stringify(rules) !== JSON.stringify(saved), [rules, saved]);
  const set = (patch) => setRules((r) => ({ ...r, ...patch }));
  const dayHours = rules?.dayHours || [];
  const setDayHours = (index, patch) =>
    set({ dayHours: dayHours.map((h, i) => (i === index ? { ...h, ...patch } : h)) });
  const freeDays = rules ? rules.days.filter((d) => !dayHours.some((h) => h.day === d)) : [];
  const setBreak = (index, patch) =>
    setRules((r) => ({ ...r, breaks: r.breaks.map((b, i) => (i === index ? { ...b, ...patch } : b)) }));

  // class time left each school day after breaks
  const classHours = useMemo(() => {
    if (!rules) return [];
    return rules.days.map((day) => {
      const own = (rules.dayHours || []).find((h) => h.day === day);
      const open = toMin(own?.open || rules.open);
      const close = toMin(own?.close || rules.close);
      const breakMinutes = rules.breaks
        .filter((b) => b.days.includes(day))
        .reduce((sum, b) => sum + Math.max(0, Math.min(close, toMin(b.end)) - Math.max(open, toMin(b.start))), 0);
      return { day, hours: Math.max(0, close - open - breakMinutes) / 60 };
    });
  }, [rules]);

  async function save(method = 'PUT') {
    setIsSaving(true);
    setErrors([]);
    try {
      const res = await fetch('/api/school-rules', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify({ rules }) : undefined,
      });
      const result = await res.json();
      if (!result?.success) {
        setErrors(result?.error?.errors || [result?.errorMessage || 'Could not save the rules.']);
        toast.error('Please fix the highlighted rules');
        return;
      }
      setRules(result.data.rules);
      await mutate();
      toast.success(method === 'PUT' ? 'School rules saved' : 'Rules reset to defaults');
    } catch (error) {
      toast.error('Could not save the rules');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <Head>
        <title>School setup | Class Scheduler</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <div className="flex w-full max-w-[900px] flex-col gap-6 p-6">
        <div className="flex gap-2 rounded-lg bg-primary-50 p-4 text-sm text-primary-900">
          <MdInfo size={20} className="flex-shrink-0 text-primary-500" />
          <p>
            Auto-schedule always follows these rules: classes stay inside school
            hours, never during breaks, and within the daily limits.{' '}
            <code className="rounded bg-white px-1">npm run check:schedules</code>{' '}
            also reports any saved class that breaks them, including ones placed
            by hand. Changing the rules doesn&apos;t move classes that are already
            scheduled.
          </p>
        </div>

        <Section title="Your school" description="Shown in the sidebar and on printed timetables. Levels you don't offer are hidden everywhere.">
          {school.isLoading ? (
            <SpinnerLoader size={28} />
          ) : (
            <SchoolProfileForm
              key={JSON.stringify(school.profile)}
              initial={school.profile}
              submitLabel="Save school"
              onSaved={async () => {
                await school.mutate();
                toast.success('School saved');
              }}
            />
          )}
        </Section>

        {(isLoading || !rules) && <SpinnerLoader size={36} />}

        {rules && (
          <>
            <Section title="School days and hours" description="When classes can be held.">
              <DayPicker
                value={rules.days}
                onChange={(days) =>
                  set({
                    days,
                    dayHours: dayHours.filter((h) => days.includes(h.day)),
                    breaks: rules.breaks.map((b) => ({ ...b, days: b.days.filter((d) => days.includes(d)) })),
                  })
                }
              />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-gray-500">Opens</span>
                <TimeSelect ariaLabel="Opening time" value={rules.open} onChange={(open) => set({ open })} />
                <span className="text-gray-500">closes</span>
                <TimeSelect ariaLabel="Closing time" value={rules.close} onChange={(close) => set({ close })} />
                {!!dayHours.length && <span className="text-xs text-gray-500">(other days)</span>}
              </div>
              {dayHours.map((h, index) => (
                <div key={h.day} className="flex flex-wrap items-center gap-2 rounded-md bg-gray-50 p-2 text-sm">
                  <select
                    aria-label="Day with its own hours"
                    value={h.day}
                    onChange={(e) => setDayHours(index, { day: Number(e.target.value) })}
                    className="rounded-lg border border-ship-gray-200 bg-white p-2 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-primary-500"
                  >
                    {[h.day, ...freeDays].sort((a, b) => a - b).map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d - 1]}
                      </option>
                    ))}
                  </select>
                  <span className="text-gray-500">opens</span>
                  <TimeSelect ariaLabel={`${DAY_NAMES[h.day - 1]} opening time`} value={h.open} onChange={(open) => setDayHours(index, { open })} />
                  <span className="text-gray-500">closes</span>
                  <TimeSelect ariaLabel={`${DAY_NAMES[h.day - 1]} closing time`} value={h.close} onChange={(close) => setDayHours(index, { close })} />
                  <button
                    type="button"
                    aria-label={`Use the usual hours on ${DAY_NAMES[h.day - 1]}`}
                    onClick={() => set({ dayHours: dayHours.filter((_, i) => i !== index) })}
                    className="ml-auto rounded-md p-1.5 text-danger-500 hover:bg-danger-100"
                  >
                    <MdDelete size={20} />
                  </button>
                </div>
              ))}
              {!!freeDays.length && (
                <div>
                  <Button
                    small
                    secondary
                    onClick={() =>
                      set({
                        dayHours: [...dayHours, { day: freeDays.includes(3) ? 3 : freeDays[0], open: rules.open, close: '12:00' }],
                      })
                    }
                  >
                    <MdAdd size={18} /> Different hours for one day
                  </Button>
                </div>
              )}
              {!!classHours.length && (
                <p className="text-xs text-gray-500">
                  Class time after breaks:{' '}
                  {classHours.map((c) => `${DAY_NAMES[c.day - 1]} ${c.hours}h`).join(' · ')}
                </p>
              )}
            </Section>

            <Section
              title="Breaks"
              description="No class is scheduled during these times, for any section or teacher."
            >
              {!rules.breaks.length && <p className="text-sm text-gray-400">No breaks. Add lunch and recess below.</p>}
              <ul className="flex flex-col gap-3">
                {rules.breaks.map((b, index) => (
                  <li key={index} className="flex flex-col gap-2 rounded-md bg-gray-50 p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <input
                        aria-label="Break name"
                        value={b.name}
                        maxLength={40}
                        onChange={(e) => setBreak(index, { name: e.target.value })}
                        className="w-[180px] rounded-lg border border-ship-gray-200 bg-white p-2 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                      <TimeSelect ariaLabel={`${b.name} start`} value={b.start} onChange={(start) => setBreak(index, { start })} />
                      <span className="text-gray-500">to</span>
                      <TimeSelect ariaLabel={`${b.name} end`} value={b.end} onChange={(end) => setBreak(index, { end })} />
                      <button
                        type="button"
                        aria-label={`Remove ${b.name}`}
                        onClick={() => set({ breaks: rules.breaks.filter((_, i) => i !== index) })}
                        className="ml-auto rounded-md p-1.5 text-danger-500 hover:bg-danger-100"
                      >
                        <MdDelete size={20} />
                      </button>
                    </div>
                    <DayPicker small value={b.days} allowed={rules.days} onChange={(days) => setBreak(index, { days })} />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  small
                  secondary
                  onClick={() =>
                    set({ breaks: [...rules.breaks, { name: 'New break', start: '10:00', end: '10:30', days: rules.days }] })
                  }
                >
                  <MdAdd size={18} /> Add break
                </Button>
                {BREAK_PRESETS.filter((p) => !rules.breaks.some((b) => b.name === p.name)).map((p) => (
                  <Button
                    key={p.name}
                    small
                    secondary
                    onClick={() =>
                      set({ breaks: [...rules.breaks, { ...p, days: p.days.filter((d) => rules.days.includes(d)) }] })
                    }
                  >
                    <MdAdd size={18} /> {p.name} ({label(p.start)})
                  </Button>
                ))}
              </div>
            </Section>

            <Section title="Limits" description="Keep timetables healthy for teachers and students.">
              <div className="grid gap-4 sm:grid-cols-2">
                {LIMITS.map((limit) => (
                  <label key={limit.key} className="flex flex-col gap-1">
                    <span className="font-display text-sm font-medium">{limit.title}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={limit.max}
                        step={0.5}
                        value={rules[limit.key]}
                        onChange={(e) => set({ [limit.key]: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="w-[90px] rounded-lg border border-ship-gray-200 bg-white p-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-500">hours</span>
                    </div>
                    <span className="text-xs text-gray-500">{limit.help}</span>
                  </label>
                ))}
              </div>
            </Section>

            {!!errors.length && (
              <ul className="flex flex-col gap-1 rounded-lg bg-danger-100 p-4 text-sm text-danger-700">
                {errors.map((e) => (
                  <li key={e}>• {e}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => save('PUT')} disabled={isSaving || !isDirty}>
                {isSaving ? 'Saving…' : isDirty ? 'Save rules' : 'Saved'}
              </Button>
              {isDirty && (
                <Button secondary onClick={() => setRules(saved)} disabled={isSaving}>
                  Discard changes
                </Button>
              )}
              <button
                type="button"
                onClick={() => save('DELETE')}
                disabled={isSaving}
                className="ml-auto flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
              >
                <MdRestartAlt size={18} /> Reset to defaults
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

SchoolRules.getLayout = function getLayout(page) {
  return <MainLayout name="School setup">{page}</MainLayout>;
};
