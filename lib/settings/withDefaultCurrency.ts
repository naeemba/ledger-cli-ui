import { commodityCollator } from './isBaseCommodity';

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
