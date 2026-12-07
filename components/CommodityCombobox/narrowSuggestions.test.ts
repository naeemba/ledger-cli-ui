import { describe, expect, it } from 'vitest';
import { hasSymbol, narrowSuggestions } from './narrowSuggestions';
import type { CommoditySuggestion } from '@/features/currencies/actions/types';

const journal: CommoditySuggestion[] = ['USD', 'BTC', 'KIRT', 'USDT'].map(
  (symbol) => ({
    symbol,
    kind: 'manual',
    providerId: null,
    label: symbol,
    detail: 'in your journal',
  })
);

const symbols = (suggestions: CommoditySuggestion[]) =>
  suggestions.map(({ symbol }) => symbol);

describe('narrowSuggestions', () => {
  it('puts the typed currency first whatever its case, so Enter picks it', () => {
    expect(symbols(narrowSuggestions(journal, 'Kirt'))).toEqual(['KIRT']);
    expect(symbols(narrowSuggestions(journal, ' us '))).toEqual([
      'USD',
      'USDT',
    ]);
  });

  it('keeps every row while nothing is typed', () => {
    expect(narrowSuggestions(journal, '  ')).toEqual(journal);
  });

  it('shows nothing of the journal for a currency it does not have', () => {
    expect(narrowSuggestions(journal, 'eur')).toEqual([]);
  });
});

describe('hasSymbol', () => {
  it('matches a whole symbol ignoring case, never a part of one', () => {
    expect(hasSymbol(journal, ' Kirt ')).toBe(true);
    expect(hasSymbol(journal, 'KIR')).toBe(false);
  });
});
