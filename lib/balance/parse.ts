import { quotedLedgerString } from '@/lib/ledger/valuation';

export type BalanceRow = {
  account: string;
  /** Numeric amount as ledger emitted it (e.g. "1,234.50", "-200.00"). */
  amount: string;
  /**
   * The rest of a balance in more than one commodity, one per line as ledger
   * printed them. Ledger orders them by commodity name, so under `-X` the
   * converted part can be `amount` or any of these.
   */
  otherAmounts?: string[];
  /**
   * Read from a `balanceFormat(base)` run: what ledger shows of the balance
   * is all in `base` (or zero). A part too small to display does not count
   * (see `spansCommodities`), so this is not an exact converted total. False
   * for a commodity it had no price for, alone or beside others. Unset under
   * {@link ACCOUNT_TOTAL_FORMAT}.
   */
  inBaseCurrency?: boolean;
};

/**
 * A ledger expression, true when `value` prints over more than one line: a
 * part in each of several commodities. A part too small to show at its
 * commodity's display precision drops out of the rendering, so
 * 0.000001 USD beside 5 EUR prints as `5 EUR` alone and counts as one.
 * `commodity()` and `quantity()` still see the hidden part and throw on it, so
 * read the commodity of the rendering instead ({@link displayedCommodity}).
 */
const spansCommodities = (value: string): string =>
  `to_string(${value}) =~ /\\n/`;

/**
 * A ledger expression for the commodity `value` shows, read back from its own
 * rendering, so a part too small to show plays no part: `45 AU$` beside a
 * hidden 0.001 ZZZ is in AU$. Only for a `value` that is not
 * {@link spansCommodities}.
 */
const displayedCommodity = (value: string): string =>
  `commodity(to_amount(to_string(scrub(${value}))))`;

/**
 * A ledger expression, true when what ledger shows of `value`
 * (`display_total` or `display_amount`) is all in `base`, or zero. A part
 * too small to display does not count ({@link spansCommodities}). A balance
 * in several commodities prints over several lines, the one thing
 * `commodity()` cannot take, so that case is caught first and is never all in
 * `base`. `{1 "base"}`
 * is an amount literal, so ledger resolves an alias (`AUD` is `AU$`); unlike
 * `to_amount()` it leaves the commodity's print style alone.
 */
export const inBaseExpression = (
  base: string,
  value: 'display_total' | 'display_amount'
): string =>
  `(${spansCommodities(value)} ? false : !${value} or ${displayedCommodity(value)} == commodity({1 ${quotedLedgerString(base)}}))`;

/**
 * A ledger expression for `amount`'s quantity as ledger displays it: rounded
 * at its commodity's display precision, read back from its own rendering.
 * Plain `quantity()` can keep more digits than are shown, so a figure shown as
 * `119,042.9090 KIRT` would read 119042.90904807435. A zero is 0 outright: a
 * zero balance renders empty, which `to_amount` cannot read. An amount in
 * several commodities, which `quantity()` throws on, gives an empty field;
 * the test is on the scrubbed amount, so lots of one commodity (`2 BTC
 * [2026/01/01]` beside `3 BTC [2026/01/05]`) merge and read as `5`.
 */
export const displayedQuantity = (amount: string): string =>
  `(${spansCommodities(`scrub(${amount})`)} ? "" : ((${amount}) ? quantity(to_amount(to_string(scrub(${amount})))) : 0))`;

/**
 * A ledger expression for the quantity of `amount`, a value converted by `-X`
 * or a price ledger worked out from a posting's cost, with the digits plain
 * `quantity()` rounds off: KIRT 40000 at `USD 100000 KIRT` reads 0.4, not 0.
 * Each division by 1 keeps six more decimals. A factor of `1.000…` would stop
 * ledger under `--decimal-comma`, and dividing inside `quantity()` loses digits
 * (LEDGER-AUDIT.md, "`quantity()` of a conversion").
 * Read the field with {@link parseQuantity}. Use {@link displayedQuantity} for
 * the figure as shown.
 */
export const convertedQuantity = (amount: string): string =>
  `(quantity(${amount}) / 1 / 1 / 1 / 1)`;

/**
 * The number in a bare `quantity()` field. Ledger never groups its digits, so
 * a comma is the decimal mark of a `--decimal-comma` journal.
 */
export const parseQuantity = (quantity: string): number =>
  Number(quantity.replace(',', '.'));

/**
 * A ledger expression, true when `value` holds several commodities, a part too
 * small to show included ({@link spansCommodities} misses it). `quantity()`
 * stops ledger on any of them, and `unrounded()` on an empty amount.
 */
const holdsCommodities = (value: string): string =>
  `(to_string(${value}) =~ /./ and ${spansCommodities(`unrounded(${value})`)})`;

/**
 * The digits of an `amount` ledger shows as zero, with no commodity: ledger
 * cuts a product that still has one to its display decimals plus six
 * (LEDGER-AUDIT.md). 8 decimals; 16 for a value those would lose; every digit
 * for one 16 would lose.
 */
const hiddenDigits = (amount: string): string => {
  const quantity = convertedQuantity(`scrub(${amount})`);
  // Scaled up to whole-number limits: a `0.00…1` literal would stop ledger under
  // `--decimal-comma`.
  return `(abs(${quantity}) * 100000000000000 < 1 ? ${quantity} : roundto(${quantity}, abs(${quantity}) * 100000000 < 1 ? 16 : 8))`;
};

/**
 * A ledger expression for `amount` as every page and export shows a converted
 * amount: ledger's own rendering, except that a value too small for its
 * commodity's decimals prints its digits (`BTC 0.0000000033333333`), never
 * 0.00. Use it in place of `%t` / `%T`. The commodity's decimals themselves
 * come from the journal, or from `exchangeFormat` when it has none. An amount
 * in several commodities prints as ledger renders it, one per line, and a part of
 * one that is too small to show stays hidden.
 */
export const shownAmount = (amount: string): string => {
  const value = `scrub(${amount})`;
  // As `%T` does: `justify` prints a commodity such as `1INCH` without quotes.
  const rendered = `justify(${value}, 0, 0)`;
  const digits = `to_string(${hiddenDigits(amount)})`;
  // Unrounded: a balance shown as zero renders as a bare `0`, no commodity.
  const placement = `to_string(unrounded(${value}))`;
  const space = `(${placement} =~ / / ? " " : "")`;
  const withCommodity = `(${placement} =~ /^[-0-9]/ ? ${digits} + ${space} + commodity(${value}) : commodity(${value}) + ${space} + ${digits})`;
  // A digit other than 0 ahead of any quoted commodity name (`"1INCH"`) settles
  // it for nearly every row; the checks after it double a long register's time.
  const showsDigit = `to_string(${value}) =~ /^[^"]*[1-9]/`;
  // Compared, never tested bare: whether an amount shown as zero is true
  // depends on the price's own decimals (LEDGER-AUDIT.md).
  return `(${showsDigit} or ${holdsCommodities(value)} ? ${rendered} : (${displayedQuantity(amount)} != 0 ? ${rendered} : (${convertedQuantity(value)} == 0 ? 0 : ${withCommodity})))`;
};

/** {@link shownAmount}'s plain number; empty for one in several commodities. */
export const shownQuantity = (amount: string): string =>
  `(${spansCommodities(`scrub(${amount})`)} ? "" : (${displayedQuantity(amount)} != 0 or ${holdsCommodities(`scrub(${amount})`)} ? ${displayedQuantity(amount)} : ${hiddenDigits(amount)}))`;

/** A format field that prints {@link inBaseExpression}: `true` or `false`. */
export const inBaseField = (
  base: string,
  value: 'display_total' | 'display_amount'
): string => `%${inBaseExpression(base, value)}`;

/** A report's bare total, as {@link shownAmount} prints it. */
export const TOTAL_FORMAT = `%${shownAmount('display_total')}\n`;

/** `%A|<total>`, the total as {@link shownAmount} prints it. */
export const ACCOUNT_TOTAL_FORMAT = `%A|${TOTAL_FORMAT}`;

/**
 * `balance` options that list every account holding something. Left alone,
 * ledger drops a row whose total, once converted, displays as zero: USDT
 * 0.00315853 under `-X BTC` is gone from the report. `--empty` keeps it, and
 * the filter, on the unconverted amounts at their full digits, leaves out an
 * account that is really empty. `amount`, the account's own, keeps a parent
 * whose sub-accounts cancel it: `total` is then zero.
 */
export const HELD_ACCOUNTS = [
  '--empty',
  '--display',
  'unrounded(scrub(total)) or unrounded(scrub(amount))',
];

/** `%A|<in base>|<total>`, the in-base flag decided by ledger. */
export const balanceFormat = (base: string): string =>
  `%A|${inBaseField(base, 'display_total')}|${TOTAL_FORMAT}`;

/**
 * Parse a `balance` run's {@link ACCOUNT_TOTAL_FORMAT} output, or `balanceFormat`'s.
 * Each row is `<account>|<amount>`, or `<account>|<in base>|<amount>`.
 * Ledger's footer total comes through as an empty account; we re-label it
 * "Total" so the CSV export carries it explicitly.
 *
 * A balance in several commodities prints the first beside the account and
 * each other one on a line of its own, with no `|`: `Expenses|29.28 $` then
 * `367.82 AU$`. Those lines stay with the row above, so a total never loses
 * a commodity ledger could not convert.
 */
export const parseBalanceRows = (stdout: string): BalanceRow[] => {
  const rows: BalanceRow[] = [];
  // The row a line with no `|` continues; none after a row that was skipped.
  let current: BalanceRow | null = null;
  for (const line of stdout.split('\n')) {
    if (!line.includes('|')) {
      const more = line.trim();
      if (more && current) {
        (current.otherAmounts ??= []).push(more);
      }
      continue;
    }
    const fields = line.split('|');
    const account = fields[0].trim();
    const amount = fields[fields.length - 1].trim();
    current = amount ? { account: account || 'Total', amount } : null;
    if (current && fields.length === 3) {
      current.inBaseCurrency = fields[1] === 'true';
    }
    if (current) rows.push(current);
  }
  return rows;
};

/** Every amount of a row, the first one first. */
export const rowAmounts = (
  row: Pick<BalanceRow, 'amount' | 'otherAmounts'>
): string[] => [row.amount, ...(row.otherAmounts ?? [])];
