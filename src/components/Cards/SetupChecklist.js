import Link from 'next/link';
import useSWR from 'swr';
import classNames from 'classnames';
import { MdCheck, MdChevronRight } from 'react-icons/md';

/**
 * The order things must be set up in, so a new user knows where to start.
 * Each step links to its page and shows a check once it has data.
 */
export default function SetupChecklist() {
  const { data: result } = useSWR('/api/setup-status');
  const counts = result?.data;

  const steps = [
    {
      href: '/teachers',
      title: 'Add teachers',
      detail: 'Their type and, for part-time, the days they can teach.',
      count: counts?.teachers,
      unit: 'teachers',
    },
    {
      href: '/subjects',
      title: 'Add subjects',
      detail: 'Pick the teachers who can teach each subject.',
      count: counts?.subjects,
      unit: 'subjects',
    },
    {
      href: '/rooms',
      title: 'Add rooms',
      detail: 'Classrooms and labs classes can be held in.',
      count: counts?.rooms,
      unit: 'rooms',
    },
    {
      href: '/courses',
      title: 'Add courses',
      detail: 'Year levels, sections and the subjects each semester.',
      count: counts?.courses,
      unit: 'courses',
    },
    {
      href: '/scheduler',
      title: 'Build schedules',
      detail: 'Pick a section, add a room, drag subjects onto the grid.',
      count: counts?.schedules,
      unit: 'class schedules',
    },
  ];
  const nextStep = steps.findIndex((step) => !step.count);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        <p className="font-display text-lg font-semibold">How it works</p>
        <p className="text-sm text-gray-500">
          Set things up in this order. Each step needs the one before it.
        </p>
      </div>
      <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((step, index) => {
          const isDone = !!step.count;
          const isNext = index === nextStep;
          return (
            <li key={step.href}>
              <Link
                href={step.href}
                className={classNames(
                  'group flex h-full flex-col gap-1 rounded-lg border p-3 transition-colors hover:bg-primary-50',
                  {
                    'border-gray-300': !isNext,
                    'border-primary-400 bg-primary-50': isNext,
                  }
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={classNames(
                      'flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                      {
                        'bg-success-500 text-white': isDone,
                        'bg-primary-500 text-white': !isDone && isNext,
                        'bg-gray-200 text-gray-600': !isDone && !isNext,
                      }
                    )}
                  >
                    {isDone ? <MdCheck size={14} /> : index + 1}
                  </span>
                  <p className="font-display text-sm font-semibold">
                    {step.title}
                  </p>
                  <MdChevronRight
                    size={18}
                    className="ml-auto text-gray-400 group-hover:text-primary-500"
                  />
                </div>
                <p className="text-xs text-gray-500">{step.detail}</p>
                <p
                  className={classNames('mt-auto text-xs font-medium', {
                    'text-success-700': isDone,
                    'text-primary-600': !isDone && isNext,
                    'text-gray-400': !isDone && !isNext,
                  })}
                >
                  {counts === undefined
                    ? '…'
                    : isDone
                    ? `${step.count} ${step.unit}`
                    : isNext
                    ? 'Start here'
                    : 'Not started'}
                </p>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
