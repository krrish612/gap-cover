import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Transport,
} from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import { feedAbi, marketAbi } from './abi.ts';
import { ConfigError } from './config.ts';
import { withRetry } from './retry.ts';
import type { Action, KeeperChain } from './runner.ts';
import type { FeedReader, RoundData } from './types.ts';

/** Anvil, Robinhood Chain Testnet and Arbitrum Sepolia: the same list the scripts allow. */
const TEST_CHAINS = [31337, 46630, 421614];
const ATTEMPTS = 4;
const BASE_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 15_000;
const RECEIPT_TIMEOUT_MS = 180_000;

export interface ConnectOptions {
  rpcUrl: string;
  market: Address;
  account: PrivateKeyAccount;
  expectedChainId: number | undefined;
  /** Tests replace the network and the clock used between retries. */
  transport?: Transport;
  sleep?: (ms: number) => Promise<void>;
}

/** The revert inside a viem error, or null if the failure was something else. */
function revertOf(error: unknown): ContractFunctionRevertedError | null {
  if (!(error instanceof BaseError)) return null;
  const cause = error.walk((inner) => inner instanceof ContractFunctionRevertedError);
  return cause instanceof ContractFunctionRevertedError ? cause : null;
}

/** A revert or an empty reply is an answer from the chain: asking again will not change it. */
function isTransient(error: unknown): boolean {
  if (revertOf(error)) return false;
  return !(error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionZeroDataError));
}

export async function connectChain(
  options: ConnectOptions,
): Promise<KeeperChain & { chainId: number }> {
  const { rpcUrl, market, account, expectedChainId } = options;
  const sleep = options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  // Retries are counted in one place, here, not also inside the transport.
  const transport = options.transport ?? http(rpcUrl, { retryCount: 0, timeout: REQUEST_TIMEOUT_MS });
  const read = <T>(task: () => Promise<T>): Promise<T> =>
    withRetry(task, { attempts: ATTEMPTS, baseDelayMs: BASE_DELAY_MS, sleep, isRetryable: isTransient });

  const probe = createPublicClient({ transport });
  const chainId = await read(() => probe.getChainId());
  if (!TEST_CHAINS.includes(chainId)) {
    throw new ConfigError(
      `test networks only: the node is on chain ${chainId}, not ${TEST_CHAINS.join(', ')}`,
    );
  }
  if (expectedChainId !== undefined && expectedChainId !== chainId) {
    throw new ConfigError(`CHAIN_ID is ${expectedChainId} but the node serves chain ${chainId}`);
  }

  const chain = defineChain({
    id: chainId,
    name: `test chain ${chainId}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const client = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });

  const code = await read(() => client.getCode({ address: market }));
  if (!code || code === '0x') {
    throw new ConfigError(`there is no contract at GAP_MARKET_ADDRESS on chain ${chainId}`);
  }

  const target = { address: market, abi: marketAbi } as const;
  const constant = async (functionName: 'minPause' | 'voidAfter' | 'forceVoidAfter') =>
    BigInt(await read(() => client.readContract({ ...target, functionName })));

  /** Null when the feed reverts; throws when the request itself fails. */
  const roundOrNull = async (
    task: () => Promise<readonly [bigint, bigint, bigint, bigint, bigint]>,
  ): Promise<RoundData | null> => {
    try {
      const [roundId, answer, , updatedAt] = await read(task);
      return { roundId, answer, updatedAt };
    } catch (error) {
      if (revertOf(error)) return null;
      throw error;
    }
  };

  const feed = (address: Address): FeedReader => ({
    latestRound: () =>
      roundOrNull(() =>
        client.readContract({ address, abi: feedAbi, functionName: 'latestRoundData' }),
      ),
    round: (roundId) =>
      roundOrNull(() =>
        client.readContract({ address, abi: feedAbi, functionName: 'getRoundData', args: [roundId] }),
      ),
  });

  /** The two things done with an action. Each case is typed on its own against the ABI. */
  const contractCall = (action: Action) => {
    const base = { ...target, account };
    switch (action.type) {
      case 'open': {
        const call = { ...base, functionName: 'openWeekend', args: [action.assetId] } as const;
        return { simulate: () => client.simulateContract(call), write: () => wallet.writeContract(call) };
      }
      case 'settle': {
        const args = [action.weekendId, action.roundId] as const;
        const call = { ...base, functionName: 'settle', args } as const;
        return { simulate: () => client.simulateContract(call), write: () => wallet.writeContract(call) };
      }
      case 'void': {
        const call = { ...base, functionName: 'voidWeekend', args: [action.weekendId] } as const;
        return { simulate: () => client.simulateContract(call), write: () => wallet.writeContract(call) };
      }
    }
  };

  return {
    chainId,
    feed,
    now: async () => (await read(() => client.getBlock())).timestamp,
    rules: async () => ({
      minPause: await constant('minPause'),
      voidAfter: await constant('voidAfter'),
      forceVoidAfter: await constant('forceVoidAfter'),
    }),
    roles: async () => ({
      owner: await read(() => client.readContract({ ...target, functionName: 'owner' })),
      keeper: await read(() => client.readContract({ ...target, functionName: 'keeper' })),
    }),
    assets: async () => {
      const count = await read(() => client.readContract({ ...target, functionName: 'assetCount' }));
      const assets = [];
      for (let assetId = 1n; assetId <= count; assetId += 1n) {
        const asset = await read(() =>
          client.readContract({ ...target, functionName: 'getAsset', args: [assetId] }),
        );
        const openWeekendId = await read(() =>
          client.readContract({ ...target, functionName: 'openWeekendOf', args: [assetId] }),
        );
        assets.push({ assetId, ...asset, openWeekendId });
      }
      return assets;
    },
    weekend: async (weekendId) => ({
      weekendId,
      ...(await read(() =>
        client.readContract({ ...target, functionName: 'getWeekend', args: [weekendId] }),
      )),
    }),
    simulate: async (action) => {
      try {
        const { simulate } = contractCall(action);
        await read<unknown>(simulate);
        return null;
      } catch (error) {
        const revert = revertOf(error);
        if (!revert) throw error;
        return revert.data?.errorName ?? revert.reason ?? 'an unnamed revert';
      }
    },
    // Sent once. A retry could send the same call twice.
    send: async (action) => {
      const hash = await contractCall(action).write();
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT_MS });
      return { hash, success: receipt.status === 'success' };
    },
  };
}
