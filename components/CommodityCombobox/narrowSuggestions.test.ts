import { describe, expect, it } from 'vitest';
import { hasSymbol, narrowSuggestions, rowsToShow } from './narrowSuggestions';
import { symbolMatches } from '@/features/currencies/actions/symbolMatches';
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

describe('rowsToShow', () => {
  const kirRows = journal.filter(({ symbol }) => symbol !== 'KIRT');

  it('drops the rows for the old text until the search for the new one answers', () => {
    expect(
      symbols(rowsToShow({ results: kirRows, query: 'Kir' }, journal, 'Kirt'))
    ).toEqual(['KIRT']);
  });

  it('shows the search answer once it is for the typed text', () => {
    expect(
      rowsToShow({ results: kirRows, query: 'Kirt' }, journal, ' Kirt ')
    ).toBe(kirRows);
  });

  it('shows the whole journal when the text is cleared', () => {
    expect(
      rowsToShow({ results: kirRows, query: 'Kirt' }, journal, '')
    ).toEqual(journal);
  });
});

describe('symbolMatches', () => {
  it('matches part of a symbol ignoring case, and anything for empty text', () => {
    expect(symbolMatches('USDT', ' us ')).toBe(true);
    expect(symbolMatches('BTC', 'eur')).toBe(false);
    expect(symbolMatches('BTC', '  ')).toBe(true);
  });
});
