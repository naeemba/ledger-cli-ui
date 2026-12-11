import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import InBaseBarChart, { type InBaseBar } from './InBaseBarChart';

vi.mock('@/components/Chart', () => ({
  default: ({
    data,
    series,
    height,
    horizontalBars,
    keepLabelEnd,
  }: {
    data: Record<string, string | number>[];
    series: { key: string }[];
    height?: number;
    horizontalBars?: boolean;
    keepLabelEnd?: boolean;
  }) => (
    <ul
      data-height={height}
      data-horizontal={horizontalBars}
      data-keep-label-end={keepLabelEnd}
    >
      {data.flatMap((point) =>
        series.map(({ key }) => (
          <li key={`${point.label}-${key}`}>
            {`${point.label}.${key}=${point[key]}`}
          </li>
        ))
      )}
    </ul>
  ),
}));

const html = (
  bars: InBaseBar[],
  horizontalBars?: boolean,
  keepLabelEnd?: boolean
) =>
  renderToStaticMarkup(
    <InBaseBarChart
      bars={bars}
      series={[{ key: 'amount', label: 'Spend (USD)' }]}
      notChartedNote="Some are not charted."
      horizontalBars={horizontalBars}
      keepLabelEnd={keepLabelEnd}
    />
  );

describe('InBaseBarChart', () => {
  it('leaves out a bar ledger had no price for, and says so', () => {
    const out = html([
      { label: 'Expenses:Rent', values: { amount: 10 }, inBaseCurrency: true },
      {
        label: 'Expenses:Food',
        values: { amount: null },
        inBaseCurrency: false,
      },
    ]);
    expect(out).toContain('<li>Expenses:Rent.amount=10</li>');
    expect(out).not.toContain('Expenses:Food');
    expect(out).toContain('Some are not charted.');
  });

  it('charts every base-currency bar and adds no note', () => {
    const out = html([
      { label: 'Expenses:Rent', values: { amount: -10 }, inBaseCurrency: true },
    ]);
    expect(out).toContain('<li>Expenses:Rent.amount=-10</li>');
    expect(out).not.toContain('not charted');
  });

  it('passes every series and its value through to the chart', () => {
    const out = renderToStaticMarkup(
      <InBaseBarChart
        bars={[
          {
            label: 'Jan',
            values: { income: 1234.56, expenses: 10 },
            inBaseCurrency: true,
          },
        ]}
        series={[
          { key: 'income', label: 'Income' },
          { key: 'expenses', label: 'Expenses' },
        ]}
        notChartedNote="Some are not charted."
      />
    );
    expect(out).toContain('<li>Jan.income=1234.56</li>');
    expect(out).toContain('<li>Jan.expenses=10</li>');
  });

  it('passes horizontalBars and keepLabelEnd through and leaves the height to Chart', () => {
    const bars = [
      { label: 'Expenses:Rent', values: { amount: 10 }, inBaseCurrency: true },
    ];
    expect(html(bars, true, true)).toContain(
      '<ul data-horizontal="true" data-keep-label-end="true">'
    );
    expect(html(bars)).toContain(
      '<ul data-height="320" data-horizontal="false" data-keep-label-end="false">'
    );
  });
});
