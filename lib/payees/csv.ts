import type { PayeeRow } from './parse';
import { balanceRowsCsv } from '@/lib/balance/csv';

/**
 * One line per amount of each payee, as ledger rendered it. Only a payee
 * ledger converted whole gets the `currency` column.
 */
export const payeeRowsToCsv = (rows: PayeeRow[], currency: string): string =>
  balanceRowsCsv(
    ['payee', 'amount', 'currency'],
    rows.map((row) => ({ ...row, account: row.payee })),
    currency
  );
