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

const notedSymbols = (rows: KnownPrice[]) =>
  renderToStaticMarkup(<KnownPricesView rows={rows} />)
    .split('<tr>')
    .filter((cells) => cells.includes(NOTE))
    .map((cells) => /href="\/prices\/([^"]+)"/.exec(cells)?.[1]);

describe('the nomarket note', () => {
  it('explains a nomarket row, priced or not', () => {
    const rows = [
      row('BTC', { source: 'nomarket' }),
      row('EUR', { price: 1.1, quote: 'KIRT', source: 'nomarket' }),
      row('USD', {}),
    ];
    // USD has no price, but for another reason.
    expect(notedSymbols(rows)).toEqual(['BTC', 'EUR']);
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
