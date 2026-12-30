import { describe, expect, it } from 'vitest';
import {
  latestPayeeTransactionArgs,
  parseLatestPayeeTransaction,
} from './latestPayeeTransaction';
import { expenseAdapter } from './types/expense';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { Transaction } from '@/lib/transactions/model';

// The newest "delivery tip" is written last-but-one and in `Kirt`, the alias:
// ledger, not file order, decides which is newest, and names it KIRT.
const JOURNAL = `${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 delivery tip
    Expenses:Food           3 USD
    Assets:Bank

2026-01-09 delivery tip extra
    Expenses:Tips           1 EUR
    Assets:Wallet

2026-01-08 delivery tip
    Expenses:Restaurant   200 Kirt
    Assets:Bank:Blubank

2026-01-05 delivery tip
    Expenses:Taxi           4 EUR
    Assets:Bank

2026-01-06 Joe's (cafe) & "bar" \\ x
    Expenses:Coffee         2 USD
    Assets:Bank
`;

const latest = (payee: string) =>
  withLedgerJournal(JOURNAL, async (run) =>
    parseLatestPayeeTransaction(
      await run(['--sort', '-date', ...latestPayeeTransactionArgs(payee)]),
      false
    )
  );

describe('the newest transaction for a payee', () => {
  it('is the newest by date, read as an expense in the canonical commodity', async () => {
    const data = await latest('delivery tip');
    expect(data?.date).toBe('2026-01-08');
    const expense = expenseAdapter.detect(Transaction.from(data!));
    expect(expense).toMatchObject({
      paidFrom: 'Assets:Bank:Blubank',
      spentOn: 'Expenses:Restaurant',
      currency: 'KIRT',
    });
  });

  it('is none for a payee no transaction has, even a prefix of one', async () => {
    expect(await latest('Unknown shop')).toBeNull();
    expect(await latest('delivery')).toBeNull();
  });

  it('matches a payee with quotes, backslashes and query operators exactly', async () => {
    const data = await latest('Joe\'s (cafe) & "bar" \\ x');
    expect(data?.postings[0].account).toBe('Expenses:Coffee');
  });

  it('is none when a form would misread its amounts', () => {
    const printed = (amount: string) =>
      `2026/01/03 Cafe\n    Expenses:Food  ${amount} USD\n    Assets:Bank\n`;
    expect(parseLatestPayeeTransaction(printed('87,75'), false)).toBeNull();
    expect(parseLatestPayeeTransaction(printed('1,234'), true)).toBeNull();
    expect(parseLatestPayeeTransaction(printed('1.234'), true)).toBeNull();
    expect(
      parseLatestPayeeTransaction(printed('1,234'), false)?.postings[0].amount
    ).toBe('1234');
  });
});
