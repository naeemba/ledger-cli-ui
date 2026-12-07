import { describe, expect, it } from 'vitest';
import {
  buildRecurringDraft,
  compileRecurringPostings,
  isAmountDerived,
} from './recurringPostings';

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
      // Income first, as typed: the upcoming list names an entry by its
      // first posting.
      postings: [
        { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
        { account: 'Assets:Bank', amount: '5000', currency: 'USD' },
      ],
    });
  });

  it('ignores an amount left on the account the income is paid into', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', '5000'),
      row('Assets:Bank', '-5000'),
    ]);
    expect(compiled.ok && compiled.postings[1]).toEqual({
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
        { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Expenses:Tax', amount: '1000', currency: 'USD' },
      ],
    });
  });

  it.each(['-5000', '0', '', 'abc', '+5000', '5000.'])(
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

  it('refuses a deduction left where the account paid into was', () => {
    // What removing the Assets:Bank line of a three-line salary leaves.
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Expenses:Tax', '1000'),
      ])
    ).toEqual({ ok: false, error: 'Pick the account it is paid into.' });
  });

  it('refuses a deduction with no amount, by name', () => {
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Assets:Bank'),
        row('Expenses:Tax'),
      ])
    ).toEqual({
      ok: false,
      error: 'Enter an amount for Expenses:Tax, or remove the line.',
    });
  });

  it('books the income in its own currency', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', ' 5000 ', 'EUR'),
      row('Assets:Bank', '', 'USD'),
    ]);
    expect(compiled.ok && compiled.postings).toEqual([
      { account: 'Income:Salary', amount: '-5000', currency: 'EUR' },
      { account: 'Assets:Bank', amount: '5000', currency: 'EUR' },
    ]);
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

describe('isAmountDerived', () => {
  it('works out only the second line, and only of an income entry', () => {
    const salary = [
      row('Income:Salary'),
      row('Assets:Bank'),
      row('Expenses:Tax'),
    ];
    expect([0, 1, 2].map((index) => isAmountDerived(salary, index))).toEqual([
      false,
      true,
      false,
    ]);
    expect(isAmountDerived([row('Expenses:Rent'), row('Assets:Bank')], 1)).toBe(
      false
    );
    expect(isAmountDerived([], 1)).toBe(false);
  });
});

describe('buildRecurringDraft', () => {
  const schedule = { unit: 'month', count: '2', anchor: '2026-01-05' } as const;

  it('posts the compiled postings, not the lines as typed', () => {
    const { draft, error } = buildRecurringDraft(schedule, ' Salary ', [
      row('Income:Salary', '5000'),
      row('Assets:Bank'),
    ]);
    expect(error).toBeNull();
    expect(JSON.parse(draft)).toEqual({
      schedule: { unit: 'month', count: 2, anchor: '2026-01-05' },
      note: 'Salary',
      postings: [
        { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
        { account: 'Assets:Bank', amount: '5000', currency: 'USD' },
      ],
    });
  });

  it('posts no postings for an entry it refuses, and says why', () => {
    const { draft, error } = buildRecurringDraft(schedule, '', [
      row('Income:Salary', '-5000'),
      row('Assets:Bank'),
    ]);
    expect(error).toBe('Enter the income as a positive amount.');
    expect(JSON.parse(draft).postings).toEqual([]);
  });
});
