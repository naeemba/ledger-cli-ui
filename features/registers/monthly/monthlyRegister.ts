import { inBaseField } from '@/lib/balance/parse';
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
 * The account's month-by-month amounts, converted to `base` by ledger. Each
 * chunk is `<date>|<in base>|%t`; the amount goes last because one in several
 * commodities spans several lines.
 */
export const monthlyRegisterArgs = (
  account: string,
  base: string
): string[] => [
  'register',
  account,
  '-M',
  '-X',
  base,
  '--format',
  `NNN%D|${inBaseField(base, 'display_amount')}|%t\n`,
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
