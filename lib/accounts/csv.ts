import { balanceRowsCsv } from '@/lib/balance/csv';
import type { BalanceRow } from '@/lib/balance/parse';

export const accountsRowsToCsv = (rows: BalanceRow[], currency: string) =>
  balanceRowsCsv(['account', 'balance', 'currency'], rows, currency);
