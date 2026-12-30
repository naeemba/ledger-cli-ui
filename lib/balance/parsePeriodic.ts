import {
  HELD_ACCOUNTS,
  inBaseField,
  parseQuantity,
  shownAmount,
  shownQuantity,
  type BalanceRow,
} from './parse';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';
import { totalLines } from '@/utils/totalLines';

/**
 * One account's spend in the period, or the period's total, as ledger
 * emitted it (e.g. "USD 1234.50"). A spend in a commodity ledger had no
 * price for keeps it in `otherAmounts`, and `inBaseCurrency` is false.
 */
export type PeriodicBalanceRow = BalanceRow & { inBaseCurrency: boolean };

export type PeriodicBalance = {
  /** `quantity` is ledger's, 0 for a spend in several commodities. */
  rows: (PeriodicBalanceRow & { quantity: number })[];
  total: PeriodicBalanceRow | null;
};

/**
 * The Periodic Balance range, page and CSV export alike: `start` and `end`
 * are the range as shown, both inclusive, valued at the end of the To day.
 */
export const periodicBalanceScope = (
  currency: string,
  start: string,
  end: string
): string[] => [
  '-b',
  start,
  '-e',
  dayAfter(end),
  ...valuedAtEndOf(currency, end),
];

/**
 * The Periodic Balance page's command.
 * Each chunk is
 * `<account>|<own in base>|<total in base>|<own quantity>|<own>|<total>`; the
 * two amounts go last because one in several commodities spans several lines.
 */
export const periodicBalanceArgs = (
  currency: string,
  start: string,
  end: string
): string[] => [
  'bal',
  'Expenses',
  ...periodicBalanceScope(currency, start, end),
  ...HELD_ACCOUNTS,
  '--format',
  `NNN%A|${inBaseField(currency, 'display_amount')}|${inBaseField(currency, 'display_total')}|%${shownQuantity('display_amount', currency)}|%${shownAmount('display_amount', currency)}|%${shownAmount('display_total', currency)}\n`,
];

/** A row from one of ledger's amounts, every line of it kept. */
const periodicRow = (
  account: string,
  inBase: string,
  printed: string
): PeriodicBalanceRow => {
  const [amount = '', ...otherAmounts] = totalLines(printed);
  return {
    account,
    amount,
    ...(otherAmounts.length > 0 && { otherAmounts }),
    inBaseCurrency: inBase === 'true',
  };
};

/**
 * Parse `periodicBalanceArgs` output. A row is an account's own spend (`<own>`);
 * a parent with none of its own prints "0" there and is left out. The total
 * is ledger's footer (`<total>` of the chunk with no account), or, when a single
 * line needed no footer, that line's `<total>`. Every commodity of an amount is
 * kept, so a total never loses one ledger could not convert.
 */
export const parsePeriodicBalance = (stdout: string): PeriodicBalance => {
  const rows: PeriodicBalance['rows'] = [];
  // `[in base, total]` of the footer, else of the first line.
  let total: [string, string] | null = null;
  for (const chunk of stdout.split('NNN')) {
    const [name, ownInBase, totalInBase, quantity, own, running] =
      chunk.split('|');
    if (running === undefined) continue;
    const account = name.trim();
    if (!account || !total) total = [totalInBase, running];
    if (account && own.trim() !== '0') {
      rows.push({
        ...periodicRow(account, ownInBase, own),
        quantity: parseQuantity(quantity),
      });
    }
  }
  return { rows, total: total && periodicRow('Total', ...total) };
};
