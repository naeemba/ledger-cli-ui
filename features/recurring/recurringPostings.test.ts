import { describe, expect, it } from 'vitest';
import {
  type PostingRow,
  buildRecurringDraft,
  compileRecurringPostings,
  isAmountDerived,
} from './recurringPostings';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { formatPosting } from '@/lib/transactions/schema';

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

  it.each(['', '-1000'])('refuses a deduction of "%s", by name', (amount) => {
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Assets:Bank'),
        row('Expenses:Tax', amount),
      ])
    ).toEqual({
      ok: false,
      error: 'Enter a positive amount for Expenses:Tax, or remove the line.',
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

  it('takes a bill typed as 900 out of the account that pays', () => {
    expect(
      compileRecurringPostings([
        row(' Expenses:Rent ', ' 900 '),
        row('Assets:Bank', '', ''),
        row('', '5'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-900', currency: 'USD' },
      ],
    });
  });

  it('leaves the paying account to cover a second thing the bill pays for', () => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row('Expenses:Parking', '50'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Expenses:Parking', amount: '50', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
      ],
    });
  });

  it.each(['-900', '0', ''])('refuses a bill amount of "%s"', (amount) => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', amount),
        row('Assets:Bank'),
      ])
    ).toEqual({ ok: false, error: 'Enter the amount as a positive number.' });
  });

  it('refuses a negative amount on a line added to a bill', () => {
    // A bill split across two paying accounts is not typed with a minus.
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row('Assets:Cash', '-200'),
      ])
    ).toEqual({
      ok: false,
      error: 'Enter a positive amount for Assets:Cash, or remove the line.',
    });
  });

  it('refuses a bill with nothing to pay it', () => {
    expect(
      compileRecurringPostings([row('Expenses:Rent', '900'), row('')])
    ).toEqual({ ok: false, error: 'Pick the account it is paid from.' });
  });

  it('saves an entry under any other account as typed', () => {
    expect(
      compileRecurringPostings([
        row('Assets:Savings', '100'),
        row('Assets:Bank', '-100'),
        row('', '5'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Assets:Savings', amount: '100', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-100', currency: 'USD' },
      ],
    });
  });
});

describe('isAmountDerived', () => {
  it('works out only the second line, and only of a bill or a salary', () => {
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
      true
    );
    expect(
      isAmountDerived([row('Assets:Savings'), row('Assets:Bank')], 1)
    ).toBe(false);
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

// What ledger makes of an entry the form compiled, once it is in a journal
// that already has several commodities and an aliased one.
describe('compiled entries in a journal with several commodities', () => {
  const booked = async (date: string, rows: PostingRow[]) => {
    const compiled = compileRecurringPostings(rows);
    if (!compiled.ok) throw new Error(compiled.error);
    const transaction = [
      `${date} Recurring`,
      // As the app writes a posting to the journal.
      ...compiled.postings.map(formatPosting),
    ].join('\n');
    const stdout = await withLedgerJournal(
      `${SEVERAL_COMMODITIES_JOURNAL}\n${transaction}\n`,
      (run) =>
        run([
          'register',
          '--begin',
          date,
          '--format',
          '%(account) %(quantity(scrub(amount))) %(commodity(scrub(amount)))\n',
        ])
    );
    return stdout.trim().split('\n');
  };

  it('books a salary of 5000 typed in Kirt as KIRT, out of Income and into the bank', async () => {
    expect(
      await booked('2026-02-01', [
        row('Income:Salary', '5000', 'Kirt'),
        row('Assets:Bank', '', ''),
      ])
    ).toEqual(['Income:Salary -5000 KIRT', 'Assets:Bank 5000 KIRT']);
  });

  it('lets ledger work out what a salary leaves after tax, in EUR', async () => {
    expect(
      await booked('2026-02-01', [
        row('Income:Salary', '5000', 'EUR'),
        row('Assets:Bank'),
        row('Expenses:Tax', '1000', 'EUR'),
      ])
    ).toEqual([
      'Income:Salary -5000 EUR',
      'Assets:Bank 4000 EUR',
      'Expenses:Tax 1000 EUR',
    ]);
  });

  it('books a bill of 900 USD out of the account that pays', async () => {
    expect(
      await booked('2026-02-01', [
        row('Expenses:Rent', '900'),
        row('Assets:Bank', '', ''),
      ])
    ).toEqual(['Expenses:Rent 900 USD', 'Assets:Bank -900 USD']);
  });
});
