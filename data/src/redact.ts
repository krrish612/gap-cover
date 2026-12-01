import { BaseError } from 'viem';

const HIDDEN = '[redacted]';
/** Shorter pieces are not secrets, and replacing them would mangle ordinary output. */
const MIN_SECRET_LENGTH = 8;

/** An RPC URL often carries an API key in its path, query or user info: show only the origin. */
function secretsOf(value: string): [secret: string, replacement: string][] {
  const url = URL.parse(value);
  if (!url || !url.protocol.startsWith('http')) return [[value, HIDDEN]];
  return [
    [value, url.origin],
    [url.href, url.origin],
    [`${url.pathname}${url.search}`, `/${HIDDEN}`],
    [url.pathname, `/${HIDDEN}`],
    [url.search, HIDDEN],
    [url.password, HIDDEN],
  ];
}

/** Returns a function that removes the RPC URL's secrets from any text about to be printed. */
export function createRedactor(rpcUrl: string | undefined): (text: string) => string {
  const secrets = secretsOf(rpcUrl?.trim() ?? '')
    .filter(([secret]) => secret.length >= MIN_SECRET_LENGTH)
    // Longest first, so a part never breaks up the whole.
    .sort(([a], [b]) => b.length - a.length);
  return (text) =>
    secrets.reduce((result, [secret, replacement]) => result.replaceAll(secret, replacement), text);
}

/** One line about an error. Never the object itself: viem errors carry request bodies and URLs. */
export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    const { shortMessage, details } = error;
    return details && !shortMessage.includes(details) ? `${shortMessage} (${details})` : shortMessage;
  }
  return error instanceof Error ? error.message : String(error);
}
