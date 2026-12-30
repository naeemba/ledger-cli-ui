import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  parseRowAmounts,
  ROW_AMOUNTS_ARGS,
  rowAmountKey,
  withRowAmounts,
} from './ledgerRowAmounts';
import LedgerAmount from '@/components/LedgerAmount';
import { parseJournal } from '@/lib/journal/loader';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import type { TransactionRow } from '@/lib/transactions/model';

const JOURNAL = `commodity BTC
\tformat 1.00000000 BTC
commodity Toman
\tformat 1,000 Toman
commodity USD
\tformat USD 1,000.00

2026-11-02 Network fee
    Expenses:Fees         0.00003744 BTC
    Assets:Wallet

2026-11-03 Rent
    Expenses:Rent         8000000 Toman
    Assets:Bank

2026-11-04 Split
    Expenses:Food         USD 5.5
    Expenses:Food         USD 2.25
    Expenses:Gift         100 Toman
    Assets:Cash           USD -7.75
    Assets:Bank           -100 Toman

2026-11-05 Exchange
    Assets:Wallet         0.5 BTC @@ 8,000,000 Toman
    Assets:Bank
`;

// Keyed by start line: the throwaway journal's path is not known here.
const amountsByLine = (amounts: Map<string, string>) =>
  new Map(
    [...amounts].map(([key, value]) => [
      Number(key.slice(key.lastIndexOf(':') + 1)),
      value,
    ])
  );

const rendered = (line: string) =>
  renderToStaticMarkup(
    createElement(LedgerAmount, { amount: line, withUnit: true })
  ).replaceAll('\u00a0', ' ');

describe('ROW_AMOUNTS_ARGS against ledger', () => {
  it("renders each transaction's positive amounts at the commodity's declared precision", async () => {
    const amounts = await withLedgerJournal(JOURNAL, async (run) =>
      amountsByLine(parseRowAmounts(await run(ROW_AMOUNTS_ARGS)))
    );

    expect(amounts.get(8)).toBe('0.00003744 BTC');
    expect(amounts.get(12)).toBe('8,000,000 Toman');
    // Two USD postings summed by ledger, one line per commodity.
    expect(amounts.get(16)).toBe('100 Toman\nUSD 7.75');
    // The elided leg is negative; the cost annotation is scrubbed.
    expect(amounts.get(23)).toBe('0.50000000 BTC');
    expect(amounts.size).toBe(4);

    expect(rendered(amounts.get(8)!)).toContain('BTC 0.00003744');
    expect(rendered(amounts.get(12)!)).toContain('Toman 8,000,000');
  });
});

describe('ledger keys join the parsed rows', () => {
  it('matches rows in a file included through a non-canonical path', async () => {
    const amounts = await withLedgerJournal(
      'include ./sub/x.ledger\ninclude sub/../sub/y.ledger\n',
      async (run, journal) =>
        withRowAmounts(
          (await parseJournal(journal)).transactions.map((transaction) =>
            transaction.toRow()
          ),
          parseRowAmounts(await run(ROW_AMOUNTS_ARGS))
        ).map((row) => row.amount),
      {
        'sub/x.ledger':
          '2026-11-02 Coffee\n    Expenses:Food  USD 3\n    Assets:Cash\n',
        'sub/y.ledger':
          '2026-11-03 Tea\n    Expenses:Food  USD 2\n    Assets:Cash\n',
      }
    );
    expect(amounts).toEqual(['USD 3', 'USD 2']);
  });
});

describe('withRowAmounts', () => {
  const row: TransactionRow = {
    file: '/journal/main.ledger',
    startLine: 8,
    date: '2026-11-02',
    payee: 'Network fee',
    status: 'none',
    note: '',
    postings: [],
  };

  it('attaches the amounts keyed by file and start line', () => {
    const amounts = new Map([
      [rowAmountKey('/journal/main.ledger', 8), '0.00003744 BTC'],
    ]);
    expect(withRowAmounts([row], amounts)[0].amount).toBe('0.00003744 BTC');
  });

  it('leaves the amount empty when ledger gave none', () => {
    expect(withRowAmounts([row], new Map())[0].amount).toBeUndefined();
  });
});
