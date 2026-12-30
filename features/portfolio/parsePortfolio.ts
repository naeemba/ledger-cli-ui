import {
  ACCOUNT_TOTAL_FORMAT,
  convertedQuantity,
  HELD_ACCOUNTS,
  parseBalanceRows,
  rowAmounts,
  shownAmount,
} from '@/lib/balance/parse';
import type { PortfolioCsvRow } from '@/lib/portfolio/csv';

// `ledger bal <holdings> [-X CCY] --flat --no-total --format ACCOUNT_TOTAL_FORMAT` emits
// one `account|amount` row per leaf account; an account holding several
// commodities prints each after the first on a line of its own. This helper
// parses that into typed rows and merges native + converted views by account.

export type PortfolioRow = {
  account: string;
  /** Every commodity the account holds, one amount each, as ledger printed them. */
  native: string[];
  /**
   * The same holdings valued in the user's default currency; a commodity
   * ledger has no price for stays in its own. Empty when ledger printed none.
   */
  converted: string[];
};

const BALANCE_OPTIONS = [...HELD_ACCOUNTS, '--format', ACCOUNT_TOTAL_FORMAT];

/**
 * The page's three runs. `--flat` keeps the rollup hierarchy from
 * interleaving sub-account totals with the leaf rows; `--no-total` drops
 * ledger's total, which `total` reads instead: `--depth 1` collapses the
 * holdings to one row, so the grand total comes from ledger's own rollup.
 */
export const portfolioArgs = (holdings: string[], base: string) => ({
  native: ['balance', ...holdings, '--flat', '--no-total', ...BALANCE_OPTIONS],
  converted: [
    'balance',
    ...holdings,
    '-X',
    base,
    '--flat',
    '--no-total',
    ...BALANCE_OPTIONS,
  ],
  total: [
    'balance',
    ...holdings,
    '-X',
    base,
    '--depth',
    '1',
    ...BALANCE_OPTIONS,
  ],
});

/**
 * The commodity of a row's `total`. A parent its sub-accounts cancel has a zero
 * total, which carries none, so it is read from the account's own `amount`.
 */
const HOLDING_COMMODITY =
  'commodity(unrounded(scrub(total)) ? scrub(total) : scrub(amount))';

/**
 * The CSV export's run: one row per account and commodity, its quantity and
 * commodity split by ledger and its value in `base`. `--group-by commodity`
 * makes ledger report each commodity on its own, so an account holding
 * several never hands `quantity()` a multi-commodity balance (which it throws
 * on). `total` is the holding, the last field its value. Plain `quantity()`
 * would read 0 for a holding a division left with only hidden digits.
 */
export const holdingsCsvArgs = (holdings: string[], base: string): string[] => [
  'balance',
  ...holdings,
  '-X',
  base,
  '--flat',
  '--no-total',
  '--group-by',
  'commodity',
  ...HELD_ACCOUNTS,
  '--format',
  `%A|%${convertedQuantity('scrub(total)')}|%(${HOLDING_COMMODITY})|%${shownAmount('display_total')}\n`,
];

/** Parse {@link holdingsCsvArgs}' output; its group headings carry no `|`. */
export const parseHoldingsCsvRows = (stdout: string): PortfolioCsvRow[] => {
  const rows: PortfolioCsvRow[] = [];
  for (const line of stdout.split('\n')) {
    const [account, quantity, commodity, value] = line.split('|');
    if (!account || !quantity || !commodity || value === undefined) continue;
    rows.push({
      account: account.trim(),
      quantity: quantity.trim(),
      commodity: commodity.trim(),
      value: value.trim(),
    });
  }
  return rows;
};

/**
 * Combine a native-balance ledger dump with a converted-balance one, joined
 * on the account, in native order. Both runs take `--no-total`: the total is
 * read separately by {@link extractTotal}.
 */
export const mergePortfolio = (
  nativeStdout: string,
  convertedStdout: string
): PortfolioRow[] => {
  const converted = new Map(
    parseBalanceRows(convertedStdout).map((row) => [
      row.account,
      rowAmounts(row),
    ])
  );
  return parseBalanceRows(nativeStdout).map((row) => ({
    account: row.account,
    native: rowAmounts(row),
    converted: converted.get(row.account) ?? [],
  }));
};

/**
 * Extract the grand total from a dedicated
 * `balance <prefix> -X CCY --depth 1 --format ACCOUNT_TOTAL_FORMAT` run.
 *
 * `--depth 1` collapses the whole prefix subtree into a single account row
 * whose amount is the rollup total. A holding ledger has no price for stays in
 * its own commodity, and ledger orders the lines by commodity name, not with
 * the base first: `Assets|5 AAA` then `USD100`. So every line is kept, the
 * converted sum wherever it falls. Empty when ledger printed no row.
 */
export const extractTotal = (depthOneStdout: string): string[] => {
  const row = parseBalanceRows(depthOneStdout)[0];
  return row ? rowAmounts(row) : [];
};

/** Run the page's three ledger calls and read the rows and total from them. */
export const loadPortfolio = async (
  run: (args: string[]) => Promise<string>,
  holdings: string[],
  base: string
): Promise<{ rows: PortfolioRow[]; total: string[] }> => {
  const args = portfolioArgs(holdings, base);
  const [native, converted, total] = await Promise.all([
    run(args.native),
    run(args.converted),
    run(args.total),
  ]);
  return {
    rows: mergePortfolio(native, converted),
    total: extractTotal(total),
  };
};
