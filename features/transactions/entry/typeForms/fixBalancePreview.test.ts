import { describe, it, expect } from 'vitest';
import {
  accountBalanceArgs,
  extractAccountBalance,
  isSafeLedgerArg,
} from './fixBalancePreview';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('accountBalanceArgs against the real ledger', () => {
  const journal = `
2026/01/01 Fees
    Expenses:Fees:Bank          5.00 USD
    Expenses:FeesOther          7.00 USD
    Expenses:Food:Lunch         3.00 USD
    Expenses:Food               1.00 USD
    Assets:Bank (Old)          -2.00 EUR
    Liabilities:Card            5.00 USD
    Liabilities:Card:Payments  -5.00 USD
    Assets:Checking

P 2026/01/01 EUR 1.10 USD
`;
  const balanceOf = (account: string, currency: string) =>
    withLedgerJournal(journal, async (run) =>
      extractAccountBalance(
        await run([
          '--sort',
          '-date',
          ...accountBalanceArgs(account, currency),
        ]),
        account
      )
    );

  it('reads 0 for a parent whose only child ledger folds it into', async () => {
    expect(await balanceOf('Expenses:Fees', 'USD')).toBe('0');
  });

  it("reads a parent's own postings, not its children's", async () => {
    expect(await balanceOf('Expenses:Food', 'USD')).toBe('1.00');
  });

  it('reads a parent whose own amount its child cancels', async () => {
    expect(await balanceOf('Liabilities:Card', 'USD')).toBe('5.00');
  });

  it('reads 0 for a top-level account with no postings of its own', async () => {
    expect(await balanceOf('Expenses', 'USD')).toBe('0');
  });

  it('reads an account whose name a regex would misread', async () => {
    expect(await balanceOf('Assets:Bank (Old)', 'USD')).toBe('-2.20');
  });

  it('reads a leaf in its own commodity when no currency is asked', async () => {
    expect(await balanceOf('Expenses:Fees:Bank', '')).toBe('5.00');
  });
});

describe('extractAccountBalance', () => {
  it('extracts the numeric balance for the matching account', () => {
    const stdout = 'Assets:Cash|1,240.00 USD\n';
    expect(extractAccountBalance(stdout, 'Assets:Cash')).toBe('1240.00');
  });

  it('handles negative balances and a leading symbol', () => {
    const stdout = 'Liabilities:Card|$-50.00\n';
    expect(extractAccountBalance(stdout, 'Liabilities:Card')).toBe('-50.00');
  });

  it('returns "0" when the account is absent', () => {
    expect(extractAccountBalance('', 'Assets:Cash')).toBe('0');
  });
});

describe('isSafeLedgerArg', () => {
  it('accepts ordinary account paths and currencies', () => {
    expect(isSafeLedgerArg('Assets:Cash')).toBe(true);
    expect(isSafeLedgerArg('Liabilities:Credit Card')).toBe(true);
    expect(isSafeLedgerArg('USD')).toBe(true);
  });

  it('rejects empty / whitespace-only values', () => {
    expect(isSafeLedgerArg('')).toBe(false);
    expect(isSafeLedgerArg('   ')).toBe(false);
  });

  it('rejects values that begin with a dash (argv flag smuggling)', () => {
    expect(isSafeLedgerArg('-X')).toBe(false);
    expect(isSafeLedgerArg('--init-file=/etc/passwd')).toBe(false);
    expect(isSafeLedgerArg('  --collapse')).toBe(false);
  });
});
