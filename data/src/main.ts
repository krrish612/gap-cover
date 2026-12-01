/**
 * Measures weekend gaps in a Chainlink price feed and checks audit finding O-01.
 * Read-only: it needs no wallet.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { formatNewYork, weekendsBetween } from './calendar.ts';
import { parseArgs } from './cli.ts';
import { collectRounds } from './history.ts';
import { createRedactor, describeError } from './redact.ts';
import { renderSummary, toCsv } from './report.ts';
import { connectFeed } from './rpc.ts';
import { analyseWeekends } from './weekends.ts';

// Rebuilt as soon as the RPC URL is known. Everything printed goes through it.
let redact = createRedactor(undefined);
const log = (line: string): void => {
  console.log(`[gaps] ${redact(line)}`);
};

async function main(argv: readonly string[]): Promise<void> {
  const options = parseArgs(argv);
  redact = createRedactor(options.rpcUrl);
  const { symbol, rpcUrl, batch, delayMs, maxRounds } = options;

  const feed = await connectFeed({ rpcUrl, feed: options.feed, batch, log });
  log(
    `${symbol}: chain ${feed.chainId} at ${new URL(rpcUrl).origin}, feed ${options.feed} ` +
      `"${feed.description}", ${feed.decimals} decimals`,
  );
  if (!feed.description.toUpperCase().includes(symbol.toUpperCase())) {
    log(`warning: the feed's description does not mention ${symbol}: check the address`);
  }

  const history = await collectRounds(feed, {
    maxRounds,
    batch,
    pause: () => sleep(delayMs),
    log,
  });
  const first = history.rounds[0];
  const last = history.rounds.at(-1);
  if (!first || !last) throw new Error('the feed has no rounds');
  log(
    `${history.rounds.length} rounds from ${formatNewYork(first.updatedAt)} to ${formatNewYork(last.updatedAt)}`,
  );
  if (weekendsBetween(first.updatedAt, last.updatedAt).some((w) => !w.holidaysKnown)) {
    log('warning: the holiday list does not cover every year read, so check holiday weekends');
  }

  const analysis = analyseWeekends(history.rounds);
  const folder = resolve(options.outDir ?? join(import.meta.dirname, '..'));
  const path = join(folder, `gaps-${symbol}.csv`);
  await mkdir(folder, { recursive: true });
  await writeFile(path, toCsv(analysis.rows, feed.decimals), 'utf8');

  console.log(redact(renderSummary(symbol, analysis, history, feed.decimals)));
  log(`wrote ${path}`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(`[gaps] error: ${redact(describeError(error))}`);
  process.exitCode = 1;
}
