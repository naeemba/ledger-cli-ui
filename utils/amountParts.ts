import { parseQuantity } from '@/lib/balance/parse';

/** What a journal writes before the decimals: `1,234.56` or `1.234,56`. */
export type DecimalMark = '.' | ',';

export type AmountParts = {
  unit: string;
  magnitude: string;
  negative: boolean;
  signed: number;
};

// Matches the numeric token of a ledger amount: an optional leading minus, then
// digits with their thousands and decimal marks. Used to locate the number
// regardless of where the commodity sits relative to it.
const NUMBER_TOKEN = /-?\d(?:[\d.,]*\d)?/;

const otherMark = (mark: DecimalMark): DecimalMark =>
  mark === '.' ? ',' : '.';

// The whole of a number written with each decimal mark, grouped or not.
const WRITTEN_WITH: Record<DecimalMark, RegExp> = {
  '.': /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/,
  ',': /^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d+)?$/,
};

/**
 * The decimal mark `magnitude` is written with: the journal's, unless it cannot
 * be read that way. One commodity can be declared `1.000,00 EUR` in a journal
 * that otherwise writes points. `1,234` reads either way, so there the
 * journal's mark decides, and a commodity that differs from it is misread. For
 * a number to rank or chart, have ledger print the quantity (`shownQuantity`).
 */
const decimalMarkOf = (
  magnitude: string,
  journalMark: DecimalMark
): DecimalMark => {
  const other = otherMark(journalMark);
  return !WRITTEN_WITH[journalMark].test(magnitude) &&
    WRITTEN_WITH[other].test(magnitude)
    ? other
    : journalMark;
};

/** Thousands separators for a string of digits, which stays a string. */
export const groupThousands = (digits: string, separator = ','): string =>
  digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);

/**
 * An {@link AmountParts} magnitude with its thousands grouped, in its own
 * marks. Ledger's decimals stay as printed, trailing zeros included.
 */
export const groupMagnitude = (
  magnitude: string,
  journalMark: DecimalMark
): string => {
  const mark = decimalMarkOf(magnitude, journalMark);
  const separator = otherMark(mark);
  const [whole, decimals] = magnitude.replaceAll(separator, '').split(mark);
  const grouped = groupThousands(whole, separator);
  return decimals === undefined ? grouped : `${grouped}${mark}${decimals}`;
};

/**
 * Split a ledger amount string into its unit, its magnitude (ledger's original
 * digits, sign stripped), a negativity flag, and the numeric value.
 * `journalMark` is the journal's decimal mark: `getDecimalMark` on the server,
 * `useDecimalMark` in a client component.
 *
 * Ledger renders the commodity on EITHER side of the number depending on how
 * the commodity was first seen: a prefix symbol (`$ 3,170.00`, `$33000.00`),
 * a prefix code (`USD 1,000.00`), or a suffix code (`71,214.5302 Kirt`,
 * `0.5 BTC`). We therefore locate the numeric token first and treat whatever
 * remains as the unit, rather than assuming the number is in a fixed position.
 */
export function parseAmountParts(
  raw: string,
  journalMark: DecimalMark
): AmountParts {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { unit: '', magnitude: '', negative: false, signed: 0 };

  const match = NUMBER_TOKEN.exec(trimmed);
  if (!match) {
    // No numeric token at all — surface the raw text as the unit so callers can
    // still show something rather than silently dropping it.
    return { unit: trimmed, magnitude: '', negative: false, signed: 0 };
  }

  const numStr = match[0];
  const unit = trimmed.replace(numStr, '').trim();
  const negative = numStr.startsWith('-');
  const magnitude = numStr.replace(/^-/, '');
  const separator = otherMark(decimalMarkOf(magnitude, journalMark));
  const signed = parseQuantity(numStr.replaceAll(separator, '')) || 0;
  return { unit, magnitude, negative, signed };
}
