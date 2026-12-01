export const MODES = ['auto', 'open', 'settle', 'void'] as const;
export type Mode = (typeof MODES)[number];

export interface Options {
  dryRun: boolean;
  mode: Mode;
}

export class UsageError extends Error {
  override name = 'UsageError';
}

const USAGE = `usage: npm run keeper -- [--dry-run] [--mode=${MODES.join('|')}]`;

function isMode(value: string): value is Mode {
  return (MODES as readonly string[]).includes(value);
}

/** Anything unrecognised is refused: a misspelt `--dry-run` must not turn into a live run. */
export function parseArgs(argv: readonly string[]): Options {
  let dryRun = false;
  let mode: Mode | undefined;
  for (const [index, argument] of argv.entries()) {
    if (argument === '--dry-run') {
      dryRun = true;
    } else if (argument === '--mode' || argument.startsWith('--mode=')) {
      if (mode !== undefined) throw new UsageError(`--mode was given more than once. ${USAGE}`);
      const value = argument.slice('--mode='.length);
      if (!isMode(value)) throw new UsageError(`--mode must be one of ${MODES.join('|')}. ${USAGE}`);
      mode = value;
    } else {
      // The argument itself is not shown: it could be a pasted key.
      throw new UsageError(`unknown argument ${index + 1}. ${USAGE}`);
    }
  }
  return { dryRun, mode: mode ?? 'auto' };
}
