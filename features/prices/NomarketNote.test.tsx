import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { KnownPricesView } from './KnownPricesView';
import { PriceHistoryView } from './PriceHistoryView';
import type { KnownPrice } from '@/lib/prices';
import type { NomarketDeclaration } from '@/lib/prices/nomarket';

const NOTE = 'marked nomarket — ledger hides any price history it has';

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
      row('BTC', {
        source: 'nomarket',
        nomarket: { files: ['definitions.ledger'] },
      }),
      row('EUR', {
        price: 1.1,
        quote: 'KIRT',
        source: 'nomarket',
        nomarket: { files: ['definitions.ledger'] },
      }),
      row('USD', {}),
    ];
    // USD has no price, but for another reason.
    expect(notedSymbols(rows)).toEqual(['BTC', 'EUR']);
  });

  it('explains an empty history only for a nomarket commodity', () => {
    const page = (nomarket?: NomarketDeclaration) =>
      renderToStaticMarkup(
        <PriceHistoryView symbol="BTC" points={[]} nomarket={nomarket} />
      );
    expect(page({ files: ['definitions.ledger'] })).toContain(NOTE);
    expect(page()).not.toContain(NOTE);
  });

  it('always sends the owner to Currencies, to every row that sets it', () => {
    const note = (files: string[]) =>
      renderToStaticMarkup(
        <KnownPricesView
          rows={[row('BTC', { source: 'nomarket', nomarket: { files } })]}
        />
      );
    const single = note(['price-db.ledger']);
    expect(single).toContain('href="/currencies"');
    expect(single).toContain('(its price-db.ledger row)');
    expect(single).not.toContain('each of its rows');

    const several = note(['definitions.ledger', 'price-db.ledger']);
    expect(several).toContain('href="/currencies"');
    expect(several).toContain(
      'each of its rows on <a class="underline" href="/currencies">Currencies</a> (definitions.ledger, price-db.ledger)'
    );
  });
});
