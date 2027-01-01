import { describe, it, expect, vi } from 'vitest';
import { loadJulyBudgetReport } from '@/lib/test-utils/julyBudgetReport';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));

const loadReport = (journalLines: string[]) =>
  loadJulyBudgetReport(runLedger, journalLines.join('\n'));

/** Each budget's used ratio this month. */
const usedRatios = async (journalLines: string[]) =>
  (await loadReport(journalLines)).month.map((row) => [
    row.account,
    row.usedRatio,
  ]);

describe('getBudgetReport', () => {
  it('lists each account with its amounts, and no grand total', async () => {
    const { month, unbudgeted } = await loadReport([
      '2026/07/01 Shopping',
      '    Expenses:Food  USD 90.00',
      '    Expenses:Rent  USD 1,850.00',
      '    Expenses:Fun  USD 40.00',
      '    Expenses:Misc  USD 1,015.00',
      '    Assets:Checking',
      '',
      '~ Monthly',
      '    Expenses:Food  USD 400.00',
      '    Expenses:Rent  USD 2,000.00',
      '    Assets:Checking',
      '',
    ]);

    expect(month).toEqual([
      {
        account: 'Expenses:Food',
        actual: 'USD 90.00',
        budgeted: 'USD 400.00',
        difference: 'USD -310.00',
        usedRatio: expect.closeTo(90 / 400, 6),
      },
      {
        account: 'Expenses:Rent',
        actual: 'USD 1,850.00',
        budgeted: 'USD 2,000.00',
        difference: 'USD -150.00',
        usedRatio: expect.closeTo(1850 / 2000, 6),
      },
    ]);
    expect(unbudgeted).toEqual([
      { account: 'Expenses:Fun', amount: 'USD 40.00' },
      { account: 'Expenses:Misc', amount: 'USD 1,015.00' },
    ]);
  });

  it('has no used ratio for a budget that comes to zero', async () => {
    expect(
      await usedRatios([
        '2026/07/01 Shopping',
        '    Expenses:Misc  USD 5.00',
        '    Assets:Cash',
        '',
        '~ Monthly',
        '    Expenses:Misc  USD 5.00',
        '    Assets:Cash',
        '',
        '~ Monthly',
        '    Expenses:Misc  USD -5.00',
        '    Assets:Cash',
        '',
      ])
    ).toEqual([['Expenses:Misc', null]]);
  });

  // At a whole-number price ledger converts with no decimals, so `quantity()`
  // of the KIRT 40000 budgets (USD 0.40) is 0. Nothing is spent on Travel, which
  // leaves ledger no actual to do arithmetic on.
  it('reads the used ratio of a budget converted at a whole-number price', async () => {
    expect(
      await usedRatios([
        'P 2026/01/01 USD 100000 KIRT',
        '',
        '2026/07/01 Groceries',
        '    Expenses:Food  KIRT 60000',
        '    Expenses:Taxi  KIRT 290000',
        '    Assets:Cash',
        '',
        '~ Monthly',
        '    Expenses:Food  KIRT 40000',
        '    Expenses:Taxi  KIRT 250000',
        '    Expenses:Travel  KIRT 40000',
        '    Assets:Cash',
        '',
      ])
    ).toEqual([
      ['Expenses:Food', expect.closeTo(0.6 / 0.4, 6)],
      ['Expenses:Taxi', expect.closeTo(2.9 / 2.5, 6)],
      ['Expenses:Travel', 0],
    ]);
  });

  // Under this option ledger reads a `.` as a thousands mark.
  it('reads the used ratio in a journal with decimal commas', async () => {
    expect(
      await usedRatios([
        '--decimal-comma',
        '',
        '2026/07/02 Groceries',
        '    Expenses:Food  12,50 USD',
        '    Assets:Cash',
        '',
        '~ Monthly',
        '    Expenses:Food  40,00 USD',
        '    Assets:Cash',
        '',
      ])
    ).toEqual([['Expenses:Food', expect.closeTo(12.5 / 40, 6)]]);
  });

  it('lists rows whose converted amounts round to zero, one with nothing spent included', async () => {
    // The journal's own USDT 5 of Coffee has no budget.
    const journal = `${TINY_HOLDING_JOURNAL}
2026/07/04 Tea
    Expenses:Tea       USDT 0.01
    Assets:Cash

~ Monthly
    Expenses:Tea       USDT 0.02
    Expenses:Travel    USDT 0.02
    Assets:Cash
`;
    const report = await loadJulyBudgetReport(runLedger, journal, 'BTC');
    const budgets = [
      {
        account: 'Expenses:Tea',
        actual: 'BTC 0.0000001',
        budgeted: 'BTC 0.0000002',
        difference: 'BTC -0.0000001',
        usedRatio: expect.closeTo(0.5, 6),
      },
      {
        account: 'Expenses:Travel',
        actual: '0',
        budgeted: 'BTC 0.0000002',
        difference: 'BTC -0.0000002',
        usedRatio: 0,
      },
    ];
    expect(report).toEqual({
      month: budgets,
      yearToDate: budgets,
      unbudgeted: [{ account: 'Expenses:Coffee', amount: 'BTC 0.00005' }],
    });
  });
});
