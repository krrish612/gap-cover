import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { custom, encodeFunctionResult, toFunctionSignature, type Abi, type Hex } from 'viem';
import { describe, expect, it } from 'vitest';
import { connectFeed, feedAbi } from '../src/rpc.ts';

const feed = '0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15';
const replies = {
  decimals: encodeFunctionResult({ abi: feedAbi, functionName: 'decimals', result: 8 }),
  description: encodeFunctionResult({ abi: feedAbi, functionName: 'description', result: 'RHNVDA / USD' }),
  round: encodeFunctionResult({
    abi: feedAbi,
    functionName: 'getRoundData',
    result: [11n, 165_00000000n, 100n, 200n, 11n],
  }),
};
/** Function selectors of `decimals()` and `description()`. */
const SELECTORS: Record<string, Hex> = { '0x313ce567': replies.decimals, '0x7284e416': replies.description };

/** `answer` handles round reads; throw from it to fail one. */
function connect(answer: () => Hex = () => replies.round, hasContract = true) {
  const delays: number[] = [];
  let roundReads = 0;
  const transport = custom(
    {
      request: ({ method, params }: { method: string; params?: [{ data: string }] }) =>
        Promise.resolve().then(() => {
          if (method === 'eth_chainId') return '0x1237';
          if (!hasContract) return '0x';
          const fixed = SELECTORS[params?.[0].data.slice(0, 10) ?? ''];
          if (fixed) return fixed;
          roundReads += 1;
          return answer();
        }),
    },
    { retryCount: 0 },
  );
  const source = connectFeed({
    rpcUrl: 'http://127.0.0.1:1',
    feed,
    batch: 1,
    transport,
    sleep: (ms) => {
      delays.push(ms);
      return Promise.resolve();
    },
    log: () => undefined,
  });
  return { source, delays, reads: () => roundReads };
}

const fail = (message: string, code?: number): never => {
  throw Object.assign(new Error(message), code === undefined ? {} : { code, data: '0x' });
};

describe('connectFeed', () => {
  it('reads what the feed is', async () => {
    await expect(connect().source).resolves.toMatchObject({
      chainId: 4663,
      decimals: 8,
      description: 'RHNVDA / USD',
    });
  });

  it('says when there is no feed at the address', async () => {
    await expect(connect(undefined, false).source).rejects.toThrow('no price feed');
  });

  it('decodes a round', async () => {
    const { source } = connect();
    await expect((await source).round(11n)).resolves.toEqual({
      roundId: 11n,
      answer: 165_00000000n,
      updatedAt: 200n,
    });
  });

  it('returns null for a reverted read, without retrying', async () => {
    const subject = connect(() => fail('execution reverted', 3));
    await expect((await subject.source).round(99n)).resolves.toBeNull();
    expect(subject.reads()).toBe(1);
  });

  it('backs off on failed requests and then gives up', async () => {
    const subject = connect(() => fail('429 Too Many Requests'));
    await expect((await subject.source).latest()).rejects.toThrow();
    expect(subject.reads()).toBe(6);
    expect(subject.delays).toEqual([1000, 2000, 4000, 8000, 16000]);
  });

  it('recovers when a retry succeeds', async () => {
    let attempts = 0;
    const subject = connect(() => (++attempts < 3 ? fail('socket hang up') : replies.round));
    await expect((await subject.source).round(11n)).resolves.toMatchObject({ roundId: 11n });
  });
});

describe('the feed ABI', () => {
  it('matches the compiled AggregatorV3Interface', () => {
    const path = join(import.meta.dirname, '../../out/AggregatorV3Interface.sol/AggregatorV3Interface.json');
    const compiled = (JSON.parse(readFileSync(path, 'utf8')) as { abi: Abi }).abi;
    const signatures = (abi: Abi) =>
      abi.flatMap((item) =>
        item.type === 'function'
          ? [`${toFunctionSignature(item)}:${item.outputs.map((o) => o.type).join(',')}`]
          : [],
      );
    for (const signature of signatures(feedAbi)) expect(signatures(compiled)).toContain(signature);
  });
});
