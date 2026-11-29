import useSWR from 'swr';
import { APP_NAME, DEFAULT_PROFILE, LEVELS } from '@/lib/school-profile.mjs';

/** The school's profile, plus helpers used across the app. */
export default function useSchoolProfile() {
  const { data, isLoading, mutate } = useSWR('/api/school-profile');
  const profile = data?.data?.profile || DEFAULT_PROFILE;
  const levels = LEVELS.filter((l) => profile.levels.includes(l.value));
  return {
    profile,
    isLoading,
    mutate,
    isSetUp: !!profile.name,
    displayName: profile.name || APP_NAME,
    levels: levels.length ? levels : LEVELS,
  };
}
