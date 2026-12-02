import { UNIT } from './format';

const SETTLED = 1;
const VOIDED = 2;

export interface Redeemable {
  label: 'YES' | 'NO';
  tokenId: bigint;
  balance: bigint;
  /** pUSDG base units the whole balance redeems for. */
  payout: bigint;
}

/** The tokens of one market that pay something, and what each balance redeems for. */
export function redeemables(
  weekend: { status: number },
  market: { marketId: number; yesWon: boolean },
  tokens: ReadonlyMap<bigint, bigint>,
): Redeemable[] {
  if (weekend.status !== SETTLED && weekend.status !== VOIDED) return [];
  const yesId = BigInt(market.marketId) * 2n;
  const sides: { label: 'YES' | 'NO'; tokenId: bigint; wins: boolean }[] = [
    { label: 'YES', tokenId: yesId, wins: market.yesWon },
    { label: 'NO', tokenId: yesId + 1n, wins: !market.yesWon },
  ];
  return sides
    .map(({ label, tokenId, wins }) => {
      const balance = tokens.get(tokenId) ?? 0n;
      const unit = weekend.status === VOIDED ? UNIT / 2n : wins ? UNIT : 0n;
      return { label, tokenId, balance, payout: balance * unit };
    })
    .filter((r) => r.payout > 0n);
}
