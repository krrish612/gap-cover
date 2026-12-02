import { describe, expect, it } from 'vitest';
import { findSettleRound, type RoundReader } from '@/lib/settle-round';

const PHASE = 1n << 64n;
const weekend = { refRoundId: PHASE + 10n, refUpdatedAt: 1_000n, closeTime: 1_000n + 144_000n };

function reader(rounds: Record<string, { answer: bigint; updatedAt: bigint }>): RoundReader {
  return { round: (id) => Promise.resolve(rounds[id.toString()] ?? null) };
}
const r = (id: bigint, updatedAt: bigint, answer = 100n) => [id.toString(), { answer, updatedAt }] as const;

describe('findSettleRound', () => {
  it('finds the first round at or after the close', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 11n, 50_000n), r(PHASE + 12n, 145_000n, 90n), r(PHASE + 13n, 150_000n)]));
    const out = await findSettleRound(feed, weekend);
    expect(out).toEqual({ kind: 'found', roundId: PHASE + 12n, answer: 90n, updatedAt: 145_000n });
  });
  it('accepts a round exactly at the close', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 11n, 145_000n)]));
    const out = await findSettleRound(feed, weekend);
    expect(out.kind).toBe('found');
  });
  it('waits when the feed has published nothing since the close', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 11n, 50_000n)]));
    expect((await findSettleRound(feed, weekend)).kind).toBe('waiting');
  });
  it('waits when there is no round after the reference at all', async () => {
    expect((await findSettleRound(reader({}), weekend)).kind).toBe('waiting');
  });
  it('treats a zero timestamp as a missing round', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 11n, 0n), r(PHASE + 12n, 0n), r(PHASE + 13n, 0n)]));
    expect((await findSettleRound(feed, weekend)).kind).toBe('waiting');
  });
  it('is blocked when the round before the candidate is missing', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 12n, 145_000n)]));
    const out = await findSettleRound(feed, weekend);
    expect(out.kind).toBe('blocked');
  });
  it('is blocked when the first round after the close is not positive', async () => {
    const feed = reader(Object.fromEntries([r(PHASE + 11n, 145_000n, 0n)]));
    expect((await findSettleRound(feed, weekend)).kind).toBe('blocked');
  });
  it('does not cross into another feed phase', async () => {
    const last = PHASE + 11n;
    const next = 2n << 64n;
    const feed = reader(Object.fromEntries([r(last, 50_000n), r(next, 146_000n)]));
    const out = await findSettleRound(feed, { ...weekend, refRoundId: last });
    expect(out.kind).not.toBe('found');
  });
  it('gives up after the step limit', async () => {
    const rounds: Record<string, { answer: bigint; updatedAt: bigint }> = {};
    for (let i = 1n; i <= 20n; i += 1n) rounds[(PHASE + 10n + i).toString()] = { answer: 100n, updatedAt: 1_000n + i };
    const out = await findSettleRound(reader(rounds), weekend, 5);
    expect(out.kind).toBe('blocked');
  });
});
