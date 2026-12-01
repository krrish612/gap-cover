# Prompt 6: Deploy and Simulate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy the prototype to a test network and run one full weekend with two accounts.

**Architecture:** Each script has a thin entry point that reads environment variables, and a public function taking the same values as arguments, so `forge test` can drive it without touching the process environment. The weekend runs in two phases because a live chain cannot skip 40 hours.

**Tech Stack:** Foundry 1.10.1 scripts, Solidity 0.8.24, OpenZeppelin 5.1.0.

**Spec:** `gap-cover-build-spec.md` sections 5.3 and 9 (Prompt 6).

## Global Constraints

- Test networks and play money only: scripts run on chain IDs 31337, 46630 and 421614 and refuse any other.
- Keys come only from environment variables and are never written to files or logs.
- pUSDG has 6 decimals, feeds 8, outcome tokens 0 (whole units). `UNIT == 10 ** pUSDG.decimals()`.
- Strikes `[-1000, -500, -200, 200, 500]`; asset IDs 1 NVDA, 2 AAPL, 3 SPY.
- Zero compiler and lint warnings. Commit and push at about 50 changed code lines.

## Rulings

- Friday's price is pushed with `updatedAt = now - minPause + window` (default window 600 s), so
  `openWeekend` accepts it and trading closes `window` seconds later. Monday's price is pushed at
  or after `closeTime`, never with a future timestamp.
- `now` is the later of `block.timestamp` and the wall clock: an idle local chain reports a stale
  block time to the script's simulation.
- `deployments.json` is written only when transactions are broadcast, so a dry run cannot
  overwrite real addresses.

## Review Focus

- A missing or malformed key must fail without printing it (checked by hand, task 3).
- `monday()` run too early must stop with the seconds left, sending nothing.
- `monday()` rerun after a partial failure must reuse the first round after the close.
- A second `friday()` while a weekend is open must stop before pushing a price.
- A dry run against a live network must not write `deployments.json`.

## Task 1: Deploy script

**Files:** create `script/Deploy.s.sol`, `test/Scripts.t.sol`; modify `foundry.toml` (fs_permissions).

**Interfaces (produces):** `struct Deployment { MockUSDG usdg; GapMarket market; MockPriceFeed[3] feeds; address deployer; address keeper; }`,
`execute(uint256 deployerKey, address keeper) returns (Deployment)`,
`resolveKeeper(string raw, address deployer) returns (address)`,
`toJson(Deployment) returns (string)`.

- [ ] Tests: owner, treasury and keeper roles; three assets with symbols and descriptions; decimals 6/8; five strikes on an opened weekend; empty keeper means deployer; JSON round-trips; other chain IDs refused.
- [ ] Watch them fail against stubs, implement, watch them pass.

## Task 2: Weekend simulation

**Files:** create `script/SimulateWeekend.s.sol`; extend `test/Scripts.t.sol`.

**Interfaces (consumes):** `Deploy.execute`. **Produces:** `runFriday(GapMarket, uint256 operatorKey, uint256 makerKey, uint256 window)`,
`runMonday(GapMarket, uint256 operatorKey, uint256 makerKey)`; entry points `friday()` and `monday()`.

- [ ] Tests: three open weekends; NVDA down-5% fill of 100 tokens at 120000 gives odds 1200; early Monday reverts; second Friday reverts; Monday settles NVDA at -800 bps, borrower receives 100 pUSDG, all offers cancelled, contract left holding 0; rerun reuses an existing post-close round.
- [ ] Watch them fail, implement, watch them pass.

## Task 3: Environment file, end-to-end runs, docs

**Files:** create `.env.example`; modify `README.md`, `CLAUDE.md`.

- [ ] Full run on local `anvil` with its public test keys, checked with `cast`.
- [ ] Dry run against the live testnet (nothing broadcast) and a full run on a local fork of it.
- [ ] `/build-check`, secret scan, push.
