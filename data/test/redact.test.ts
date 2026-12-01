import { HttpRequestError } from 'viem';
import { describe, expect, it } from 'vitest';
import { createRedactor, describeError } from '../src/redact.ts';

const url = 'https://user:hunter2pass@rpc.example.test/v2/secret-token?auth=abcdef99';

describe('createRedactor', () => {
  it.each([url, new URL(url).href, 'path /v2/secret-token?auth=abcdef99 alone', '/v2/secret-token'])(
    'hides the API key in %s',
    (text) => {
      const out = createRedactor(url)(`failed: ${text}`);
      expect(out).not.toContain('secret-token');
      expect(out).not.toContain('abcdef99');
      expect(out).not.toContain('hunter2pass');
    },
  );

  it('keeps the origin, which says which node was used', () => {
    expect(createRedactor(url)(url)).toBe('https://rpc.example.test');
  });

  it('leaves other text alone for a plain URL or none', () => {
    expect(createRedactor('http://127.0.0.1:8545')('a / b')).toBe('a / b');
    expect(createRedactor(undefined)('a / b')).toBe('a / b');
  });

  it('hides a value that is not a URL at all', () => {
    expect(createRedactor('pasted-api-key-123')('bad pasted-api-key-123')).toBe('bad [redacted]');
  });
});

describe('describeError', () => {
  it('keeps a viem error to its message, without URL or request body', () => {
    const error = new HttpRequestError({ url, body: { method: 'eth_call' }, details: 'socket hang up' });
    const out = describeError(error);
    expect(out).toBe('HTTP request failed. (socket hang up)');
  });

  it('uses the message of a plain error and the text of anything else', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError(42)).toBe('42');
  });
});
