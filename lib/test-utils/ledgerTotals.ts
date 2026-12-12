import {
  byCommodityOptions,
  parseByCommodity,
} from '@/lib/balance/byCommodity';
import { unquote } from '@/lib/commodities/blocks';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

/**
 * Ledger's total of `amounts` per commodity, each written as a journal
 * amount (`-3 USDT`, `5 "1INCH"`), as `<quantity> <commodity>` lines with
 * the commodity unquoted. Lets a test check that an export's rows add up to
 * what a page shows without summing money in JS.
 */
export const ledgerTotals = (amounts: string[]): Promise<string[]> =>
  withLedgerJournal(
    amounts
      .map(
        (amount) => `2026-01-01 Total\n    Totals    ${amount}\n    Equity\n`
      )
      .join('\n'),
    (run) => run(['reg', 'Totals', '--subtotal', ...byCommodityOptions('%A')])
  ).then((stdout) =>
    parseByCommodity(stdout).map(
      (total) => `${total.quantity} ${unquote(total.commodity)}`
    )
  );

/** The rows of a `<name>,<quantity>,<commodity>` CSV as journal amounts. */
export const csvAmounts = (csv: string): string[] =>
  csv
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [quantity, commodity] = line.split(',').slice(-2);
      return `${quantity} "${commodity}"`;
    });
