import { custom, encodeErrorResult, encodeFunctionResult, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { feedAbi, marketAbi } from '../src/abi.ts';
import { connectChain } from '../src/chain.ts';
import { ConfigError } from '../src/config.ts';

const market = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const feed = '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0';

interface Node {
  chainId?: number;
  code?: Hex;
  /** Answers each `eth_call`; throw to fail it. */
  call?: () => Hex;
}

function connect(node: Node = {}, expectedChainId?: number) {
  const calls: string[] = [];
  const delays: number[] = [];
  const transport = custom(
    {
      request: ({ method }: { method: string }) => {
        calls.push(method);
        return Promise.resolve().then(() => {
          if (method === 'eth_chainId') return `0x${(node.chainId ?? 31337).toString(16)}`;
          if (method === 'eth_getCode') return node.code ?? '0x6000';
          if (method === 'eth_call' && node.call) return node.call();
          throw new Error(`unexpected ${method}`);
        });
      },
    },
    { retryCount: 0 },
  );
  const chain = connectChain({
    rpcUrl: 'http://127.0.0.1:1',
    market,
    account: privateKeyToAccount(generatePrivateKey()),
    expectedChainId,
    transport,
    sleep: (ms) => {
      delays.push(ms);
      return Promise.resolve();
    },
  });
  const ethCalls = () => calls.filter((method) => method === 'eth_call').length;
  return { chain, calls, delays, ethCalls };
}

/** How a node reports a reverted call. */
function revert(data: Hex): () => never {
  return () => {
    throw Object.assign(new Error('execution reverted'), { code: 3, data });
  };
}

const round = encodeFunctionResult({
  abi: feedAbi,
  functionName: 'getRoundData',
  result: [11n, 165_00000000n, 100n, 200n, 11n],
});
const outage = (): never => {
  throw new Error('socket hang up');
};

describe('connectChain', () => {
  it.each([31337, 46630, 421614])('accepts test network %s', async (chainId) => {
    await expect(connect({ chainId }).chain).resolves.toMatchObject({ chainId });
  });

  it.each([1, 42161, 4663])('refuses chain %s before reading anything else', async (chainId) => {
    const subject = connect({ chainId });
    await expect(subject.chain).rejects.toThrow('test networks only');
    expect(subject.calls).toEqual(['eth_chainId']);
  });

  it('refuses a node on a different chain from CHAIN_ID', async () => {
    await expect(connect({ chainId: 421614 }, 46630).chain).rejects.toThrow(ConfigError);
  });

  it('refuses an address with no contract', async () => {
    await expect(connect({ code: '0x' }).chain).rejects.toThrow('no contract');
  });
});

describe('feed reads', () => {
  it('decodes a round', async () => {
    const chain = await connect({ call: () => round }).chain;
    await expect(chain.feed(feed).round(11n)).resolves.toEqual({
      roundId: 11n,
      answer: 165_00000000n,
      updatedAt: 200n,
    });
  });

  it('returns null for a reverted read, without retrying', async () => {
    const data = encodeErrorResult({ abi: feedAbi, errorName: 'NoDataPresent' });
    const subject = connect({ call: revert(data) });
    await expect((await subject.chain).feed(feed).round(99n)).resolves.toBeNull();
    expect(subject.ethCalls()).toBe(1);
  });

  it('retries a failed request with backoff, then throws rather than answering null', async () => {
    const subject = connect({ call: outage });
    await expect((await subject.chain).feed(feed).latestRound()).rejects.toThrow();
    expect(subject.ethCalls()).toBe(4);
    expect(subject.delays).toEqual([500, 1000, 2000]);
  });

  it('recovers when a retry succeeds', async () => {
    let attempts = 0;
    const subject = connect({ call: () => (++attempts < 3 ? outage() : round) });
    await expect((await subject.chain).feed(feed).round(11n)).resolves.toMatchObject({ roundId: 11n });
  });

  it('does not take an empty reply for a missing round', async () => {
    const chain = await connect({ call: () => '0x' }).chain;
    await expect(chain.feed(feed).round(11n)).rejects.toThrow();
  });
});

describe('simulate', () => {
  const action = { type: 'settle', weekendId: 1n, roundId: 2n, symbol: 'NVDA' } as const;

  it('names the error a call would revert with', async () => {
    const data = encodeErrorResult({ abi: marketAbi, errorName: 'WeekendNotOpen' });
    const chain = await connect({ call: revert(data) }).chain;
    await expect(chain.simulate(action)).resolves.toBe('WeekendNotOpen');
  });

  it('returns null for a call that would succeed', async () => {
    const chain = await connect({ call: () => '0x' }).chain;
    await expect(chain.simulate(action)).resolves.toBeNull();
  });

  it('throws when the request fails', async () => {
    const chain = await connect({ call: outage }).chain;
    await expect(chain.simulate(action)).rejects.toThrow();
  });
});
