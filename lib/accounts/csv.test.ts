import { describe, it, expect } from 'vitest';
import { accountsCsv, accountsExportArgs } from './csv';
import { loadAccountBalances } from '@/features/accounts/accountBalances';
import { rowAmounts } from '@/lib/balance/parse';
import { BALANCE_JOURNAL as JOURNAL } from '@/lib/test-utils/balanceJournal';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const exportOf = () =>
  withLedgerJournal(JOURNAL, (run) => run(accountsExportArgs('KIRT'))).then(
    accountsCsv
  );

describe('accounts CSV export', () => {
  it('writes one row per account and commodity, the balance a plain number', async () => {
    expect(await exportOf()).toBe(
      'account,balance,currency\n' +
        'Assets:Bank,5,1INCH\n' +
        'Equity:Opening,-5,1INCH\n' +
        'Assets:Broker,8,AAPL\n' +
        'Equity:Opening,-8,AAPL\n' +
        'Assets:Bank,300,AU$\n' +
        'Equity:Opening,-300,AU$\n' +
        'Assets:Broker,5,BTC\n' +
        'Assets:Wallet,2,BTC\n' +
        'Equity:Opening,-7,BTC\n' +
        'Assets:Bank,500,EUR\n' +
        'Equity:Opening,-500,EUR\n' +
        'Assets:Bank,1309995,KIRT\n' +
        'Equity:Opening,-1258000,KIRT\n' +
        'Expenses:Food,5,KIRT\n' +
        'Liabilities:Card,-52000,KIRT\n'
    );
  });

  // Every exported account carries the very amounts the Accounts page shows
  // for it, the 5 Kirt of Food included as KIRT.
  it('matches the Accounts page, account by account', async () => {
    const page = await withLedgerJournal(JOURNAL, (run) =>
      loadAccountBalances(run, 'KIRT')
    );
    const exported = new Map<string, string[]>();
    for (const line of (await exportOf()).trim().split('\n').slice(1)) {
      const [account, quantity, commodity] = line.split(',');
      exported.set(account, [
        ...(exported.get(account) ?? []),
        `${quantity} ${commodity}`,
      ]);
    }
    for (const [account, amounts] of exported) {
      const row = page.find((r) => r.account === account);
      expect(rowAmounts(row!), account).toEqual(amounts);
    }
  });
});
