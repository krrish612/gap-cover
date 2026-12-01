import { describe, expect, it } from 'vitest';
import { collectRounds, type HistoryOptions } from '../src/history.ts';
import { fakeFeed, id } from './fakes.ts';

const options = (overrides: Partial<HistoryOptions> = {}) => {
  const log: string[] = [];
  let pauses = 0;
  const value: HistoryOptions = {
    maxRounds: 1000,
    batch: 3,
    pause: () => {
      pauses += 1;
      return Promise.resolve();
    },
    log: (line) => log.push(line),
    ...overrides,
  };
  return { value, log, pauses: () => pauses };
};

/** Rounds 1..count of a phase, one hour apart from `start`. */
const run = (phase: bigint, count: number, start: bigint): [bigint, bigint][] =>
  Array.from({ length: count }, (_, i) => [id(BigInt(i + 1), phase), start + BigInt(i) * 3600n]);

describe('collectRounds: one phase', () => {
  it('returns every round, oldest first, reading backwards from the latest', async () => {
    const feed = fakeFeed(run(1n, 7, 1000n));
    const history = await collectRounds(feed, options().value);
    expect(history.rounds.map((r) => r.roundId)).toEqual(run(1n, 7, 0n).map(([roundId]) => roundId));
    expect(feed.reads[0]).toBe(id(6n, 1n));
    expect(history).toMatchObject({ missing: 0, truncated: false });
  });

  it('pauses between batches', async () => {
    const watch = options();
    await collectRounds(fakeFeed(run(1n, 10, 1000n)), watch.value);
    // Nine rounds before the latest, in batches of three.
    expect(watch.pauses()).toBe(2);
  });

  it('stops at --max-rounds, keeping the newest, and says so', async () => {
    const feed = fakeFeed(run(1n, 10, 1000n));
    const history = await collectRounds(feed, options({ maxRounds: 4 }).value);
    expect(history.rounds.map((r) => r.roundId)).toEqual([7n, 8n, 9n, 10n].map((n) => id(n, 1n)));
    expect(history.truncated).toBe(true);
  });

  it('counts missing rounds and zero timestamps and carries on', async () => {
    const rounds = run(1n, 6, 1000n).filter(([roundId]) => roundId !== id(3n, 1n));
    rounds[1] = [id(2n, 1n), 0n];
    const watch = options();
    const history = await collectRounds(fakeFeed(rounds), watch.value);
    expect(history.rounds).toHaveLength(4);
    expect(history.missing).toBe(2);
    expect(watch.log.join()).toContain('2 missing');
  });

  it('works for a feed without phases, such as the mock', async () => {
    const history = await collectRounds(fakeFeed(run(0n, 4, 1000n)), options().value);
    expect(history.rounds).toHaveLength(4);
  });

  it('fails clearly when the latest round cannot be read', async () => {
    await expect(collectRounds(fakeFeed([]), options().value)).rejects.toThrow('latest');
  });

  it('does not hide a failed request', async () => {
    const feed = fakeFeed(run(1n, 4, 1000n));
    feed.round = () => Promise.reject(new Error('rate limited'));
    await expect(collectRounds(feed, options().value)).rejects.toThrow('rate limited');
  });
});

describe('collectRounds: phase changes', () => {
  it('finds the end of an earlier phase and logs the transition', async () => {
    const feed = fakeFeed([...run(1n, 13, 1000n), ...run(2n, 3, 100_000n)]);
    const watch = options();
    const history = await collectRounds(feed, watch.value);
    expect(history.rounds).toHaveLength(16);
    expect(history.rounds.at(12)?.roundId).toBe(id(13n, 1n));
    expect(watch.log.join('\n')).toContain('phase 1 -> 2');
  });

  it('prefers the newer phase where two overlap', async () => {
    // Phase 1 kept publishing for two hours after phase 2 began.
    const feed = fakeFeed([...run(1n, 5, 1000n), ...run(2n, 3, 1000n + 3n * 3600n)]);
    const watch = options();
    const history = await collectRounds(feed, watch.value);
    expect(history.rounds.map((r) => r.roundId)).toEqual([
      id(1n, 1n), id(2n, 1n), id(3n, 1n), id(1n, 2n), id(2n, 2n), id(3n, 2n),
    ]);
    expect(watch.log.join('\n')).toContain('dropped 2');
  });

  it('skips a phase with no rounds', async () => {
    const feed = fakeFeed([...run(1n, 3, 1000n), ...run(3n, 2, 100_000n)]);
    const watch = options();
    const history = await collectRounds(feed, watch.value);
    expect(history.rounds).toHaveLength(5);
    expect(watch.log.join('\n')).toContain('phase 2 has no round 1');
  });
});
