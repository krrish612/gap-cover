# Gap Measurement Implementation Plan (Prompt 8)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** `data/` reads a Chainlink feed's history, measures weekend gaps and answers audit finding O-01.

**Architecture:** Pure modules for the New York calendar, round traversal, weekend analysis and
reporting; one viem adapter for the RPC. Tests replace only the round source.

**Tech Stack:** Node 24, TypeScript 5.9.3, viem 2.58.8, Vitest 5.1.2, ESLint 10 (same pins as `keeper/`).

**Spec:** `gap-cover-build-spec.md` sections 4.3 and 5.2.

## Verified inputs (Robinhood Chain mainnet, chain 4663, read-only)

Chainlink registry `reference-data-directory.vercel.app/feeds-robinhood-mainnet.json`, checked on chain:
NVDA `0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15`, AAPL `0x6B22A786bAa607d76728168703a39Ea9C99f2cD0`,
SPY `0x319724394D3A0e3669269846abE664Cd621f9f6A`. 24/5, heartbeat 86400 s, deviation 0.5%, phase 1.
No testnet registry found. Round 1 of each feed is on another price scale. Absent rounds return zeros.

## Global Constraints

- Flags `--feed`, `--rpc`, `--symbol`, optional `--max-rounds`, `--out`, `--delay-ms`, `--batch`.
- The RPC URL is only ever printed as its origin.
- Reads only. No private key anywhere in `data/`.
- A revert or zero timestamp is a missing round; a failed request is retried, then fatal.
- Calendar: close 20:00 New York time on the last trading day of the week; reopen Sunday 20:00,
  or Monday 20:00 after a Monday holiday (NYSE holidays 2026-2027). A year outside that is reported.
- Boundary grace: 5 minutes after the close and before the reopen.

## Definitions

For each calendar weekend: **Friday price** = last round before close + grace. **Reopen price** =
first round at or after reopen - grace. **Mid-weekend update** = any round between them.
**Early settlement update** = mid-weekend update at or after Friday time + 40 h.
**Pause** = reopen time - Friday time; **longest quiet** = largest step between consecutive rounds in it.
A pair whose prices differ more than 5x is a scale break: listed, excluded from statistics.

Verdict: `OBSERVED` (any early settlement update), `SPLIT ONLY` (mid-weekend updates, none early),
`NOT OBSERVED`, or `NO DATA`.

## Review Focus

1. Phase change with overlapping rounds: newer phase wins; transition logged.
2. Price scale change inside a weekend: excluded, never reported as a -100% gap.
3. Holiday weekend: a Sunday or Friday holiday is not counted as a split or early update.
4. History cut off by `--max-rounds`: said in the summary.
5. A weekend still in progress: not measured.

## Tasks

Each: failing test, minimal code, `npm run check`, commit and push (about one commit per module).

1. Scaffold, `redact.ts`, `cli.ts`: `parseArgs(argv): Options`, `createRedactor(rpcUrl): (text) => string`.
2. `calendar.ts`: `weekendsBetween(from: bigint, to: bigint): Weekend[]`, `Weekend = {friday: string, closesAt: bigint, reopensAt: bigint}`; `formatNewYork(t)`.
3. `history.ts`: `collectRounds(source: RoundSource, options): Promise<History>`.
4. `weekends.ts`: `analyseWeekends(rounds, graceSeconds): Analysis`.
5. `report.ts`: `summarise(analysis)`, `toCsv(rows, decimals)`, `renderSummary(...)`.
6. `rpc.ts`: `connectFeed(options): Promise<Feed>` with retry, batching and pacing; ABI check against `out/`.
7. `main.ts`, live run for NVDA, AAPL, SPY, documents, `gstack:verify:` line.
