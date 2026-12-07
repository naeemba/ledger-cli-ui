import { describe, expect, it } from 'vitest';
import { compileRecurringPostings } from './recurringPostings';

const row = (account: string, amount = '', currency = 'USD') => ({
  account,
  amount,
  currency,
});

describe('compileRecurringPostings', () => {
  it('books a salary typed as 5000 out of Income and into the account', () => {
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Assets:Bank', '', ''),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Assets:Bank', amount: '5000', currency: 'USD' },
        { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
      ],
    });
  });

  it('ignores an amount left on the account the income is paid into', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', '5000'),
      row('Assets:Bank', '-5000'),
    ]);
    expect(compiled.ok && compiled.postings[0]).toEqual({
      account: 'Assets:Bank',
      amount: '5000',
      currency: 'USD',
    });
  });

  it('leaves the account to take what a deduction line leaves of the income', () => {
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Assets:Bank'),
        row('Expenses:Tax', '1000'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
        { account: 'Expenses:Tax', amount: '1000', currency: 'USD' },
      ],
    });
  });

  it.each(['-5000', '0', '', 'abc'])(
    'refuses an income amount of "%s"',
    (amount) => {
      expect(
        compileRecurringPostings([
          row('Income:Salary', amount),
          row('Assets:Bank'),
        ])
      ).toEqual({ ok: false, error: 'Enter the income as a positive amount.' });
    }
  );

  it('refuses an income entry with no account to be paid into', () => {
    expect(
      compileRecurringPostings([row('Income:Salary', '5000'), row('')])
    ).toEqual({ ok: false, error: 'Pick the account it is paid into.' });
  });

  it('saves a bill as typed, dropping a line with no account', () => {
    expect(
      compileRecurringPostings([
        row(' Expenses:Rent ', ' 900 '),
        row('Assets:Bank', '', 'USD'),
        row('', '5'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
      ],
    });
  });
});
