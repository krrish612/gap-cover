import { isAddressEqual, type Address, type Hex } from 'viem';
import type { Mode } from './cli.ts';
import { decideOpen, decideVoid, type Skip } from './decisions.ts';
import { formatNewYork, isOpenWindow } from './ny-time.ts';
import { describeError } from './redact.ts';
import { findSettlementRound } from './round-finder.ts';
import { STATUS, type AssetState, type FeedReader, type Rules, type WeekendState } from './types.ts';

export type Action = { symbol: string } & (
  | { type: 'open'; assetId: bigint }
  | { type: 'settle'; weekendId: bigint; roundId: bigint }
  | { type: 'void'; weekendId: bigint; path: 'quiet' | 'forced' }
);

export interface KeeperChain {
  /** The latest block's timestamp: the clock the contract judges deadlines by. */
  now(): Promise<bigint>;
  rules(): Promise<Rules>;
  roles(): Promise<{ owner: Address; keeper: Address }>;
  assets(): Promise<AssetState[]>;
  weekend(weekendId: bigint): Promise<WeekendState>;
  feed(address: Address): FeedReader;
  /** Runs the call without sending it. The contract's error name if it would revert, else null. */
  simulate(action: Action): Promise<string | null>;
  send(action: Action): Promise<{ hash: Hex; success: boolean }>;
}

export interface Logger {
  info(line: string): void;
  warn(line: string): void;
  error(line: string): void;
}

export interface KeeperRun {
  chain: KeeperChain;
  wallet: Address;
  mode: Mode;
  dryRun: boolean;
  maxRoundWalk: number;
  log: Logger;
}

export interface Summary {
  errors: number;
  /** What was sent, or in a dry run what would be. */
  actions: Action[];
}

/** The revert each call gives when someone else got there first. */
const ALREADY_DONE: Record<Action['type'], string> = {
  open: 'AlreadyOpen',
  settle: 'WeekendNotOpen',
  void: 'WeekendNotOpen',
};

export function describeAction(action: Action): string {
  switch (action.type) {
    case 'open':
      return `openWeekend(assetId=${action.assetId}) [${action.symbol}]`;
    case 'settle':
      return `settle(weekendId=${action.weekendId}, roundId=${action.roundId}) [${action.symbol}]`;
    case 'void': {
      const path = action.path === 'quiet' ? 'quiet feed' : 'forced after the final deadline';
      return `voidWeekend(weekendId=${action.weekendId}) [${action.symbol}, ${path}]`;
    }
  }
}

/** Settles, then voids, then opens, so that one run can close a weekend and start the next. */
export async function runKeeper(run: KeeperRun): Promise<Summary> {
  const { chain, wallet, mode, dryRun, maxRoundWalk, log } = run;
  const summary: Summary = { errors: 0, actions: [] };
  const [now, rules, assets] = await Promise.all([chain.now(), chain.rules(), chain.assets()]);
  log.info(`chain time ${formatNewYork(now)}, mode ${mode}${dryRun ? ', DRY RUN' : ''}`);

  /** Weekends settled or voided by this run; in a dry run, the ones it would be. */
  const resolved = new Set<bigint>();

  const fail = (line: string): void => {
    summary.errors += 1;
    log.error(line);
  };

  const report = (subject: string, skip: Skip): void => {
    const line = `${subject}: ${skip.reason}`;
    if (skip.level === 'error') fail(line);
    else log[skip.level](line);
  };

  /** One broken stock must not stop the others. */
  const forEachStock = async (
    stocks: AssetState[],
    task: (asset: AssetState) => Promise<void>,
  ): Promise<void> => {
    for (const asset of stocks) {
      try {
        await task(asset);
      } catch (error) {
        fail(`${asset.symbol}: ${describeError(error)}`);
      }
    }
  };

  /** True if the call's effect holds afterwards (or, in a dry run, would). */
  const act = async (action: Action, canSimulate = true): Promise<boolean> => {
    const call = describeAction(action);
    const revert = canSimulate ? await chain.simulate(action) : null;
    if (revert === ALREADY_DONE[action.type]) {
      log.warn(`skipped ${call}: already done (${revert})`);
      return true;
    }
    if (revert !== null) {
      fail(`${call} would revert with ${revert}`);
      return false;
    }
    if (dryRun) {
      log.info(`DRY RUN, not sent: ${call}`);
    } else {
      log.info(`sending ${call}`);
      const { hash, success } = await chain.send(action);
      if (!success) {
        fail(`${call} reverted in transaction ${hash}`);
        return false;
      }
      log.info(`mined ${call} in transaction ${hash}`);
    }
    summary.actions.push(action);
    return true;
  };

  const withOpenWeekend = assets.filter((asset) => asset.openWeekendId !== 0n);
  const subjectOf = (state: WeekendState, asset: AssetState): string =>
    `weekend ${state.weekendId} [${asset.symbol}]`;

  if (mode === 'auto' || mode === 'settle') {
    await forEachStock(withOpenWeekend, async (asset) => {
      const state = await chain.weekend(asset.openWeekendId);
      const subject = subjectOf(state, asset);
      if (state.status !== STATUS.open) return;
      if (now < state.closeTime) {
        log.info(`${subject}: trading is open for another ${state.closeTime - now} s`);
        return;
      }
      const result = await findSettlementRound(chain.feed(asset.feed), state, maxRoundWalk);
      for (const warning of result.warnings) log.warn(`${subject}: ${warning}`);
      if (result.kind !== 'found') {
        log[result.kind === 'waiting' ? 'info' : 'warn'](`${subject}: not settled: ${result.reason}`);
        return;
      }
      const { weekendId } = state;
      const action: Action = { type: 'settle', weekendId, roundId: result.roundId, symbol: asset.symbol };
      if (await act(action)) resolved.add(weekendId);
    });
  }

  if (mode === 'auto' || mode === 'void') {
    await forEachStock(withOpenWeekend, async (asset) => {
      if (resolved.has(asset.openWeekendId)) return;
      const state = await chain.weekend(asset.openWeekendId);
      const decision = await decideVoid({ now, rules, weekend: state, feed: chain.feed(asset.feed) });
      if (decision.kind === 'skip') {
        report(subjectOf(state, asset), decision);
        return;
      }
      const { weekendId } = state;
      const { symbol } = asset;
      if (await act({ type: 'void', weekendId, path: decision.path, symbol })) resolved.add(weekendId);
    });
  }

  if (mode === 'auto' || mode === 'open') {
    const { owner, keeper } = await chain.roles();
    const isOpener = isAddressEqual(owner, wallet) || isAddressEqual(keeper, wallet);
    await forEachStock(assets, async (asset) => {
      const justClosed = resolved.has(asset.openWeekendId);
      const openWeekendId = justClosed ? 0n : asset.openWeekendId;
      // The price is read only when it can decide something.
      const needsPrice = asset.active && openWeekendId === 0n && isOpener && isOpenWindow(now);
      const latest = needsPrice ? await chain.feed(asset.feed).latestRound() : null;
      const { minPause } = rules;
      const decision = decideOpen({ now, minPause, active: asset.active, openWeekendId, isOpener, latest });
      if (decision.kind === 'skip') {
        report(asset.symbol, decision);
        return;
      }
      // A dry run's settlement never happened, so simulating the next opening would revert.
      const canSimulate = !(dryRun && justClosed);
      await act({ type: 'open', assetId: asset.assetId, symbol: asset.symbol }, canSimulate);
    });
  }

  return summary;
}
