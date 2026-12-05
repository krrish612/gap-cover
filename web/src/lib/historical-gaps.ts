// Measured weekend gaps for the three listed stocks, generated from data/gaps-<SYMBOL>.csv
// (npm --prefix data run ... output, Chainlink 24/5 feeds on Arbitrum One). Do not edit by hand:
// web/test/historical-gaps.test.ts recomputes every figure from the CSV files.

export type Symbol = 'NVDA' | 'AAPL' | 'SPY';

export interface MeasuredWeekend {
  /** Last trading day of the weekend, YYYY-MM-DD (New York calendar). */
  weekEnd: string;
  /** Friday last price to first price at reopening, in percent, signed, as measured. */
  gapPercent: number;
  /** Hours the feed was silent between those two prices. */
  pauseHours: number;
}

export const MEASURED: Record<Symbol, readonly MeasuredWeekend[]> = {
  NVDA: [
    { weekEnd: '2026-06-26', gapPercent: 0.8628, pauseHours: 51.99 },
    { weekEnd: '2026-07-02', gapPercent: 0.8892, pauseHours: 76.09 },
    { weekEnd: '2026-07-10', gapPercent: 0.019, pauseHours: 55.61 },
    { weekEnd: '2026-07-17', gapPercent: 0.3026, pauseHours: 52.53 },
    { weekEnd: '2026-07-24', gapPercent: 1.1849, pauseHours: 52.06 },
    { weekEnd: '2026-07-31', gapPercent: 1.0735, pauseHours: 50.11 },
    { weekEnd: '2026-08-07', gapPercent: 0.2079, pauseHours: 52.08 },
    { weekEnd: '2026-08-14', gapPercent: -0.1221, pauseHours: 56.6 },
    { weekEnd: '2026-08-21', gapPercent: 1.1737, pauseHours: 52.05 },
    { weekEnd: '2026-08-28', gapPercent: -0.8161, pauseHours: 52.07 },
    { weekEnd: '2026-09-04', gapPercent: 0.3666, pauseHours: 78.24 },
    { weekEnd: '2026-09-11', gapPercent: -1.1158, pauseHours: 51.95 },
    { weekEnd: '2026-09-18', gapPercent: 0.1597, pauseHours: 52.08 },
    { weekEnd: '2026-09-25', gapPercent: -0.1709, pauseHours: 52.07 },
    { weekEnd: '2026-10-02', gapPercent: 0.083, pauseHours: 54.89 },
    { weekEnd: '2026-10-09', gapPercent: -0.0104, pauseHours: 56.86 },
    { weekEnd: '2026-10-16', gapPercent: 0.4855, pauseHours: 53.65 },
    { weekEnd: '2026-10-23', gapPercent: 0.356, pauseHours: 52.09 },
    { weekEnd: '2026-10-30', gapPercent: 0.5213, pauseHours: 52.97 },
    { weekEnd: '2026-11-06', gapPercent: -2.6812, pauseHours: 50.5 },
    { weekEnd: '2026-11-13', gapPercent: 2.1698, pauseHours: 48.9 },
    { weekEnd: '2026-11-20', gapPercent: 2.6428, pauseHours: 48.38 },
    { weekEnd: '2026-11-27', gapPercent: 0.9522, pauseHours: 55.05 },
  ],
  AAPL: [
    { weekEnd: '2026-06-26', gapPercent: 0.8298, pauseHours: 50.36 },
    { weekEnd: '2026-07-02', gapPercent: 0.2046, pauseHours: 79.74 },
    { weekEnd: '2026-07-10', gapPercent: -0.393, pauseHours: 52.93 },
    { weekEnd: '2026-07-17', gapPercent: -0.1197, pauseHours: 52.22 },
    { weekEnd: '2026-07-24', gapPercent: 0.2303, pauseHours: 56.28 },
    { weekEnd: '2026-07-31', gapPercent: 0.9503, pauseHours: 50.6 },
    { weekEnd: '2026-08-07', gapPercent: -0.107, pauseHours: 56.65 },
    { weekEnd: '2026-08-14', gapPercent: 0.1005, pauseHours: 57.65 },
    { weekEnd: '2026-08-21', gapPercent: 0.4308, pauseHours: 53.63 },
    { weekEnd: '2026-08-28', gapPercent: -0.107, pauseHours: 54.38 },
    { weekEnd: '2026-09-04', gapPercent: -0.0629, pauseHours: 76.16 },
    { weekEnd: '2026-09-11', gapPercent: -0.2511, pauseHours: 52.16 },
    { weekEnd: '2026-09-18', gapPercent: 0.0433, pauseHours: 56.81 },
    { weekEnd: '2026-09-25', gapPercent: -0.2989, pauseHours: 52.19 },
    { weekEnd: '2026-10-02', gapPercent: -0.0869, pauseHours: 55.35 },
    { weekEnd: '2026-10-09', gapPercent: 0.0707, pauseHours: 52.31 },
    { weekEnd: '2026-10-16', gapPercent: 0.4374, pauseHours: 52.71 },
    { weekEnd: '2026-10-23', gapPercent: -0.0112, pauseHours: 57.36 },
    { weekEnd: '2026-10-30', gapPercent: 0.2852, pauseHours: 53.16 },
    { weekEnd: '2026-11-06', gapPercent: 0.6166, pauseHours: 51.97 },
    { weekEnd: '2026-11-13', gapPercent: 0.2576, pauseHours: 52.58 },
    { weekEnd: '2026-11-20', gapPercent: 1.0174, pauseHours: 51.99 },
    { weekEnd: '2026-11-27', gapPercent: 0.2041, pauseHours: 57.72 },
  ],
  SPY: [
    { weekEnd: '2026-06-26', gapPercent: 0.2601, pauseHours: 57.85 },
    { weekEnd: '2026-07-02', gapPercent: 0.5565, pauseHours: 76.07 },
    { weekEnd: '2026-07-10', gapPercent: -0.0889, pauseHours: 55.73 },
    { weekEnd: '2026-07-17', gapPercent: -0.2918, pauseHours: 57.95 },
    { weekEnd: '2026-07-24', gapPercent: 0.705, pauseHours: 53.62 },
    { weekEnd: '2026-07-31', gapPercent: 0.6894, pauseHours: 50.4 },
    { weekEnd: '2026-08-07', gapPercent: -0.0564, pauseHours: 59.5 },
    { weekEnd: '2026-08-14', gapPercent: -0.1401, pauseHours: 58.22 },
    { weekEnd: '2026-08-21', gapPercent: 0.0815, pauseHours: 60.57 },
    { weekEnd: '2026-08-28', gapPercent: -0.5355, pauseHours: 55.7 },
    { weekEnd: '2026-09-04', gapPercent: -0.081, pauseHours: 80.8 },
    { weekEnd: '2026-09-11', gapPercent: -0.6826, pauseHours: 59.07 },
    { weekEnd: '2026-09-18', gapPercent: 0.4913, pauseHours: 59.64 },
    { weekEnd: '2026-09-25', gapPercent: -0.1444, pauseHours: 55.96 },
    { weekEnd: '2026-10-02', gapPercent: 0.1845, pauseHours: 59.49 },
    { weekEnd: '2026-10-09', gapPercent: 0.1702, pauseHours: 53.6 },
    { weekEnd: '2026-10-16', gapPercent: 0.6978, pauseHours: 53.1 },
    { weekEnd: '2026-10-23', gapPercent: -0.0457, pauseHours: 53.97 },
    { weekEnd: '2026-10-30', gapPercent: 0.1948, pauseHours: 49.01 },
    { weekEnd: '2026-11-06', gapPercent: -0.185, pauseHours: 58.31 },
    { weekEnd: '2026-11-13', gapPercent: 0.4039, pauseHours: 55.37 },
    { weekEnd: '2026-11-20', gapPercent: 1.151, pauseHours: 49.39 },
    { weekEnd: '2026-11-27', gapPercent: 0.5097, pauseHours: 54.91 },
  ],
};

export interface GapStats {
  weekends: number;
  /** Median of the absolute gaps, in percent. */
  medianAbs: number;
  /** Largest absolute gap, in percent. */
  maxAbs: number;
  /** How many weekends reached at least this size in percent, either direction. */
  reached: (percent: number) => number;
  minPauseHours: number;
  maxPauseHours: number;
}

export function statsFor(symbol: Symbol): GapStats {
  const rows = MEASURED[symbol];
  const abs = rows.map((r) => Math.abs(r.gapPercent)).sort((a, b) => a - b);
  const mid = abs.length >> 1;
  const medianAbs = abs.length % 2 ? (abs[mid] as number) : ((abs[mid - 1] as number) + (abs[mid] as number)) / 2;
  const pauses = rows.map((r) => r.pauseHours);
  return {
    weekends: rows.length,
    medianAbs,
    maxAbs: abs[abs.length - 1] ?? 0,
    reached: (percent) => abs.filter((g) => g >= percent).length,
    minPauseHours: Math.min(...pauses),
    maxPauseHours: Math.max(...pauses),
  };
}

export const SYMBOLS: readonly Symbol[] = ['NVDA', 'AAPL', 'SPY'];

/** Spec 4.3, O-01: updates the oracle published while the weekend pause was running. */
export const ORACLE_FINDING = {
  /** The 24/5 feeds this build lists: no update at all inside the pause. */
  quiet: { weekends: 23, withMidWeekendUpdate: 0 },
  /** A 24/7 feed we checked: it published mid-weekend every time. */
  heartbeat: { weekends: 4, withMidWeekendUpdate: 4 },
} as const;

export function isSymbol(value: string): value is Symbol {
  return value === 'NVDA' || value === 'AAPL' || value === 'SPY';
}

/** "0.52%" from a percent figure. */
export function pct(percent: number): string {
  return `${percent.toFixed(2)}%`;
}
