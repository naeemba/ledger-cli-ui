const SYMBOL_TO_CODE: Record<string, string> = {
  '$': 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₹': 'INR',
  '₽': 'RUB',
  '₩': 'KRW',
};

export const commodityCollator = new Intl.Collator(undefined, {
  sensitivity: 'base',
});

/** A currency symbol as its ISO code (`$` → `USD`); anything else unchanged. */
export const commodityCode = (commodity: string): string =>
  SYMBOL_TO_CODE[commodity] ?? commodity;

/**
 * A label check, not math: whether ledger's `commodity` names the `base`
 * currency. A symbol counts as its code on either side (`$` is `USD`), and a
 * case-variant (`Kirt` for `KIRT`) is the same currency.
 */
export const isBaseCommodity = (commodity: string, base: string): boolean =>
  commodityCollator.compare(commodityCode(commodity), commodityCode(base)) ===
  0;
