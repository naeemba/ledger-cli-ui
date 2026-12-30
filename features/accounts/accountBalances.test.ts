import { describe, expect, it } from 'vitest';
import { loadAccountBalances } from './accountBalances';
import { rowAmounts } from '@/lib/balance/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

const JOURNAL = `P 2026/01/01 BTC $46800

2026/01/02 Spending
    Expenses:Fees:MovingMoney   0.00002223 BTC
    Expenses:Car                $12.83
    Expenses:Food:Groceries     $10.46
    Expenses:Food:Dining        $5
    Expenses:Half:Live          $7
    Expenses:Half:Dead          $2
    Expenses:Half:Dead          $-2
    Expenses:Net:In             $4
    Expenses:Net:Out            $-4
    Assets:Bank:Checking

2026/01/03 Pay
    Assets:Bank:Checking        $5
    Income:Salary
`;

const balances = (journal: string, base = '$') =>
  withLedgerJournal(journal, async (run) =>
    Object.fromEntries(
      (await loadAccountBalances(run, base)).map((row) => [
        row.account,
        row.amount,
      ])
    )
  );

describe('loadAccountBalances', () => {
  it('keeps an account whose converted total displays as zero, not an emptied one', async () => {
    const amounts = await balances(TINY_HOLDING_JOURNAL, 'BTC');
    expect(amounts['Assets:Tangem Second']).toBe('BTC 0.00000003');
    expect(amounts).not.toHaveProperty('Assets:Emptied');
  });

  it('gives a parent ledger folded into its only child its own total', async () => {
    const byAccount = await balances(JOURNAL);
    // ledger prints these chains as one line each: Expenses:Fees:MovingMoney,
    // Expenses:Half:Live, Assets:Bank:Checking, Income:Salary.
    expect(byAccount['Expenses:Fees:MovingMoney']).toBe('$1.04');
    expect(byAccount['Expenses:Fees']).toBe('$1.04');
    expect(byAccount['Expenses:Half']).toBe('$7.00');
    expect(byAccount['Assets:Bank:Checking']).toBe('$-31.33');
    expect(byAccount['Assets:Bank']).toBe('$-31.33');
    expect(byAccount['Assets']).toBe('$-31.33');
    expect(byAccount['Income']).toBe('$-5.00');
  });

  it('leaves what ledger already printed alone and adds no other account', async () => {
    const byAccount = await balances(JOURNAL);
    expect(byAccount['Expenses']).toBe('$36.33');
    expect(byAccount['Expenses:Food']).toBe('$15.46');
    expect(byAccount['Expenses:Net']).toBe('0');
    // Expenses:Half:Dead is not in the list: a zero balance ledger hides
    // stays hidden.
    expect(Object.keys(byAccount).sort()).toEqual([
      'Assets',
      'Assets:Bank',
      'Assets:Bank:Checking',
      'Expenses',
      'Expenses:Car',
      'Expenses:Fees',
      'Expenses:Fees:MovingMoney',
      'Expenses:Food',
      'Expenses:Food:Dining',
      'Expenses:Food:Groceries',
      'Expenses:Half',
      'Expenses:Half:Live',
      'Expenses:Net',
      'Expenses:Net:In',
      'Expenses:Net:Out',
      'Income',
      'Income:Salary',
    ]);
  });

  it('counts a zero balance as in the base currency', async () => {
    const rows = await withLedgerJournal(JOURNAL, (run) =>
      loadAccountBalances(run, '$')
    );
    expect(rows.find((row) => row.account === 'Expenses:Net')).toMatchObject({
      amount: '0',
      inBaseCurrency: true,
    });
  });

  it('gives a folded parent whose total is zero its 0', async () => {
    const byAccount = await balances(`2026/01/03 x
    Liabilities:Card:Visa:A   $5
    Liabilities:Card:Visa:B   $-5
    Equity:Open               $1
    Assets:Bank:Checking
`);
    // ledger prints Liabilities:Card:Visa|0 and no line above it; a
    // `--depth` run hides a zero level unless asked for `--empty`.
    expect(byAccount['Liabilities:Card:Visa']).toBe('0');
    expect(byAccount['Liabilities:Card']).toBe('0');
    expect(byAccount['Liabilities']).toBe('0');
  });

  it('runs ledger once when no parent is folded away', async () => {
    const calls: string[][] = [];
    await withLedgerJournal(
      `2026/01/02 Spending
    Expenses:Car     $12.83
    Expenses:Food    $10.46
    Assets:Checking
    Assets:Cash      $-1
`,
      async (run) =>
        loadAccountBalances((args) => {
          calls.push(args);
          return run(args);
        }, '$')
    );
    expect(calls).toHaveLength(1);
  });

  it('keeps a currency it has no price for on the parent total', async () => {
    // The debt a friend paid in AU$ beside lunch in USD, and no AU$ price.
    const rows = await withLedgerJournal(
      `${SEVERAL_COMMODITIES_JOURNAL}
2026-12-10 Claude subscription, paid by Bashir
    Expenses:Account     367.82 AUD
    Liabilities:Payable:Bashir
`,
      (run) => loadAccountBalances(run, 'USD')
    );
    const expenses = rows.find((row) => row.account === 'Expenses');
    expect(rowAmounts(expenses!)).toEqual(['367.82 AU$', '5 KIRT']);
    expect(expenses!.inBaseCurrency).toBe(false);
    const payable = rows.find(
      (row) => row.account === 'Liabilities:Payable:Bashir'
    );
    expect(payable).toMatchObject({
      amount: '-367.82 AU$',
      inBaseCurrency: false,
    });
  });

  it('tells a balance in the base currency by its alias', async () => {
    // The owner's base is AUD; ledger prints it as AU$.
    const rows = await withLedgerJournal(
      `${SEVERAL_COMMODITIES_JOURNAL}
2026-01-03 Gift
    Assets:Cash        50 AUD
    Income:Gift
`,
      (run) => loadAccountBalances(run, 'AUD')
    );
    const cash = rows.find((row) => row.account === 'Assets:Cash');
    expect(cash).toMatchObject({ amount: '50.00 AU$', inBaseCurrency: true });
  });
});
