# Gap Cover

Test-network prototype, play money only. `gap-cover-build-spec.md` in this folder is the
authority on behaviour. The copy in the parent folder is out of date.

## Commands (Git Bash)

```bash
forge build        # must produce no warnings
forge lint
forge test -vv
forge coverage
```

## Rules that must not regress

- Only the owner or `keeper` can call `openWeekend`. The owner rotates it with `setKeeper`.
- `voidWeekend`: after `voidAfter` (7 days) only if the latest round is in the reference
  round's phase and `refUpdatedAt <= updatedAt < closeTime`; after `forceVoidAfter`
  (14 days) regardless, without reading the feed.
- `settle` accepts only the first round at or after `closeTime`, in the reference round's
  phase (`roundId >> 64`). The previous round must not be older than the reference. A
  missing round (revert or zero timestamp) never counts as "before close" or "quiet".
- Each offer keeps the fee rate in force when it was posted. Only fills paying at least
  `minOddsValue` (10 pUSDG) change `lastPrice`.
- `openWeekend` rejects a price already older than `minPause`. `linkCover` needs an existing
  market and a YES balance.
- Accepted and pending audit findings live in `test/GapMarket.audit.t.sol`
  (`GapMarketOpenFindings`); run them with `SHOW_OPEN_FINDINGS=true`. O-01 (weekend feed
  updates) is pending the Prompt 8 data.
- Collateral invariant, exact equality unless pUSDG is sent straight to the contract:
  `balance == open YES * UNIT + settled unredeemed winners * UNIT + voided unredeemed (YES + NO) * UNIT / 2`
- Never commit a private key. Keys come from environment variables and are never printed.

## Working conventions

- Write a failing test before changing contract behaviour.
- Change the spec in the same change as the behaviour it describes.
- Suppress a lint warning only with the reason written beside it.

## Git Commit & Push Cadence

These rules apply to Prompts 6–10. The remote is `origin`, a private GitHub repository.

- Whenever uncommitted added/modified code lines reach **about 50** (`git diff --numstat`
  plus new code files, across source, test, script and web files), commit at the nearest
  clean compiling boundary and run `git push origin main`.
- Before every commit, verify that no `.env` file or private key is staged.
- Commit and push any remainder at the end of each prompt.
