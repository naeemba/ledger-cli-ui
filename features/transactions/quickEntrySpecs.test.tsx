import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { DECIMALS_REFUSED } from './AmountInput.util';
import { quickEntryRefusal } from './quickEntryKit';
import {
  expenseSpec,
  QUICK_ENTRY_SPECS,
  type QuickEntryContext,
} from './quickEntrySpecs';

const ctx: QuickEntryContext = {
  accounts: [
    'Assets:Checking',
    'Assets:Savings',
    'Liabilities:Card',
    'Expenses:Groceries',
    'Income:Salary',
  ],
  defaultCurrency: 'USD',
};

const specOf = (kind: string) => {
  const spec = QUICK_ENTRY_SPECS.find((s) => s.kind === kind);
  if (!spec) throw new Error(`no spec ${kind}`);
  return spec;
};

describe('quick-entry specs seed with a blank description', () => {
  it.each(QUICK_ENTRY_SPECS.map((s) => s.kind))('%s', (kind) => {
    expect(specOf(kind).makeEmpty(ctx).payee).toBe('');
  });
});

describe('validate rejects empty fields with the expected message', () => {
  const cases: Array<[string, string]> = [
    ['expense', 'Enter an amount.'],
    ['income', 'Enter an amount.'],
    ['transfer', 'Enter an amount.'],
    ['exchange', 'Enter the amount you gave.'],
    // makeEmpty seeds an account, so the first missing field is the balance.
    ['fix-balance', 'Enter the correct balance.'],
  ];
  it.each(cases)('%s', (kind, message) => {
    const spec = specOf(kind);
    // makeEmpty seeds one account but no amounts, so the empty entry is invalid.
    expect(spec.validate(spec.makeEmpty(ctx))).toBe(message);
  });
});

describe('validate passes a fully filled entry', () => {
  const filled: Record<string, Record<string, string>> = {
    'expense': {
      amount: '10',
      spentOn: 'Expenses:Groceries',
      paidFrom: 'Assets:Checking',
    },
    'income': {
      amount: '10',
      receivedInto: 'Assets:Checking',
      from: 'Income:Salary',
    },
    'transfer': { amount: '10', from: 'Assets:Checking', to: 'Assets:Savings' },
    'exchange': {
      gaveAmount: '10',
      gaveFrom: 'Assets:Checking',
      gotAmount: '9',
      gotCurrency: 'EUR',
      gotInto: 'Assets:Savings',
    },
    'fix-balance': { account: 'Assets:Checking', targetAmount: '100' },
  };
  it.each(Object.keys(filled))('%s', (kind) => {
    const spec = specOf(kind);
    expect(
      spec.validate({ ...spec.makeEmpty(ctx), ...filled[kind] })
    ).toBeNull();
  });
});

describe('same-account guards', () => {
  it('transfer rejects from === to', () => {
    const spec = specOf('transfer');
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '10',
      from: 'Assets:Checking',
      to: 'Assets:Checking',
    };
    expect(spec.validate(fields)).toBe('Source and destination must differ.');
  });

  it.each([
    {
      name: 'exchange rejects one account in one currency',
      gotCurrency: 'USD',
      expected: 'Pick a different account or a different currency to receive.',
    },
    {
      name: 'exchange accepts one account in two currencies',
      gotCurrency: 'AAPL',
      expected: null,
    },
  ])('$name', ({ gotCurrency, expected }) => {
    const spec = specOf('exchange');
    const fields = {
      ...spec.makeEmpty(ctx),
      gaveAmount: '200',
      gaveFrom: 'Assets:Broker',
      gotAmount: '1',
      gotCurrency,
      gotInto: 'Assets:Broker',
    };
    expect(spec.validate(fields)).toBe(expected);
  });

  // ledger books the difference and takes it straight back, so the balance
  // the person asked for is never reached.
  it('fix-balance rejects sending the difference to the fixed account', () => {
    const spec = specOf('fix-balance');
    const fields = {
      ...spec.makeEmpty(ctx),
      account: 'Assets:Checking',
      targetAmount: '100',
      differenceAccount: 'Assets:Checking',
    };
    expect(spec.validate(fields)).toMatch(/must differ/);
  });
});

describe('resolvePayee falls back to a sensible leaf/label', () => {
  const cases: Array<[string, Record<string, string>, string]> = [
    ['expense', { spentOn: 'Expenses:Groceries' }, 'Groceries'],
    ['income', { from: 'Income:Salary' }, 'Salary'],
    ['transfer', {}, 'Transfer'],
    ['exchange', {}, 'Currency exchange'],
    ['fix-balance', {}, 'Balance adjustment'],
  ];
  it.each(cases)('%s', (kind, fields, expected) => {
    const spec = specOf(kind);
    expect(spec.resolvePayee?.({ ...spec.makeEmpty(ctx), ...fields })).toBe(
      expected
    );
  });
});

describe('refund puts money back into an account and credits a category', () => {
  const spec = specOf('refund');

  it('compiles to money-in on the account and the category negated', () => {
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '20',
      receivedInto: 'Assets:Checking',
      from: 'Expenses:Groceries',
    };
    expect(spec.compile(fields, ctx).toWire('create').postings).toEqual([
      { account: 'Assets:Checking', amount: '20', currency: 'USD' },
      { account: 'Expenses:Groceries', amount: '-20', currency: 'USD' },
    ]);
  });

  it('names the payee after the refunded category', () => {
    const fields = { ...spec.makeEmpty(ctx), from: 'Expenses:Groceries' };
    expect(spec.resolvePayee?.(fields)).toBe('Refund: Groceries');
  });

  it('rejects a missing category', () => {
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '20',
      receivedInto: 'Assets:Checking',
    };
    expect(spec.validate(fields)).toBe('Pick the category being refunded.');
  });
});

describe('splits surface extra category lines to the adapter', () => {
  it('expense: each split is its own posting, paid-from balances the rest', () => {
    const spec = specOf('expense');
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '30',
      spentOn: 'Expenses:Groceries',
      paidFrom: 'Assets:Checking',
      extraItems: [
        { account: 'Expenses:Household', amount: '20', currency: 'USD' },
      ],
    };
    const draft = spec.compile(fields, ctx);
    expect(draft.toWire('create').postings).toEqual([
      { account: 'Expenses:Groceries', amount: '30', currency: 'USD' },
      { account: 'Expenses:Household', amount: '20', currency: 'USD' },
      // Amount-less: ledger fills the −50 residual, never JS.
      { account: 'Assets:Checking', amount: '', currency: '' },
    ]);
  });

  it('income: deductions post alongside the source, received-into balances', () => {
    const spec = specOf('income');
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '1000',
      receivedInto: 'Assets:Checking',
      from: 'Income:Salary',
      extraItems: [{ account: 'Expenses:Tax', amount: '200', currency: 'USD' }],
    };
    const draft = spec.compile(fields, ctx);
    expect(draft.toWire('create').postings).toEqual([
      { account: 'Assets:Checking', amount: '', currency: '' },
      { account: 'Income:Salary', amount: '-1000', currency: 'USD' },
      { account: 'Expenses:Tax', amount: '200', currency: 'USD' },
    ]);
  });

  it('drops half-filled split rows (an account or amount alone is not a posting)', () => {
    const spec = specOf('expense');
    const fields = {
      ...spec.makeEmpty(ctx),
      amount: '30',
      spentOn: 'Expenses:Groceries',
      paidFrom: 'Assets:Checking',
      extraItems: [
        { account: 'Expenses:Household', amount: '', currency: 'USD' },
      ],
    };
    const draft = spec.compile(fields, ctx);
    // No real extra → plain two-posting expense with an explicit −30.
    expect(draft.toWire('create').postings).toEqual([
      { account: 'Expenses:Groceries', amount: '30', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-30', currency: 'USD' },
    ]);
  });
});

describe('fix-balance quick dialog', () => {
  it('refuses a blank difference account', () => {
    const spec = specOf('fix-balance');
    const fields = {
      ...spec.makeEmpty(ctx),
      account: 'Assets:Checking',
      targetAmount: '100',
      differenceAccount: ' ',
    };
    expect(spec.validate(fields)).toMatch(/^Pick /);
  });

  it('shows the balance preview the full-page form shows', () => {
    const spec = specOf('fix-balance');
    const out = renderToStaticMarkup(
      <spec.Fields
        fields={spec.makeEmpty(ctx)}
        update={() => {}}
        accounts={ctx.accounts}
        defaultCurrency="USD"
      />
    );
    expect(out).toContain('Reading the balance');
  });
});

describe('quickEntryRefusal', () => {
  const fields = expenseSpec.makeEmpty({
    accounts: [],
    defaultCurrency: 'USD',
  });
  const extra = { account: 'Expenses:Tip', amount: '0,5', currency: 'USD' };

  it.each([
    ['the amount', { ...fields, amount: '12,50' }],
    ['a split row', { ...fields, amount: '12', extraItems: [extra] }],
  ])('names the decimals in %s of a comma journal', (_name, typed) => {
    expect(quickEntryRefusal(expenseSpec, typed, true)).toBe(DECIMALS_REFUSED);
    expect(quickEntryRefusal(expenseSpec, typed, false)).toMatch(
      /^(Enter an amount|Pick a category)/
    );
  });

  it('leaves a whole number to the form', () => {
    const typed = { ...fields, amount: '12' };
    expect(quickEntryRefusal(expenseSpec, typed, true)).toBe(
      'Pick a category.'
    );
  });
});
