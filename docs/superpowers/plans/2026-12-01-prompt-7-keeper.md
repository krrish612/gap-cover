# Keeper Implementation Plan (Prompt 7)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** A one-shot TypeScript keeper in `keeper/` that opens, settles and voids gap-cover weekends.

**Architecture:** Pure decision functions (time window, round finder, open and void rules) with no
I/O, a `KeeperChain` interface for reads and writes, one viem adapter that implements it, and a
runner that plans and executes phase by phase. Tests replace only the chain.

**Tech Stack:** Node 24 (runs `.ts` directly, no build step), TypeScript 5.9.3, viem 2.58.8,
Vitest 5.1.2, ESLint 10.16.0 with typescript-eslint 8.74.0 (type-checked rules).

**Spec:** `gap-cover-build-spec.md` sections 4.3 and 5.1.

## Global Constraints

- Read `RPC_URL`, `GAP_MARKET_ADDRESS`, `PRIVATE_KEY` from env; `.env` supported, never committed.
- `PRIVATE_KEY` never appears in output: no env value is echoed in any error.
- Test networks only: chain IDs 31337, 46630, 421614.
- `minPause`, `voidAfter`, `forceVoidAfter` are read from the contract, never hardcoded.
- "Now" is the latest block's timestamp, the clock the contract uses.
- Only reads are retried (bounded, exponential backoff). Transactions are never resent.
- A contract revert on a round read means "missing". A transport error never does.
- No literal private key anywhere in the repository, tests included.
- Zero TypeScript, ESLint and Node warnings.

## Rules

| Action | Condition |
|---|---|
| open | NY time in [Fri 20:00, Sun 20:00); active asset; no open weekend; wallet is owner or keeper; `answer > 0`; `updatedAt > 0`; `now < updatedAt + minPause`; `updatedAt + minPause` also inside the window (trading must close before the market reopens) |
| settle | open weekend; `now >= closeTime`; round passes all contract conditions |
| void, quiet | `closeTime + voidAfter < now <= closeTime + forceVoidAfter`; latest round in ref phase; `refUpdatedAt <= updatedAt < closeTime` |
| void, forced | `now > closeTime + forceVoidAfter`; the feed is not read |

`auto` runs settle, then void, then open. A weekend resolved in an earlier phase (planned in a dry
run, mined otherwise) counts as closed in later phases. So after 14 days a result that can still be
proved is settled, and everything else is voided.

## Review Focus

1. RPC outage during a round walk: error reported, never read as a missing round (retry + chain tests).
2. Key pasted into the wrong variable or CLI argument: not echoed (config + cli tests).
3. Keeper rerun right after a settlement on a weekend afternoon: no new weekend on a late price (decision test).
4. Someone else settles first: simulation revert is a skip, not a crash (runner test).
5. One asset's feed is broken: other assets still processed, exit code 1 (runner test).

## Tasks

Each task: write the test, run it, watch it fail for the missing behaviour, implement, run
`npm run check`, commit and push.

### Task 1: scaffold, secrets
**Files:** `keeper/{package.json,tsconfig.json,eslint.config.js}`, `src/{redact,config,cli}.ts`, `test/{redact,config,cli}.test.ts`
**Produces:**
- `createRedactor(env: Env): (text: string) => string`
- `describeError(error: unknown): string`
- `loadConfig(env: Env): Config` where `Config = { rpcUrl: string; market: Address; account: PrivateKeyAccount; expectedChainId: number | undefined }`; throws `ConfigError`
- `loadEnvFile(path: string): boolean` (existing variables win)
- `parseArgs(argv: string[]): { dryRun: boolean; mode: Mode }`, `Mode = 'auto'|'open'|'settle'|'void'`

### Task 2: New York window
**Files:** `src/ny-time.ts`, `test/ny-time.test.ts`
**Produces:** `isOpenWindow(timestamp: bigint): boolean`, `formatNewYork(timestamp: bigint): string`
**Tests:** Fri 19:59:59 / 20:00:00 and Sun 19:59:59 / 20:00:00 in EST and EDT; both 2026 DST weekends.

### Task 3: retry and round finder
**Files:** `src/{types,retry,round-finder}.ts`, `test/{retry,round-finder}.test.ts`, `test/fakes.ts`
**Produces:**
- `withRetry<T>(task, { attempts, baseDelayMs, sleep, isRetryable }): Promise<T>`
- `findSettlementRound(feed: FeedReader, weekend: WeekendState, maxSteps: number): Promise<FindResult>` where
  `FindResult = {kind:'found', roundId, answer, updatedAt} | {kind:'waiting', reason} | {kind:'blocked', reason}`, each with `warnings: string[]`
**Approach:** walk back from `latestRoundData()`, skipping gaps, until a round before `closeTime`.
If the latest round is in another phase, or the walk exceeds `maxSteps`, probe forward from
`refRoundId` inside the reference phase. Both paths apply the same checks.

### Task 4: open and void decisions
**Files:** `src/decisions.ts`, `test/decisions.test.ts`
**Produces:** `decideOpen(input): Decision`, `decideVoid(input): Promise<Decision>`;
`Decision = {kind:'act', ...} | {kind:'skip', reason, level:'info'|'warn'|'error'}`

### Task 5: runner
**Files:** `src/runner.ts`, `test/runner.test.ts`
**Consumes:** `KeeperChain` (`now, rules, roles, assets, weekend, feed, simulate, send`)
**Produces:** `runKeeper({chain, account, mode, dryRun, log}): Promise<{ errors: number; actions: Action[] }>`
**Tests:** dry run never calls `send`; phase order; races; per-item error isolation.

### Task 6: viem adapter and entry point
**Files:** `src/{abi,chain,main}.ts`, `test/{chain,abi,main}.test.ts`
**Tests:** custom viem transport (revert → `null`, outage → throws, wrong chain refused); ABI
matches `out/GapMarket.sol/GapMarket.json`; spawned process leaks neither key nor RPC path.

### Task 7: end to end and documents
`Deploy.s.sol` + `SimulateWeekend.s.sol` on anvil, then `--dry-run` and real runs for each phase.
Update spec 5.1, README, CLAUDE.md (`gstack:verify:` line, LF), `.env.example`.
