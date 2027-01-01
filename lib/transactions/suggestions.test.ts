import { defaultFilter } from 'cmdk';
import { promises as fs } from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyAccount,
  MONEY_ROLES,
} from '@/features/transactions/entry/types/accountRole';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const { layout, runLedger } = vi.hoisted(() => ({
  layout: { mainPath: '', priceDbPath: null, userPriceDbPath: '' },
  runLedger: vi.fn(),
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: {
    pullAndResolveLayout: async () => ({ fingerprint: 'fingerprint', layout }),
    readFile: (file: string) => fs.readFile(file, 'utf-8'),
  },
}));
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));
vi.mock('next/cache', () => ({
  unstable_cache: <T>(compute: T) => compute,
}));

const { declaredAccounts, getAccountSuggestions } =
  await import('./suggestions');

describe('declaredAccounts', () => {
  it('reads column-0 account directives, the name ending where a posting name ends', () => {
    expect(
      declaredAccounts(
        [
          'account Expenses:Eating Out',
          '    note restaurants',
          'account   Expenses:Fun  ; movies',
          '@account Expenses:At',
          '!account Expenses:Bang',
          '!!account Expenses:Two Marks',
          '  account Expenses:Indented',
          '2026/12/01 account book',
          '    Expenses:Food    1 USD',
        ].join('\r\n')
      )
    ).toEqual([
      'Expenses:Eating Out',
      'Expenses:Fun',
      'Expenses:At',
      'Expenses:Bang',
      'Expenses:Two Marks',
    ]);
  });
});

describe('getAccountSuggestions', () => {
  const journal = [
    'include definitions.ledger',
    'account Assets:Savings',
    '2026/12/01 groceries',
    '    Expenses:Food    KIRT 10',
    '    Assets:Bank:Blubank',
  ].join('\n');
  const files = {
    'definitions.ledger':
      'account Expenses:Travel\naccount Expenses:Food\naccount Expenses:Books\n',
    'price-db.ledger':
      'account Expenses:Entertainment\nP 2026/01/01 KIRT 0.01 USD\n',
  };

  it('offers accounts only declared, in any file ledger reads, after the used ones and sorted', async () => {
    await withLedgerJournal(
      journal,
      async (run, mainPath) => {
        layout.mainPath = mainPath;
        layout.userPriceDbPath = path.join(
          path.dirname(mainPath),
          'price-db.ledger'
        );
        runLedger.mockImplementation((args: string[]) =>
          run(['--file', layout.userPriceDbPath, ...args])
        );
        // ledger itself leaves the declared-only ones out.
        expect(await run(['accounts'])).toBe(
          'Assets:Bank:Blubank\nExpenses:Food\n'
        );
        expect(await getAccountSuggestions()).toEqual([
          'Assets:Bank:Blubank',
          'Expenses:Food',
          'Assets:Savings',
          'Expenses:Books',
          'Expenses:Entertainment',
          'Expenses:Travel',
        ]);
      },
      files
    );
  });

  it('offers a declared payable nobody has posted to in "Paid from" when its name is typed', async () => {
    const declaredOnly = [
      'account Liabilities:Payable:Bashir',
      '2026/12/01 groceries',
      '    Expenses:Food    10 USD',
      '    Assets:Bank',
    ].join('\n');
    await withLedgerJournal(declaredOnly, async (run, mainPath) => {
      layout.mainPath = mainPath;
      layout.userPriceDbPath = '';
      runLedger.mockImplementation((args: string[]) => run(args));
      // The Notebook's "Paid from" offers asset and liability accounts.
      const paidFrom = (await getAccountSuggestions()).filter((account) =>
        MONEY_ROLES.includes(classifyAccount(account))
      );
      expect(paidFrom).toEqual(['Assets:Bank', 'Liabilities:Payable:Bashir']);
      // The picker's search is cmdk's own filter: typing "Bashir" keeps it.
      expect(
        paidFrom.filter((account) => defaultFilter(account, 'Bashir') > 0)
      ).toEqual(['Liabilities:Payable:Bashir']);
    });
  });

  it('offers nothing when ledger cannot read the journal', async () => {
    runLedger.mockRejectedValue(new Error('parse error'));
    expect(await getAccountSuggestions()).toEqual([]);
  });
});
