import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  createPublicClient,
  http,
  parseAbi,
  type Address,
  type Transport,
} from 'viem';
import type { Round, RoundSource } from './history.ts';
import { describeError } from './redact.ts';

export const feedAbi = parseAbi([
  'function decimals() view returns (uint8)',
  'function description() view returns (string)',
  'function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)',
  'function getRoundData(uint80 _roundId) view returns (uint80, int256, uint256, uint256, uint80)',
]);

/** Six tries with doubling waits (1 s to 16 s) ride out a public node's rate limit. */
const ATTEMPTS = 6;
const BASE_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 20_000;

export interface ConnectOptions {
  rpcUrl: string;
  feed: Address;
  batch: number;
  log: (line: string) => void;
  /** Tests replace the network and the clock used between retries. */
  transport?: Transport;
  sleep?: (ms: number) => Promise<void>;
}

export interface Feed extends RoundSource {
  chainId: number;
  decimals: number;
  description: string;
}

const causedBy = (error: unknown, kind: abstract new (...args: never[]) => Error): boolean =>
  error instanceof BaseError && error.walk((inner) => inner instanceof kind) !== null;
const isRevert = (error: unknown): boolean => causedBy(error, ContractFunctionRevertedError);
const isEmpty = (error: unknown): boolean => causedBy(error, ContractFunctionZeroDataError);

export async function connectFeed(options: ConnectOptions): Promise<Feed> {
  const { rpcUrl, feed, batch, log } = options;
  const sleep = options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  // Reads made in the same tick travel in one request. Retries are counted here only.
  const transport =
    options.transport ??
    http(rpcUrl, {
      retryCount: 0,
      timeout: REQUEST_TIMEOUT_MS,
      batch: batch > 1 ? { batchSize: batch, wait: 0 } : false,
    });
  const client = createPublicClient({ transport });
  const target = { address: feed, abi: feedAbi } as const;

  /** Retries failed requests. A revert or an empty reply is an answer, not a failure. */
  const read = async <T>(task: () => Promise<T>): Promise<T> => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await task();
      } catch (error) {
        if (attempt >= ATTEMPTS || isRevert(error) || isEmpty(error)) throw error;
        const wait = BASE_DELAY_MS * 2 ** (attempt - 1);
        if (attempt === 3) log(`a request keeps failing (${describeError(error)}), backing off`);
        await sleep(wait);
      }
    }
  };

  const roundOrNull = async (
    task: () => Promise<readonly [bigint, bigint, bigint, bigint, bigint]>,
  ): Promise<Round | null> => {
    try {
      const [roundId, answer, , updatedAt] = await read(task);
      return { roundId, answer, updatedAt };
    } catch (error) {
      if (isRevert(error)) return null;
      throw error;
    }
  };

  const chainId = await read(() => client.getChainId());
  const about = async () => ({
    decimals: await read(() => client.readContract({ ...target, functionName: 'decimals' })),
    description: await read(() => client.readContract({ ...target, functionName: 'description' })),
  });
  const { decimals, description } = await about().catch((error: unknown) => {
    if (isRevert(error) || isEmpty(error)) {
      throw new Error(`there is no price feed at --feed on chain ${chainId}`);
    }
    throw error;
  });

  return {
    chainId,
    decimals,
    description,
    latest: () => roundOrNull(() => client.readContract({ ...target, functionName: 'latestRoundData' })),
    round: (roundId) =>
      roundOrNull(() =>
        client.readContract({ ...target, functionName: 'getRoundData', args: [roundId] }),
      ),
  };
}
