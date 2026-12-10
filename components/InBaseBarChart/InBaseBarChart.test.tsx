import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import InBaseBarChart, { type InBaseBar } from './InBaseBarChart';

vi.mock('@/components/Chart', () => ({
  default: ({ data }: { data: { label: string; amount: number }[] }) => (
    <ul>
      {data.map((point) => (
        <li key={point.label}>{`${point.label}=${point.amount}`}</li>
      ))}
    </ul>
  ),
}));

const html = (bars: InBaseBar[]) =>
  renderToStaticMarkup(
    <InBaseBarChart
      bars={bars}
      seriesLabel="Spend (USD)"
      notChartedNote="Some are not charted."
    />
  );

describe('InBaseBarChart', () => {
  it('leaves out a bar ledger had no price for, and says so', () => {
    const out = html([
      { label: 'Expenses:Rent', amount: 'USD 10', inBaseCurrency: true },
      { label: 'Expenses:Food', amount: '5 Kirt', inBaseCurrency: false },
    ]);
    expect(out).toContain('<li>Expenses:Rent=10</li>');
    expect(out).not.toContain('Expenses:Food');
    expect(out).toContain('Some are not charted.');
  });

  it('charts every base-currency bar and adds no note', () => {
    const out = html([
      { label: 'Expenses:Rent', amount: '-10 USD', inBaseCurrency: true },
    ]);
    expect(out).toContain('<li>Expenses:Rent=-10</li>');
    expect(out).not.toContain('not charted');
  });
});
