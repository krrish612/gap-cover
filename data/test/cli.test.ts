import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli.ts';

const feed = '0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15';
const rpc = 'https://rpc.example.test/v2/secret-token';
const required = ['--feed', feed, '--rpc', rpc, '--symbol', 'NVDA'];

function failure(argv: string[]): string {
  try {
    parseArgs(argv);
  } catch (error) {
    return String(error);
  }
  throw new Error('parseArgs accepted bad arguments');
}

describe('parseArgs', () => {
  it('reads the required flags and fills in the defaults', () => {
    expect(parseArgs(required)).toEqual({
      feed,
      rpcUrl: rpc,
      symbol: 'NVDA',
      maxRounds: 100_000,
      outDir: undefined,
      delayMs: 150,
      batch: 20,
    });
  });

  it('accepts --flag=value and the optional flags', () => {
    const options = parseArgs([
      `--feed=${feed}`,
      `--rpc=${rpc}?key=a=b`,
      '--symbol=BRK.B',
      '--max-rounds=500',
      '--out',
      'somewhere',
      '--delay-ms=0',
      '--batch=1',
    ]);
    expect(options).toMatchObject({ maxRounds: 500, outDir: 'somewhere', delayMs: 0, batch: 1 });
    expect(options.rpcUrl).toBe(`${rpc}?key=a=b`);
  });

  it.each(['--feed', '--rpc', '--symbol'])('names %s when it is missing', (flag) => {
    const at = required.indexOf(flag);
    expect(failure(required.toSpliced(at, 2))).toContain(flag);
  });

  it.each([
    ['--feed', '0x1234'],
    ['--rpc', 'ws://rpc.example.test'],
    ['--symbol', '../etc'],
    ['--symbol', '..'],
    ['--max-rounds', '0'],
    ['--max-rounds', 'many'],
    ['--batch', '101'],
    ['--delay-ms', '-1'],
    ['--out', ''],
  ])('rejects %s %s', (flag, value) => {
    const argv = required.includes(flag) ? required.toSpliced(required.indexOf(flag), 2) : required;
    expect(failure([...argv, `${flag}=${value}`])).toContain(flag);
  });

  it('rejects a repeated flag and a flag with no value', () => {
    expect(failure([...required, '--symbol', 'AAPL'])).toContain('--symbol');
    expect(failure([...required, '--out'])).toContain('--out');
    expect(failure([...required, '--out', '--batch=2'])).toContain('--out');
  });

  // An RPC URL typed in the wrong place must not come back in the message.
  it.each([[rpc], [`--rcp=${rpc}`], ['--feed', rpc]])('does not echo the value of %s', (...bad) => {
    expect(failure(bad)).not.toContain('secret-token');
  });
});
