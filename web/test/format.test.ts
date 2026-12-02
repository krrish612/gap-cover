import { describe, expect, it } from 'vitest';
import {
  formatGap,
  formatOdds,
  formatPrice,
  formatPusdg,
  formatTokens,
  oddsFromPrice,
  parseOfferPrice,
  parsePositiveInt,
  parsePusdg,
  strikeLabel,
  strikeShort,
} from '@/lib/format';

describe('formatPusdg (6 decimals)', () => {
  it('shows at least two decimals and trims the rest', () => {
    expect(formatPusdg(12_500_000n)).toBe('12.50');
    expect(formatPusdg(1_000_000n)).toBe('1.00');
    expect(formatPusdg(0n)).toBe('0.00');
  });
  it('keeps small amounts exact up to six decimals', () => {
    expect(formatPusdg(1n)).toBe('0.000001');
    expect(formatPusdg(120_000n)).toBe('0.12');
    expect(formatPusdg(100_050n)).toBe('0.10005');
  });
  it('groups thousands', () => {
    expect(formatPusdg(10_000_000_000n)).toBe('10,000.00');
  });
});

describe('formatPrice (8-decimal feed)', () => {
  it('shows two to four decimals', () => {
    expect(formatPrice(20_344_000_000n)).toBe('203.44');
    expect(formatPrice(20_344_120_000n)).toBe('203.4412');
    expect(formatPrice(20_344_123_456n)).toBe('203.4412');
  });
  it('does not read an 8-decimal price as 6 decimals', () => {
    expect(formatPrice(100_000_000n)).toBe('1.00');
    expect(formatPrice(100_000n)).toBe('0.001');
  });
});

describe('formatTokens (0 decimals)', () => {
  it('prints whole tokens with separators', () => {
    expect(formatTokens(0n)).toBe('0');
    expect(formatTokens(1234567n)).toBe('1,234,567');
  });
});

describe('formatOdds', () => {
  it('shows "no odds yet" at zero', () => {
    expect(formatOdds(0)).toBe('no odds yet');
    expect(formatOdds(0n)).toBe('no odds yet');
  });
  it('shows a percentage as a chance', () => {
    expect(formatOdds(1200n)).toBe('12% chance');
    expect(formatOdds(1250)).toBe('12.5% chance');
    expect(formatOdds(5n)).toBe('0.05% chance');
  });
});

describe('oddsFromPrice', () => {
  it('turns pUSDG base units per token into basis points', () => {
    expect(oddsFromPrice(120_000n)).toBe(1200n);
    expect(oddsFromPrice(999_999n)).toBe(9999n);
    expect(oddsFromPrice(10n)).toBe(0n);
  });
});

describe('formatGap and strikes', () => {
  it('signs the gap', () => {
    expect(formatGap(-812)).toBe('-8.12%');
    expect(formatGap(250)).toBe('+2.50%');
    expect(formatGap(0)).toBe('0.00%');
  });
  it('words each strike', () => {
    expect(strikeLabel(-500)).toBe('Opens 5% or more lower');
    expect(strikeLabel(200)).toBe('Opens 2% or more higher');
    expect(strikeLabel(-250)).toBe('Opens 2.5% or more lower');
    expect(strikeShort(-1000)).toBe('-10%');
    expect(strikeShort(500)).toBe('+5%');
  });
});

describe('parsePusdg', () => {
  it('reads decimal amounts as 6-decimal units', () => {
    expect(parsePusdg('12.5')).toBe(12_500_000n);
    expect(parsePusdg(' 0.000001 ')).toBe(1n);
    expect(parsePusdg('100')).toBe(100_000_000n);
  });
  it('rejects bad input', () => {
    for (const bad of ['', 'abc', '-1', '1.0000001', '1e3', '1,5', '.', '0x10']) {
      expect(parsePusdg(bad)).toBeNull();
    }
  });
});

describe('parseOfferPrice', () => {
  it('accepts only prices strictly between 0 and 1 pUSDG', () => {
    expect(parseOfferPrice('0.12')).toBe(120_000n);
    expect(parseOfferPrice('0.999999')).toBe(999_999n);
    expect(parseOfferPrice('0')).toBeNull();
    expect(parseOfferPrice('1')).toBeNull();
    expect(parseOfferPrice('1.5')).toBeNull();
  });
});

describe('parsePositiveInt', () => {
  it('accepts whole numbers of at least one', () => {
    expect(parsePositiveInt('3')).toBe(3n);
    expect(parsePositiveInt(' 40 ')).toBe(40n);
    for (const bad of ['', '0', '-2', '1.5', 'x']) expect(parsePositiveInt(bad)).toBeNull();
  });
});
