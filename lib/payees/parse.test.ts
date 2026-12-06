import { describe, it, expect } from 'vitest';
import { parsePayeeRows, payeeRegisterArgs } from './parse';
import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const row = (payee: string, amount: string) =>
  `${RECORD_SEPARATOR}${payee}${FIELD_SEPARATOR}${amount}\n`;

describe('parsePayeeRows', () => {
  it('returns an empty array for empty input', () => {
    expect(parsePayeeRows('')).toEqual([]);
  });

  it('maps one row per payee, preserving ledger order', () => {
    // ledger already collapsed + sorted descending via --by-payee --collapse
    // --sort '-display_amount'; the parser must not re-order.
    const stdout =
      row('Whole Foods', '$ 100.00') +
      row('Amazon', '$ 20.00') +
      row('Cafe', '$ 12.50');
    expect(parsePayeeRows(stdout)).toEqual([
      { payee: 'Whole Foods', total: 100 },
      { payee: 'Amazon', total: 20 },
      { payee: 'Cafe', total: 12.5 },
    ]);
  });

  it('drops the Commodities revalued pseudo-payee', () => {
    const stdout =
      row('Whole Foods', '$ 100.00') + row('Commodities revalued', '$ 12.00');
    expect(parsePayeeRows(stdout)).toEqual([
      { payee: 'Whole Foods', total: 100 },
    ]);
  });

  it('skips zero and negative totals', () => {
    const stdout = row('Whole Foods', '$ 100.00') + row('Refund', '$ -5.00');
    expect(parsePayeeRows(stdout)).toEqual([
      { payee: 'Whole Foods', total: 100 },
    ]);
  });

  it('parses amounts with a leading commodity, commas, or bare numbers', () => {
    const stdout =
      row('X', '$ 1,234.50') + row('Y', 'USD 7') + row('Z', '42.00');
    expect(parsePayeeRows(stdout)).toEqual([
      { payee: 'X', total: 1234.5 },
      { payee: 'Y', total: 7 },
      { payee: 'Z', total: 42 },
    ]);
  });
});

describe('payeeRegisterArgs', () => {
  const JOURNAL = `P 2026/01/01 EUR 1.10 USD

2025/12/31 Before
    Expenses:Food   USD 99
    Assets:Cash

2026/01/01 Baker
    Expenses:Food   USD 5
    Assets:Cash

2026/12/06 Grocer
    Expenses:Food   EUR 10
    Assets:Cash

2026/12/07 After
    Expenses:Food   USD 99
    Assets:Cash
`;

  it('counts spending dated on the From and the To date', async () => {
    const rows = await withLedgerJournal(JOURNAL, async (run) =>
      parsePayeeRows(
        await run(payeeRegisterArgs('USD', '2026-01-01', '2026-12-06'))
      )
    );
    expect(rows).toEqual([
      { payee: 'Grocer', total: 11 },
      { payee: 'Baker', total: 5 },
    ]);
  });

  it('leaves the range open without dates', async () => {
    const rows = await withLedgerJournal(JOURNAL, async (run) =>
      parsePayeeRows(await run(payeeRegisterArgs('USD')))
    );
    expect(rows.map((row) => row.payee).sort()).toEqual([
      'After',
      'Baker',
      'Before',
      'Grocer',
    ]);
  });
});
