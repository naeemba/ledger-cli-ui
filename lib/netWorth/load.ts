import {
  netWorthRegisterArguments,
  parseNetWorthRows,
  type NetWorthRow,
} from './parse';
import runLedger from '@/utils/runLedger';

/**
 * Net worth at the close of every month from the first entry to today; the
 * last row is today's. One `today` for the register's cutoff and the months
 * it fills; unsorted by `runLedger`, as the arguments sort by date.
 */
export const loadNetWorthRows = async (
  currency: string,
  today: Date = new Date()
): Promise<NetWorthRow[]> =>
  parseNetWorthRows(
    await runLedger(netWorthRegisterArguments(currency, today), {
      sortByDate: false,
    }),
    today
  );
