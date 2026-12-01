import { generatePrivateKey } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli.ts';

describe('parseArgs', () => {
  it('defaults to a live run in auto mode', () => {
    expect(parseArgs([])).toEqual({ dryRun: false, mode: 'auto' });
  });

  it.each(['auto', 'open', 'settle', 'void'])('accepts --mode=%s with --dry-run', (mode) => {
    expect(parseArgs(['--dry-run', `--mode=${mode}`])).toEqual({ dryRun: true, mode });
  });

  it.each([['--mode=bogus'], ['--mode='], ['--mode']])('rejects %s', (argument) => {
    expect(() => parseArgs([argument])).toThrow('--mode');
  });

  it('rejects a repeated --mode', () => {
    expect(() => parseArgs(['--mode=open', '--mode=void'])).toThrow('--mode');
  });

  // A misspelt flag must never turn a dry run into a live one.
  it.each(['--dryrun', '--dry-run=false', 'settle'])('rejects the unknown argument %s', (argument) => {
    expect(() => parseArgs([argument])).toThrow('argument 1');
  });

  it('does not echo an argument, which could be a pasted key', () => {
    const key = generatePrivateKey();
    for (const argument of [key, `--mode=${key}`, `--key=${key}`]) {
      let message = '';
      try {
        parseArgs([argument]);
      } catch (error) {
        message = String(error);
      }
      expect(message).not.toBe('');
      expect(message).not.toContain(key.slice(2, 20));
    }
  });
});
