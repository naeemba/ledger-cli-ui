import { describe, expect, it } from 'vitest';
import {
  FEES_QUERY,
  HOUSEHOLD,
  SPENT_QUERY,
  chipsFrom,
  expenseHistoryArgs,
  lastPaidFrom,
  loadPeople,
  monthEntriesArgs,
  monthTotalArgs,
  monthViews,
  parseCategoryRows,
  peopleNetArgs,
  peopleTotalArgs,
  recentCategories,
  spentByCategoryArgs,
} from './notebookLedger';
import { parseNet } from '@/features/debts/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';
import { totalLines } from '@/utils/totalLines';

// Three currencies bridged to USD through price directives; one entry last
// month that "this month" must leave out.
const JOURNAL = `P 2026/11/01 EUR 1.10 USD
P 2026/11/01 IRR 0.00002 USD

2026/11/20 last month
    Expenses:Food   EUR 5
    Assets:Cash

2026/12/01 coffee
    Expenses:Food   EUR 3.50
    Assets:Cash

2026/12/01 wire fee
    Expenses:Fees   USD 1.20
    Assets:Bank

2026/12/02 groceries
    Expenses:Food:Groceries   IRR 850000
    Expenses:Household        IRR 100000
    Liabilities:Card

2026/12/02 lent
    Assets:Receivable:Ali   USD 50
    Assets:Bank

2026/12/02 borrowed
    Assets:Bank
    Liabilities:Payable:Sara   EUR -20
`;

// A category and a debt in GBP, which has no price to USD.
const UNPRICED_JOURNAL = `P 2026/11/01 EUR 1.10 USD

2026/12/01 coffee
    Expenses:Food:Coffee   EUR 3.50
    Expenses:Food:Coffee   GBP 2
    Assets:Cash

2026/12/02 lent
    Assets:Receivable:Ali   USD 50
    Assets:Bank

2026/12/02 borrowed
    Assets:Bank
    Liabilities:Payable:Sara   GBP -20
`;

// Spending too small to show at BTC's decimals, beside a category refunded whole.
const TINY_SPENDING_JOURNAL = `${TINY_HOLDING_JOURNAL}
2026/12/01 Sticker
    Expenses:Stickers   USDT 0.00315853
    Assets:Cash

2026/12/02 Shoes
    Expenses:Clothes    USDT 5
    Assets:Cash

2026/12/03 Shoes returned
    Expenses:Clothes    USDT -5
    Assets:Cash
`;

// Pin "this month" to December 2026 whatever day the suite runs.
const NOW = ['--now', '2026/12/15'];

// The last line of plain `ledger bal`: its grand total when it prints one,
// else its only account's total.
const plainBalanceTotal = (stdout: string) =>
  stdout
    .trim()
    .split('\n')
    .pop()
    ?.trim()
    .split(/\s{2,}/)[0];

describe('notebook ledger queries', () => {
  it('match plain ledger bal -X USD -p "this month" for the three numbers', () =>
    withLedgerJournal(JOURNAL, async (run) => {
      const plain = (query: string[], period = true) =>
        run([
          ...NOW,
          'bal',
          '-X',
          'USD',
          ...(period ? ['-p', 'this month'] : []),
          ...query,
        ]).then(plainBalanceTotal);

      const spent = totalLines(
        await run([...NOW, ...monthTotalArgs(SPENT_QUERY, 'USD')])
      );
      // EUR 3.50 → 3.85, IRR 950000 → 19.00; the fee and November stay out.
      expect(spent).toEqual(['USD 22.85']);
      expect(spent[0]).toBe(await plain(SPENT_QUERY));

      const fees = totalLines(
        await run([...NOW, ...monthTotalArgs(FEES_QUERY, 'USD')])
      );
      expect(fees).toEqual(['USD 1.20']);
      expect(fees[0]).toBe(await plain(FEES_QUERY));

      const people = parseNet(await run([...NOW, ...peopleNetArgs('USD')]));
      // Ali owes USD 50, Sara is owed EUR 20 → USD 22: net USD 28 owed to you.
      expect(people).toMatchObject({
        amount: 'USD 28.00',
        direction: 'owes-you',
      });
      expect(
        await plain(['^Assets:Receivable:', '^Liabilities:Payable:'], false)
      ).toBe('USD 28.00');
    }));

  it('breaks spending down by category without the fees', () =>
    withLedgerJournal(JOURNAL, async (run) => {
      const rows = parseCategoryRows(
        await run([...NOW, ...spentByCategoryArgs('USD')])
      );
      expect(rows).toEqual([
        { account: 'Expenses:Food', lines: ['USD 3.85'] },
        { account: 'Expenses:Food:Groceries', lines: ['USD 17.00'] },
        { account: 'Expenses:Household', lines: ['USD 2.00'] },
      ]);
    }));

  it('keeps every commodity of a category amount ledger cannot convert', () =>
    withLedgerJournal(UNPRICED_JOURNAL, async (run) => {
      const rows = parseCategoryRows(
        await run([...NOW, ...spentByCategoryArgs('USD')])
      );
      expect(rows).toEqual([
        { account: 'Expenses:Food:Coffee', lines: ['GBP 2', 'USD 3.85'] },
      ]);
    }));

  it("shows a month's total that rounds to zero in the base currency", () =>
    withLedgerJournal(TINY_SPENDING_JOURNAL, async (run) => {
      const spent = await run([...NOW, ...monthTotalArgs(SPENT_QUERY, 'BTC')]);
      expect(totalLines(spent)).toEqual(['BTC 0.00000003']);
    }));

  it('lists a category whose spending rounds to zero, and not a refunded one', () =>
    withLedgerJournal(TINY_SPENDING_JOURNAL, async (run) => {
      const rows = parseCategoryRows(
        await run([...NOW, ...spentByCategoryArgs('BTC')])
      );
      expect(rows).toEqual([
        { account: 'Expenses:Stickers', lines: ['BTC 0.00000003'] },
      ]);
    }));

  it('nets the people total as one amount when ledger can convert it', () =>
    withLedgerJournal(JOURNAL, async (run) => {
      const people = await loadPeople('USD', (args) => run([...NOW, ...args]));
      expect(people.lines).toEqual([]);
      expect(people.net).toMatchObject({
        amount: 'USD 28.00',
        direction: 'owes-you',
      });
    }));

  it('shows the people total per commodity when the net has no price to base', () =>
    withLedgerJournal(UNPRICED_JOURNAL, async (run) => {
      // The single-amount net cannot read USD + GBP; the fallback can.
      await expect(run([...NOW, ...peopleNetArgs('USD')])).rejects.toThrow();
      const people = await loadPeople('USD', (args) => run([...NOW, ...args]));
      expect(people).toEqual({
        net: null,
        lines: ['GBP -20', 'USD 50.00'],
        cancelsOut: false,
      });
    }));

  it("lists this month's expenses newest first, the last written on top within a day", () =>
    withLedgerJournal(JOURNAL, async (run) => {
      const rows = monthViews(await run([...NOW, ...monthEntriesArgs()])).map(
        ({ payee, account }) => `${payee} ${account}`
      );
      expect(rows).toEqual([
        'groceries Expenses:Household',
        'groceries Expenses:Food:Groceries',
        'wire fee Expenses:Fees',
        'coffee Expenses:Food',
      ]);
    }));

  it("lists this month's expense too small to show at its currency's decimals", () =>
    withLedgerJournal(TINY_SPENDING_JOURNAL, async (run) => {
      const rows = monthViews(await run([...NOW, ...monthEntriesArgs()])).map(
        ({ payee, amount }) => `${payee} ${amount}`
      );
      expect(rows).toEqual([
        'Shoes returned USDT -5.00',
        'Shoes USDT 5.00',
        'Sticker USDT 0.00315853',
      ]);
    }));

  it('reads the recent categories and the last account paid from', () =>
    withLedgerJournal(JOURNAL, async (run) => {
      const categories = await run(expenseHistoryArgs());
      expect(recentCategories(categories, 3)).toEqual([
        'Expenses:Household',
        'Expenses:Food:Groceries',
        'Expenses:Fees',
      ]);
      expect(lastPaidFrom(await run(expenseHistoryArgs(true)))).toEqual({
        account: 'Liabilities:Card',
        // The groceries were written in IRR with the card's amount left out.
        commodity: 'IRR',
      });
    }));

  it('never defaults to a debt account someone else paid from', () => {
    const history = ['Assets:Bank', 'Liabilities:Payable:Sara'].join('\n');
    expect(lastPaidFrom(history).account).toBe('Assets:Bank');
  });

  it('defaults to an equity account the newest expense was paid from', () =>
    withLedgerJournal(
      [
        '2026/11/01 rent',
        '    Expenses:Rent   100 USD',
        '    Assets:Bank',
        '',
        '2026/12/01 supplies',
        '    Expenses:Office   20 EUR',
        '    Equity:Samin',
        '',
      ].join('\n'),
      async (run) => {
        expect(lastPaidFrom(await run(expenseHistoryArgs(true)))).toEqual({
          account: 'Equity:Samin',
          commodity: 'EUR',
        });
      }
    ));

  it('reads a quoted commodity without its quotes', () =>
    withLedgerJournal(
      '2026/12/01 bazaar\n    Expenses:Food   10 "KIRT2"\n    Assets:Cash\n',
      async (run) => {
        expect(lastPaidFrom(await run(expenseHistoryArgs(true)))).toEqual({
          account: 'Assets:Cash',
          commodity: 'KIRT2',
        });
      }
    ));

  describe('chips', () => {
    const eight = Array.from({ length: 8 }, (_, index) => `Expenses:C${index}`);
    // History is oldest first, so the newest category is the last line.
    const history = (categories: string[]) =>
      [...categories].reverse().join('\n');

    it('swaps Household in for the eighth chip when the journal has it', () => {
      expect(chipsFrom(history(eight), [...eight, HOUSEHOLD])).toEqual([
        ...eight.slice(0, 7),
        HOUSEHOLD,
      ]);
    });

    it('leaves the chips alone when Household is already recent', () => {
      const recent = [...eight.slice(0, 7), HOUSEHOLD];
      expect(chipsFrom(history(recent), recent)).toEqual(recent);
    });

    it('leaves the chips alone when there is no Household account', () => {
      expect(chipsFrom(history(eight), eight)).toEqual(eight);
    });
  });

  it('reads no last account from a journal with no expenses', () => {
    expect(lastPaidFrom('')).toEqual({ account: '', commodity: '' });
    expect(recentCategories('', 8)).toEqual([]);
  });
});
