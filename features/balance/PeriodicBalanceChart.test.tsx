import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import PeriodicBalanceChart from './PeriodicBalanceChart';

vi.mock('@/components/Chart', () => ({
  default: ({ data }: { data: { account: string }[] }) => (
    <ul>
      {data.map((point) => (
        <li key={point.account}>{point.account}</li>
      ))}
    </ul>
  ),
}));

describe('PeriodicBalanceChart', () => {
  it('leaves out a row ledger had no price for, and says so', () => {
    const out = renderToStaticMarkup(
      <PeriodicBalanceChart
        rows={[
          { account: 'Expenses:Rent', amount: 'USD 10', inBaseCurrency: true },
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
    expect(out).toContain('<li>Expenses:Rent</li>');
    expect(out).not.toContain('Expenses:Food');
    expect(out).toContain('not charted');
  });

  it('charts every base-currency row and adds no note', () => {
    const out = renderToStaticMarkup(
      <PeriodicBalanceChart
        rows={[
          { account: 'Expenses:Rent', amount: 'USD 10', inBaseCurrency: true },
        ]}
        currency="USD"
      />
    );
    expect(out).toContain('<li>Expenses:Rent</li>');
    expect(out).not.toContain('not charted');
  });
});
