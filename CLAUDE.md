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
- `voidWeekend`: after `voidAfter` (7 days) only if `latestRoundData().updatedAt < closeTime`;
  after `forceVoidAfter` (14 days) regardless, without reading the feed.
- `settle` accepts only the first round at or after `closeTime`. A previous round that is
  missing (revert or zero timestamp) must never count as "before close".
- Collateral invariant, exact equality unless pUSDG is sent straight to the contract:
  `balance == open YES * UNIT + settled unredeemed winners * UNIT + voided unredeemed (YES + NO) * UNIT / 2`
- Never commit a private key. Keys come from environment variables and are never printed.

## Working conventions

- Write a failing test before changing contract behaviour.
- Change the spec in the same change as the behaviour it describes.
- Suppress a lint warning only with the reason written beside it.
