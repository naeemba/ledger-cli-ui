import { parseBalanceRows, rowAmounts } from '@/lib/balance/parse';
import type { PortfolioCsvRow } from '@/lib/portfolio/csv';

// `ledger bal <holdings> [-X CCY] --flat --no-total --format '%A|%T\n'` emits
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

const BALANCE_FORMAT = ['--format', '%A|%T\n'];

/**
 * The page's three runs. `--flat` keeps the rollup hierarchy from
 * interleaving sub-account totals with the leaf rows; `--no-total` drops
 * ledger's total, which `total` reads instead: `--depth 1` collapses the
 * holdings to one row, so the grand total comes from ledger's own rollup.
 */
export const portfolioArgs = (holdings: string[], base: string) => ({
  native: ['balance', ...holdings, '--flat', '--no-total', ...BALANCE_FORMAT],
  converted: [
    'balance',
    ...holdings,
    '-X',
    base,
    '--flat',
    '--no-total',
    ...BALANCE_FORMAT,
  ],
  total: [
    'balance',
    ...holdings,
    '-X',
    base,
    '--depth',
    '1',
    ...BALANCE_FORMAT,
  ],
});

/**
 * The CSV export's run: one row per account and commodity, its quantity and
 * commodity split by ledger and its value in `base`. `--group-by commodity`
 * makes ledger report each commodity on its own, so an account holding
 * several never hands `quantity()` a multi-commodity balance (which it throws
 * on). `total` is the holding, `%T` its value.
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
  '--format',
  '%A|%(quantity(scrub(total)))|%(commodity(scrub(total)))|%T\n',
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
 * Extract the base-currency grand total from a dedicated
 * `balance <prefix> -X CCY --depth 1 --format '%A|%T\n'` run.
 *
 * `--depth 1` collapses the whole prefix subtree into a single account row
 * whose `%T` is the rollup total. Ledger prints the report (base) commodity
 * first, on the account-anchored line; any unconvertible commodities spill
 * onto trailing continuation lines with no account column (and no `|`). We
 * return the amount from the first account-anchored line, so an unpriced
 * holding can never masquerade as the Total (the old "last non-empty line"
 * heuristic returned e.g. `100 XYZ` instead of the converted sum).
 */
export const extractTotal = (depthOneStdout: string): string =>
  parseBalanceRows(depthOneStdout)[0]?.amount ?? '';
