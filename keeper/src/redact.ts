import { BaseError } from 'viem';

export type Env = Readonly<Record<string, string | undefined>>;

const KEY_NAMES = ['PRIVATE_KEY', 'MAKER_PRIVATE_KEY'];
const HIDDEN = '[redacted]';
/** Shorter values are not secrets, and replacing them would mangle ordinary output. */
const MIN_SECRET_LENGTH = 8;

type Replacement = readonly [secret: string, replacement: string];

function keyReplacements(value: string): Replacement[] {
  const bare = value.replace(/^["']|["']$/g, '').replace(/^0x/i, '');
  // A mistyped key still holds most of the real one, so its long hex runs are secrets too.
  const hexRuns = bare.match(/[0-9a-f]{32,}/gi) ?? [];
  return [`0x${bare}`, value, bare, ...hexRuns].map((secret) => [secret, HIDDEN]);
}

/** An RPC URL often carries an API key in its path, query or user info: show only the origin. */
function urlReplacements(value: string): Replacement[] {
  const url = URL.parse(value);
  if (!url || !url.protocol.startsWith('http')) return [[value, HIDDEN]];
  const path = `${url.pathname}${url.search}`;
  return [
    [value, url.origin],
    [url.href, url.origin],
    [path, `/${HIDDEN}`],
    [url.pathname, `/${HIDDEN}`],
    [url.password, HIDDEN],
  ];
}

function literal(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
}

/** Returns a function that removes the secrets in `env` from any text about to be printed. */
export function createRedactor(env: Env): (text: string) => string {
  const rpcUrl = env['RPC_URL']?.trim() ?? '';
  const replacements = [
    ...KEY_NAMES.flatMap((name) => keyReplacements(env[name]?.trim() ?? '')),
    ...(rpcUrl ? urlReplacements(rpcUrl) : []),
  ]
    .filter(([secret]) => secret.length >= MIN_SECRET_LENGTH)
    // Longest first, so a part never breaks up the whole.
    .sort(([a], [b]) => b.length - a.length)
    .map(([secret, replacement]) => [literal(secret), replacement] as const);

  return (text) =>
    replacements.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

/** One line about an error. Never the object itself: viem errors carry request bodies and URLs. */
export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    const { shortMessage, details } = error;
    return details && !shortMessage.includes(details) ? `${shortMessage} (${details})` : shortMessage;
  }
  return error instanceof Error ? error.message : String(error);
}
