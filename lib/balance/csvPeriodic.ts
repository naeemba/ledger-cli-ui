import { balanceRowsCsv } from './csv';
import type { PeriodicBalanceRow } from './parsePeriodic';

export const periodicBalanceRowsToCsv = (
  rows: PeriodicBalanceRow[],
  currency: string
): string => balanceRowsCsv(['account', 'spend', 'currency'], rows, currency);
