import { splitAccountRest, splitInlineComment } from './parser';
import type { Posting } from '@/lib/transactions/posting';

// ponytail: the parser reads every comma as a thousands mark, so an entry
// holding a decimal comma is refused rather than saved as another number.
// Both this file and its callers go once the parser reads the journal's mark.

// A comma ledger 3.4.1 reads as the decimal mark whatever the journal sets:
// the digits after it are not whole groups of three (`87,75`, `1.234,50`).
const DECIMAL_COMMA = /,(?=\d)(?!(?:\d{3})+(?!\d))/;
// Under `--decimal-comma` every comma is one: `1,234` is 1.234.
const ANY_COMMA = /,\d/;
const QUOTED_COMMODITY = /"[^"]*"/g;

/**
 * Whether a posting line has a decimal comma in an amount, cost or balance
 * check. `usesDecimalComma` says whether the journal sets `--decimal-comma`;
 * without it only a comma that cannot group thousands counts, so `7,025` and
 * `87,701.406` never do.
 */
export const hasDecimalComma = (
  line: string,
  usesDecimalComma: boolean
): boolean => {
  const split = splitAccountRest(line.trimEnd());
  if (!split) return false;
  const { body } = splitInlineComment(split.rest);
  const pattern = usesDecimalComma ? ANY_COMMA : DECIMAL_COMMA;
  return pattern.test(body.replace(QUOTED_COMMODITY, ''));
};

/** The lines of an entry's journal text that {@link hasDecimalComma}. */
export const decimalCommaLines = (
  entryText: string,
  usesDecimalComma: boolean
): string[] =>
  entryText
    .split('\n')
    .slice(1)
    .filter((line) => hasDecimalComma(line, usesDecimalComma));

export const decimalCommaMessage = (line: string): string =>
  `This entry has an amount with a decimal comma: "${line.trim()}". ` +
  'Such entries are read-only here until decimal commas are supported, ' +
  'so change it in the journal file.';

/** Why an entry with this journal text cannot be written back, if so. */
export const decimalCommaRefusal = (
  entryText: string,
  usesDecimalComma: boolean
): string | null => {
  const [line] = decimalCommaLines(entryText, usesDecimalComma);
  return line === undefined ? null : decimalCommaMessage(line);
};

/** Why `postings` cannot be written to a `--decimal-comma` journal, if so. */
export const pointAmountRefusal = (
  postings: readonly Posting[]
): string | null => {
  const amount = postings
    .flatMap(({ amount, cost, assertion }) => [
      amount,
      cost?.amount,
      assertion?.amount,
    ])
    .find((value) => value?.includes('.'));
  return amount === undefined
    ? null
    : `This journal writes decimals with a comma, so ledger reads the point in ${amount} as a thousands mark. ` +
        'Amounts with decimals cannot be saved here until decimal commas ' +
        'are supported, so add them in the journal file.';
};
