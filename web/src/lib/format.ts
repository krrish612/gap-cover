/** Decimals: pUSDG has 6, feed prices have 8, outcome tokens have 0. */
export const PUSDG_DECIMALS = 6;
export const FEED_DECIMALS = 8;
/** One pUSDG in base units; a winning token pays this much. */
export const UNIT = 1_000_000n;

const BPS = 10_000n;

function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Formats `value / 10^decimals` with `min` to `max` decimals, rounding down. */
function fixed(value: bigint, decimals: number, min: number, max: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  let frac = (abs % scale).toString().padStart(decimals, '0').slice(0, max);
  while (frac.length > min && frac.endsWith('0')) frac = frac.slice(0, -1);
  frac = frac.padEnd(min, '0');
  return `${negative ? '-' : ''}${group(whole.toString())}${frac ? `.${frac}` : ''}`;
}

/** pUSDG base units (6 decimals) as text, at least two decimals. */
export function formatPusdg(units: bigint): string {
  return fixed(units, PUSDG_DECIMALS, 2, PUSDG_DECIMALS);
}

/** A feed answer (8 decimals) as text with two to four decimals. */
export function formatPrice(answer: bigint): string {
  return fixed(answer, FEED_DECIMALS, 2, 4);
}

/** Outcome tokens are whole numbers. */
export function formatTokens(amount: bigint): string {
  return group(amount.toString());
}

function percent(bps: bigint): string {
  return fixed(bps, 2, 0, 2);
}

/** `bps` is basis points; 1200 is 12%. Zero means no qualifying trade yet. */
export function formatOdds(bps: bigint | number): string {
  const value = BigInt(bps);
  if (value === 0n) return 'no odds yet';
  return `${percent(value)}% chance`;
}

/** Odds implied by a price in pUSDG base units per token, in basis points. */
export function oddsFromPrice(price: bigint): bigint {
  return (price * BPS) / UNIT;
}

/** A settled gap in basis points, with a sign: "-8.12%". */
export function formatGap(gapBps: number): string {
  const text = fixed(BigInt(Math.abs(gapBps)), 2, 2, 2);
  if (gapBps === 0) return `${text}%`;
  return `${gapBps < 0 ? '-' : '+'}${text}%`;
}

export function strikeLabel(strikeBps: number): string {
  const size = percent(BigInt(Math.abs(strikeBps)));
  return `Opens ${size}% or more ${strikeBps < 0 ? 'lower' : 'higher'}`;
}

export function strikeShort(strikeBps: number): string {
  return `${strikeBps < 0 ? '-' : '+'}${percent(BigInt(Math.abs(strikeBps)))}%`;
}

const DECIMAL = /^\d+(\.\d{1,6})?$/;

/** Reads a decimal amount such as "12.5" as pUSDG base units, or null. */
export function parsePusdg(text: string): bigint | null {
  const clean = text.trim();
  if (!DECIMAL.test(clean)) return null;
  const [whole = '0', frac = ''] = clean.split('.');
  return BigInt(whole) * UNIT + BigInt(frac.padEnd(PUSDG_DECIMALS, '0'));
}

/** An offer price must be above 0 and below 1 pUSDG per token. */
export function parseOfferPrice(text: string): bigint | null {
  const price = parsePusdg(text);
  return price !== null && price > 0n && price < UNIT ? price : null;
}

/** A whole number of tokens or contracts, at least one. */
export function parsePositiveInt(text: string): bigint | null {
  const clean = text.trim();
  if (!/^\d+$/.test(clean)) return null;
  const value = BigInt(clean);
  return value > 0n ? value : null;
}
