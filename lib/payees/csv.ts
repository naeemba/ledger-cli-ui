import { isPseudoPayee } from '@/features/transactions/row/registerRows';
import {
  byCommodityOptions,
  commodityAmountsCsv,
  parseByCommodity,
} from '@/lib/balance/byCommodity';
import { payeeRegisterScope } from '@/lib/payees/parse';

/**
 * The Payees CSV export's command: the page's by-payee register, with one row per payee and commodity so every amount is a plain
 * number beside its commodity. Each commodity's payees come ranked by spend.
 */
export const payeeExportArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  ...payeeRegisterScope(currency, start, end),
  '--sort',
  '-display_amount',
  ...byCommodityOptions('%P'),
];

/**
 * The {@link payeeExportArgs} output as CSV, leaving out the revaluation
 * pseudo-payee and any payee with no spend in a commodity (a refund).
 */
export const payeesCsv = (stdout: string): string =>
  commodityAmountsCsv(
    ['payee', 'amount', 'currency'],
    parseByCommodity(stdout).filter(
      (row) => !isPseudoPayee(row.name) && Number(row.quantity) > 0
    )
  );
