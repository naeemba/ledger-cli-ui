import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KnownPricesView } from './KnownPricesView';
import { PriceHistoryView } from './PriceHistoryView';
import type { KnownPrice } from '@/lib/prices';

const NOTE = 'marked nomarket — ledger hides its history';

const row = (symbol: string, overrides: Partial<KnownPrice>): KnownPrice => ({
  symbol,
  price: null,
  quote: null,
  date: null,
  ageDays: null,
  stale: false,
  source: 'none',
  ...overrides,
});

const notedSymbols = (rows: KnownPrice[], nomarket: string[]) =>
  renderToStaticMarkup(<KnownPricesView rows={rows} nomarket={nomarket} />)
    .split('<tr>')
    .filter((cells) => cells.includes(NOTE))
    .map((cells) => /href="\/prices\/([^"]+)"/.exec(cells)?.[1]);

describe('the nomarket note', () => {
  it('explains a nomarket row with no date, priced or not', () => {
    const rows = [
      row('BTC', {}),
      row('EUR', { price: 1.1, quote: 'KIRT', source: 'none' }),
      row('KIRT', { price: 1, quote: 'KIRT', source: 'base' }),
      row('AU$', {
        price: 0.6,
        quote: 'USD',
        date: '2026-07-01',
        ageDays: 3,
        source: 'fetched',
      }),
      row('USD', {}),
    ];
    // USD has no price but is not nomarket; KIRT is the base; AU$ has a date.
    expect(notedSymbols(rows, ['BTC', 'EUR', 'KIRT', 'AU$'])).toEqual([
      'BTC',
      'EUR',
    ]);
  });

  it('explains an empty history only for a nomarket commodity', () => {
    const page = (nomarket: boolean) =>
      renderToStaticMarkup(
        <PriceHistoryView symbol="BTC" points={[]} nomarket={nomarket} />
      );
    expect(page(true)).toContain(NOTE);
    expect(page(true)).toContain('href="/currencies"');
    expect(page(false)).not.toContain(NOTE);
  });
});
