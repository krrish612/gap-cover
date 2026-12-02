# Gap Cover

Test-network prototype, play money only. `gap-cover-build-spec.md` in this folder is the
authority on behaviour. The copy in the parent folder is out of date.

## Commands (Git Bash)

```bash
forge build        # must produce no warnings
forge lint
forge test -vv
forge coverage
npm --prefix keeper run check   # tsc, eslint (no warnings), vitest; needs forge build first
npm --prefix data run check     # the same for the gap script
```

gstack's check runner (`/build-check`, called `/verify` before gstack 1.105) reads this line:

gstack:verify: forge build && forge lint && forge test && npm --prefix keeper run check && npm --prefix data run check

`forge build` and `forge lint` exit 0 when they only warn, so also read the output.
On a fresh clone run `npm ci --prefix keeper` and `npm ci --prefix data` first.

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
  updates) is measured (spec 4.3: none on the 24/5 feeds in 23 weekends) and accepted as a
  v0 limit: only ever add 24/5 feeds (a 24/7 feed published mid-weekend in 4 of 4
  weekends). Contract hardening is a required v1, pre-mainnet change.
- Collateral invariant, exact equality unless pUSDG is sent straight to the contract:
  `balance == open YES * UNIT + settled unredeemed winners * UNIT + voided unredeemed (YES + NO) * UNIT / 2`
- Never commit a private key. Keys come from environment variables and are never printed.

## Scripts

- `script/` runs only on chains 31337, 46630 and 421614. Keep that guard.
- Read keys with `TestnetScript._envKey`. Never pass a key to `vm.parseUint` or log it:
  `-vvvv` traces print cheatcode arguments.
- `deployments.json` is written only on `--broadcast`.

## Keeper

- Never print a value from the environment. Everything logged goes through the redactor;
  print `describeError(error)`, never an error object.
- A reverted round read is "missing" (`null`). A failed request throws. Never merge the two.
- Retry reads only. Never resend a transaction.
- `--dry-run` sends nothing, and an unknown argument stops the run.
- A new contract function or error used by the keeper goes in `keeper/src/abi.ts`;
  `abi.test.ts` compares it with `out/`.
- No literal private key in tests: generate one per run.

## Data script

- Read-only. It takes no private key, and prints the RPC URL only as its origin.
- Never infer a weekend from a long gap alone: use the calendar and the raw gaps together.
- Extend the holiday list in `data/src/calendar.ts` before 2028.
- `data/gaps-*.csv` are committed results; regenerate them, do not edit them.

## Working conventions

- Write a failing test before changing contract behaviour.
- Change the spec in the same change as the behaviour it describes.
- Suppress a lint warning only with the reason written beside it.

## Best-Practice Skill Routing

Applies to Prompts 6–10. Run one prompt at a time and stop at the end of each.

### Every phase

| When | Use |
|---|---|
| Before writing any code | `superpowers:writing-plans`; `/plan-eng-review` for a second look at a large plan |
| While implementing | `superpowers:test-driven-development` (strict: watch each test fail first). Zero compiler and linter warnings. `gap-cover-build-spec.md` is binding |
| On any failure | `superpowers:systematic-debugging`: find the root cause, no workarounds |
| Before finishing | `superpowers:verification-before-completion`, then `/build-check` (`/verify`), a secret scan (never stage `.env` or keys), and push to the private `origin/main` under the cadence rule below |

### By phase

| Prompt | Add |
|---|---|
| 6, deploy and simulate | `ecc:defi-amm-security` for anything that moves funds or sets roles. The deploy script calls `setKeeper`; the simulation opens a weekend with a price younger than `minPause` |
| 7, keeper | `typescript-pro`, `javascript-typescript:javascript-testing-patterns`. Never print the private key |
| 8, gap data | `typescript-pro`. Report weekend feed updates, which decides audit finding O-01 |
| 9, web (`web/`) | Design: `frontend-design` or `impeccable`, with `vercel-react-best-practices` and `nextjs-developer` (stay on Next.js 14). Then real-browser QA with `/qa-only` (reports) or `/qa` (fixes), `/browse` or `playwright-cli`, at desktop 1280x800 and mobile 390x844, checking every action in spec section 6 and the console |
| 10, finish | `/code-review` and `security-review` over the whole project, then check spec section 8 item by item with evidence |

### Limits

- Do not upgrade Solidity 0.8.24 or OpenZeppelin 5.1.0.
- Do not use `/gstack-ship` here: it opens pull requests, and this project pushes to `main`.
- When `web/` gains tests, add them to the `gstack:verify:` line (keeper and data are in it).

## Git Commit & Push Cadence

These rules apply to Prompts 6–10. The remote is `origin`, a private GitHub repository.

- Whenever uncommitted added/modified code lines reach **about 50** (`git diff --numstat`
  plus new code files, across source, test, script and web files), commit at the nearest
  clean compiling boundary and run `git push origin main`.
- Before every commit, verify that no `.env` file or private key is staged.
- Commit and push any remainder at the end of each prompt.
