import { MAX_DECIMAL_PLACES, unquote } from './blocks';

/**
 * `ledger reg` args that print every posting's commodity and its UNROUNDED
 * quantity, one per line. `print` and the default register render amounts at
 * the commodity's display precision (0.00003744 BTC prints as `BTC 0.00` under
 * `format BTC 1,000.00`), so they would hide exactly what this looks for;
 * `quantity(scrub(amount))` is the stored value, ungrouped, with trailing zeros
 * dropped, and a comma for the decimals under `--decimal-comma`. `--empty`
 * keeps postings that display as zero — the fees this is about.
 * `--limit 'not calculated'` skips postings ledger filled in itself: an elided
 * posting balancing `0.00003744 BTC @ 40,123.45 USD` carries the full-precision
 * product (USD -1.502221968), which no one wrote and which would make a
 * 2-decimal fiat format look too short. Verified against ledger 3.4.1 in
 * usedDecimals.test.ts.
 */
export const USED_DECIMALS_ARGS = [
  'reg',
  '--empty',
  '--limit',
  'not calculated',
  '--format',
  '%(commodity(scrub(amount)))\t%(quantity(scrub(amount)))\n',
];

/**
 * Most decimal digits each commodity's postings use, from the output of
 * {@link USED_DECIMALS_ARGS}. Counting the digits ledger printed is reading
 * text, not accounting math.
 */
export const parseUsedDecimals = (stdout: string): Record<string, number> => {
  const used: Record<string, number> = {};
  for (const line of stdout.split('\n')) {
    const [rawSymbol, quantity] = line.split('\t');
    if (!rawSymbol || quantity === undefined) continue;
    const symbol = unquote(rawSymbol);
    const decimals = quantity.trim().split(/[.,]/)[1]?.length ?? 0;
    used[symbol] = Math.max(used[symbol] ?? 0, decimals);
  }
  return used;
};

export type DecimalsWarning = {
  /** The decimals to raise the format to. */
  target: number;
  message: string;
};

/**
 * Warns when a commodity is declared to show fewer decimals than its postings
 * use: ledger checks balance at display precision, so anything smaller is shown
 * as 0 and an imbalance that small is accepted. Null when no format is declared
 * (ledger then shows what the postings use) or the declared one is enough.
 */
export const decimalsWarning = (
  symbol: string,
  declared: number | null,
  used: number | undefined
): DecimalsWarning | null => {
  if (declared === null || used === undefined) return null;
  const target = Math.min(used, MAX_DECIMAL_PLACES);
  if (declared >= target) return null;
  // Half of the last shown digit: the largest amount that displays as 0.
  const threshold = declared === 0 ? '0.5' : `0.${'0'.repeat(declared)}5`;
  return {
    target,
    message:
      `${symbol} shows ${declared} decimal${declared === 1 ? '' : 's'}, but your journal uses up to ${used}. ` +
      `Amounts under ${threshold} ${symbol} show as 0, and transactions off by less than that are accepted.`,
  };
};
