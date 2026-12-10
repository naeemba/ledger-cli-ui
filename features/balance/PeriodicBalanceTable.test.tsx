import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import PeriodicBalanceTable from './PeriodicBalanceTable';

describe('PeriodicBalanceTable', () => {
  it('keeps the unit on a row ledger had no price for, and says it is not charted', () => {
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
    expect(out).toContain('not charted');
  });

  it('shows a base-currency row without a unit and adds no note', () => {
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
    expect(out).not.toContain('not charted');
  });
});
