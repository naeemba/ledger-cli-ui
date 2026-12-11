import { describe, it, expect } from 'vitest';
import { payeeExportArgs, payeesCsv } from './csv';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// USD converts to KIRT; EUR and AUD (typed for AU$) have no price.
const JOURNAL = `P 2026/01/01 00:00:00 USD 1203.123 KIRT
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Claude subscription, paid by Bashir
    Expenses:Software      60 USD
    Assets:Bank

2026-01-04 Dinner
    Expenses:Food          10 USD
    Expenses:Food           4 EUR
    Expenses:Fun           30 AUD
    Assets:Bank

2026-01-05 Lunch
    Expenses:Food          -2 EUR
    Assets:Bank
`;

const exportOf = (journal: string, start?: string, end?: string) =>
  withLedgerJournal(journal, (run) =>
    run(payeeExportArgs('KIRT', start, end))
  ).then(payeesCsv);

describe('payee CSV export', () => {
  // Dinner's 30 AUD is ledger's AU$, its 4 EUR has no price either, and
  // Lunch's 5 Kirt is KIRT; Lunch's EUR refund is no spend.
  it('writes one row per payee and commodity, the amount a plain number', async () => {
    expect(await exportOf(JOURNAL, '2026-01-01', '2026-01-31')).toBe(
      'payee,amount,currency\n' +
        'Dinner,30,AU$\n' +
        'Dinner,4,EUR\n' +
        '"Claude subscription, paid by Bashir",72187,KIRT\n' +
        'Dinner,12031,KIRT\n' +
        'Lunch,5,KIRT\n'
    );
  });

  it('counts spending dated on the From and the To date only', async () => {
    expect(await exportOf(JOURNAL, '2026-01-02', '2026-01-03')).toBe(
      'payee,amount,currency\n' +
        '"Claude subscription, paid by Bashir",72187,KIRT\n' +
        'Lunch,5,KIRT\n'
    );
  });

  it('writes only the header for a range with no spending', async () => {
    expect(await exportOf(JOURNAL, '2027-01-01', '2027-01-31')).toBe(
      'payee,amount,currency\n'
    );
  });
});
