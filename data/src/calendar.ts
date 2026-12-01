export interface Weekend {
  /** The last trading day before the break, as YYYY-MM-DD. */
  lastDay: string;
  closesAt: bigint;
  reopensAt: bigint;
  /** False when the holiday list does not cover this year. */
  holidaysKnown: boolean;
}

/** Full-day NYSE holidays. Early closes do not move the 20:00 boundary used here. */
const HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);
const HOLIDAY_YEARS = new Set(['2026', '2027']);

/** The 24-hour stock session ends and restarts at 20:00 New York time. */
const BOUNDARY_HOUR = 20;
const DAY_MS = 86_400_000;

const NEW_YORK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'short',
});

export function formatNewYork(timestamp: bigint): string {
  const parts = new Map(
    NEW_YORK.formatToParts(new Date(Number(timestamp) * 1000)).map((p) => [p.type, p.value]),
  );
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.get(type) ?? '?';
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const time = `${part('hour')}:${part('minute')}:${part('second')}`;
  return `${part('weekday')} ${date} ${time} ${part('timeZoneName')}`;
}

/** A calendar date is held as midnight UTC, so that adding days is plain arithmetic. */
const isoDay = (day: number): string => new Date(day).toISOString().slice(0, 10);

/** The instant of 20:00 in New York on `day`: UTC-4 in summer, UTC-5 in winter. */
function boundaryOn(day: number): bigint {
  const wanted = `${isoDay(day)} ${BOUNDARY_HOUR}:00:00`;
  for (const offsetHours of [4, 5]) {
    const timestamp = BigInt(day / 1000 + (BOUNDARY_HOUR + offsetHours) * 3600);
    if (formatNewYork(timestamp).includes(wanted)) return timestamp;
  }
  throw new Error(`no New York ${BOUNDARY_HOUR}:00 on ${isoDay(day)}`);
}

function weekendOf(friday: number): Weekend {
  let lastDay = friday;
  while (HOLIDAYS.has(isoDay(lastDay))) lastDay -= DAY_MS;
  const monday = friday + 3 * DAY_MS;
  const reopenDay = HOLIDAYS.has(isoDay(monday)) ? monday : friday + 2 * DAY_MS;
  return {
    lastDay: isoDay(lastDay),
    closesAt: boundaryOn(lastDay),
    reopensAt: boundaryOn(reopenDay),
    holidaysKnown: HOLIDAY_YEARS.has(isoDay(friday).slice(0, 4)),
  };
}

/** Every weekend whose close falls from `from` to `to`, oldest first. */
export function weekendsBetween(from: bigint, to: bigint): Weekend[] {
  const start = Math.floor((Number(from) * 1000) / DAY_MS) * DAY_MS - 7 * DAY_MS;
  // The first Friday on or after `start`.
  let friday = start + ((5 - new Date(start).getUTCDay() + 7) % 7) * DAY_MS;
  const weekends: Weekend[] = [];
  for (; friday <= Number(to) * 1000 + 7 * DAY_MS; friday += 7 * DAY_MS) {
    const weekend = weekendOf(friday);
    if (weekend.closesAt >= from && weekend.closesAt <= to) weekends.push(weekend);
  }
  return weekends;
}
