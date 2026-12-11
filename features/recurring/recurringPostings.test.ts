import { describe, expect, it } from 'vitest';
import {
  type PostingRow,
  accountPlaceholder,
  buildRecurringDraft,
  compileRecurringPostings,
  entryHint,
  isAmountDerived,
  openingPostings,
  placeErrors,
  removalText,
  withAddedPosting,
} from './recurringPostings';
import {
  expenseHistoryArgs,
  lastPaidFrom,
} from '@/features/notebook/notebookLedger';
import { formatRecurring } from '@/lib/journal/recurring';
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
      lines: [0, 1],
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
      lines: [0, 1, 2],
    });
  });

  it('lets part of a salary go to a second account', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', '5000'),
      row('Assets:Bank'),
      row('Assets:Savings', '1000'),
    ]);
    expect(compiled.ok && compiled.postings).toEqual([
      { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
      { account: 'Assets:Bank', amount: '', currency: '' },
      { account: 'Assets:Savings', amount: '1000', currency: 'USD' },
    ]);
  });

  it('saves no paid-into line when the deductions take the whole income', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', '5000'),
      row('Assets:Bank'),
      row('Expenses:Tax', '5000'),
    ]);
    expect(compiled.ok && compiled.postings).toEqual([
      { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
      { account: 'Expenses:Tax', amount: '5000', currency: 'USD' },
    ]);
  });

  it('leaves ledger one balancing line for a deduction in another currency', () => {
    const compiled = compileRecurringPostings([
      row('Income:Salary', '5000'),
      row('Assets:Bank'),
      row('Expenses:Tax', '100', 'EUR'),
    ]);
    expect(compiled.ok && compiled.postings).toEqual([
      { account: 'Income:Salary', amount: '-5000', currency: 'USD' },
      { account: 'Assets:Bank', amount: '', currency: '' },
      { account: 'Expenses:Tax', amount: '100', currency: 'EUR' },
    ]);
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
        row('', ''),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-900', currency: 'USD' },
      ],
      lines: [0, 1],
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
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Expenses:Parking', amount: '50', currency: 'USD' },
      ],
      lines: [0, 1, 2],
    });
  });

  it('keeps the paying line of a bill whose part covers it, for ledger to settle', () => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row('Assets:Wallet', '900'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Assets:Wallet', amount: '-900', currency: 'USD' },
      ],
      lines: [0, 1, 2],
    });
  });

  it('saves the lines in the order typed, and names the line each came from', () => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row(''),
        row('Expenses:Parking', '50'),
        row('Assets:Bank', '100'),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Expenses:Parking', amount: '50', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-100', currency: 'USD' },
      ],
      lines: [0, 1, 3, 4],
    });
  });

  // Both kinds share the check, so one table holds every amount it refuses.
  describe.each([
    [
      'Income:Salary',
      'Enter the income as a number like 5000 or 5000.00, with no sign.',
    ],
    [
      'Expenses:Rent',
      'Enter the amount as a number like 500 or 500.00, with no sign.',
    ],
  ])('an amount on %s', (account, error) => {
    it.each(['-900', '0', '', 'abc', '+900', '900.', '.5'])(
      'is refused as "%s"',
      (amount) => {
        expect(
          compileRecurringPostings([row(account, amount), row('Assets:Bank')])
        ).toEqual({ ok: false, error });
      }
    );
  });

  it('refuses an income entry with no account to be paid into', () => {
    expect(
      compileRecurringPostings([row('Income:Salary', '5000'), row('')])
    ).toEqual({
      ok: false,
      error: 'Pick the account it is paid into, on the second line.',
    });
  });

  it('refuses a bill with nothing to pay it', () => {
    expect(
      compileRecurringPostings([row('Expenses:Rent', '900'), row('')])
    ).toEqual({
      ok: false,
      error: 'Pick the account it is paid from, on the second line.',
    });
  });

  it('refuses a deduction left where the account paid into was', () => {
    // What removing the Assets:Bank line of a three-line salary leaves.
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Expenses:Tax', '1000'),
      ])
    ).toEqual({
      ok: false,
      error: 'Pick the account it is paid into, on the second line.',
    });
  });

  it.each(['Assets:Cash', 'Liabilities:Card'])(
    'takes the part of a bill typed on %s out of it, and leaves the rest to the second line',
    (account) => {
      const compiled = compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row(account, '200'),
      ]);
      expect(compiled.ok && compiled.postings).toEqual([
        { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account, amount: '-200', currency: 'USD' },
      ]);
    }
  );

  // Typed with a minus, or with none, on a paying line or one the form
  // cannot classify: the form works the sign out, so neither is an amount.
  it.each([
    ['Assets:Cash', '-200'],
    ['Assets:Cash', ''],
    ['Wallet:Cash', '-200'],
  ])('refuses a bill split with %s "%s", by name', (account, amount) => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row(account, amount),
      ])
    ).toEqual({
      ok: false,
      error: `Enter an amount for ${account} as a number like 500, with no sign, or remove the line.`,
    });
  });

  it('leaves a part in another spelling of the currency to the server', () => {
    // Only ledger knows `AUD` is `AU$`: settleSplitBill reads it there.
    const compiled = compileRecurringPostings([
      row('Expenses:Rent', '900', 'AU$'),
      row('Assets:Bank'),
      row('Assets:Cash', '200', 'AUD'),
    ]);
    expect(compiled.ok && compiled.postings[2]).toEqual({
      account: 'Assets:Cash',
      amount: '-200',
      currency: 'AUD',
    });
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
      error:
        'Enter an amount for Expenses:Tax as a number like 500, with no sign, or remove the line.',
    });
  });

  it('refuses an amount on an added line that has no account', () => {
    // A name typed into the picker and not picked leaves the line like this.
    expect(
      compileRecurringPostings([
        row('Income:Salary', '5000'),
        row('Assets:Bank'),
        row('', '1000'),
      ])
    ).toEqual({
      ok: false,
      error:
        'Pick an account for the 1000 on the added line, or remove the line.',
    });
  });

  it.each(['Income:Salary', 'Expenses:Rent'])(
    'refuses an income account on a line added to %s',
    (account) => {
      expect(
        compileRecurringPostings([
          row(account, '900'),
          row('Assets:Bank'),
          row('Income:Bonus', '500'),
        ])
      ).toEqual({
        ok: false,
        error:
          'Income:Bonus is an income account: save it as a recurring entry of its own.',
      });
    }
  );

  it('refuses an amount with no account on a line added to any entry', () => {
    expect(
      compileRecurringPostings([
        row('Assets:Savings', '100'),
        row('Assets:Bank', '-100'),
        row('', '5'),
      ])
    ).toEqual({
      ok: false,
      error: 'Pick an account for the 5 on the added line, or remove the line.',
    });
  });

  it('calls a minus on an expense line of a bill a wrong amount, not a split', () => {
    expect(
      compileRecurringPostings([
        row('Expenses:Rent', '900'),
        row('Assets:Bank'),
        row('Expenses:Coupon', '-5'),
      ])
    ).toEqual({
      ok: false,
      error:
        'Enter an amount for Expenses:Coupon as a number like 500, with no sign, or remove the line.',
    });
  });

  it('saves an entry under any other account as typed', () => {
    expect(
      compileRecurringPostings([
        row('Assets:Savings', '100'),
        row('Assets:Bank', '-100'),
        row('', ''),
      ])
    ).toEqual({
      ok: true,
      postings: [
        { account: 'Assets:Savings', amount: '100', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-100', currency: 'USD' },
      ],
      lines: [0, 1],
    });
  });
});

describe('the server refusals the form places', () => {
  it('shows a refused amount under the line its posting came from and the rest below the form', () => {
    const fieldErrors = {
      'postings.2.amount': 'Part is larger than the bill (900).',
      'schedule': 'Pick a schedule.',
    };
    expect(placeErrors(fieldErrors, [0, 1, 3])).toEqual({
      byLine: new Map([[3, 'Part is larger than the bill (900).']]),
      unplaced: [['schedule', 'Pick a schedule.']],
    });
    // A refusal of a posting the form's lines no longer save stays in sight.
    expect(placeErrors(fieldErrors, [0, 1]).unplaced).toHaveLength(2);
    // While the lines do not compile, the refused amount is stale: not shown.
    expect(placeErrors(fieldErrors, null)).toEqual({
      byLine: new Map(),
      unplaced: [['schedule', 'Pick a schedule.']],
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

describe('what the form says about its lines', () => {
  it('names the second line by its side and marks every example as one', () => {
    expect(accountPlaceholder(null, 0)).toBe('e.g. Netflix or Salary');
    expect(accountPlaceholder('expense', 1)).toBe('Paid from, e.g. Checking');
    expect(accountPlaceholder('income', 1)).toBe('Paid into, e.g. Checking');
    expect(accountPlaceholder(null, 1)).toBe('Paid from, e.g. Checking');
    expect(accountPlaceholder('expense', 2)).toBe(
      'Also paid for or from, e.g. Parking or Cash'
    );
    expect(accountPlaceholder('income', 3)).toBe('Deduction, e.g. Tax');
  });

  it('asks for a blank amount only where the form does not work one out', () => {
    const second = row('Assets:Bank', '', '');
    expect(entryHint([row('Expenses:Rent'), second])).toContain(
      'paid from the second account'
    );
    expect(entryHint([row('Income:Salary'), second])).toContain(
      'lands in the second account'
    );
    expect(entryHint([row('Assets:Savings'), second])).toContain(
      'Leave one amount blank'
    );
    // An empty form works out the second line as soon as the first is picked.
    const empty = entryHint([row(''), second]);
    expect(empty).not.toContain('Leave one amount blank');
    expect(empty).toContain('its amount is worked out');
  });

  it('names the entry a delete removes by its note, lines and schedule', () => {
    expect(
      removalText({
        note: 'Netflix',
        period: 'every 1 months from 2026/01/05',
        postings: [row('Expenses:Netflix', '15'), row('Assets:Bank', '', '')],
      })
    ).toBe(
      '"Netflix": Expenses:Netflix USD 15 → Assets:Bank, every 1 months from 2026/01/05. It is removed from the journal.'
    );
  });
});

describe('withAddedPosting', () => {
  it("opens an added line in the entry line's currency, picked by hand or not", () => {
    const opened = openingPostings(
      { account: 'Assets:Bank', commodity: 'KIRT' },
      ['Assets:Bank'],
      'USD'
    );
    expect(withAddedPosting(opened, 'USD')[2]).toMatchObject({
      account: '',
      amount: '',
      currency: 'KIRT',
    });
    const repicked = [{ ...opened[0]!, currency: 'EUR' }, opened[1]!];
    expect(withAddedPosting(repicked, 'USD')[2]?.currency).toBe('EUR');
  });

  it('falls back to the base currency when the entry line has none', () => {
    const opened = openingPostings({ account: '', commodity: '' }, [], 'USD');
    const cleared = [{ ...opened[0]!, currency: '' }, opened[1]!];
    expect(withAddedPosting(cleared, 'USD')[2]?.currency).toBe('USD');
  });
});

describe('openingPostings', () => {
  const ACCOUNTS = ['Expenses:Food', 'Assets:Bank', 'Assets:Wallet'];

  it('opens on the account the last expense was paid from, in the commodity it was paid in', () =>
    withLedgerJournal(SEVERAL_COMMODITIES_JOURNAL, async (run) => {
      // The lunch was written in Kirt, which ledger reads as KIRT.
      const paidFrom = lastPaidFrom(await run(expenseHistoryArgs(true)));
      const [entry, payer] = openingPostings(paidFrom, ACCOUNTS, 'USD');
      expect(entry).toMatchObject({
        account: '',
        amount: '',
        currency: 'KIRT',
      });
      expect(payer).toMatchObject({ account: 'Assets:Bank', amount: '' });
    }));

  it('opens on the first money account the journal has, in the base currency, before any expense', () => {
    const [entry, payer] = openingPostings(
      { account: '', commodity: '' },
      ['Expenses:Food', 'Assets:Wallet', 'Assets:Bank'],
      'USD'
    );
    expect(entry?.currency).toBe('USD');
    // The first the paying picker lists, never an account the journal lacks,
    // which ledger --strict refuses.
    expect(payer?.account).toBe('Assets:Wallet');
  });

  it('leaves the paying line empty when the journal has no money account', () => {
    const [, payer] = openingPostings(
      { account: '', commodity: '' },
      ['Expenses:Food'],
      'USD'
    );
    expect(payer?.account).toBe('');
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
    expect(error).toBe(
      'Enter the income as a number like 5000 or 5000.00, with no sign.'
    );
    expect(JSON.parse(draft).postings).toEqual([]);
  });

  it('refuses a budget for anything but spending, in its own words', () => {
    const lines = [row('Income:Salary', '500'), row('Assets:Bank')];
    expect(buildRecurringDraft(schedule, '', lines).error).toBeNull();
    const budget = buildRecurringDraft(schedule, '', lines, { budget: true });
    expect(budget.error).toBe(
      'A budget is for spending: pick an account under Expenses.'
    );
    expect(JSON.parse(budget.draft).postings).toEqual([]);
    // Nothing picked yet is not a wrong pick.
    expect(
      buildRecurringDraft(schedule, '', [row(''), row('Assets:Bank')], {
        budget: true,
      }).error
    ).toBeNull();
  });
});

// What ledger makes of what the form saves, in a journal that already has
// several commodities and an aliased one. Each entry is written as the app
// writes it: the `~` block through formatRecurring, and beside it the
// occurrence the app posts from that block, the same postings under a date.
describe('compiled entries in a journal with several commodities', () => {
  const compiledPostings = (rows: PostingRow[]) => {
    const compiled = compileRecurringPostings(rows);
    if (!compiled.ok) throw new Error(compiled.error);
    return compiled.postings;
  };
  const written = (date: string, rows: PostingRow[], budget = false) => {
    const postings = compiledPostings(rows);
    return [
      formatRecurring({ period: 'Monthly', budget, postings }),
      '',
      `${date} Recurring`,
      ...postings.map(formatPosting),
      '',
    ].join('\n');
  };

  it('books a salary, a salary with tax and a bill as typed, signs worked out', async () => {
    const journal = [
      SEVERAL_COMMODITIES_JOURNAL,
      written('2026-02-01', [
        row('Income:Salary', '5000', 'KIRT'),
        row('Assets:Bank', '', ''),
      ]),
      written('2026-02-02', [
        row('Income:Salary', '5000', 'EUR'),
        row('Assets:Bank'),
        row('Expenses:Tax', '1000', 'EUR'),
      ]),
      written('2026-02-03', [
        row('Expenses:Rent', '900'),
        row('Assets:Bank', '', ''),
      ]),
    ].join('\n');

    const [register, bank] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        run([
          'register',
          '--begin',
          '2026-02-01',
          '--format',
          '%(account) %(quantity(scrub(amount))) %(commodity(scrub(amount)))\n',
        ]),
        // The journal's own postings take part here: 10000 KIRT to open, a
        // lunch of 5 booked under the alias `Kirt`, and the salary.
        run([
          'balance',
          'Assets:Bank',
          '--limit',
          'commodity == "KIRT"',
          '--format',
          '%(quantity(scrub(display_total))) %(commodity(scrub(display_total)))\n',
        ]),
      ])
    );

    expect(register.trim().split('\n')).toEqual([
      'Income:Salary -5000 KIRT',
      'Assets:Bank 5000 KIRT',
      'Income:Salary -5000 EUR',
      'Assets:Bank 4000 EUR',
      'Expenses:Tax 1000 EUR',
      'Expenses:Rent 900 USD',
      'Assets:Bank -900 USD',
    ]);
    expect(bank.trim().split('\n')[0]).toBe('14995 KIRT');
  });

  it('books a bill split across three paying accounts, each typed positive', async () => {
    // KIRT is the journal's aliased commodity: the opening balance is in
    // KIRT, the lunch in `Kirt`, and the bill's parts must land with both.
    const journal = [
      SEVERAL_COMMODITIES_JOURNAL,
      written('2026-02-03', [
        row('Expenses:Rent', '900', 'KIRT'),
        row('Assets:Bank', '', ''),
        row('Assets:Wallet', '200', 'KIRT'),
        row('Liabilities:Card', '50', 'KIRT'),
      ]),
    ].join('\n');

    const [register, bank] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        run([
          'register',
          '--begin',
          '2026-02-01',
          '--format',
          '%(account) %(quantity(scrub(amount))) %(commodity(scrub(amount)))\n',
        ]),
        run([
          'balance',
          'Assets:Bank',
          '--limit',
          'commodity == "KIRT"',
          '--format',
          '%(quantity(scrub(display_total))) %(commodity(scrub(display_total)))\n',
        ]),
      ])
    );

    expect(register.trim().split('\n')).toEqual([
      'Expenses:Rent 900 KIRT',
      'Assets:Bank -650 KIRT',
      'Assets:Wallet -200 KIRT',
      'Liabilities:Card -50 KIRT',
    ]);
    // 10000 to open, less the lunch of 5 and the bill's 650.
    expect(bank.trim().split('\n')[0]).toBe('9345 KIRT');
  });

  it('budgets a line split across two paying accounts', async () => {
    const journal = [
      SEVERAL_COMMODITIES_JOURNAL,
      formatRecurring({
        period: 'Monthly',
        budget: true,
        postings: compiledPostings([
          row('Expenses:Food', '500', 'KIRT'),
          row('Assets:Bank', '', ''),
          row('Assets:Wallet', '100', 'KIRT'),
        ]),
      }),
      '',
      '2026-02-10 Groceries',
      '    Expenses:Food    120 Kirt',
      '    Assets:Bank',
      '',
    ].join('\n');

    const [food, payers] = await withLedgerJournal(journal, (run) =>
      Promise.all([
        run(['budget', '^Expenses', '--period', '2026/02', '--flat']),
        // What each paying account is budgeted to give. No commodity
        // --limit: ledger cannot read the commodity of the groceries'
        // auto-balanced line here and stops.
        run(['budget', '^Assets', '--period', '2026/02', '--flat']),
      ])
    );

    expect(food.trim().split(/\s+/)).toEqual([
      '120',
      'KIRT',
      '500',
      'KIRT',
      '-380',
      'KIRT',
      '24%',
      'Expenses:Food',
    ]);
    // Spent, budgeted, left, percent: the groceries, written in `Kirt`,
    // came out of the bank, against its 400 KIRT of the line.
    expect(
      payers
        .trim()
        .split('\n')
        .slice(0, 2)
        .map((line) => line.trim().split(/\s+/))
    ).toEqual([
      ['-120', 'KIRT', '-400', 'KIRT', '280', 'KIRT', '30%', 'Assets:Bank'],
      ['0', '-100', 'KIRT', '100', 'KIRT', '0', 'Assets:Wallet'],
    ]);
  });

  it('budgets against a line saved with its paying side worked out', async () => {
    const journal = [
      SEVERAL_COMMODITIES_JOURNAL,
      formatRecurring({
        period: 'Monthly',
        budget: true,
        postings: compiledPostings([
          row('Expenses:Food', '500'),
          row('Assets:Bank', '', ''),
        ]),
      }),
      '',
      '2026-02-10 Groceries',
      '    Expenses:Food    120 USD',
      '    Assets:Bank',
      '',
    ].join('\n');

    const stdout = await withLedgerJournal(journal, (run) =>
      run(['budget', '^Expenses', '--period', '2026/02', '--flat'])
    );

    expect(stdout.trim().split(/\s+/)).toEqual([
      '120',
      'USD',
      '500',
      'USD',
      '-380',
      'USD',
      '24%',
      'Expenses:Food',
    ]);
  });
});
