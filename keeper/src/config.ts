import { getAddress, isAddress, isHex, type Address } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { Env } from './redact.ts';

/** A problem with the settings. Its message never contains a value from the environment. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

export interface Config {
  rpcUrl: string;
  market: Address;
  account: PrivateKeyAccount;
  expectedChainId: number | undefined;
  /** How many rounds a settlement search may read in each direction. */
  maxRoundWalk: number;
}

const DEFAULT_ROUND_WALK = 500;
const MAX_ROUND_WALK_LIMIT = 100_000;

function toRoundWalk(raw: string | undefined): number {
  const value = raw?.trim();
  if (!value) return DEFAULT_ROUND_WALK;
  const rounds = /^\d+$/.test(value) ? Number(value) : 0;
  if (rounds < 1 || rounds > MAX_ROUND_WALK_LIMIT) {
    throw new ConfigError(`MAX_ROUND_WALK must be a whole number from 1 to ${MAX_ROUND_WALK_LIMIT}`);
  }
  return rounds;
}

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} is not set`);
  return value;
}

function toAccount(raw: string): PrivateKeyAccount {
  const message = 'PRIVATE_KEY must be a 0x-prefixed 32-byte hex key';
  if (!isHex(raw) || raw.length !== 66) throw new ConfigError(message);
  try {
    return privateKeyToAccount(raw);
  } catch {
    // The library's error can contain the key, so it is dropped, not attached as a cause.
    throw new ConfigError(message);
  }
}

function toChainId(raw: string | undefined): number | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (!/^\d{1,10}$/.test(value)) throw new ConfigError('CHAIN_ID must be a whole number');
  return Number(value);
}

export function loadConfig(env: Env): Config {
  const rpcUrl = required(env, 'RPC_URL');
  if (!URL.parse(rpcUrl)?.protocol.startsWith('http')) {
    throw new ConfigError('RPC_URL must be an http or https URL');
  }
  const market = required(env, 'GAP_MARKET_ADDRESS');
  if (!isAddress(market)) {
    throw new ConfigError('GAP_MARKET_ADDRESS must be an address with a valid checksum');
  }
  return {
    rpcUrl,
    market: getAddress(market),
    account: toAccount(required(env, 'PRIVATE_KEY')),
    expectedChainId: toChainId(env['CHAIN_ID']),
    maxRoundWalk: toRoundWalk(env['MAX_ROUND_WALK']),
  };
}

/** Loads `path` into `process.env`; variables that are already set win. False if there is no file. */
export function loadEnvFile(path: string): boolean {
  try {
    process.loadEnvFile(path);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw new ConfigError('could not read the env file');
  }
}
