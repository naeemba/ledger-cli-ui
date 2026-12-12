// features/transactions/entry/types/roundTrip.test.ts
//
// The safety net behind the edit-dialog simple forms is that
// detect(draft) -> compile(fields) reproduces the original postings, so a
// saved transaction never silently desyncs from the form used to edit it.
// This file asserts that inverse directly for every adapter where it holds.
//
// fixBalance is excluded: its compile always emits an amount-less assertion
// / adjustment pair (see fixBalance.ts) — the actual balance numbers are
// filled in by ledger on save, not reproduced from detect's output — so
// compile is not a pure inverse of detect. It is covered instead by the
// pickEditSurface routing test in editSurface.test.ts.
import { describe, expect, it } from 'vitest';
import { initDraft } from '../draftReducer';
import { blankedAssertion } from './adapter';
import { exchangeAdapter } from './exchange';
import { expenseAdapter } from './expense';
import { incomeAdapter } from './income';
import { transferAdapter } from './transfer';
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

  it('refuses a save that blanks the amount of a posting with a balance check', () => {
    const fields = { ...paidFromCash(), amount: '' };
    const compiled = expenseAdapter.compile(fields, ctx);
    expect(blankedAssertion(fields, compiled)).toBe(
      'This line has a balance check (= USD 15124.1064); give it an amount or remove the check in Raw'
    );
    // Neither dropped into an assignment nor written out as one.
    expect(compiled.postings[1].assertion).toBeUndefined();
  });

  it('refuses a save whose added item leaves the checked posting to auto-balance', () => {
    const fields = {
      ...paidFromCash(),
      extraItems: [{ account: 'Expenses:Tip', amount: '2', currency: 'USD' }],
    };
    expect(
      blankedAssertion(fields, expenseAdapter.compile(fields, ctx))
    ).toMatch(/^This line has a balance check/);
  });

  it('lets a save through when the checked posting keeps its amount', () => {
    const fields = { ...paidFromCash(), amount: '12' };
    const compiled = expenseAdapter.compile(fields, ctx);
    expect(blankedAssertion(fields, compiled)).toBeNull();
    expect(compiled.postings[1].assertion).toEqual(bank);
  });

  it('drops an assertion from a paying line the form leaves blank', () => {
    const detected = expenseAdapter.detect(
      draftOf([
        { account: 'Expenses:Food', amount: '10', currency: 'USD' },
        {
          account: 'Assets:Bank',
          amount: '-10',
          currency: 'USD',
          assertion: bank,
        },
      ])
    );
    if (!detected) throw new Error('expected expense to be detected');
    const compiled = expenseAdapter.compile(
      {
        ...detected,
        extraItems: [{ account: 'Expenses:Tip', amount: '2', currency: 'USD' }],
      },
      ctx
    );
    // An assertion on an amount-less line would set the bank balance.
    const paying = compiled.postings.find((p) => p.account === 'Assets:Bank');
    expect(paying).toEqual({
      account: 'Assets:Bank',
      amount: '',
      currency: '',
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
