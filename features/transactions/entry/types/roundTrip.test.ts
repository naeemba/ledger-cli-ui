// features/transactions/entry/types/roundTrip.test.ts
//
// The safety net behind the edit-dialog simple forms is that
// detect(draft) -> compile(fields) reproduces the original postings, so a
// saved transaction never silently desyncs from the form used to edit it.
// This file asserts that inverse directly for every adapter.
import { describe, expect, it } from 'vitest';
import { initDraft } from '../draftReducer';
import { headerForOtherType } from './adapter';
import { exchangeAdapter } from './exchange';
import { expenseAdapter } from './expense';
import { fixBalanceAdapter } from './fixBalance';
import { incomeAdapter } from './income';
import {
  blankedAssertion,
  typedFormRefusal,
  typeLensRefusal,
} from './registry';
import { transferAdapter } from './transfer';
import { parseJournalFile } from '@/lib/journal/parser';
import type { Posting } from '@/lib/transactions/model';

const ctx = { defaultCurrency: 'USD' };

const draftOf = (postings: Posting[]) =>
  initDraft(
    { date: '2026-07-14', payee: 'Test', status: 'none', note: '', postings },
    'USD'
  );

describe('detect -> compile round trip', () => {
  it('expense: rebuilds the original postings', () => {
    const draft = draftOf([
      { account: 'Expenses:Food', amount: '10', currency: 'USD' },
      { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
    ]);
    const detected = expenseAdapter.detect(draft);
    if (!detected) throw new Error('expected expense to be detected');
    expect(expenseAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });

  it('income: rebuilds the original postings', () => {
    const draft = draftOf([
      { account: 'Assets:Checking', amount: '1000', currency: 'USD' },
      { account: 'Income:Salary', amount: '-1000', currency: 'USD' },
    ]);
    const detected = incomeAdapter.detect(draft);
    if (!detected) throw new Error('expected income to be detected');
    expect(incomeAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });

  it('transfer: rebuilds the original postings', () => {
    const draft = draftOf([
      { account: 'Assets:Savings', amount: '100', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-100', currency: 'USD' },
    ]);
    const detected = transferAdapter.detect(draft);
    if (!detected) throw new Error('expected transfer to be detected');
    expect(transferAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });

  it('transfer (debt): rebuilds a receivable/payable pair back to its accounts', () => {
    // The accepted simplification routes a debt (Assets:Receivable / Liabilities:
    // Payable) to the Transfer form. This is the pair most likely to silently
    // corrupt a balance if the round trip ever stops reproducing the accounts.
    const draft = draftOf([
      { account: 'Assets:Receivable:Bob', amount: '50', currency: 'USD' },
      { account: 'Liabilities:Payable:Bob', amount: '-50', currency: 'USD' },
    ]);
    const detected = transferAdapter.detect(draft);
    if (!detected) throw new Error('expected debt pair to be detected');
    expect(transferAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });

  it('exchange: rebuilds the original postings, including the cost annotation', () => {
    const draft = draftOf([
      {
        account: 'Assets:EUR-Wallet',
        amount: '92',
        currency: 'EUR',
        cost: { amount: '100', currency: 'USD' },
      },
      { account: 'Assets:Checking', amount: '-100', currency: 'USD' },
    ]);
    const detected = exchangeAdapter.detect(draft);
    if (!detected) throw new Error('expected exchange to be detected');
    expect(exchangeAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });

  it('fix-balance: rebuilds the original postings, each comment on its own line', () => {
    const draft = draftOf([
      {
        account: 'Assets:Checking',
        amount: '',
        currency: '',
        assertion: { amount: '95', currency: 'USD' },
        comment: 'counted',
      },
      {
        account: 'Expenses:Fees:MovingMoney',
        amount: '',
        currency: '',
        comment: 'lost',
      },
    ]);
    const detected = fixBalanceAdapter.detect(draft);
    if (!detected) throw new Error('expected fix-balance to be detected');
    expect(fixBalanceAdapter.compile(detected, ctx).postings).toEqual(
      draft.postings
    );
  });
});

describe('detect -> compile keeps what the form does not show', () => {
  const bank = { amount: '15124.1064', currency: 'USD' };
  const cases = [
    {
      adapter: expenseAdapter,
      postings: [
        {
          account: 'Expenses:Food',
          amount: '10',
          currency: 'USD',
          comment: ':food:',
        },
        {
          account: 'Assets:Bank',
          amount: '-10',
          currency: 'USD',
          assertion: bank,
          comment: 'paid\n:reconciled:',
        },
      ],
    },
    {
      adapter: incomeAdapter,
      postings: [
        {
          account: 'Assets:Bank',
          amount: '1000',
          currency: 'USD',
          assertion: bank,
        },
        {
          account: 'Income:Salary',
          amount: '-1000',
          currency: 'USD',
          comment: 'December',
        },
      ],
    },
    {
      adapter: transferAdapter,
      postings: [
        {
          account: 'Assets:Savings',
          amount: '100',
          currency: 'USD',
          comment: ':moved:',
        },
        {
          account: 'Assets:Bank',
          amount: '-100',
          currency: 'USD',
          assertion: bank,
        },
      ],
    },
    {
      adapter: exchangeAdapter,
      postings: [
        {
          account: 'Assets:Crypto',
          amount: '0.1',
          currency: 'BTC',
          cost: { amount: '5000', currency: 'USD' },
          assertion: { amount: '1', currency: 'BTC' },
          comment: 'bought',
        },
        { account: 'Assets:Bank', amount: '-5000', currency: 'USD' },
      ],
    },
  ];

  for (const { adapter, postings } of cases) {
    it(`${adapter.id}: comments and assertions stay on their posting`, () => {
      const draft = draftOf(postings);
      const detected = adapter.detect(draft);
      if (!detected) throw new Error(`expected ${adapter.id} to be detected`);
      expect(adapter.compile(detected as never, ctx).postings).toEqual(
        draft.postings
      );
    });
  }

  const paidFromCash = () => {
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        {
          account: 'Assets:Cash',
          amount: '-10',
          currency: 'USD',
          comment: 'from the jar',
          assertion: bank,
        },
      ])
    );
    if (!detected) throw new Error('expected expense to be detected');
    return detected;
  };

  it('keeps a comment on its posting when the form changes its account', () => {
    const compiled = expenseAdapter.compile(
      { ...paidFromCash(), paidFrom: 'Assets:Bank' },
      ctx
    );
    expect(compiled.note).toBe('');
    expect(compiled.postings).toEqual([
      { account: 'Expenses:Food', amount: '10', currency: 'USD' },
      {
        account: 'Assets:Bank',
        amount: '-10',
        currency: 'USD',
        comment: 'from the jar',
      },
    ]);
  });

  it('keeps each comment on its own posting when the form changes both accounts', () => {
    const detected = expenseAdapter.detect(
      draftOf([
        {
          account: 'Expenses:Food',
          amount: '10',
          currency: 'USD',
          comment: ':food:',
        },
        {
          account: 'Assets:Cash',
          amount: '-10',
          currency: 'USD',
          comment: 'from the jar',
        },
      ])
    );
    if (!detected) throw new Error('expected expense to be detected');
    const compiled = expenseAdapter.compile(
      { ...detected, spentOn: 'Expenses:Dining', paidFrom: 'Assets:Bank' },
      ctx
    );
    expect(compiled.postings.map((p) => [p.account, p.comment])).toEqual([
      ['Expenses:Dining', ':food:'],
      ['Assets:Bank', 'from the jar'],
    ]);
  });

  const blankAmount = {
    expense: { amount: '' },
    income: { amount: '' },
    transfer: { amount: '' },
    exchange: { gotAmount: '' },
  };
  for (const { adapter, postings } of cases) {
    it(`${adapter.id}: refuses a save that blanks a checked amount, keeping the check`, () => {
      const detected = adapter.detect(draftOf(postings));
      if (!detected) throw new Error(`expected ${adapter.id} to be detected`);
      const compiled = adapter.compile(
        {
          ...detected,
          ...blankAmount[adapter.id as keyof typeof blankAmount],
        } as never,
        ctx
      );
      const checked = postings.find((p) => p.assertion)!;
      const posting = compiled.postings.find(
        (p) => p.account === checked.account
      );
      // Still on its line for Raw to show, and refused until it has an
      // amount again or the check goes.
      expect(posting).toMatchObject({
        amount: '',
        assertion: checked.assertion,
      });
      expect(blankedAssertion(compiled)).toBe(
        `This line has a balance check (= ${checked.assertion!.currency} ${checked.assertion!.amount}); give it an amount or remove the check in Raw`
      );
    });
  }

  it('lets a save through when the checked posting keeps its amount', () => {
    const compiled = expenseAdapter.compile(
      { ...paidFromCash(), amount: '12' },
      ctx
    );
    expect(blankedAssertion(compiled)).toBeNull();
    expect(compiled.postings[1].assertion).toEqual(bank);
  });

  it('leaves alone a balance assignment the entry started with', () => {
    const tangem = draftOf([
      {
        account: 'Assets:Crypto:Tangem:First',
        amount: '',
        currency: '',
        assertion: { amount: '0', currency: 'BTC' },
      },
      {
        account: 'Assets:Crypto:Tangem:Third',
        amount: '',
        currency: '',
        assertion: { amount: '1.02943231', currency: 'BTC' },
      },
      { account: 'Expenses:Fees', amount: '', currency: '' },
    ]);
    expect(blankedAssertion(tangem, tangem.postings)).toBeNull();
    expect(blankedAssertion(tangem)).toMatch(/^This line has a balance check/);
  });

  it('refuses a save that moves a checked line to another account', () => {
    const fields = { ...paidFromCash(), paidFrom: 'Assets:Bank' };
    expect(typedFormRefusal(fields, expenseAdapter.compile(fields, ctx))).toBe(
      'This line has a balance check (Assets:Cash = USD 15124.1064); keep its account, or remove the check in Raw and save before changing or removing the line'
    );
  });

  // The journal spells the check with an alias; the edit loads it renamed.
  it('judges a check the journal spells with an alias as the edit loads it', () => {
    const [entry] = parseJournalFile(
      'main.ledger',
      [
        '2026/12/10 to Samin',
        '    Expenses:Gift  40,000 KIRT',
        '    Assets:Bank  -40,000 KIRT = 36,976.7864 Kirt',
        '',
      ].join('\n')
    );
    const loaded = entry
      .withCommodityNames(new Map([['Kirt', 'KIRT']]))
      .toWire('edit');
    const detected = expenseAdapter.detect(draftOf(loaded.postings));
    if (!detected) throw new Error('expected expense to be detected');
    expect(
      typedFormRefusal(detected, expenseAdapter.compile(detected, ctx))
    ).toBeNull();
    const moved = { ...detected, paidFrom: 'Assets:Cash' };
    expect(typedFormRefusal(moved, expenseAdapter.compile(moved, ctx))).toMatch(
      /^This line has a balance check \(Assets:Bank = KIRT 36976\.7864\); keep its account/
    );
  });

  it('refuses a save that removes a checked line', () => {
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        {
          account: 'Expenses:Tip',
          amount: '2',
          currency: 'USD',
          assertion: { amount: '40', currency: 'USD' },
        },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ])
    );
    if (!detected) throw new Error('expected expense to be detected');
    const fields = { ...detected, extraItems: [] };
    expect(
      typedFormRefusal(fields, expenseAdapter.compile(fields, ctx))
    ).toMatch(/^This line has a balance check \(Expenses:Tip = USD 40\)/);
  });

  it('lets a save through that keeps every checked line', () => {
    const fields = { ...paidFromCash(), payee: 'Lunch' };
    expect(
      typedFormRefusal(fields, expenseAdapter.compile(fields, ctx))
    ).toBeNull();
  });

  it('lets Fix balance save the balance assignment it writes on purpose', () => {
    const compiled = fixBalanceAdapter.compile(
      {
        ...fixBalanceAdapter.emptyFields(ctx),
        date: '2026-07-14',
        payee: 'Fix balance',
        account: 'Assets:Bank',
        targetAmount: '100',
        targetCurrency: 'USD',
      },
      ctx
    );
    expect(compiled.postings.some((p) => p.assertion)).toBe(true);
    expect(typeLensRefusal('fix-balance', compiled)).toBeNull();
  });

  it('refuses a save whose added item leaves the checked paying line blank', () => {
    const fields = {
      ...paidFromCash(),
      extraItems: [{ account: 'Expenses:Tip', amount: '2', currency: 'USD' }],
    };
    const compiled = expenseAdapter.compile(fields, ctx);
    expect(
      compiled.postings.find((p) => p.account === 'Assets:Cash')
    ).toMatchObject({ amount: '', assertion: bank });
    expect(blankedAssertion(compiled)).toMatch(
      /^This line has a balance check \(= USD 15124\.1064\)/
    );
    expect(typedFormRefusal(fields, compiled)).toMatch(
      /^This line has a balance check/
    );
  });

  it('moves the comment of a line the form removed to the note', () => {
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        {
          account: 'Expenses:Tip',
          amount: '2',
          currency: 'USD',
          comment: 'for the waiter',
        },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ])
    );
    if (!detected) throw new Error('expected expense to be detected');
    const compiled = expenseAdapter.compile(
      { ...detected, extraItems: [] },
      ctx
    );
    expect(compiled.note).toBe('for the waiter');
    expect(compiled.postings.some((p) => p.comment)).toBe(false);
  });

  it('keeps the comment and balance check of an extra item removed and added again', () => {
    const tip = { account: 'Expenses:Tip', amount: '2', currency: 'USD' };
    const checkedTip = { ...tip, comment: 'for the waiter', assertion: bank };
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        checkedTip,
        { account: 'Assets:Cash', amount: '', currency: '' },
      ])
    )!;
    // The form adds a row as a new item, so it has no `origin`.
    const compiled = expenseAdapter.compile(
      { ...detected, extraItems: [tip] },
      ctx
    );
    expect(compiled.postings[1]).toEqual(checkedTip);
    expect(compiled.note).toBe('');
  });

  it('leaves a second item on the same account without the comment of the first', () => {
    const tip = { account: 'Expenses:Tip', amount: '2', currency: 'USD' };
    const secondTip = { ...tip, amount: '1' };
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { ...tip, comment: 'a' },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ])
    )!;
    const compiled = expenseAdapter.compile(
      { ...detected, extraItems: [...detected.extraItems, secondTip] },
      ctx
    );
    expect(compiled.postings.slice(1, 3)).toEqual([
      { ...tip, comment: 'a' },
      secondTip,
    ]);
    expect(compiled.note).toBe('');
  });

  it('gives two items on one account their own comments when both are removed and added again', () => {
    const tip = { account: 'Expenses:Tip', amount: '2', currency: 'USD' };
    const secondTip = { ...tip, amount: '3' };
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        { ...tip, comment: 'a' },
        { ...secondTip, comment: 'b' },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ])
    )!;
    const compiled = expenseAdapter.compile(
      { ...detected, extraItems: [tip, secondTip] },
      ctx
    );
    expect(compiled.postings.slice(1, 3)).toEqual([
      { ...tip, comment: 'a' },
      { ...secondTip, comment: 'b' },
    ]);
    expect(compiled.note).toBe('');
  });

  it('moves the comment of a line the transfer form does not read to the note', () => {
    const savings = { account: 'Assets:Savings', currency: 'USD' };
    const detected = transferAdapter.detect(
      draftOf([
        { ...savings, amount: '100' },
        { ...savings, amount: '-5', comment: 'bank fee' },
        { account: 'Assets:Bank', amount: '-95', currency: 'USD' },
      ])
    )!;
    const compiled = transferAdapter.compile(detected, ctx);
    expect(compiled.note).toBe('bank fee');
    expect(compiled.postings.some((p) => p.comment)).toBe(false);
  });

  describe('a comment follows its own line when several lines change at once', () => {
    const detected = expenseAdapter.detect(
      draftOf([
        {
          account: 'Assets:Cash',
          amount: '',
          currency: '',
          comment: 'from the jar',
        },
        {
          account: 'Expenses:Food',
          amount: '10',
          currency: 'USD',
          comment: ':food:',
        },
        {
          account: 'Expenses:Tip',
          amount: '2',
          currency: 'USD',
          comment: 'for the waiter',
        },
      ])
    )!;
    const added = { account: 'Expenses:Taxi', amount: '5', currency: 'USD' };

    it.each([
      {
        name: 'an item is removed and the paying account changed',
        patch: { extraItems: [], paidFrom: 'Assets:Bank' },
        comments: [
          ['Expenses:Food', ':food:'],
          ['Assets:Bank', 'from the jar'],
        ],
        note: 'for the waiter',
      },
      {
        name: 'an item is added and the paying account changed',
        patch: {
          extraItems: [...detected.extraItems, added],
          paidFrom: 'Assets:Bank',
        },
        comments: [
          ['Expenses:Food', ':food:'],
          ['Expenses:Tip', 'for the waiter'],
          ['Expenses:Taxi', undefined],
          ['Assets:Bank', 'from the jar'],
        ],
        note: '',
      },
      {
        name: 'both accounts change and the paying line was written first',
        patch: { spentOn: 'Expenses:Dining', paidFrom: 'Assets:Bank' },
        comments: [
          ['Expenses:Dining', ':food:'],
          ['Expenses:Tip', 'for the waiter'],
          ['Assets:Bank', 'from the jar'],
        ],
        note: '',
      },
    ])('$name', ({ patch, comments, note }) => {
      const compiled = expenseAdapter.compile({ ...detected, ...patch }, ctx);
      expect(compiled.postings.map((p) => [p.account, p.comment])).toEqual(
        comments
      );
      expect(compiled.note).toBe(note);
    });
  });

  it('puts comments on the note, not on a line of another role, when the type changes', () => {
    const draft = draftOf([
      {
        account: 'Expenses:Food',
        amount: '10',
        currency: 'USD',
        comment: ':food:',
      },
      { account: 'Assets:Bank', amount: '-10', currency: 'USD' },
    ]);
    const compiled = transferAdapter.compile(
      {
        ...transferAdapter.emptyFields(ctx),
        ...headerForOtherType(draft),
        amount: '10',
        from: 'Assets:Bank',
        to: 'Assets:Savings',
      },
      ctx
    );
    expect(compiled.note).toBe(':food:');
    expect(compiled.postings.some((p) => p.comment)).toBe(false);
  });

  describe('an exchange within one account, its paying line written first', () => {
    const stock = {
      account: 'Assets:Broker',
      amount: '1',
      currency: 'AAPL',
      cost: { amount: '200', currency: 'USD' },
    };
    const fee = { account: 'Expenses:Fees', amount: '1', currency: 'USD' };
    const paid = {
      account: 'Assets:Broker',
      amount: '-200',
      currency: 'USD',
      comment: 'settled in cash',
    };
    const checkedPaid = {
      ...paid,
      assertion: { amount: '800', currency: 'USD' },
    };
    const blankPaid = { ...paid, amount: '', currency: '' };

    it.each([
      {
        name: 'the balance check and comment on the paying line',
        written: [checkedPaid, stock],
        saved: [stock, checkedPaid],
      },
      {
        name: 'the comment on a paying line the save leaves blank',
        written: [{ ...paid, amount: '-201' }, stock, fee],
        saved: [stock, fee, blankPaid],
      },
      {
        name: 'the comment on a paying line written blank',
        written: [blankPaid, stock],
        saved: [stock, paid],
      },
    ])('keeps $name', ({ written, saved }) => {
      const detected = exchangeAdapter.detect(draftOf(written));
      if (!detected) throw new Error('expected exchange to be detected');
      const compiled = exchangeAdapter.compile(detected, ctx);
      expect(compiled.postings).toEqual(saved);
      expect(compiled.note).toBe('');
    });

    it('leaves two paying lines that cannot be told apart to the raw editor', () => {
      const half = { ...paid, amount: '-100' };
      expect(
        exchangeAdapter.detect(
          draftOf([
            { ...half, comment: 'first half' },
            { ...half, comment: 'second half' },
            stock,
          ])
        )
      ).toBeNull();
    });
  });

  it('leaves a balance assignment to the raw editor', () => {
    expect(
      transferAdapter.detect(
        draftOf([
          { account: 'Assets:Savings', amount: '100', currency: 'USD' },
          { account: 'Assets:Bank', amount: '', currency: '', assertion: bank },
        ])
      )
    ).toBeNull();
  });
});
