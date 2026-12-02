const DAY = 86_400;
/** `GapMarket.voidAfter` and `forceVoidAfter`. */
export const VOID_AFTER_DAYS = 7;
export const FORCE_VOID_AFTER_DAYS = 14;

export function formatCountdown(seconds: number): string {
  if (seconds <= 0) return 'closed';
  const d = Math.floor(seconds / DAY);
  const h = Math.floor((seconds % DAY) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export interface VoidWindow {
  /** Whole days until a quiet weekend can be voided (zero once it can). */
  daysToQuietVoid: number;
  /** Whole days until anyone can void any unsettled weekend. */
  daysToForceVoid: number;
}

function daysUntil(now: number, at: number): number {
  return Math.max(0, Math.ceil((at - now) / DAY));
}

/** The contract allows each void strictly after `closeTime + n days`. */
export function voidWindow(now: number, closeTime: number): VoidWindow {
  return {
    daysToQuietVoid: daysUntil(now, closeTime + VOID_AFTER_DAYS * DAY),
    daysToForceVoid: daysUntil(now, closeTime + FORCE_VOID_AFTER_DAYS * DAY),
  };
}
