import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HighestExpense from './HighestExpense';

describe('HighestExpense', () => {
  it('lists every amount of an account it could not rank', () => {
    const html = renderToStaticMarkup(
      <HighestExpense
        top={{
          account: 'Expenses:Rent',
          amount: '80 USD',
          inBaseCurrency: true,
        }}
        unconverted={[
          {
            account: 'Expenses:Snacks',
            amount: '5 KIRT',
            otherAmounts: ['3 USD'],
            inBaseCurrency: false,
          },
        ]}
      />
    );
    expect(html).toContain('Expenses:Rent');
    expect(html).toContain('Not ranked');
    expect(html).toMatch(/Expenses:Snacks.*KIRT\s5.*, .*USD\s3/);
  });

  it('says so when there are no expenses', () => {
    expect(
      renderToStaticMarkup(<HighestExpense top={null} unconverted={[]} />)
    ).toContain('No expenses this month');
  });
});
