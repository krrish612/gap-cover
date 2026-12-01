import type { Address, Hex } from 'viem';
import { describe, expect, it } from 'vitest';
import type { Mode } from '../src/cli.ts';
import { runKeeper, type Action, type KeeperChain } from '../src/runner.ts';
import type { AssetState, FeedReader, WeekendState } from '../src/types.ts';
import { PRICE, fakeFeed, roundId, weekend } from './fakes.ts';

const HOUR = 3600n;
const DAY = 24n * HOUR;
/** Friday 4 December 2026, 20:30 New York time: inside the opening window. */
const NOW = BigInt(Date.parse('2026-12-05T01:30:00Z') / 1000);
const WALLET: Address = '0xabababababababababababababababababababab';
const OTHER: Address = '0x2222222222222222222222222222222222222222';
const feedAddress = (n: number): Address => `0x${String(n).repeat(40)}`;

interface Stock {
  asset: AssetState;
  feed: FeedReader;
  weekend?: WeekendState;
}

/** An open weekend that closed `age` ago, with one round after the close if `settleable`. */
function openStock(n: number, age: bigint, settleable: boolean): Stock {
  const closeTime = NOW - age;
  const refUpdatedAt = closeTime - 40n * HOUR;
  const state = weekend({ weekendId: BigInt(n), assetId: BigInt(n), closeTime, refUpdatedAt });
  const rounds: [bigint, bigint][] = [[roundId(10n), refUpdatedAt]];
  if (settleable) rounds.push([roundId(11n), closeTime + 10n]);
  return {
    asset: { assetId: BigInt(n), symbol: `S${n}`, feed: feedAddress(n), active: true, openWeekendId: BigInt(n) },
    feed: fakeFeed(rounds),
    weekend: state,
  };
}

/** No open weekend; the latest price is `age` old. */
function idleStock(n: number, age = HOUR): Stock {
  return {
    asset: { assetId: BigInt(n), symbol: `S${n}`, feed: feedAddress(n), active: true, openWeekendId: 0n },
    feed: fakeFeed([[roundId(5n), NOW - age, PRICE]]),
  };
}

const brokenFeed: FeedReader = {
  latestRound: () => Promise.reject(new Error('connection reset')),
  round: () => Promise.reject(new Error('connection reset')),
};

interface Setup {
  mode?: Mode;
  dryRun?: boolean;
  now?: bigint;
  keeper?: Address;
  revert?: (action: Action) => string | null;
  send?: (action: Action) => Promise<{ hash: Hex; success: boolean }>;
}

async function run(stocks: Stock[], setup: Setup = {}) {
  const simulated: Action[] = [];
  const sent: Action[] = [];
  const lines: string[] = [];
  const chain: KeeperChain = {
    now: () => Promise.resolve(setup.now ?? NOW),
    rules: () => Promise.resolve({ minPause: 40n * HOUR, voidAfter: 7n * DAY, forceVoidAfter: 14n * DAY }),
    roles: () => Promise.resolve({ owner: OTHER, keeper: setup.keeper ?? WALLET }),
    assets: () => Promise.resolve(stocks.map((stock) => stock.asset)),
    weekend: (id) => {
      const state = stocks.find((stock) => stock.weekend?.weekendId === id)?.weekend;
      return state ? Promise.resolve(state) : Promise.reject(new Error(`no weekend ${id}`));
    },
    feed: (address) => {
      const stock = stocks.find((candidate) => candidate.asset.feed === address);
      if (!stock) throw new Error('unknown feed');
      return stock.feed;
    },
    simulate: (action) => {
      simulated.push(action);
      return Promise.resolve(setup.revert?.(action) ?? null);
    },
    send: (action) => {
      sent.push(action);
      return setup.send?.(action) ?? Promise.resolve({ hash: '0xabc', success: true });
    },
  };
  const result = await runKeeper({
    chain,
    wallet: WALLET,
    mode: setup.mode ?? 'auto',
    dryRun: setup.dryRun ?? false,
    maxRoundWalk: 100,
    log: {
      info: (line) => lines.push(`info ${line}`),
      warn: (line) => lines.push(`warn ${line}`),
      error: (line) => lines.push(`error ${line}`),
    },
  });
  const types = (actions: Action[]) => actions.map((action) => action.type);
  return { ...result, simulated, sent, output: lines.join('\n'), types };
}

/** One of each: settle weekend 1, void weekend 2, open asset 3. */
const mixed = (): Stock[] => [openStock(1, 5n * DAY, true), openStock(2, 8n * DAY, false), idleStock(3)];

describe('dry run', () => {
  it('logs every planned action with its parameters and sends nothing', async () => {
    const result = await run(mixed(), { dryRun: true });
    expect(result.sent).toEqual([]);
    expect(result.errors).toBe(0);
    expect(result.types(result.actions)).toEqual(['settle', 'void', 'open']);
    expect(result.output).toContain(`DRY RUN, not sent: settle(weekendId=1, roundId=11) [S1]`);
    expect(result.output).toContain('DRY RUN, not sent: voidWeekend(weekendId=2) [S2, quiet feed]');
    expect(result.output).toContain('DRY RUN, not sent: openWeekend(assetId=3) [S3]');
  });

  it('plans an opening that depends on a planned settlement without simulating it', async () => {
    // Settles on a price from an hour ago, which can then open the next weekend.
    const stock = openStock(1, HOUR + 10n, true);
    const feed = fakeFeed([[roundId(10n), NOW - 41n * HOUR - 10n], [roundId(11n), NOW - HOUR]]);
    const result = await run([{ ...stock, feed }], { dryRun: true });
    expect(result.types(result.actions)).toEqual(['settle', 'open']);
    expect(result.types(result.simulated)).toEqual(['settle']);
    expect(result.sent).toEqual([]);
  });

  it('reports a call that would revert, as an error', async () => {
    const result = await run([idleStock(1)], { dryRun: true, revert: () => 'BadStrikes' });
    expect(result.errors).toBe(1);
    expect(result.actions).toEqual([]);
    expect(result.output).toContain('BadStrikes');
  });
});

describe('live run', () => {
  it('sends settle, then void, then open', async () => {
    const result = await run(mixed());
    expect(result.types(result.sent)).toEqual(['settle', 'void', 'open']);
    expect(result.sent[0]).toMatchObject({ weekendId: 1n, roundId: roundId(11n) });
    expect(result.sent[1]).toMatchObject({ weekendId: 2n, path: 'quiet' });
    expect(result.errors).toBe(0);
  });

  it.each([
    ['settle', ['settle']],
    ['void', ['void']],
    ['open', ['open']],
  ] as [Mode, string[]][])('--mode=%s does only that', async (mode, expected) => {
    const result = await run(mixed(), { mode });
    expect(result.types(result.sent)).toEqual(expected);
  });

  it('neither settles nor reads the feed while trading is open', async () => {
    const stock = openStock(1, -HOUR, false);
    const feed = fakeFeed([]);
    const result = await run([{ ...stock, feed }], { mode: 'settle' });
    expect(result.sent).toEqual([]);
    expect(feed.latestReads).toBe(0);
    expect(result.errors).toBe(0);
  });

  it('does not open, or read the price, outside the window', async () => {
    const monday = BigInt(Date.parse('2026-12-07T15:00:00Z') / 1000);
    const stock = idleStock(1);
    const feed = fakeFeed([[roundId(5n), monday - HOUR]]);
    const result = await run([{ ...stock, feed }], { now: monday });
    expect(result.sent).toEqual([]);
    expect(feed.latestReads).toBe(0);
    expect(result.output).toContain('window');
  });

  it('skips a stale price with a warning (O-06)', async () => {
    const result = await run([idleStock(1, 41n * HOUR)]);
    expect(result.sent).toEqual([]);
    expect(result.output).toMatch(/warn .*stale/);
  });

  it('fails loudly when the wallet may not open', async () => {
    const result = await run([idleStock(1), openStock(2, 5n * DAY, true)], { keeper: OTHER });
    // Anyone can settle, so that still happens.
    expect(result.types(result.sent)).toEqual(['settle']);
    expect(result.errors).toBeGreaterThan(0);
    expect(result.output).toContain('neither the owner nor the keeper');
  });

  it('compares addresses without regard to case', async () => {
    const result = await run([idleStock(1)], { keeper: WALLET.toUpperCase().replace('0X', '0x') as Address });
    expect(result.types(result.sent)).toEqual(['open']);
  });
});

describe('after 14 days', () => {
  it('settles a result that can still be proved, instead of voiding it', async () => {
    const result = await run([openStock(1, 15n * DAY, true)]);
    expect(result.types(result.sent)).toEqual(['settle']);
  });

  it('forces the void with --mode=void even then', async () => {
    const result = await run([openStock(1, 15n * DAY, true)], { mode: 'void' });
    expect(result.sent).toEqual([expect.objectContaining({ type: 'void', path: 'forced' })]);
  });

  it('forces the void when the feed cannot be read at all', async () => {
    const stock = openStock(1, 15n * DAY, false);
    const result = await run([{ ...stock, feed: brokenFeed }]);
    expect(result.sent).toEqual([expect.objectContaining({ type: 'void', path: 'forced' })]);
    // The failed settlement check, and the price that cannot be read for the next opening.
    expect(result.errors).toBe(2);
  });
});

describe('failures', () => {
  it.each([
    ['settle', 'WeekendNotOpen'],
    ['open', 'AlreadyOpen'],
  ])('treats a %s that someone else already did as a skip', async (mode, reason) => {
    const result = await run(mixed(), { mode: mode as Mode, revert: () => reason });
    expect(result.sent).toEqual([]);
    expect(result.errors).toBe(0);
    expect(result.output).toContain(reason);
  });

  it('does not send a call that would revert', async () => {
    const result = await run(mixed(), { mode: 'settle', revert: () => 'NotFirstRoundAfterClose' });
    expect(result.sent).toEqual([]);
    expect(result.errors).toBe(1);
  });

  it('carries on with the other stocks when one feed fails', async () => {
    const broken = { ...openStock(1, 5n * DAY, true), feed: brokenFeed };
    const result = await run([broken, openStock(2, 5n * DAY, true), idleStock(3)]);
    expect(result.types(result.sent)).toEqual(['settle', 'open']);
    expect(result.errors).toBe(1);
    expect(result.output).toContain('S1');
    expect(result.output).toContain('connection reset');
  });

  it('counts a mined but reverted transaction as an error', async () => {
    const result = await run([openStock(1, 5n * DAY, true)], {
      send: () => Promise.resolve({ hash: '0xdead', success: false }),
    });
    expect(result.errors).toBe(1);
    expect(result.output).toContain('0xdead');
  });

  it('counts a send that throws and continues, without resending', async () => {
    const result = await run([openStock(1, 5n * DAY, true), openStock(2, 5n * DAY, true)], {
      mode: 'settle',
      send: () => Promise.reject(new Error('nonce too low')),
    });
    expect(result.sent).toHaveLength(2);
    expect(result.errors).toBe(2);
  });
});
