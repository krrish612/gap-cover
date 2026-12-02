import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeFunctionData, encodeFunctionResult, type Hex } from 'viem';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { feedAbi } from '../src/rpc.ts';
import { id } from './fakes.ts';

// Runs the real program against a local stand-in node: two phases and two weekends,
// the second split by an update 41 hours after Friday's price.
const rounds = new Map<bigint, [bigint, bigint]>(
  (
    [
      [1n, 1n, '2026-12-04T15:00:00Z', 180],
      [1n, 2n, '2026-12-05T00:59:00Z', 180],
      [1n, 3n, '2026-12-07T01:00:12Z', 165.6],
      [1n, 4n, '2026-12-08T15:00:00Z', 166],
      [2n, 1n, '2026-12-09T15:00:00Z', 167],
      [2n, 2n, '2026-12-10T15:00:00Z', 168],
      [2n, 3n, '2026-12-12T00:59:00Z', 170],
      [2n, 4n, '2026-12-13T18:00:00Z', 170.5],
      [2n, 5n, '2026-12-14T01:00:20Z', 172],
    ] as const
  ).map(([phase, round, iso, dollars]) => [
    id(round, phase),
    [BigInt(Math.round(dollars * 1e8)), BigInt(Date.parse(iso) / 1000)],
  ]),
);

let hasFeed = true;

function ethCall(data: Hex): Hex {
  const { functionName, args } = decodeFunctionData({ abi: feedAbi, data });
  if (functionName === 'decimals') return encodeFunctionResult({ abi: feedAbi, functionName, result: 8 });
  if (functionName === 'description') {
    return encodeFunctionResult({ abi: feedAbi, functionName, result: 'RHTEST / USD' });
  }
  const roundId = functionName === 'getRoundData' ? args[0] : id(5n, 2n);
  // As on Robinhood Chain, an absent round answers with zeros.
  const [answer, time] = rounds.get(roundId) ?? [0n, 0n];
  return encodeFunctionResult({ abi: feedAbi, functionName, result: [roundId, answer, time, time, roundId] });
}

interface Request {
  id: number;
  method: string;
  params: [{ data: Hex }];
}

let server: Server;
let url: string;
let out: string;

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'gaps-'));
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      const reply = ({ id: requestId, method, params }: Request) => {
        const result = method === 'eth_chainId' ? '0x7a69' : hasFeed ? ethCall(params[0].data) : '0x';
        return { jsonrpc: '2.0', id: requestId, result };
      };
      const parsed = JSON.parse(body) as Request | Request[];
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(Array.isArray(parsed) ? parsed.map(reply) : reply(parsed)));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v2/secret-token-123`;
});

afterAll(() => {
  server.close();
  rmSync(out, { recursive: true, force: true });
});

// The program takes about 5 s. Its request retries back off for up to 31 s each (1 s doubling to
// 16 s, six attempts), so on a loaded machine one transient failure alone can pass a minute.
// A flat 60 s limit killed it once during a full parallel check; the child is only stopped well
// past any retry sequence, and the test limit sits above that.
const PROGRAM_LIMIT_MS = 150_000;

function gaps(...extra: string[]): Promise<{ status: number; output: string }> {
  const entry = join(import.meta.dirname, '..', 'src', 'main.ts');
  const feed = '0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15';
  const argv = [entry, '--feed', feed, '--rpc', url, '--symbol', 'TEST', '--out', out, ...extra];
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, argv, { timeout: PROGRAM_LIMIT_MS });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('close', (status, signal) => {
      // A null status means the program was stopped: say what it had printed, not just "null".
      if (status === null) {
        fail(new Error(`stopped by ${signal ?? 'no signal'} after ${PROGRAM_LIMIT_MS} ms; output so far:\n${output}`));
      } else {
        done({ status, output });
      }
    });
  });
}

describe('gaps program', { timeout: PROGRAM_LIMIT_MS + 30_000 }, () => {
  it('reads both phases, writes the CSV and gives the O-01 verdict', async () => {
    const { status, output } = await gaps('--batch=4', '--delay-ms=0');
    expect(status).toBe(0);
    expect(output).toContain('phase 1 -> 2');
    expect(output).toContain('TEST: 2 weekend(s) measured');
    expect(output).toContain('Median absolute gap: 4.59%');
    expect(output).toContain('O-01 verdict: MID-WEEKEND HEARTBEATS OBSERVED. 1 of 2');
    const lines = readFileSync(join(out, 'gaps-TEST.csv'), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('-8.0000,no,0,0');
    expect(lines[2]).toContain('1.1765,yes,1,1,2026-12-13T18:00:00Z');
    expect(output).not.toContain('secret-token');
    expect(output).not.toContain('Warning');
  });

  it('fails without a stack trace or the RPC key when there is no feed', async () => {
    hasFeed = false;
    rmSync(join(out, 'gaps-TEST.csv'), { force: true });
    const { status, output } = await gaps();
    expect(status).toBe(1);
    expect(output).toContain('no price feed');
    expect(output).not.toContain('secret-token');
    expect(output).not.toMatch(/\n\s+at /);
    expect(existsSync(join(out, 'gaps-TEST.csv'))).toBe(false);
  });
});
