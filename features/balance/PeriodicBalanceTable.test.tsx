import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import PeriodicBalanceTable from './PeriodicBalanceTable';

describe('PeriodicBalanceTable', () => {
  it('keeps the unit on a row ledger had no price for', () => {
    const out = renderToStaticMarkup(
      <PeriodicBalanceTable
        rows={[
          {
            account: 'Expenses:Food',
            amount: '5 Kirt',
            otherAmounts: ['USD 10'],
            inBaseCurrency: false,
          },
        ]}
        currency="USD"
      />
    );
    expect(out).toMatch(/Kirt\s5/);
  });

  it('shows a base-currency row without a unit', () => {
    const out = renderToStaticMarkup(
      <PeriodicBalanceTable
        rows={[
          { account: 'Expenses:Rent', amount: 'USD 10', inBaseCurrency: true },
        ]}
        currency="USD"
      />
    );
    const body = out.split('<tbody>')[1];
    expect(body).toContain('10');
    expect(body).not.toContain('USD');
  });
});
