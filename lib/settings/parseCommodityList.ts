import { commodityCollator } from './isBaseCommodity';

/**
 * Parses the stdout of `ledger commodities` into a deduplicated, sorted list
 * with `base` pinned to the front. Strips one optional pair of surrounding
 * double quotes (ledger emits "My Coin" for whitespace-containing names).
 */
export const parseCommodityList = (stdout: string, base: string): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of stdout.split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    if (line.startsWith('"') && line.endsWith('"') && line.length >= 2) {
      line = line.slice(1, -1);
    }
    if (!line) continue;
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }

  // Filter the base case-insensitively so a case-variant of the base (e.g.
  // `Kirt` when the base is `KIRT`) is not offered as a second, distinct
  // currency alongside the pinned base.
  const rest = out
    .filter((c) => commodityCollator.compare(c, base) !== 0)
    .sort(commodityCollator.compare);
  return [base, ...rest];
};

/**
 * `currencies` (as parseCommodityList returns them, base first) with the
 * default currency slotted in among the rest when ledger did not list it. A
 * picker needs it: a journal with no USD postings otherwise strands a user who
 * overrode the base away from USD, with no USD option to come back to.
 */
export const withDefaultCurrency = (
  currencies: string[],
  defaultCurrency: string
): string[] => {
  if (
    currencies.some((c) => commodityCollator.compare(c, defaultCurrency) === 0)
  )
    return currencies;
  const [base, ...rest] = currencies;
  return [base, ...[...rest, defaultCurrency].sort(commodityCollator.compare)];
};
