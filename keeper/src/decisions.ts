import { isOpenWindow } from './ny-time.ts';
import {
  STATUS,
  phaseOf,
  type FeedReader,
  type RoundData,
  type Rules,
  type WeekendState,
} from './types.ts';

export interface Skip {
  kind: 'skip';
  level: 'info' | 'warn' | 'error';
  reason: string;
}

export type OpenDecision = { kind: 'act' } | Skip;
export type VoidDecision = { kind: 'act'; path: 'quiet' | 'forced' } | Skip;

export interface OpenInput {
  now: bigint;
  minPause: bigint;
  active: boolean;
  openWeekendId: bigint;
  /** The wallet is the market's owner or keeper. */
  isOpener: boolean;
  latest: RoundData | null;
}

export interface VoidInput {
  now: bigint;
  rules: Rules;
  weekend: WeekendState;
  feed: FeedReader;
}

function skip(level: Skip['level'], reason: string): Skip {
  return { kind: 'skip', level, reason };
}

export function decideOpen(input: OpenInput): OpenDecision {
  const { now, minPause, latest } = input;
  if (!input.active) return skip('info', 'the asset is not active');
  if (input.openWeekendId !== 0n) {
    return skip('info', `weekend ${input.openWeekendId} is already open`);
  }
  if (!isOpenWindow(now)) {
    return skip('info', 'outside the opening window (Friday 20:00 to Sunday 20:00 New York time)');
  }
  if (!input.isOpener) return skip('error', 'this wallet is neither the owner nor the keeper');
  if (!latest) return skip('warn', 'the latest price cannot be read');
  if (latest.updatedAt === 0n) return skip('warn', 'the latest price has no update time');
  if (latest.answer <= 0n) return skip('warn', 'the latest price is not positive');
  const closeTime = latest.updatedAt + minPause;
  // The contract reverts TradingClosed unless now < closeTime (audit finding O-06).
  if (now >= closeTime) {
    return skip('warn', 'the latest price is stale: trading would already be closed');
  }
  // The caller is trusted to open on Friday's price, so trading must end before the restart.
  if (!isOpenWindow(closeTime)) {
    return skip(
      'warn',
      "the latest price is not Friday's close: trading would still be open when the market reopens",
    );
  }
  return { kind: 'act' };
}

/** Mirrors `voidWeekend`: a quiet feed after `voidAfter`, anything after `forceVoidAfter`. */
export async function decideVoid(input: VoidInput): Promise<VoidDecision> {
  const { now, rules, weekend, feed } = input;
  if (weekend.status !== STATUS.open) return skip('info', 'the weekend is not open');
  if (now <= weekend.closeTime + rules.voidAfter) return skip('info', 'too early to void');
  // The forced path must not depend on the feed.
  if (now > weekend.closeTime + rules.forceVoidAfter) return { kind: 'act', path: 'forced' };

  const notQuiet = (why: string): Skip =>
    skip('warn', `cannot void yet, the feed is not provably quiet: ${why}`);
  const latest = await feed.latestRound();
  if (!latest) return notQuiet('the latest round cannot be read');
  if (phaseOf(latest.roundId) !== phaseOf(weekend.refRoundId)) {
    return notQuiet('it moved to another phase');
  }
  if (latest.updatedAt < weekend.refUpdatedAt) {
    return notQuiet('its latest data is older than the reference');
  }
  if (latest.updatedAt >= weekend.closeTime) return notQuiet('it has updated since the close');
  return { kind: 'act', path: 'quiet' };
}
