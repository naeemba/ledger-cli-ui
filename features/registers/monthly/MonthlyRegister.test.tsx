import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import MonthlyRegister from './MonthlyRegister';

vi.mock('@/components/Chart', () => ({
  default: ({ data }: { data: { month: string }[] }) => (
    <ul>
      {data.map((point) => (
        <li key={point.month}>{point.month}</li>
      ))}
    </ul>
  ),
}));

const html = (inBaseCurrency: boolean) =>
  renderToStaticMarkup(
    <MonthlyRegister
      rows={[
        {
          month: '2026/01/01',
          lines: ['300 AU$', '11995 USD'],
          inBaseCurrency,
        },
        { month: '2026/02/01', lines: ['-10 USD'], inBaseCurrency: true },
      ]}
      currency="USD"
    />
  );

describe('MonthlyRegister', () => {
  it('shows every line of a month ledger could not convert, with its unit', () => {
    const out = html(false);
    expect(out).toContain('AU$');
    expect(out).toContain('11,995');
  });

  it('leaves a month ledger had no price for out of the chart, and says so', () => {
    const out = html(false);
    expect(out).toContain('<li>Feb 2026</li>');
    expect(out).not.toContain('<li>Jan 2026</li>');
    expect(out).toContain('not charted');
  });

  it('charts every month in base and adds no note', () => {
    expect(html(true)).not.toContain('not charted');
  });
});
