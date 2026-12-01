import { HttpRequestError } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { createRedactor, describeError } from '../src/redact.ts';

// Generated per run: the repository never holds a key.
const key = generatePrivateKey();
const body = key.slice(2);

describe('createRedactor', () => {
  it.each([
    ['as given', key],
    ['without 0x', body],
    ['in upper case', body.toUpperCase()],
  ])('removes the private key %s', (_label, leaked) => {
    const out = createRedactor({ PRIVATE_KEY: key })(`failed: ${leaked} end`);
    expect(out.toLowerCase()).not.toContain(body);
    expect(out).toContain('[redacted]');
    expect(out).toContain('failed:');
  });

  it('removes a malformed key', () => {
    const typo = `${body}zz`;
    expect(createRedactor({ PRIVATE_KEY: ` ${typo} ` })(`bad value ${typo}`)).not.toContain(body);
  });

  it('removes the maker key, which shares the .env file', () => {
    const maker = generatePrivateKey();
    expect(createRedactor({ MAKER_PRIVATE_KEY: maker })(maker)).toBe('[redacted]');
  });

  it('cuts the RPC URL down to its origin', () => {
    const url = 'https://user:hunter2pass@rpc.example.test/v2/secret-token?auth=abc';
    const redact = createRedactor({ RPC_URL: url });
    const out = redact(`URL: ${url} then /v2/secret-token alone`);
    expect(out).toContain('https://rpc.example.test');
    expect(out).not.toContain('secret-token');
    expect(out).not.toContain('hunter2pass');
  });

  it('keeps transaction hashes and ignores values too short to be secrets', () => {
    const hash = `0x${'ab'.repeat(32)}`;
    expect(createRedactor({ PRIVATE_KEY: key })(hash)).toBe(hash);
    expect(createRedactor({ PRIVATE_KEY: '0x', RPC_URL: '' })('0x1 and 0x2')).toBe('0x1 and 0x2');
  });
});

describe('describeError', () => {
  it('uses the message of a plain error and the text of anything else', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError('plain text')).toBe('plain text');
  });

  it('keeps a viem error short: no request body, no URL, no stack', () => {
    const error = new HttpRequestError({
      url: 'https://rpc.example.test/v2/secret-token',
      body: { method: 'eth_call', params: [key] },
      details: 'connect ECONNREFUSED',
    });
    const out = describeError(error);
    expect(out).toContain('HTTP request failed');
    expect(out).toContain('ECONNREFUSED');
    expect(out).not.toContain(body);
    expect(out).not.toContain('secret-token');
    expect(out).not.toContain('\n    at ');
  });
});
