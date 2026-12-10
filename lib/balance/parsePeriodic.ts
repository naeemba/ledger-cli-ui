import { inBaseField, type BalanceRow } from './parse';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';

/**
 * One account's spend in the period, or the period's total, as ledger
 * emitted it (e.g. "USD 1234.50"). A spend in a commodity ledger had no
 * price for keeps it in `otherAmounts`, and `inBaseCurrency` is false.
 */
export type PeriodicBalanceRow = BalanceRow & { inBaseCurrency: boolean };

export type PeriodicBalance = {
  rows: PeriodicBalanceRow[];
  total: PeriodicBalanceRow | null;
};

/**
 * The Periodic Balance command, page and CSV export alike. `start` and `end`
 * are the range as shown, both inclusive, valued at the end of the To day.
 * Each chunk is `<account>|<own in base>|<total in base>|%t|%T`; the two
 * amounts go last because one in several commodities spans several lines.
 */
export const periodicBalanceArgs = (
  currency: string,
  start: string,
  end: string
): string[] => [
  'bal',
  'Expenses',
  '-b',
  start,
  '-e',
  dayAfter(end),
  ...valuedAtEndOf(currency, end),
  '--format',
  `NNN%A|${inBaseField(currency, 'display_amount')}|${inBaseField(currency, 'display_total')}|%t|%T\n`,
];

/** A row from one of ledger's amounts, every line of it kept. */
const periodicRow = (
  account: string,
  inBase: string,
  printed: string
): PeriodicBalanceRow => {
  const [amount = '', ...otherAmounts] = printed
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    account,
    amount,
    ...(otherAmounts.length > 0 && { otherAmounts }),
    inBaseCurrency: inBase === 'true',
  };
};

/**
 * Parse `periodicBalanceArgs` output. A row is an account's own spend (`%t`);
 * a parent with none of its own prints "0" there and is left out. The total
 * is ledger's footer (`%T` of the chunk with no account), or, when a single
 * line needed no footer, that line's `%T`. Every commodity of an amount is
 * kept, so a total never loses one ledger could not convert.
 */
export const parsePeriodicBalance = (stdout: string): PeriodicBalance => {
  const rows: PeriodicBalanceRow[] = [];
  let total: PeriodicBalanceRow | null = null;
  let first: PeriodicBalanceRow | null = null;
  for (const chunk of stdout.split('NNN')) {
    const [name, ownInBase, totalInBase, own, running] = chunk.split('|');
    if (running === undefined) continue;
    const account = name.trim();
    const runningRow = periodicRow(account || 'Total', totalInBase, running);
    if (!account) {
      total = runningRow;
      continue;
    }
    first ??= runningRow;
    if (own.trim() !== '0') rows.push(periodicRow(account, ownInBase, own));
  }
  return {
    rows,
    total: total ?? (first && { ...first, account: 'Total' }),
  };
};
