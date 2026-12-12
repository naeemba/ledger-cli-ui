import { describe, it, expect } from 'vitest';
import { periodicBalanceCsv, periodicBalanceExportArgs } from './csvPeriodic';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// USD converts to KIRT; EUR and AUD (typed for AU$) have no price.
const JOURNAL = `P 2026/01/01 00:00:00 USD 1203.123 KIRT
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Dinner
    Expenses:Food          10 USD
    Expenses:Food           4 EUR
    Expenses:Fun           30 AUD
    Assets:Bank

2026-01-04 Returned
    Expenses:Fun:Games      9 USD
    Expenses:Fun:Games     -9 USD
    Expenses:Rent          -2 EUR
    Assets:Bank
`;

const exportOf = (start: string, end: string) =>
  withLedgerJournal(JOURNAL, (run) =>
    run(periodicBalanceExportArgs('KIRT', start, end))
  ).then(periodicBalanceCsv);

describe('periodic balance CSV export', () => {
  // Fun's 30 AUD is ledger's AU$, Food's 5 Kirt is KIRT, and a refund
  // stays negative; Games nets to nothing and is left out.
  it('writes one row per account and commodity, the spend a plain number', async () => {
    expect(await exportOf('2026-01-01', '2026-01-31')).toBe(
      'account,spend,currency\n' +
        'Expenses:Fun,30,AU$\n' +
        'Expenses:Food,4,EUR\n' +
        'Expenses:Rent,-2,EUR\n' +
        'Expenses:Food,12036,KIRT\n'
    );
  });

  it('counts the first and the last day of the range only', async () => {
    expect(await exportOf('2026-01-02', '2026-01-02')).toBe(
      'account,spend,currency\nExpenses:Food,5,KIRT\n'
    );
  });
});
