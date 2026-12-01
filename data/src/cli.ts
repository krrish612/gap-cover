import { getAddress, isAddress, type Address } from 'viem';

export interface Options {
  feed: Address;
  rpcUrl: string;
  symbol: string;
  /** The most rounds to read, newest first. */
  maxRounds: number;
  outDir: string | undefined;
  /** Pause between batches of reads, for public nodes. */
  delayMs: number;
  /** Reads sent in one request. */
  batch: number;
}

/** A problem with the command line. Its message never contains a value from it. */
export class UsageError extends Error {
  override name = 'UsageError';
}

const FLAGS = ['--feed', '--rpc', '--symbol', '--max-rounds', '--out', '--delay-ms', '--batch'] as const;
type Flag = (typeof FLAGS)[number];

const USAGE =
  'usage: npm run gaps -- --feed <address> --rpc <url> --symbol <ticker> ' +
  '[--max-rounds <n>] [--out <dir>] [--delay-ms <n>] [--batch <n>]';

function isFlag(name: string): name is Flag {
  return (FLAGS as readonly string[]).includes(name);
}

function readFlags(argv: readonly string[]): Map<Flag, string> {
  const values = new Map<Flag, string>();
  const queue = [...argv.entries()];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [index, argument] = next;
    const equals = argument.indexOf('=');
    const name = equals < 0 ? argument : argument.slice(0, equals);
    // Not shown: it could be an RPC URL with its API key.
    if (!isFlag(name)) throw new UsageError(`unknown argument ${index + 1}. ${USAGE}`);
    if (values.has(name)) throw new UsageError(`${name} was given more than once`);
    const value = equals < 0 ? queue.shift()?.[1] : argument.slice(equals + 1);
    if (!value || (equals < 0 && value.startsWith('--'))) {
      throw new UsageError(`${name} needs a value. ${USAGE}`);
    }
    values.set(name, value);
  }
  return values;
}

export function parseArgs(argv: readonly string[]): Options {
  const values = readFlags(argv);

  const required = (flag: Flag): string => {
    const value = values.get(flag);
    if (value === undefined) throw new UsageError(`${flag} is required. ${USAGE}`);
    return value;
  };
  const whole = (flag: Flag, fallback: number, min: number, max: number): number => {
    const raw = values.get(flag);
    if (raw === undefined) return fallback;
    const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    if (!(value >= min && value <= max)) {
      throw new UsageError(`${flag} must be a whole number from ${min} to ${max}`);
    }
    return value;
  };

  const feed = required('--feed');
  if (!isAddress(feed)) throw new UsageError('--feed must be an address with a valid checksum');
  const rpcUrl = required('--rpc');
  if (!URL.parse(rpcUrl)?.protocol.startsWith('http')) {
    throw new UsageError('--rpc must be an http or https URL');
  }
  // The symbol becomes part of a file name.
  const symbol = required('--symbol');
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]{0,11}$/.test(symbol)) {
    throw new UsageError('--symbol must be a ticker such as NVDA');
  }

  return {
    feed: getAddress(feed),
    rpcUrl,
    symbol,
    maxRounds: whole('--max-rounds', 100_000, 1, 1_000_000),
    outDir: values.get('--out'),
    delayMs: whole('--delay-ms', 150, 0, 60_000),
    batch: whole('--batch', 20, 1, 100),
  };
}
