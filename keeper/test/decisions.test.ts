import { describe, expect, it } from 'vitest';
import { decideOpen, decideVoid, type OpenInput } from '../src/decisions.ts';
import type { FeedReader } from '../src/types.ts';
import { CLOSE, PRICE, REF_TIME, fakeFeed, roundId, weekend } from './fakes.ts';

const HOUR = 3600n;
const DAY = 24n * HOUR;
const rules = { minPause: 40n * HOUR, voidAfter: 7n * DAY, forceVoidAfter: 14n * DAY };
const at = (iso: string): bigint => BigInt(Date.parse(iso) / 1000);

/** Friday 4 December 2026, 20:30 New York time, with a price from 19:59. */
const NOW = at('2026-12-05T01:30:00Z');
const FRIDAY_PRICE_TIME = at('2026-12-05T00:59:00Z');

function openInput(overrides: Partial<OpenInput> = {}): OpenInput {
  return {
    now: NOW,
    minPause: rules.minPause,
    active: true,
    openWeekendId: 0n,
    isOpener: true,
    latest: { roundId: roundId(5n), answer: PRICE, updatedAt: FRIDAY_PRICE_TIME },
    ...overrides,
  };
}

const priced = (updatedAt: bigint, answer = PRICE): Partial<OpenInput> => ({
  latest: { roundId: roundId(5n), answer, updatedAt },
});

describe('decideOpen', () => {
  it('opens after Friday 20:00 with a fresh price', () => {
    expect(decideOpen(openInput())).toEqual({ kind: 'act' });
  });

  it.each([
    ['inactive asset', { active: false }, 'info', 'not active'],
    ['weekend already open', { openWeekendId: 3n }, 'info', 'already open'],
    ['wallet that may not open', { isOpener: false }, 'error', 'neither the owner nor the keeper'],
    ['unreadable price', { latest: null }, 'warn', 'cannot be read'],
    ['zero price', priced(FRIDAY_PRICE_TIME, 0n), 'warn', 'not positive'],
    ['negative price', priced(FRIDAY_PRICE_TIME, -1n), 'warn', 'not positive'],
    ['zero timestamp', priced(0n), 'warn', 'no update time'],
  ])('skips a %s', (_label, overrides, level, reason) => {
    const decision = decideOpen(openInput(overrides));
    expect(decision).toMatchObject({ kind: 'skip', level });
    expect(decision.kind === 'skip' && decision.reason).toContain(reason);
  });

  it.each([
    ['Thursday evening', '2026-12-04T01:30:00Z'],
    ['Friday before 20:00', '2026-12-05T00:59:59Z'],
    ['Sunday after 20:00', '2026-12-07T01:30:00Z'],
  ])('does nothing on %s', (_label, iso) => {
    const now = at(iso);
    const decision = decideOpen(openInput({ now, ...priced(now - 60n) }));
    expect(decision).toMatchObject({ kind: 'skip', level: 'info' });
    expect(decision.kind === 'skip' && decision.reason).toContain('window');
  });

  // Audit finding O-06: the contract needs now < updatedAt + minPause.
  it.each([
    ['exactly 40 hours old', NOW - rules.minPause],
    ['older than 40 hours', NOW - rules.minPause - DAY],
  ])('skips a price %s', (_label, updatedAt) => {
    const decision = decideOpen(openInput(priced(updatedAt)));
    expect(decision).toMatchObject({ kind: 'skip', level: 'warn' });
    expect(decision.kind === 'skip' && decision.reason).toContain('stale');
  });

  it('opens with a price one second short of 40 hours old', () => {
    expect(decideOpen(openInput(priced(NOW - rules.minPause + 1n)))).toEqual({ kind: 'act' });
  });

  // A price published during the weekend would keep trading open past Sunday 20:00.
  it.each([
    ['published on Saturday', '2026-12-05T15:00:00Z', '2026-12-05T15:05:00Z'],
    ['from Sunday settlement', '2026-12-06T18:00:00Z', '2026-12-06T18:05:00Z'],
  ])('refuses a price %s', (_label, priceTime, now) => {
    const decision = decideOpen(openInput({ now: at(now), ...priced(at(priceTime)) }));
    expect(decision).toMatchObject({ kind: 'skip', level: 'warn' });
    expect(decision.kind === 'skip' && decision.reason).toContain('reopens');
  });
});

describe('decideVoid', () => {
  const quietFeed = (): ReturnType<typeof fakeFeed> => fakeFeed([[roundId(11n), CLOSE - 1n]]);
  const decide = (now: bigint, feed: FeedReader, state = weekend()) =>
    decideVoid({ now, rules, weekend: state, feed });

  it.each([
    ['before the close', CLOSE - 1n],
    ['one day after the close', CLOSE + DAY],
    ['exactly 7 days after the close', CLOSE + rules.voidAfter],
  ])('does nothing %s, without reading the feed', async (_label, now) => {
    const feed = quietFeed();
    await expect(decide(now, feed)).resolves.toMatchObject({ kind: 'skip', level: 'info' });
    expect(feed.latestReads).toBe(0);
  });

  it('voids a quiet feed one second after 7 days', async () => {
    await expect(decide(CLOSE + rules.voidAfter + 1n, quietFeed())).resolves.toEqual({
      kind: 'act',
      path: 'quiet',
    });
  });

  it('counts the reference round itself as quiet', async () => {
    const feed = fakeFeed([[roundId(10n), REF_TIME]]);
    await expect(decide(CLOSE + 8n * DAY, feed)).resolves.toMatchObject({ kind: 'act' });
  });

  it.each([
    ['an update exactly at the close', [[roundId(11n), CLOSE]]],
    ['an update after the close', [[roundId(11n), CLOSE + 1n]]],
    ['data older than the reference', [[roundId(11n), REF_TIME - 1n]]],
    ['a zero timestamp', [[roundId(11n), 0n]]],
    ['a new phase', [[roundId(1n, 1n), CLOSE - 1n]]],
    ['a latest round that cannot be read', []],
  ] as [string, [bigint, bigint][]][])(
    'does not call the feed quiet with %s',
    async (_label, rounds) => {
      const decision = await decide(CLOSE + 8n * DAY, fakeFeed(rounds));
      expect(decision).toMatchObject({ kind: 'skip', level: 'warn' });
    },
  );

  it('still requires a quiet feed exactly 14 days after the close', async () => {
    const feed = fakeFeed([[roundId(11n), CLOSE + 1n]]);
    await expect(decide(CLOSE + rules.forceVoidAfter, feed)).resolves.toMatchObject({ kind: 'skip' });
    expect(feed.latestReads).toBe(1);
  });

  it('forces the void after 14 days without touching a broken feed', async () => {
    const feed: FeedReader = {
      latestRound: () => Promise.reject(new Error('feed is broken')),
      round: () => Promise.reject(new Error('feed is broken')),
    };
    await expect(decide(CLOSE + rules.forceVoidAfter + 1n, feed)).resolves.toEqual({
      kind: 'act',
      path: 'forced',
    });
  });

  it('leaves a settled weekend alone', async () => {
    const decision = await decide(CLOSE + 30n * DAY, quietFeed(), weekend({ status: 1 }));
    expect(decision).toMatchObject({ kind: 'skip', level: 'info' });
  });
});
