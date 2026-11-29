import classNames from 'classnames';
import useSWR from 'swr';
import CountUp from './CountUp';
import { MdCheckCircle, MdInfo, MdWarning, MdError } from 'react-icons/md';

const TONES = {
  good: { icon: MdCheckCircle, text: 'text-success-700', bar: 'bg-success-400' },
  warn: { icon: MdWarning, text: 'text-warning-700', bar: 'bg-warning-400' },
  bad: { icon: MdError, text: 'text-danger-600', bar: 'bg-danger-400' },
  info: { icon: MdInfo, text: 'text-gray-500', bar: 'bg-primary-300' },
};

/** The shared numbers behind every page's status cards. */
export function useOverview() {
  const { data, isLoading } = useSWR('/api/overview', {
    refreshInterval: 30000,
    revalidateOnFocus: true,
  });
  return { overview: data?.data, isLoading };
}

/**
 * A row of small status cards.
 * cards: [{ label, value, note, tone: 'good'|'warn'|'bad'|'info', progress?: 0..1 }]
 */
export default function StatusCards({ cards = [], isLoading = false }) {
  return (
    <div
      className={classNames('stagger grid gap-3 sm:grid-cols-2', {
        'lg:grid-cols-3': cards.length === 3,
        'lg:grid-cols-4': cards.length >= 4,
      })}
    >
      {cards.map((card) => {
        const tone = TONES[card.tone] || TONES.info;
        const Icon = tone.icon;
        return (
          <div
            key={card.label}
            className="hover-lift relative flex flex-col gap-1 overflow-hidden rounded-lg border border-gray-200 bg-white p-4"
          >
            <span className={classNames('absolute left-0 top-0 h-full w-1', tone.bar)} />
            <p className="text-sm text-gray-500">{card.label}</p>
            <p className="font-display text-2xl font-semibold">
              {isLoading || card.value === undefined ? '…' : <CountUp value={card.value} />}
            </p>
            {typeof card.progress === 'number' && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div
                  className={classNames('animate-grow-x h-full rounded-full transition-[width] duration-700', tone.bar)}
                  style={{ width: `${Math.round(Math.min(1, Math.max(0, card.progress)) * 100)}%` }}
                />
              </div>
            )}
            {card.note && (
              <p className={classNames('flex gap-1 text-xs', tone.text)}>
                <Icon size={14} className="mt-[1px] flex-shrink-0" />
                <span>{card.note}</span>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
