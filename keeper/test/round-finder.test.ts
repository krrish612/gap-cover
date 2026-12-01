import { describe, expect, it } from 'vitest';
import { findSettlementRound, type FindResult } from '../src/round-finder.ts';
import type { FeedReader } from '../src/types.ts';
import { CLOSE, REF_TIME, fakeFeed, roundId, weekend } from './fakes.ts';

const id = roundId;
const MAX = 100;

function found(result: FindResult): bigint {
  if (result.kind !== 'found') throw new Error(`expected a round, got ${result.kind}: ${result.reason}`);
  return result.roundId;
}

function blockedReason(result: FindResult): string {
  if (result.kind !== 'blocked') throw new Error(`expected blocked, got ${result.kind}`);
  return `${result.reason} | ${result.warnings.join(' | ')}`;
}

describe('findSettlementRound: backward walk', () => {
  it('walks back from the latest round to the first one after the close', async () => {
    const feed = fakeFeed([
      [id(10n), REF_TIME],
      [id(11n), CLOSE + 10n, 165_00000000n],
      [id(12n), CLOSE + 20n],
      [id(13n), CLOSE + 30n],
    ]);
    const result = await findSettlementRound(feed, weekend(), MAX);
    expect(result).toMatchObject({
      kind: 'found',
      roundId: id(11n),
      answer: 165_00000000n,
      updatedAt: CLOSE + 10n,
      warnings: [],
    });
    expect(feed.latestReads).toBe(1);
    expect(feed.reads).toEqual([id(12n), id(11n), id(10n)]);
  });

  it('accepts a round updated exactly at the close', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE - 1n], [id(12n), CLOSE], [id(13n), CLOSE + 1n]]);
    expect(found(await findSettlementRound(feed, weekend(), MAX))).toBe(id(12n));
  });

  it('treats a previous round exactly at the close as after it', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE], [id(12n), CLOSE + 1n]]);
    expect(found(await findSettlementRound(feed, weekend(), MAX))).toBe(id(11n));
  });

  it('waits while the latest round is still before the close', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE - 1n]]);
    const result = await findSettlementRound(feed, weekend(), MAX);
    expect(result).toMatchObject({ kind: 'waiting', warnings: [] });
    expect(feed.reads).toEqual([]);
  });

  it('skips a gap above the boundary, with a warning', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE + 1n], [id(13n), CLOSE + 3n]]);
    const result = await findSettlementRound(feed, weekend(), MAX);
    expect(found(result)).toBe(id(11n));
    expect(result.warnings.join()).toContain('missing');
  });
});

describe('findSettlementRound: unusable data', () => {
  it('is blocked when the round before the first post-close round is missing', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(12n), CLOSE + 1n], [id(13n), CLOSE + 2n]]);
    expect(blockedReason(await findSettlementRound(feed, weekend(), MAX))).toContain('missing');
  });

  it('treats a zero timestamp as missing, never as before the close', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), 0n], [id(12n), CLOSE + 1n]]);
    expect(blockedReason(await findSettlementRound(feed, weekend(), MAX))).toContain('missing');
  });

  it('rejects a previous round older than the reference', async () => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), REF_TIME - 1n], [id(12n), CLOSE + 1n]]);
    expect(blockedReason(await findSettlementRound(feed, weekend(), MAX))).toContain('older than the reference');
  });

  it.each([0n, -1n])('rejects a first post-close price of %s without taking a later one', async (answer) => {
    const feed = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE + 1n, answer], [id(12n), CLOSE + 2n]]);
    expect(blockedReason(await findSettlementRound(feed, weekend(), MAX))).toContain('not positive');
  });

  it('is blocked, not crashed, when the latest round cannot be read', async () => {
    expect(blockedReason(await findSettlementRound(fakeFeed([]), weekend(), MAX))).toContain('latest');
  });

  it('lets a failed request through instead of calling the round missing', async () => {
    const working = fakeFeed([[id(10n), REF_TIME], [id(11n), CLOSE + 1n], [id(12n), CLOSE + 2n]]);
    const feed: FeedReader = {
      latestRound: () => working.latestRound(),
      round: () => Promise.reject(new Error('connection reset')),
    };
    await expect(findSettlementRound(feed, weekend(), MAX)).rejects.toThrow('connection reset');
  });
});

describe('findSettlementRound: phase jumps', () => {
  const ref = weekend({ refRoundId: id(10n, 1n) });

  it('finds the round in the reference phase after the feed moved to a new one', async () => {
    const feed = fakeFeed([
      [id(10n, 1n), REF_TIME],
      [id(11n, 1n), CLOSE + 5n],
      [id(12n, 1n), CLOSE + 9n],
      // The new phase holds its own earlier "first round after close", which cannot settle.
      [id(1n, 2n), CLOSE - 5n],
      [id(2n, 2n), CLOSE + 1n],
    ]);
    const result = await findSettlementRound(feed, ref, MAX);
    expect(found(result)).toBe(id(11n, 1n));
    expect(result.warnings.join()).toContain('phase');
  });

  it('is blocked with a warning when the old phase has nothing after the close', async () => {
    const feed = fakeFeed([[id(10n, 1n), REF_TIME], [id(1n, 2n), CLOSE + 1n]]);
    const reason = blockedReason(await findSettlementRound(feed, ref, MAX));
    expect(reason).toContain('phase');
    expect(reason).toContain('void');
  });

  it('is blocked, with no round reads, when the latest round is in an earlier phase', async () => {
    const feed = fakeFeed([[id(10n, 1n), REF_TIME]]);
    const result = await findSettlementRound(feed, weekend({ refRoundId: id(10n, 2n) }), MAX);
    expect(blockedReason(result)).toContain('phase');
    expect(feed.reads).toEqual([]);
  });
});

describe('findSettlementRound: bounded walk', () => {
  const many = (): [bigint, bigint][] => [
    [id(10n), REF_TIME],
    [id(11n), CLOSE + 1n],
    ...Array.from({ length: 50 }, (_, i): [bigint, bigint] => [id(12n + BigInt(i)), CLOSE + 2n + BigInt(i)]),
  ];

  it('stops walking back at the limit and searches forward from the reference round', async () => {
    const feed = fakeFeed(many());
    const result = await findSettlementRound(feed, weekend(), 5);
    expect(found(result)).toBe(id(11n));
    expect(result.warnings.join()).toContain('forward');
    expect(feed.reads.length).toBeLessThanOrEqual(5 + 3);
  });

  it('is blocked when neither direction reaches the boundary within the limit', async () => {
    const quietWeekend: [bigint, bigint][] = Array.from({ length: 20 }, (_, i) => [
      id(11n + BigInt(i)),
      REF_TIME + 1n + BigInt(i),
    ]);
    const feed = fakeFeed([[id(10n), REF_TIME], ...quietWeekend, ...many().slice(1).map(
      ([round, time]): [bigint, bigint] => [round + 20n, time],
    )]);
    expect(blockedReason(await findSettlementRound(feed, weekend(), 5))).toContain('MAX_ROUND_WALK');
  });
});
