import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Abi, AbiParameter } from 'viem';
import { describe, expect, it } from 'vitest';
import { feedAbi, marketAbi } from '../src/abi.ts';

/** The ABI Foundry compiled. `forge build` writes it; `out/` is not committed. */
function compiled(contract: string): Abi {
  const path = join(import.meta.dirname, '..', '..', 'out', `${contract}.sol`, `${contract}.json`);
  return (JSON.parse(readFileSync(path, 'utf8')) as { abi: Abi }).abi;
}

/** Types and order, plus field names inside structs, which decide how replies decode. */
function shape(parameters: readonly AbiParameter[], named = false): unknown[] {
  return parameters.map((parameter) => ({
    type: parameter.type,
    name: named ? parameter.name : undefined,
    fields: 'components' in parameter ? shape(parameter.components, true) : undefined,
  }));
}

function signature(abi: Abi, type: string, name: string): unknown {
  const item = abi.find((entry) => entry.type === type && 'name' in entry && entry.name === name);
  if (!item || !('inputs' in item)) return `no ${type} ${name}`;
  return {
    inputs: shape(item.inputs),
    outputs: 'outputs' in item ? shape(item.outputs) : [],
    stateMutability: 'stateMutability' in item ? item.stateMutability : undefined,
  };
}

describe.each([
  ['GapMarket', marketAbi as Abi],
  ['MockPriceFeed', feedAbi as Abi],
])('the keeper ABI for %s', (contract, abi) => {
  const entries = abi.flatMap((item) => ('name' in item ? [[item.type, item.name] as const] : []));

  it.each(entries)('matches the compiled %s %s', (type, name) => {
    expect(signature(abi, type, name)).toEqual(signature(compiled(contract), type, name));
  });
});

it('knows every custom error the market can raise', () => {
  const names = (abi: Abi) => abi.flatMap((item) => (item.type === 'error' ? [item.name] : [])).sort();
  expect(names(marketAbi as Abi)).toEqual(names(compiled('GapMarket')));
});
