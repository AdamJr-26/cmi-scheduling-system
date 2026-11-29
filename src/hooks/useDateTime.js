import { useState, useEffect } from 'react';

// The current time, ticking every second. null until the page has loaded in
// the browser, so the pre-rendered page (built ahead of time) matches.
export default function useDateTime() {
  const [dateTime, setDateTime] = useState(null);

  useEffect(() => {
    const tick = () => setDateTime(new Date());
    const first = setTimeout(tick, 0);
    const intervalId = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(intervalId);
    };
  }, []);

  return dateTime;
}
