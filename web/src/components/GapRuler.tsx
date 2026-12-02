import { strikeShort } from '@/lib/format';

/** Position on the ruler: -12% at the left edge, +8% at the right. */
const MIN = -1200;
const MAX = 800;
const place = (bps: number): number => ((Math.min(MAX, Math.max(MIN, bps)) - MIN) / (MAX - MIN)) * 100;

/**
 * Shows where each strike sits against Friday's price. The list beside it holds the same
 * facts, so the ruler is a picture only.
 */
export function GapRuler({ strikes }: { strikes: readonly { strikeBps: number; oddsBps: number }[] }) {
  return (
    <div aria-hidden="true" className="relative mt-2 h-14 select-none">
      <div className="absolute left-0 right-0 top-5 h-1 rounded bg-line" />
      <div className="absolute top-2 h-7 w-0.5 bg-ink" style={{ left: `${place(0)}%` }} />
      <span className="absolute top-[34px] -translate-x-1/2 text-xs font-semibold" style={{ left: `${place(0)}%` }}>
        Friday
      </span>
      {strikes.map((s) => (
        <div key={s.strikeBps} className="absolute top-0 -translate-x-1/2" style={{ left: `${place(s.strikeBps)}%` }}>
          <div
            className={`mx-auto h-3 w-3 rounded-full ${s.strikeBps < 0 ? 'bg-no' : 'bg-yes'}`}
            style={{ marginTop: 14, opacity: s.oddsBps === 0 ? 0.45 : 1 }}
          />
          <span className="absolute left-1/2 top-[34px] -translate-x-1/2 text-xs text-muted">{strikeShort(s.strikeBps)}</span>
        </div>
      ))}
    </div>
  );
}
