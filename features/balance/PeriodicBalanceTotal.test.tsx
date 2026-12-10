import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import PeriodicBalanceTotal from './PeriodicBalanceTotal';

describe('PeriodicBalanceTotal', () => {
  it('notes a total ledger could not convert whole', () => {
    expect(
      renderToStaticMarkup(
        <PeriodicBalanceTotal
          total={{ account: 'Total', amount: '5 Kirt', inBaseCurrency: false }}
          currency="USD"
        />
      )
    ).toContain('No price to convert all of it to USD');
  });

  it('adds no note to a total in the base currency', () => {
    expect(
      renderToStaticMarkup(
        <PeriodicBalanceTotal
          total={{ account: 'Total', amount: 'USD 10', inBaseCurrency: true }}
          currency="USD"
        />
      )
    ).not.toContain('No price');
  });
});
