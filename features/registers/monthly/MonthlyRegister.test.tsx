import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import MonthlyRegister from './MonthlyRegister';

vi.mock('@/components/Chart', () => ({
  default: ({ data }: { data: { label: string }[] }) => (
    <ul>
      {data.map((point) => (
        <li key={point.label}>{point.label}</li>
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
          quantity: 0,
        },
        {
          month: '2026/02/01',
          lines: ['-10 USD'],
          inBaseCurrency: true,
          quantity: -10,
        },
      ]}
      currency="USD"
    />
  );

describe('MonthlyRegister', () => {
  it('shows every line of a month ledger had no price for, and leaves it out of the chart', () => {
    const out = html(false);
    expect(out).toContain('AU$');
    expect(out).toContain('11,995');
    expect(out).toContain('<li>Feb 2026</li>');
    expect(out).not.toContain('<li>Jan 2026</li>');
    expect(out).toContain('not charted');
  });

  it('charts every month in base, shows it without its unit, and adds no note', () => {
    const out = html(true);
    expect(out).toContain('<li>Jan 2026</li>');
    expect(out).toContain('<li>Feb 2026</li>');
    // Nothing between the span's `>` and the nbsp: no unit in front.
    expect(out).toContain('> (10)</span>');
    expect(out).not.toContain('not charted');
  });
});
