import { ContractFunctionRevertedError, UserRejectedRequestError, encodeErrorResult } from 'viem';
import { describe, expect, it } from 'vitest';
import { gapMarketAbi } from '@/config/abi';
import { describeError } from '@/lib/errors';

function revert(errorName: 'TradingClosed' | 'NotFirstRoundAfterClose' | 'TooEarlyToVoid') {
  const data = encodeErrorResult({ abi: gapMarketAbi, errorName });
  return new ContractFunctionRevertedError({ abi: gapMarketAbi, data, functionName: 'mintSet' });
}

describe('describeError', () => {
  it('explains the contract errors in plain words', () => {
    expect(describeError(revert('TradingClosed'))).toMatch(/trading .* closed/i);
    expect(describeError(revert('TooEarlyToVoid'))).toMatch(/too early/i);
  });
  it('says when the person cancelled in their wallet', () => {
    expect(describeError(new UserRejectedRequestError(new Error('no')))).toMatch(/cancelled/i);
  });
  it('falls back to a short message and never returns a stack', () => {
    const text = describeError(new Error('boom\n    at somewhere (file.js:1:1)'));
    expect(text).toBe('boom');
    expect(describeError('x')).toBe('Something went wrong.');
    expect(describeError(undefined)).toBe('Something went wrong.');
  });
});
