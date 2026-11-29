import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import classNames from 'classnames';
import { MdDownload, MdInfo, MdPrint } from 'react-icons/md';
import { MainLayout } from '@/components/Layouts';
import useSchoolProfile from '@/components/School/useSchoolProfile';
import { Button } from '@/components/Buttons';
import { SpinnerLoader } from '@/components/Loaders';

const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const SEMESTERS = [
  { value: '1', label: '1st Semester' },
  { value: '2', label: '2nd Semester' },
  { value: 'summer', label: 'Summer' },
];
const BY = [
  { value: 'teachers', label: 'Teachers' },
  { value: 'rooms', label: 'Rooms' },
];
const SLOT = 30;
// soft colors per subject, kept when printing
const COLORS = [
  'bg-primary-100 border-primary-300',
  'bg-success-100 border-success-300',
  'bg-warning-100 border-warning-300',
  'bg-info-100 border-info-300',
  'bg-danger-100 border-danger-300',
  'bg-complementary-100 border-complementary-300',
];
const colorOf = (code) =>
  COLORS[[...code].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

const toMin = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};
const timeLabel = (min) =>
  `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min >= 720 ? 'PM' : 'AM'}`;
const hours = (min) => `${Math.round((min / 60) * 10) / 10}h`;

/** One weekly grid: rows are 30-minute slots, columns are school days. */
function WeekGrid({ group, days, dayStart, dayEnd, by, breaks = [] }) {
  const slots = [];
  for (let t = dayStart; t < dayEnd; t += SLOT) slots.push(t);
  const covered = new Set();
  return (
    <table className="w-full table-fixed border-collapse text-[11px]">
      <thead>
        <tr>
          <th className="w-[78px] border border-gray-300 bg-gray-100 p-1 text-left font-display">
            Time
          </th>
          {days.map((d) => (
            <th
              key={d}
              className="border border-gray-300 bg-gray-100 p-1 font-display"
            >
              {DAY_NAMES[d - 1]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="no-row-animation">
        {slots.map((t) => (
          <tr key={t} className="h-[22px]">
            <td className="whitespace-nowrap border border-gray-300 px-1 align-top text-gray-500">
              {timeLabel(t)}
            </td>
            {days.map((d) => {
              if (covered.has(`${d}|${t}`)) return null;
              const m = group.meetings.find(
                (x) => x.day === d && x.start <= t && x.end > t
              );
              if (!m) {
                const brk = breaks.find(
                  (b) =>
                    b.days.includes(d) &&
                    toMin(b.start) <= t &&
                    toMin(b.end) > t
                );
                return (
                  <td
                    key={d}
                    className={classNames('border border-gray-200', {
                      'bg-gray-100 text-center text-[10px] text-gray-400': brk,
                    })}
                  >
                    {brk && toMin(brk.start) === t ? brk.name : null}
                  </td>
                );
              }
              const startAt = Math.max(m.start, t);
              const span = Math.max(
                1,
                Math.ceil((Math.min(m.end, dayEnd) - startAt) / SLOT)
              );
              for (let k = 1; k < span; k++)
                covered.add(`${d}|${startAt + k * SLOT}`);
              return (
                <td
                  key={d}
                  rowSpan={span}
                  className="relative border border-gray-300 p-0 align-top"
                >
                  {/* fills the whole cell, however many rows the class spans
                      (h-full doesn't work inside a table cell) */}
                  <div
                    aria-hidden
                    className={classNames(
                      'absolute inset-0 border-l-4',
                      colorOf(m.subject)
                    )}
                  />
                  <div className="relative border-l-4 border-transparent p-1 leading-tight">
                    <p className="font-display font-semibold">{m.subject}</p>
                    <p className="truncate">{m.sections.join(', ')}</p>
                    <p className="truncate text-gray-600">
                      {by === 'teachers' ? m.room || 'No room' : m.teacher}
                    </p>
                    <p className="text-gray-500">
                      {timeLabel(m.start)}–{timeLabel(m.end)}
                    </p>
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function toCsv(groups, by, semesterLabel) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    by === 'teachers' ? 'Teacher' : 'Room',
    'Semester',
    'Day',
    'Start',
    'End',
    'Hours',
    'Subject',
    'Subject name',
    'Sections',
    by === 'teachers' ? 'Room' : 'Teacher',
  ];
  const rows = groups.flatMap((g) =>
    g.meetings.map((m) => [
      g.name,
      semesterLabel,
      DAY_NAMES[m.day - 1],
      timeLabel(m.start),
      timeLabel(m.end),
      (m.end - m.start) / 60,
      m.subject,
      m.subjectName,
      m.sections.join(', '),
      by === 'teachers' ? m.room : m.teacher,
    ])
  );
  // BOM so Excel opens accents (ñ) correctly
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export default function Timetables() {
  const router = useRouter();
  const { displayName } = useSchoolProfile();
  // the page is pre-built without the ?by=&semester= part of the URL, so only
  // read it once the router is ready (otherwise the first render won't match)
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const ready = mounted && router.isReady;
  const query = ready ? router.query : {};
  const by = BY.some((b) => b.value === query.by) ? query.by : 'teachers';
  const semester = SEMESTERS.some((s) => s.value === query.semester)
    ? query.semester
    : '1';
  const selected = query.id || '';
  const skipEmpty = query.empty !== 'show';
  const setQuery = (patch) =>
    router.replace(
      { pathname: router.pathname, query: { ...router.query, ...patch } },
      undefined,
      { shallow: true }
    );

  const { data, isLoading } = useSWR(
    ready ? `/api/timetables?by=${by}&semester=${semester}` : null
  );
  const result = data?.data;
  const semesterLabel = SEMESTERS.find((s) => s.value === semester).label;

  const groups = useMemo(() => {
    const all = result?.groups || [];
    if (selected) return all.filter((g) => g.id === selected);
    return skipEmpty ? all.filter((g) => g.meetings.length) : all;
  }, [result, selected, skipEmpty]);

  // the grid covers school hours, stretched to fit any class outside them
  const layout = useMemo(() => {
    const rules = result?.rules;
    if (!rules) return null;
    const meetings = groups.flatMap((g) => g.meetings);
    const days = [
      ...new Set([...rules.days, ...meetings.map((m) => m.day)]),
    ].sort((a, b) => a - b);
    const dayStart = Math.min(
      toMin(rules.open),
      ...(rules.dayHours || []).map((h) => toMin(h.open)),
      ...meetings.map((m) => m.start)
    );
    const dayEnd = Math.max(
      toMin(rules.close),
      ...(rules.dayHours || []).map((h) => toMin(h.close)),
      ...meetings.map((m) => m.end)
    );
    return {
      days,
      dayStart: Math.floor(dayStart / SLOT) * SLOT,
      dayEnd: Math.ceil(dayEnd / SLOT) * SLOT,
    };
  }, [result, groups]);

  function download() {
    const blob = new Blob([toCsv(groups, by, semesterLabel)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const who = selected ? groups[0]?.name : `all-${by}`;
    a.href = url;
    a.download =
      `timetable-${who}-${semester === 'summer' ? 'summer' : `sem${semester}`}.csv`
        .replace(/\s+/g, '-')
        .toLowerCase();
    a.click();
    URL.revokeObjectURL(url);
  }

  const empty = !isLoading && result && !groups.length;

  return (
    <>
      <Head>
        <title>Timetables | Class Scheduler</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <div className="flex w-full flex-col gap-4 p-6 print:p-0">
        <div className="flex flex-col gap-4 rounded-lg border border-gray-200 p-4 print:hidden">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex gap-2">
              {BY.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setQuery({ by: b.value, id: '' })}
                  className={classNames('tab-sm', {
                    'tab-active': by === b.value,
                  })}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {SEMESTERS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setQuery({ semester: s.value })}
                  className={classNames('tab-sm', {
                    'tab-active': semester === s.value,
                  })}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label={by === 'teachers' ? 'Teacher' : 'Room'}
              value={selected}
              onChange={(e) => setQuery({ id: e.target.value })}
              className="min-w-[240px] rounded-lg border border-ship-gray-200 bg-white p-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="">
                All {by === 'teachers' ? 'teachers' : 'rooms'}
              </option>
              {(result?.groups || []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.meetings.length
                    ? ` (${hours(g.minutes)})`
                    : ' (no classes)'}
                </option>
              ))}
            </select>
            {!selected && (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={!skipEmpty}
                  onChange={(e) =>
                    setQuery({ empty: e.target.checked ? 'show' : '' })
                  }
                  className="h-4 w-4 accent-primary-500"
                />
                Include {by === 'teachers' ? 'teachers' : 'rooms'} with no
                classes
              </label>
            )}
            <div className="ml-auto flex gap-2">
              <Button
                small
                secondary
                onClick={download}
                disabled={!groups.length}
              >
                <MdDownload size={18} /> Download Excel (CSV)
              </Button>
              <Button
                small
                onClick={() => window.print()}
                disabled={!groups.length}
              >
                <MdPrint size={18} /> Print / Save as PDF
              </Button>
            </div>
          </div>
          <p className="flex items-center gap-2 text-xs text-gray-500">
            <MdInfo size={16} className="flex-shrink-0 text-primary-500" />
            Each timetable prints on its own landscape page. To get a PDF,
            choose &quot;Save as PDF&quot; in the print window.
          </p>
        </div>

        {(isLoading || !ready) && <SpinnerLoader size={36} />}
        {empty && (
          <p className="rounded-lg bg-gray-50 p-6 text-center text-sm text-gray-500 print:hidden">
            No classes scheduled for {selected ? 'this one' : by} in the{' '}
            {semesterLabel.toLowerCase()} yet. Build them on the Scheduler page
            (Auto-schedule can fill them in).
          </p>
        )}

        {layout &&
          groups.map((group) => (
            <section
              key={group.id}
              className="timetable-page flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4 print:rounded-none print:border-0 print:p-0"
            >
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500">
                    {displayName} · {semesterLabel}
                  </p>
                  <h2 className="font-display text-xl font-semibold">
                    {group.name}
                  </h2>
                  <p className="text-sm text-gray-500">{group.detail}</p>
                </div>
                <p className="text-sm text-gray-600">
                  {group.meetings.length
                    ? `${new Set(group.meetings.map((m) => m.subject + m.sections.join())).size} classes · ${hours(group.minutes)} a week`
                    : 'No classes'}
                </p>
              </div>
              <WeekGrid
                group={group}
                by={by}
                breaks={result?.rules?.breaks || []}
                {...layout}
              />
            </section>
          ))}
      </div>
    </>
  );
}

Timetables.getLayout = function getLayout(page) {
  return <MainLayout name="Timetables">{page}</MainLayout>;
};
