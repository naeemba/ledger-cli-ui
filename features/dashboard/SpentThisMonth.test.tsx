import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SpentThisMonth from './SpentThisMonth';

const html = (spent: string[], fees: string[]): string =>
  renderToStaticMarkup(<SpentThisMonth spent={spent} fees={fees} />);

describe('SpentThisMonth', () => {
  it('leaves the fee line out in a month without fees', () => {
    expect(html(['USD 120.00'], [])).not.toContain('cost of moving money');
  });

  it('shows the fees when there are some', () => {
    const out = html(['USD 120.00'], ['USD 3.50']);
    expect(out).toContain('cost of moving money');
    expect(out).toContain('3.50');
  });

  it('separates several unconverted fee amounts', () => {
    expect(html(['USD 120.00'], ['EUR 2.00', 'USD 1.04'])).toMatch(
      /2\.00.*, .*1\.04/
    );
  });

  it('renders every commodity ledger could not convert', () => {
    const out = html(['USD 120.00', 'EUR 45.00'], []);
    expect(out).toContain('120.00');
    expect(out).toContain('45.00');
  });
});
