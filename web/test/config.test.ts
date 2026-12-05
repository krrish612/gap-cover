import fs from 'node:fs';
import path from 'node:path';
import { toFunctionSelector, toEventSelector, type Abi, type AbiFunction } from 'viem';
import { describe, expect, it } from 'vitest';
import { gapMarketAbi, erc20Abi, feedAbi } from '@/config/abi';
import { orderChains, supportedChains, chainName } from '@/config/chains';
import { deploymentChainId, getDeployment, parseDeployment } from '@/config/deployments';

const market = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const usdg = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';

describe('parseDeployment', () => {
  it('reads what Deploy.s.sol writes', () => {
    const file = { chainId: 31337, deployer: market, keeper: market, collateral: usdg, gapMarket: market, feeds: { NVDA: usdg } };
    expect(parseDeployment(file)).toEqual({ chainId: 31337, gapMarket: market, collateral: usdg });
  });
  it('treats the committed placeholder and malformed files as not deployed', () => {
    expect(parseDeployment({ chainId: 0 })).toBeNull();
    expect(parseDeployment({})).toBeNull();
    expect(parseDeployment(null)).toBeNull();
    expect(parseDeployment('x')).toBeNull();
    expect(parseDeployment({ chainId: 1, gapMarket: '0x12', collateral: usdg })).toBeNull();
    expect(parseDeployment({ chainId: 1.5, gapMarket: market, collateral: usdg })).toBeNull();
    expect(parseDeployment({ chainId: 1, gapMarket: market })).toBeNull();
  });
  it('commits the shared Robinhood Chain Testnet deployment, never a local anvil one', () => {
    // A fresh clone and a production build read this file, so it must point at the live testnet.
    expect(deploymentChainId).toBe(46630);
    const live = getDeployment(46630);
    expect(live).not.toBeNull();
    expect(live?.gapMarket).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(live?.collateral).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(getDeployment(31337)).toBeNull();
    expect(getDeployment(421614)).toBeNull();
  });
});

describe('chains', () => {
  it('knows exactly the three test networks', () => {
    expect(supportedChains.map((c) => c.id)).toEqual([46630, 421614, 31337]);
    expect(supportedChains[0]?.rpcUrls.default.http[0]).toBe('https://rpc.testnet.chain.robinhood.com');
    expect(supportedChains[0]?.blockExplorers?.default.url).toBe('https://explorer.testnet.chain.robinhood.com');
  });
  it('puts the deployment chain first', () => {
    expect(orderChains(31337).map((c) => c.id)).toEqual([31337, 46630, 421614]);
    expect(orderChains(null).map((c) => c.id)).toEqual([46630, 421614, 31337]);
    expect(orderChains(1).map((c) => c.id)).toEqual([46630, 421614, 31337]);
  });
  it('names chains', () => {
    expect(chainName(46630)).toBe('Robinhood Chain Testnet');
    expect(chainName(5)).toBe('chain 5');
  });
});

// Compares the hand-written ABI with the compiler's. Needs `forge build` first.
function compiled(name: string): Abi | null {
  const file = path.resolve(__dirname, '../../out', `${name}.sol`, `${name}.json`);
  if (!fs.existsSync(file)) return null;
  return (JSON.parse(fs.readFileSync(file, 'utf8')) as { abi: Abi }).abi;
}

function functions(abi: Abi): Map<string, AbiFunction> {
  return new Map(
    abi.filter((x): x is AbiFunction => x.type === 'function').map((x) => [toFunctionSelector(x), x]),
  );
}

describe('abi.ts against out/', () => {
  it('every function the app calls exists in GapMarket with the same selector and mutability', () => {
    const real = compiled('GapMarket');
    if (!real) throw new Error('out/GapMarket.sol is missing: run `forge build` first');
    const have = functions(real);
    for (const [selector, fn] of functions(gapMarketAbi)) {
      const match = have.get(selector);
      expect(match, `${fn.name} is not in GapMarket`).toBeDefined();
      expect(match?.stateMutability).toBe(fn.stateMutability);
    }
  });
  it('every error exists in GapMarket', () => {
    const real = compiled('GapMarket');
    if (!real) throw new Error('out/GapMarket.sol is missing: run `forge build` first');
    const have = new Set(real.filter((x) => x.type === 'error').map((x) => x.name));
    for (const item of gapMarketAbi.filter((x) => x.type === 'error')) expect(have.has(item.name)).toBe(true);
  });
  it('the pUSDG and feed functions exist in the mocks', () => {
    const usdgReal = compiled('MockUSDG');
    const feedReal = compiled('MockPriceFeed');
    if (!usdgReal || !feedReal) throw new Error('out/ is missing: run `forge build` first');
    const usdgHave = functions(usdgReal);
    for (const [selector, fn] of functions(erc20Abi)) expect(usdgHave.has(selector), fn.name).toBe(true);
    const feedHave = functions(feedReal);
    for (const [selector, fn] of functions(feedAbi)) expect(feedHave.has(selector), fn.name).toBe(true);
    expect(toEventSelector('Transfer(address,address,uint256)')).toMatch(/^0x/);
  });
});
