// features/transactions/entry/typeLensState.test.ts
import { describe, it, expect } from 'vitest';
import { initDraft } from './draftReducer';
import {
  initialPickForDraft,
  resolveTypeLensState,
  typeChangeRefusal,
} from './typeLensState';
import { expenseAdapter } from './types/expense';

const ctx = { defaultCurrency: 'USD' };

const emptyDraft = () => initDraft({ date: '2026-07-05' }, 'USD');

// A guided expense that the user has only started filling: a payee is typed
// but the accounts and amount are still blank, so no adapter can detect it yet.
const partialExpenseDraft = () =>
  expenseAdapter.compile(
    { ...expenseAdapter.emptyFields(ctx), payee: 'Cafe' },
    ctx
  );

const expenseDraft = () =>
  initDraft(
    {
      date: '2026-07-05',
      payee: 'Cafe',
      postings: [
        { account: 'Expenses:Food', amount: '5', currency: 'USD' },
        { account: 'Assets:Checking', amount: '-5', currency: 'USD' },
      ],
    },
    'USD'
  );

const unrecognizedDraft = () =>
  initDraft(
    {
      date: '2026-07-05',
      payee: 'Split',
      postings: [
        { account: 'Equity:Opening Balances', amount: '10', currency: 'USD' },
        { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
      ],
    },
    'USD'
  );

describe('resolveTypeLensState', () => {
  it('keeps a picked form open while its draft is still being filled', () => {
    // Regression: typing a payee before the accounts/amount makes the draft
    // non-empty yet undetectable. The picked form must stay open, not collapse
    // into the "doesn't map to a quick type" notice.
    const { selectedId, chipsDisabled } = resolveTypeLensState(
      partialExpenseDraft(),
      'expense'
    );
    expect(selectedId).toBe('expense');
    expect(chipsDisabled).toBe(false);
  });

  it('offers the pick prompt for an empty draft with nothing picked', () => {
    const { selectedId, chipsDisabled } = resolveTypeLensState(
      emptyDraft(),
      null
    );
    expect(selectedId).toBe(null);
    expect(chipsDisabled).toBe(false);
  });

  it('selects the detected type for a recognized draft', () => {
    const { selectedId, chipsDisabled } = resolveTypeLensState(
      expenseDraft(),
      null
    );
    expect(selectedId).toBe('expense');
    expect(chipsDisabled).toBe(false);
  });

  it('disables the chips for an unrecognized incoming draft', () => {
    const { selectedId, chipsDisabled } = resolveTypeLensState(
      unrecognizedDraft(),
      null
    );
    expect(selectedId).toBe(null);
    expect(chipsDisabled).toBe(true);
  });
});

describe('initialPickForDraft', () => {
  it('seeds the detected type so editing it survives a transient mismatch', () => {
    expect(initialPickForDraft(expenseDraft())).toBe('expense');
  });

  it('seeds the Expense type for an empty draft', () => {
    expect(initialPickForDraft(emptyDraft())).toBe('expense');
  });

  it('seeds the kept type for an empty draft after "Save & add another"', () => {
    expect(initialPickForDraft(emptyDraft(), 'transfer')).toBe('transfer');
  });

  it('seeds the detected type over a kept one for a filled draft', () => {
    expect(initialPickForDraft(expenseDraft(), 'transfer')).toBe('expense');
  });

  it('seeds nothing for an unrecognized draft', () => {
    expect(initialPickForDraft(unrecognizedDraft())).toBe(null);
  });
});

describe('typeChangeRefusal', () => {
  const bankCheck = { amount: '100', currency: 'USD' };
  const checkedDraft = () =>
    initDraft(
      {
        date: '2026-07-05',
        payee: 'Cafe',
        postings: [
          { account: 'Expenses:Food', amount: '5', currency: 'USD' },
          {
            account: 'Assets:Checking',
            amount: '-5',
            currency: 'USD',
            assertion: bankCheck,
          },
        ],
      },
      'USD'
    );

  it('refuses a type change when a line has a balance check', () => {
    expect(typeChangeRefusal('transfer', 'expense', checkedDraft())).toBe(
      'This line has a balance check (Assets:Checking = USD 100); remove the check in Raw and save before changing the type'
    );
  });

  it('refuses it when the entry started with a check the form already moved away', () => {
    expect(
      typeChangeRefusal(
        'transfer',
        'expense',
        expenseDraft(),
        checkedDraft().postings
      )
    ).toMatch(/^This line has a balance check \(Assets:Checking = USD 100\)/);
  });

  it('lets the type already shown be picked again', () => {
    expect(typeChangeRefusal('expense', 'expense', checkedDraft())).toBeNull();
  });

  it('lets a type change through when no line has one', () => {
    expect(typeChangeRefusal('transfer', 'expense', expenseDraft())).toBeNull();
  });
});
