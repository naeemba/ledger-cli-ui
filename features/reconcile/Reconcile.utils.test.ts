import { describe, it, expect } from 'vitest';
import { parseReconcileRows, RECONCILE_REGISTER_ARGS } from './Reconcile.utils';
import {
  FIELD_SEPARATOR,
  isPseudoPayee,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

const NOW = Date.UTC(2026, 4, 22);

// Build a reconcile register line with the real separators, trailing newline
// as ledger emits it.
const row = (...fields: string[]) =>
  `${RECORD_SEPARATOR}${fields.join(FIELD_SEPARATOR)}\n`;

describe('parseReconcileRows', () => {
  it('returns an empty array for empty stdout', () => {
    expect(parseReconcileRows('', NOW)).toEqual([]);
  });

  it('parses delimited rows into typed records', () => {
    const stdout =
      row('2026-05-01', "Trader Joe's", 'Expenses:Food', 'USD 42', 'USD') +
      row('2026-05-15', 'Landlord', 'Expenses:Rent', 'USD 1500', 'USD');
    const rows = parseReconcileRows(stdout, NOW);
    expect(rows).toHaveLength(2);
    expect(rows[0].account).toBe('Expenses:Food');
    expect(rows[1].account).toBe('Expenses:Rent');
  });

  it('preserves ledger order (which is oldest-first via --sort date)', () => {
    const stdout =
      row('2026-01-01', 'old', 'Expenses:Rent', 'USD 1500', 'USD') +
      row('2026-05-15', 'recent', 'Expenses:Coffee', 'USD 5', 'USD');
    const rows = parseReconcileRows(stdout, NOW);
    expect(rows[0].account).toBe('Expenses:Rent');
    expect(rows[1].account).toBe('Expenses:Coffee');
    expect(rows[0].days).toBeGreaterThan(rows[1].days);
  });

  it('computes days since the row date', () => {
    const stdout = row('2026-05-15', 'x', 'Expenses:Coffee', 'USD 5', 'USD');
    const rows = parseReconcileRows(stdout, NOW);
    expect(rows[0].days).toBe(7);
  });

  it('skips malformed rows', () => {
    const stdout =
      row('') + // empty date column
      row('2026-05-15', '', '', '', '') + // valid (empty fields but date present)
      row('2026-05-01', 'p', 'a', 'amt', 'c');
    const rows = parseReconcileRows(stdout, NOW);
    expect(rows.every((r) => r.date)).toBe(true);
  });

  it('unquotes a commodity ledger prints quoted', () => {
    const stdout = row(
      '2026-05-01',
      'Fund',
      'Assets:Broker',
      '10 "VANGUARD 500"',
      '"VANGUARD 500"'
    );
    const [parsed] = parseReconcileRows(stdout, NOW);
    expect(parsed.commodity).toBe('VANGUARD 500');
  });

  it('trims whitespace from columns', () => {
    const stdout = row(
      ' 2026-05-01 ',
      '  payee  ',
      ' account ',
      ' amount ',
      ' USD '
    );
    const rows = parseReconcileRows(stdout, NOW);
    expect(rows[0].payee).toBe('payee');
    expect(rows[0].account).toBe('account');
    expect(rows[0].amount).toBe('amount');
  });

  it('extracts uid from the %(note) column after the commodity', () => {
    const stdout = row(
      '2026-05-01',
      'Coffee',
      'Expenses:Food',
      'USD 5',
      'USD',
      ' :uid: 01HZY0Z9QK8G7F6E5D4C3B2A1Z'
    );
    const [parsed] = parseReconcileRows(stdout, NOW);
    expect(parsed.uid).toBe('01HZY0Z9QK8G7F6E5D4C3B2A1Z');
  });

  it('leaves uid undefined when the note has no uid tag', () => {
    const stdout = row(
      '2026-05-01',
      'Coffee',
      'Expenses:Food',
      'USD 5',
      'USD',
      ''
    );
    const [parsed] = parseReconcileRows(stdout, NOW);
    expect(parsed.uid).toBeUndefined();
  });

  it('rejoins note columns so a separator inside the note cannot drop the uid', () => {
    const stdout = row(
      '2026-05-01',
      'Coffee',
      'Expenses:Food',
      'USD 5',
      'USD',
      'a',
      'b',
      ' :uid: 01HZY0Z9QK8G7F6E5D4C3B2A1Z'
    );
    const [parsed] = parseReconcileRows(stdout, NOW);
    expect(parsed.uid).toBe('01HZY0Z9QK8G7F6E5D4C3B2A1Z');
  });
});

describe('the reconcile register, run through ledger', () => {
  // The BTC bought on 2026-01-01 is paid from a cleared posting, so the
  // uncleared register's running total holds BTC when its price moves. An
  // `-X KIRT` register would show it at 1000000 KIRT and then add a
  // `Commodities revalued` row on 2026-01-02.
  const journal = `P 2026-01-01 BTC 1000000 KIRT
P 2026-01-02 BTC 1300000 KIRT
${SEVERAL_COMMODITIES_JOURNAL}
2026-01-01 Buy
    Assets:Wallet           1 BTC
    * Assets:Bank    -1000000 KIRT

2026-01-03 Fund
    Assets:Broker          10 "VANGUARD 500"
    Equity:Opening
`;

  it('shows each posting in its own commodity, with no rows ledger made up', async () => {
    const rows = await withLedgerJournal(journal, async (run) =>
      parseReconcileRows(await run(RECONCILE_REGISTER_ARGS), NOW)
    );

    const bought = rows.find((r) => r.payee === 'Buy');
    expect(bought).toMatchObject({ amount: '1 BTC', commodity: 'BTC' });
    // The aliases resolve to the declared names.
    const lunch = rows.find(
      (r) => r.payee === 'Lunch' && r.amount.startsWith('5')
    );
    expect(lunch).toMatchObject({ amount: '5 KIRT', commodity: 'KIRT' });
    expect(rows.map((r) => r.commodity)).toContain('AU$');
    expect(rows.map((r) => r.commodity)).toContain('VANGUARD 500');
    expect(rows.some((r) => isPseudoPayee(r.payee))).toBe(false);
  });
});
