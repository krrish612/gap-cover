# Gap Cover

> **Test-network prototype. Play money only.**
> This project runs on a test network with play tokens that have no value.
> It has not been audited or legally reviewed. Do not use it with real money.

Weekend gap cover markets for tokenized stocks. The full specification is in
[`gap-cover-build-spec.md`](gap-cover-build-spec.md).

## Status

Mock contracts and `GapMarket` are written, with unit, fuzz, invariant and scenario
tests (`forge test -vv`, `forge coverage`). An internal security review is in
`test/GapMarket.audit.t.sol`; it is not an independent audit. Some limits are accepted
and one question about weekend feed updates is still open (spec section 4.3). Deploy
scripts, keeper, data script and web app are not done yet.

## Layout

| Folder | Contents |
|---|---|
| `contracts/` | Solidity contracts (`interfaces/`, `mocks/`) |
| `test/` | Foundry tests |
| `script/` | Deploy and simulation scripts |
| `keeper/` | TypeScript bot that opens and settles weekends |
| `data/` | Script that measures past weekend gaps |
| `web/` | Web app |
| `lib/` | Vendored libraries |

## Requirements

- [Foundry](https://getfoundry.sh/) (set up with v1.10.1). On Windows, use Git Bash.
- Solidity 0.8.24 (Foundry downloads it automatically)
- OpenZeppelin Contracts v5.1.0 and forge-std v1.17.0

If `lib/` is missing, restore it:

```bash
forge install --no-git OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.17.0
```

## Build

```bash
forge build
```
