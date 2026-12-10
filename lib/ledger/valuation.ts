import { dayAfter } from '@/utils/date';

/**
 * A commodity as a quoted string inside a ledger expression. The base
 * currency may hold `"` or `\\`, which would otherwise end the string early.
 */
export const quotedCommodity = (currency: string): string =>
  `"${currency.replace(/[\\"]/g, '\\$&')}"`;

/**
 * `-X currency`, valued at the last second of `end` (an ISO date), or at the
 * current moment when there is no `end`. A report over a "From .. To" range
 * shows the rates of the end of its To day: a rate fetched that afternoon
 * counts, and one dated the day after does not.
 *
 * `--now` and `-e` take whole dates only and price at that day's midnight,
 * so neither can name the end of a day; `to_datetime([next day]) - 1` can.
 * These are the two expressions `-X` sets, with that moment in place of the
 * one `-X` would pick: a `bal` values at its `-e`, the next day's midnight,
 * and a register prices each posting on its own date.
 */
export const valuedAtEndOf = (currency: string, end?: string): string[] => {
  const moment = end ? `to_datetime([${dayAfter(end)}]) - 1` : 'now';
  const market = (expression: string) =>
    `market(${expression}, ${moment}, ${quotedCommodity(currency)})`;
  return [
    '--display-amount',
    market('display_amount'),
    '--display-total',
    market('display_total'),
  ];
};
