import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';
import { parseQuantity, shownQuantity } from '@/lib/balance/parse';
import { unquote } from '@/lib/commodities/blocks';
import { formatRow } from '@/lib/csv';

/** The commodity a posting's amount is shown in, after any conversion. */
const DISPLAYED_COMMODITY = 'commodity(scrub(display_amount))';

/**
 * Register options that print one record per `name` and commodity, with the
 * amount as two fields ledger gives: its quantity as displayed and its
 * commodity. Grouping by the commodity each posting converts to puts the
 * parts of a balance in several commodities (a commodity with no price
 * beside the base) in groups of their own, since `quantity()` cannot read a
 * balance in several. `bal --group-by` segfaults when the format reads
 * `display_amount` (ledger 3.4.1), so this goes on a `reg` that collapses
 * each name to one row per group.
 * Each record is `<name>|<quantity>|<commodity>`; ledger prints each group's
 * title on a line of its own before it.
 */
export const byCommodityOptions = (name: '%A' | '%P'): string[] => [
  '--group-by',
  DISPLAYED_COMMODITY,
  '--format',
  `${RECORD_SEPARATOR}${[
    name,
    `%${shownQuantity('display_amount')}`,
    `%(${DISPLAYED_COMMODITY})`,
  ].join(FIELD_SEPARATOR)}\n`,
];

/**
 * Register options for one record per account and commodity: `--subtotal`
 * collapses each account to one posting per commodity group, so the plain
 * number and the commodity both come from ledger, and the records of a
 * commodity add up to the balance report's total in it. `--empty` keeps an
 * amount too small to show at its commodity's decimals; one that is really zero
 * is left out by {@link commodityAmountsCsv}. Run it with `sortByDate: false`.
 */
export const byAccountAndCommodity = (): string[] => [
  '--subtotal',
  '--empty',
  ...byCommodityOptions('%A'),
];

export type CommodityAmount = {
  name: string;
  /** Ledger's quantity verbatim, e.g. `72146.3009` or `0.00000001`. */
  quantity: string;
  commodity: string;
};

/** Parse the records of a run with {@link byCommodityOptions}, in its order. */
export const parseByCommodity = (stdout: string): CommodityAmount[] =>
  stdout.split(RECORD_SEPARATOR).flatMap((record) => {
    // A group's title follows the record before it, on a line of its own.
    const [name, quantity, commodity] = record
      .split('\n')[0]
      .split(FIELD_SEPARATOR)
      .map((field) => field.trim());
    // Ledger quotes a commodity such as `"1INCH"`; keep the name alone.
    return name && commodity !== undefined
      ? [{ name, quantity, commodity: unquote(commodity) }]
      : [];
  });

/**
 * A CSV of `<name>,<quantity>,<commodity>` lines under `columns`, an amount
 * that nets to nothing left out. A quantity ledger could not read stays as a
 * blank cell rather than vanishing.
 */
export const commodityAmountsCsv = (
  columns: readonly [string, string, string],
  amounts: CommodityAmount[]
): string =>
  [
    columns.join(','),
    ...amounts
      .filter(
        (amount) =>
          amount.quantity === '' || parseQuantity(amount.quantity) !== 0
      )
      .map((amount) =>
        formatRow([amount.name, amount.quantity, amount.commodity])
      ),
  ].join('\n') + '\n';
