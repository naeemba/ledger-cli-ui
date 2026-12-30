const NEEDS_QUOTING = /[",\r\n]/;
/** A spreadsheet reads a cell starting with one of these as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
/**
 * A plain number such as `-5`, `-1,234.50`, `-1.234,50` or `+0.01`: data, not a
 * formula.
 */
const PLAIN_NUMBER = /^[+-]?[\d.,]*\d$/;

/**
 * RFC 4180 quoting. Wraps the field in double quotes when it contains a
 * comma, double-quote, CR, or LF; doubles any embedded double-quotes.
 *
 * A text cell a spreadsheet would run as a formula (a payee named
 * `=HYPERLINK(...)`) gets a leading `'`, so it opens as text. A plain number
 * is left alone: an amount column's `-5` is a refund, and must still sum.
 */
export const escapeField = (raw: string | null | undefined): string => {
  let s = raw ?? '';
  if (FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  if (!NEEDS_QUOTING.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
};

export const formatRow = (cells: Array<string | null | undefined>): string =>
  cells.map(escapeField).join(',');
