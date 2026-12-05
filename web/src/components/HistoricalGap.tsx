import { isSymbol, pct, statsFor } from '@/lib/historical-gaps';

/**
 * Measured weekend gaps for one stock, from Chainlink on Arbitrum One mainnet. Pass `strikeBps`
 * to add how often that strike was reached. Renders nothing for a symbol that was not measured.
 */
export function HistoricalGap({ symbol, strikeBps, className = '' }: { symbol: string; strikeBps?: number; className?: string }) {
  if (!isSymbol(symbol)) return null;
  const s = statsFor(symbol);
  const reached = strikeBps === undefined ? null : s.reached(Math.abs(strikeBps) / 100);
  return (
    <p className={`hint ${className}`} title="Measured on Arbitrum One mainnet, Friday's last Chainlink price to the first price at the Sunday reopening.">
      <span className="num">
        Median gap {pct(s.medianAbs)} · Max {pct(s.maxAbs)}
      </span>
      {reached === null ? null : (
        <span className="num">
          {' '}
          · {Math.abs(strikeBps ?? 0) / 100}% reached in {reached} of {s.weekends}
        </span>
      )}
    </p>
  );
}
