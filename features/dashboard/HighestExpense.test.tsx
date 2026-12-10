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

  it('lists unpriced spending when nothing could be ranked', () => {
    const html = renderToStaticMarkup(
      <HighestExpense
        top={null}
        unconverted={[
          {
            account: 'Expenses:Travel',
            amount: '900 AU$',
            inBaseCurrency: false,
          },
        ]}
      />
    );
    expect(html).not.toContain('No expenses this month');
    expect(html).toMatch(/Expenses:Travel.*900/);
  });

  it('shows the first three unranked accounts and counts the rest', () => {
    const unconverted = ['Food', 'Rent', 'Gym', 'Gifts', 'Health'].map(
      (name) => ({
        account: `Expenses:${name}`,
        amount: '5 KIRT',
        inBaseCurrency: false,
      })
    );
    const html = renderToStaticMarkup(
      <HighestExpense top={null} unconverted={unconverted} />
    );
    expect(html).toContain('Expenses:Gym');
    expect(html).not.toContain('Expenses:Gifts');
    expect(html).toContain('and 2 more');
  });

  it('says so when there are no expenses', () => {
    expect(
      renderToStaticMarkup(<HighestExpense top={null} unconverted={[]} />)
    ).toContain('No expenses this month');
  });
});
