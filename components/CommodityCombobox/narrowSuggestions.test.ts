import { describe, expect, it } from 'vitest';
import {
  emptyListMessage,
  hasSymbol,
  narrowSuggestions,
  offersFreeText,
  rowsToShow,
} from './narrowSuggestions';
import { buildCommoditySuggestions } from '@/features/currencies/actions/buildCommoditySuggestions';
import { symbolMatches } from '@/features/currencies/actions/symbolMatches';
import type { CommoditySuggestion } from '@/features/currencies/actions/types';
import { aliasesByCommodity, parseAliasMap } from '@/lib/prices/definitions';
import { parseCommodityList } from '@/lib/settings/parseCommodityList';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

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

  it('never offers a currency the journal has as new, an aliased one included', async () => {
    const stdout = await withLedgerJournal(SEVERAL_COMMODITIES_JOURNAL, (run) =>
      run(['commodities'])
    );
    // ledger folds the alias into the commodity it names. Without the alias
    // it lists `Kirt` beside `KIRT`.
    expect(stdout.trim().split('\n')).toEqual([
      'AU$',
      'BTC',
      'EUR',
      'KIRT',
      'USD',
    ]);
    // What the picker holds once it has opened: the journal's own rows.
    const rows = buildCommoditySuggestions({
      query: '',
      journal: parseCommodityList(stdout, 'USD'),
      aliases: aliasesByCommodity(parseAliasMap(SEVERAL_COMMODITIES_JOURNAL)),
      mappings: new Map(),
      coinMap: new Map(),
      fiatCodes: [],
      coinHits: [],
    });

    expect(symbols(rows)).toEqual(['USD', 'AU$', 'BTC', 'EUR', 'KIRT']);
    // AU$ is found by the alias the owner types, and AUD is not new.
    for (const typed of ['aud', 'AUD', 'au$']) {
      expect(offersFreeText(rows, typed)).toBe(false);
      expect(symbols(narrowSuggestions(rows, typed))).toEqual(['AU$']);
    }
    for (const typed of ['kirt', 'Kirt', 'KIRT']) {
      expect(offersFreeText(rows, typed)).toBe(false);
      expect(symbols(narrowSuggestions(rows, typed))).toEqual(['KIRT']);
    }
    expect(offersFreeText(rows, 'eur')).toBe(false);
    expect(offersFreeText(rows, 'Btc')).toBe(false);
    expect(offersFreeText(rows, 'gbp')).toBe(true);
  });
});

describe('emptyListMessage', () => {
  it('says the currencies could not be read when the lookup was not answered', () => {
    expect(emptyListMessage([], true)).toBe('Searching…');
    expect(emptyListMessage([], false)).toContain('could not be read');
    expect(emptyListMessage(journal, false)).toBe('No matches');
  });
});
