import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, loadEnvFile } from '../src/config.ts';

// Generated per run: the repository never holds a key.
const key = generatePrivateKey();
const body = key.slice(2);
const market = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const good = { RPC_URL: 'http://127.0.0.1:8545', GAP_MARKET_ADDRESS: market, PRIVATE_KEY: key };

function failure(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error('loadConfig accepted a bad environment');
}

/** Fails if any 16-character run of `secret` shows up anywhere inside the error. */
function expectNoTrace(error: Error, secret: string): void {
  const dump = inspect(error, { depth: 10, showHidden: true }).toLowerCase();
  const needle = secret.replace(/^0x/, '').toLowerCase();
  for (let start = 0; start + 16 <= needle.length; start += 1) {
    expect(dump).not.toContain(needle.slice(start, start + 16));
  }
}

describe('loadConfig', () => {
  it('returns an account, never the raw key', () => {
    const config = loadConfig(good);
    expect(config.account.address).toBe(privateKeyToAccount(key).address);
    expect(config.market).toBe(market);
    expect(config.rpcUrl).toBe(good.RPC_URL);
    expect(config.expectedChainId).toBeUndefined();
    expect(inspect(config, { depth: 10 }).toLowerCase()).not.toContain(body);
  });

  it('trims stray whitespace and reads CHAIN_ID', () => {
    const config = loadConfig({ ...good, PRIVATE_KEY: ` ${key}\r`, CHAIN_ID: '46630' });
    expect(config.expectedChainId).toBe(46630);
    expect(config.account.address).toBe(privateKeyToAccount(key).address);
  });

  it.each(['RPC_URL', 'GAP_MARKET_ADDRESS', 'PRIVATE_KEY'])('names %s when it is missing', (name) => {
    expect(failure({ ...good, [name]: undefined }).message).toContain(name);
    expect(failure({ ...good, [name]: '   ' }).message).toContain(name);
  });

  it.each([
    ['no 0x prefix', body],
    ['one character short', key.slice(0, -1)],
    ['a stray character', `${key}g`],
    ['quotes left in', `"${key}"`],
    ['out of range: all ones', `0x${'f'.repeat(64)}`],
    ['out of range: zero', `0x${'0'.repeat(64)}`],
  ])('rejects a key with %s without echoing it', (_label, bad) => {
    const error = failure({ ...good, PRIVATE_KEY: bad });
    expect(error.message).toContain('PRIVATE_KEY');
    expect(error.cause).toBeUndefined();
    expectNoTrace(error, bad.replace(/"/g, ''));
  });

  it.each(['RPC_URL', 'GAP_MARKET_ADDRESS', 'CHAIN_ID'])(
    'does not echo a key pasted into %s',
    (name) => {
      const error = failure({ ...good, [name]: key });
      expect(error.message).toContain(name);
      expectNoTrace(error, key);
    },
  );

  it('walks back 500 rounds unless MAX_ROUND_WALK says otherwise', () => {
    expect(loadConfig(good).maxRoundWalk).toBe(500);
    expect(loadConfig({ ...good, MAX_ROUND_WALK: '20' }).maxRoundWalk).toBe(20);
  });

  it.each(['0', '-1', '1.5', 'many', '100001'])('rejects MAX_ROUND_WALK=%s', (value) => {
    expect(failure({ ...good, MAX_ROUND_WALK: value }).message).toContain('MAX_ROUND_WALK');
  });

  it('rejects a non-HTTP RPC URL and an address with a bad checksum', () => {
    expect(failure({ ...good, RPC_URL: 'ftp://example.test' }).message).toContain('RPC_URL');
    const swapped = market.replace('E7734', 'e7734');
    expect(failure({ ...good, GAP_MARKET_ADDRESS: swapped }).message).toContain('GAP_MARKET_ADDRESS');
  });
});

describe('loadEnvFile', () => {
  const names = ['KEEPER_TEST_NEW', 'KEEPER_TEST_SET'] as const;
  let folder: string | undefined;

  afterEach(() => {
    for (const name of names) Reflect.deleteProperty(process.env, name);
    if (folder) rmSync(folder, { recursive: true, force: true });
    folder = undefined;
  });

  it('loads the file but lets variables already set win', () => {
    folder = mkdtempSync(join(tmpdir(), 'keeper-env-'));
    const path = join(folder, '.env');
    writeFileSync(path, '# comment\nKEEPER_TEST_NEW=from-file\nKEEPER_TEST_SET=from-file\n');
    process.env['KEEPER_TEST_SET'] = 'from-shell';
    expect(loadEnvFile(path)).toBe(true);
    expect(process.env['KEEPER_TEST_NEW']).toBe('from-file');
    expect(process.env['KEEPER_TEST_SET']).toBe('from-shell');
  });

  it('reports a missing file without failing', () => {
    expect(loadEnvFile(join(tmpdir(), 'keeper-no-such-dir', '.env'))).toBe(false);
  });
});
