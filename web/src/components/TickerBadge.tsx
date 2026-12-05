/** A monogram for a listed stock, ringed in a colour of its own. Unknown symbols get a neutral ring. */
const RING: Record<string, string> = {
  NVDA: '#76b900',
  AAPL: '#a7b0bd',
  SPY: '#3b82f6',
};

export function TickerBadge({ symbol, size = 32 }: { symbol: string; size?: number }) {
  const ring = RING[symbol] ?? '#5a6475';
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full bg-bg font-bold tracking-[-0.02em] text-ink"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.36),
        boxShadow: `inset 0 0 0 1.5px ${ring}`,
      }}
    >
      {symbol.slice(0, 2)}
    </span>
  );
}
