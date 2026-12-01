/**
 * The keeper: one pass over the market, then exit. Run it on a schedule.
 * Exit code 0 means nothing failed; 1 means something needs attention.
 */
import { resolve } from 'node:path';
import { connectChain } from './chain.ts';
import { parseArgs } from './cli.ts';
import { ConfigError, loadConfig, loadEnvFile } from './config.ts';
import { createRedactor, describeError } from './redact.ts';
import { runKeeper, type Logger } from './runner.ts';

// Rebuilt once the env file is loaded. Everything printed goes through it.
let redact = createRedactor(process.env);

const log: Logger = {
  info: (line) => {
    console.log(`[keeper] ${redact(line)}`);
  },
  warn: (line) => {
    console.warn(`[keeper] warning: ${redact(line)}`);
  },
  error: (line) => {
    console.error(`[keeper] error: ${redact(line)}`);
  },
};

// Node's default report would dump the error object, with its request bodies and URLs.
process.on('uncaughtException', (error) => {
  log.error(describeError(error));
  process.exit(1);
});

/** The repository's `.env`, shared with the Foundry scripts, unless ENV_FILE names another. */
function loadSettingsFile(): void {
  const chosen = process.env['ENV_FILE'];
  const found = loadEnvFile(chosen ?? resolve(import.meta.dirname, '../../.env'));
  if (chosen !== undefined && !found) throw new ConfigError('ENV_FILE names a file that does not exist');
}

async function main(argv: readonly string[]): Promise<number> {
  const { mode, dryRun } = parseArgs(argv);
  loadSettingsFile();
  redact = createRedactor(process.env);
  const config = loadConfig(process.env);
  // The account holds the key from here on; nothing else needs it in the environment.
  delete process.env['PRIVATE_KEY'];
  delete process.env['MAKER_PRIVATE_KEY'];

  const chain = await connectChain(config);
  const wallet = config.account.address;
  log.info(`chain ${chain.chainId}, market ${config.market}, wallet ${wallet}`);
  const { maxRoundWalk } = config;
  const { actions, errors } = await runKeeper({ chain, wallet, mode, dryRun, maxRoundWalk, log });
  const done = dryRun ? 'planned, nothing sent' : 'sent';
  log.info(`finished: ${actions.length} action(s) ${done}, ${errors} error(s)`);
  return errors === 0 ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  log.error(describeError(error));
  process.exitCode = 1;
}
