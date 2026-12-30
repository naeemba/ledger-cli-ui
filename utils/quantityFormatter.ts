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

const smallTickFormatter = new Intl.NumberFormat('en-US', {
  notation: 'scientific',
  maximumSignificantDigits: 8,
});

/**
 * A chart's axis tick: `quantityFormatter`, but `2.55E-9` for a value under
 * 0.000001, whose zeros would take a third of a phone's chart. The tooltip
 * shows it in full.
 */
export const formatAxisTick = (value: number): string =>
  value !== 0 && Math.abs(value) < 0.000001
    ? smallTickFormatter.format(value)
    : quantityFormatter.format(value);

const plainFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumFractionDigits: 20,
});

/** A quantity for a CSV cell, every digit kept: never `3.3e-9`, never grouped. */
export const plainQuantity = (quantity: number): string =>
  plainFormatter.format(quantity);
