/**
 * Shared number formatter for commodity prices. Kept in one place so the
 * known-prices list and the price-history detail view can't drift on the
 * fraction-digit precision they render.
 */
export const priceFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 8,
});

/**
 * Formatter for a single rate, where a tiny value matters: up to 8 decimals or
 * 8 significant digits, whichever keeps more, so `3.3e-11` reads
 * `0.000000000033` instead of `0`.
 */
export const rateFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 8,
  maximumSignificantDigits: 8,
  roundingPriority: 'morePrecision',
});

/**
 * "1 KIRT = 301,644 USDT · 1 USDT = 0.0000033 KIRT" for the row being typed,
 * so which way round the number goes cannot be missed. The second half divides
 * in the browser: a per-keystroke hint only (CLAUDE.md), never saved. What is
 * saved is the typed rate, and ledger inverts it.
 */
export const ratePreview = (
  from: string,
  rate: string,
  to: string
): string | null => {
  const value = Number(rate);
  if (!from || !to || !(value > 0)) return null;
  return `1 ${from} = ${rateFormatter.format(value)} ${to}  ·  1 ${to} = ${rateFormatter.format(1 / value)} ${from}`;
};
