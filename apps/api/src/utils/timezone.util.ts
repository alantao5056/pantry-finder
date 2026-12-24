import { find } from 'geo-tz';

// States spanning several time zones are left out and use coordinates.
const STATE_TIME_ZONES: Record<string, string> = {
  al: 'America/Chicago',
  ar: 'America/Chicago',
  ca: 'America/Los_Angeles',
  co: 'America/Denver',
  ct: 'America/New_York',
  dc: 'America/New_York',
  de: 'America/New_York',
  ga: 'America/New_York',
  hi: 'Pacific/Honolulu',
  ia: 'America/Chicago',
  il: 'America/Chicago',
  la: 'America/Chicago',
  ma: 'America/New_York',
  md: 'America/New_York',
  me: 'America/New_York',
  mn: 'America/Chicago',
  mo: 'America/Chicago',
  ms: 'America/Chicago',
  mt: 'America/Denver',
  nc: 'America/New_York',
  nh: 'America/New_York',
  nj: 'America/New_York',
  nm: 'America/Denver',
  ny: 'America/New_York',
  oh: 'America/New_York',
  ok: 'America/Chicago',
  pa: 'America/New_York',
  pr: 'America/Puerto_Rico',
  ri: 'America/New_York',
  sc: 'America/New_York',
  ut: 'America/Denver',
  va: 'America/New_York',
  vt: 'America/New_York',
  wa: 'America/Los_Angeles',
  wi: 'America/Chicago',
  wv: 'America/New_York',
  wy: 'America/Denver',
};

export function pantryTimeZone(
  state: string | undefined,
  latitude: number,
  longitude: number
): string | undefined {
  const byState = STATE_TIME_ZONES[(state ?? '').trim().toLowerCase()];
  if (byState) return byState;
  try {
    return find(latitude, longitude)[0];
  } catch {
    return undefined;
  }
}
