import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import UnchartedMonthsNote from './UnchartedMonthsNote';

describe('UnchartedMonthsNote', () => {
  it('explains a gap before a converted month', () => {
    const out = renderToStaticMarkup(
      <UnchartedMonthsNote
        rows={[
          { date: '2026/11/01', value: null, amount: '3 AAA' },
          { date: '2026/12/01', value: 5, amount: '5 usd' },
        ]}
        currency="usd"
      />
    );
    expect(out).toContain('are not charted');
    expect(out).toContain('USD');
  });

  it('renders nothing when every month converted', () => {
    expect(
      renderToStaticMarkup(
        <UnchartedMonthsNote
          rows={[{ date: '2026/12/01', value: 5, amount: '5 usd' }]}
          currency="usd"
        />
      )
    ).toBe('');
  });
});
