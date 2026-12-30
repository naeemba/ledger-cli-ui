// features/transactions/entry/types/fixBalance.test.ts
import { describe, it, expect } from 'vitest';
import { fixBalanceAdapter, type FixBalanceFields } from './fixBalance';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { Transaction } from '@/lib/transactions/model';
import {
  formatTransaction,
  transactionDraftSchema,
} from '@/lib/transactions/schema';

const ctx = { defaultCurrency: 'USD' };
const header = {
  date: '2026-06-29',
  payee: 'Balance adjustment',
  status: 'none' as const,
  note: '',
};

describe('fixBalanceAdapter.compile', () => {
  it('books the difference to Equity:Adjustments unless told otherwise', () => {
    const draft = fixBalanceAdapter.compile(
      {
        ...fixBalanceAdapter.emptyFields(ctx),
        ...header,
        account: 'Assets:Checking',
        targetAmount: '1234.56',
        targetCurrency: 'USD',
      },
      ctx
    );
    expect(draft.postings).toEqual([
      {
        account: 'Assets:Checking',
        amount: '',
        currency: '',
        assertion: { amount: '1234.56', currency: 'USD' },
      },
      { account: 'Equity:Adjustments', amount: '', currency: '' },
    ]);
  });

  it('books a real difference to the picked account in ledger', async () => {
    const draft = fixBalanceAdapter.compile(
      {
        ...header,
        account: 'Assets:Checking',
        targetAmount: '95',
        targetCurrency: 'USD',
        differenceAccount: 'Expenses:Fees:MovingMoney',
      },
      ctx
    );
    const entry = formatTransaction(
      transactionDraftSchema.parse(draft.toWire('create'))
    );
    const balances = await withLedgerJournal(
      `2026-01-01 Open
    Assets:Checking                             USD 100
    Equity:Opening Balances

${entry}
`,
      (run) =>
        run([
          'balance',
          '--flat',
          '--no-total',
          '--format',
          '%(account)|%(quantity(scrub(display_total)))\n',
        ])
    );
    expect(balances.trim().split('\n')).toEqual([
      'Assets:Checking|95',
      'Equity:Opening Balances|-100',
      'Expenses:Fees:MovingMoney|5',
    ]);
  });
});

describe('fixBalanceAdapter.detect', () => {
  const draft = Transaction.of('2026-06-29', 'Balance adjustment', 'none', '', [
    {
      account: 'Assets:Checking',
      amount: '',
      currency: '',
      assertion: { amount: '1234.56', currency: 'USD' },
    },
    { account: 'Expenses:Fees:MovingMoney', amount: '', currency: '' },
  ]);
  it('reads the account the difference went to', () => {
    expect(fixBalanceAdapter.detect(draft)).toEqual({
      date: '2026-06-29',
      payee: 'Balance adjustment',
      status: 'none',
      note: '',
      uid: undefined,
      account: 'Assets:Checking',
      targetAmount: '1234.56',
      targetCurrency: 'USD',
      differenceAccount: 'Expenses:Fees:MovingMoney',
    });
  });
  it('round-trips compile -> detect', () => {
    const fields: FixBalanceFields = {
      ...header,
      uid: undefined,
      account: 'Assets:Savings',
      targetAmount: '500',
      targetCurrency: 'USD',
      differenceAccount: 'Expenses:Fees:MovingMoney',
    };
    expect(
      fixBalanceAdapter.detect(fixBalanceAdapter.compile(fields, ctx))
    ).toEqual(fields);
  });
  it('rejects an assignment whose other posting has its own amount', () => {
    expect(
      fixBalanceAdapter.detect(
        Transaction.of(draft.date, draft.payee, draft.status, draft.note, [
          draft.postings[0],
          {
            account: 'Expenses:Fees:MovingMoney',
            amount: '5',
            currency: 'USD',
          },
        ])
      )
    ).toBeNull();
  });
  it('rejects a fix written with the difference first, which a save would swap', () => {
    expect(
      fixBalanceAdapter.detect(
        Transaction.of(draft.date, draft.payee, draft.status, draft.note, [
          draft.postings[1],
          draft.postings[0],
        ])
      )
    ).toBeNull();
  });
  it('rejects a plain expense pair', () => {
    expect(
      fixBalanceAdapter.detect(
        Transaction.of(draft.date, draft.payee, draft.status, draft.note, [
          { account: 'Expenses:Groceries', amount: '42.50', currency: 'USD' },
          { account: 'Assets:Checking', amount: '-42.50', currency: 'USD' },
        ])
      )
    ).toBeNull();
  });
});
