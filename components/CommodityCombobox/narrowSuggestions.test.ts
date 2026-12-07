import { describe, expect, it } from 'vitest';
import {
  hasSymbol,
  narrowSuggestions,
  offersFreeText,
  rowsToShow,
} from './narrowSuggestions';
import { buildCommoditySuggestions } from '@/features/currencies/actions/buildCommoditySuggestions';
import { symbolMatches } from '@/features/currencies/actions/symbolMatches';
import type { CommoditySuggestion } from '@/features/currencies/actions/types';
import { parseCommodityList } from '@/lib/settings/parseCommodityList';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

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

describe('offersFreeText', () => {
  it('takes new text only once the journal is known not to hold it', () => {
    expect(offersFreeText([], 'eur')).toBe(false);
    expect(offersFreeText(journal, 'eur')).toBe(true);
    expect(offersFreeText(journal, '  ')).toBe(false);
  });

  it('never offers kirt or Kirt as new beside a journal KIRT aliased to Kirt', async () => {
    const stdout = await withLedgerJournal(
      `commodity KIRT
    alias Kirt

2026-01-01 Opening
    Assets:Bank    100 KIRT
    Equity:Opening

2026-01-02 Lunch
    Expenses:Food    5 Kirt
    Assets:Bank
`,
      (run) => run(['commodities'])
    );
    // ledger folds the alias into the commodity it names. Without the alias
    // it lists `Kirt` beside `KIRT`.
    expect(stdout.trim()).toBe('KIRT');
    // What the picker holds once it has opened: the journal's own rows.
    const rows = buildCommoditySuggestions({
      query: '',
      journal: parseCommodityList(stdout, 'USD'),
      mappings: new Map(),
      coinMap: new Map(),
      fiatCodes: [],
      coinHits: [],
    });

    expect(symbols(rows)).toEqual(['USD', 'KIRT']);
    for (const typed of ['kirt', 'Kirt', 'KIRT']) {
      expect(offersFreeText(rows, typed)).toBe(false);
      expect(symbols(narrowSuggestions(rows, typed))).toEqual(['KIRT']);
    }
  });
});
