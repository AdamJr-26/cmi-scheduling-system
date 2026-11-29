import { parse as dateFnsParse } from 'date-fns';

// date-fns v2 coerced the input to a string, so a missing value produced an
// Invalid Date. v3+ throws instead; keep the v2 behavior the app relies on.
export function parse(dateString, formatString, referenceDate, options) {
  return dateFnsParse(String(dateString), formatString, referenceDate, options);
}
