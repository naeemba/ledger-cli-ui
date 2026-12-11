// `ledger commodities` surrounds any name that is not a bare alphanumeric run
// with double quotes (e.g. it prints `"1INCH"` for the digit-bearing 1inch
// ticker — such names are only legal quoted in a journal anyway). Recover the
// bare commodity name by stripping one surrounding quote pair, then reject
// anything that still carries a quote or newline, which would let a crafted
// holding break out of a throwaway probe journal. Returns `null` for an unsafe
// name so callers skip it rather than emit an unparseable journal.
export const probeName = (symbol: string): string | null => {
  const stripped =
    symbol.length >= 2 &&
    ((symbol.startsWith('"') && symbol.endsWith('"')) ||
      (symbol.startsWith("'") && symbol.endsWith("'")))
      ? symbol.slice(1, -1)
      : symbol;
  return /["\n\r]/.test(stripped) ? null : stripped;
};
