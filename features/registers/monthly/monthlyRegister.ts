import { inBaseField, shownAmount } from '@/lib/balance/parse';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { totalLines } from '@/utils/totalLines';

/**
 * One month of an account's register in the base currency, as ledger printed
 * it: one line per commodity it had no price for, `inBaseCurrency` false then.
 */
export type MonthlyRegisterRow = {
  month: string;
  lines: string[];
  inBaseCurrency: boolean;
};

/**
 * The account's month-by-month amounts, converted to `base` by ledger at
 * today's rates. Each chunk is `<date>|<in base>|<amount>`; the amount goes last
 * because one in several commodities spans several lines. `--collapse` folds a
 * parent's sub-accounts into one row per month, and valuing with
 * `valuedAtEndOf` rather than `-X` keeps the `<Adjustment>` rows a price move
 * adds out of it, so no month is listed twice (see the `reg --monthly` gotcha
 * in LEDGER-AUDIT.md).
 */
export const monthlyRegisterArgs = (
  account: string,
  base: string
): string[] => [
  'register',
  account,
  '-M',
  '--collapse',
  ...valuedAtEndOf(base),
  '--format',
  `NNN%D|${inBaseField(base, 'display_amount')}|%${shownAmount('display_amount', base)}\n`,
];

/** Parse `monthlyRegisterArgs` output, every line of each amount kept. */
export const parseMonthlyRegister = (stdout: string): MonthlyRegisterRow[] =>
  stdout.split('NNN').flatMap((chunk) => {
    const [month, inBase, amount] = chunk.split('|');
    if (amount === undefined) return [];
    return [
      {
        month: month.trim(),
        lines: totalLines(amount),
        inBaseCurrency: inBase === 'true',
      },
    ];
  });
