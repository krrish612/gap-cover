import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatePrivateKey } from 'viem/accounts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Runs the real program, to check what actually reaches the terminal.
const entry = join(import.meta.dirname, '..', 'src', 'main.ts');
const key = generatePrivateKey();
const body = key.slice(2);
const settings = {
  // Nothing listens on port 1, and the path stands in for an API key.
  RPC_URL: 'http://127.0.0.1:1/v2/secret-token-123',
  GAP_MARKET_ADDRESS: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  PRIVATE_KEY: key,
};

let folder: string;
let emptyEnvFile: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'keeper-main-'));
  emptyEnvFile = join(folder, 'empty.env');
  writeFileSync(emptyEnvFile, '');
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** Only these variables are passed on, so the developer's own `.env` and shell play no part. */
function keeper(env: Record<string, string>, ...argv: string[]) {
  const run = spawnSync(process.execPath, [entry, ...argv], {
    env: { SystemRoot: process.env['SystemRoot'], ENV_FILE: emptyEnvFile, ...env },
    encoding: 'utf8',
    timeout: 60_000,
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

function expectClean(output: string): void {
  expect(output.toLowerCase()).not.toContain(body.slice(0, 24));
  expect(output).not.toContain('secret-token');
  expect(output).not.toMatch(/\n\s+at /);
  expect(output).not.toContain('Warning');
}

describe('keeper program', { timeout: 90_000 }, () => {
  it('fails cleanly when the node cannot be reached', () => {
    const { status, output } = keeper(settings, '--dry-run');
    expect(status).toBe(1);
    expect(output).toContain('HTTP request failed');
    expectClean(output);
  });

  it.each([
    ['without 0x', body],
    ['out of range', `0x${'f'.repeat(64)}`],
  ])('does not print a key %s', (_label, bad) => {
    const { status, output } = keeper({ ...settings, PRIVATE_KEY: bad });
    expect(status).toBe(1);
    expect(output).toContain('PRIVATE_KEY');
    expect(output).not.toContain(bad.slice(-24));
    expectClean(output);
  });

  it('does not print a key passed as an argument', () => {
    const { status, output } = keeper(settings, key);
    expect(status).toBe(1);
    expect(output).toContain('unknown argument');
    expectClean(output);
  });

  it('reads settings from the env file', () => {
    const path = join(folder, 'settings.env');
    const lines = Object.entries(settings).map(([name, value]) => `${name}=${value}`);
    writeFileSync(path, lines.join('\r\n'));
    const { output } = keeper({ ENV_FILE: path });
    expect(output).toContain('HTTP request failed');
    expectClean(output);
  });

  it('says so when ENV_FILE points nowhere', () => {
    const { status, output } = keeper({ ...settings, ENV_FILE: join(folder, 'missing.env') });
    expect(status).toBe(1);
    expect(output).toContain('ENV_FILE');
  });
});
