import { useEffect, useRef, useState } from 'react';

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Counts a number up (or down) to `value` with a short ease-out.
 * Non-numbers (e.g. "3 of 42") are shown as they are.
 */
export default function CountUp({ value, duration = 700 }) {
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  const [shown, setShown] = useState(isNumber ? 0 : value);
  const from = useRef(0);

  useEffect(() => {
    if (!isNumber) return undefined;
    if (reducedMotion()) {
      from.current = value;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const begin = from.current;
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(begin + (value - begin) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, isNumber, duration]);

  return <>{isNumber ? shown.toLocaleString() : value}</>;
}
