/**
 * Prints a price or converted quantity ledger gave as a plain number: up to 8
 * decimals or 8 significant digits, whichever keeps more, so `3.3e-11` reads
 * `0.000000000033` instead of `0`. An amount that comes with its commodity is
 * already rendered by ledger (`shownAmount`) and does not need it.
 */
export const quantityFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 8,
  maximumSignificantDigits: 8,
  roundingPriority: 'morePrecision',
});

const plainFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumFractionDigits: 20,
});

/** A quantity for a CSV cell, every digit kept: never `3.3e-9`, never grouped. */
export const plainQuantity = (quantity: number): string =>
  plainFormatter.format(quantity);
