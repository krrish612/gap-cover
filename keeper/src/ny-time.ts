/** The US stock week ends Friday 20:00 New York time and restarts Sunday 20:00. */
const SESSION_BOUNDARY_HOUR = 20;

// The runtime's time zone database handles daylight saving; no fixed UTC offset appears here.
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

function newYorkParts(timestamp: bigint): (type: Intl.DateTimeFormatPartTypes) => string {
  const parts = NEW_YORK.formatToParts(new Date(Number(timestamp) * 1000));
  return (type) => {
    const part = parts.find((candidate) => candidate.type === type);
    if (!part) throw new Error(`the time zone database returned no ${type}`);
    return part.value;
  };
}

/** True from Friday 20:00 up to, not including, Sunday 20:00 in New York. */
export function isOpenWindow(timestamp: bigint): boolean {
  const part = newYorkParts(timestamp);
  const weekday = part('weekday');
  const hour = Number(part('hour'));
  if (weekday === 'Fri') return hour >= SESSION_BOUNDARY_HOUR;
  if (weekday === 'Sun') return hour < SESSION_BOUNDARY_HOUR;
  return weekday === 'Sat';
}

export function formatNewYork(timestamp: bigint): string {
  const part = newYorkParts(timestamp);
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const time = `${part('hour')}:${part('minute')}:${part('second')}`;
  return `${part('weekday')} ${date} ${time} ${part('timeZoneName')}`;
}
