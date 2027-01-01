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
 * `digits`, an `amount` with every digit ledger worked out, cut for reading: 8
 * decimals; 16 for a value those would lose; every digit for one 16 would lose.
 */
const readableDigits = (amount: string, digits: string): string => {
  const quantity = convertedQuantity(`scrub(${amount})`);
  // Scaled up to whole-number limits: a `0.00…1` literal would stop ledger under
  // `--decimal-comma`.
  return `(abs(${quantity}) * 100000000000000 < 1 ? ${digits} : roundto(${digits}, abs(${quantity}) * 100000000 < 1 ? 16 : 8))`;
};

/**
 * An `amount` ledger shows as zero, as an amount that prints its digits.
 * `unrounded()` goes inside the divisions: ledger cuts a quotient that still has
 * its commodity to that commodity's decimals plus six, unless the amount is
 * unrounded already (LEDGER-AUDIT.md).
 */
const hiddenAmount = (amount: string): string =>
  readableDigits(amount, `(unrounded(scrub(${amount})) / 1 / 1 / 1 / 1)`);

/** {@link hiddenAmount}'s plain number. */
const hiddenQuantity = (amount: string): string =>
  readableDigits(amount, convertedQuantity(`scrub(${amount})`));

/**
 * The part of a balance in several commodities that is in `base`, or in the
 * report's `-X` currency without one; 0 when it has none. `quantity()` and
 * `commodity()` cannot read such a balance, so this takes one part off at a time
 * with `top_amount()`. A ledger function cannot call itself by name, so `find`
 * is handed itself.
 */
const convertedPart = (value: string, base?: string): string => {
  // Quoted with the number last, `"BTC"1` leaves the commodity's print style
  // alone and resolves an alias, as an amount literal does.
  const target =
    base === undefined
      ? `to_amount(quoted(exchange) + "1")`
      : `{1 ${quotedLedgerString(base)}}`;
  const find = `(commodity(top_amount(rest)) == commodity(${target}) ? top_amount(rest) : (${spansCommodities('unrounded(rest)')} ? find(find, rest - top_amount(rest)) : 0))`;
  const part = `((find, rest) -> find(find, rest))(((find, rest) -> ${find}), ${value})`;
  return base === undefined ? `(exchange == "" ? 0 : ${part})` : part;
};

/** True when `part`, from {@link convertedPart}, holds money ledger shows as zero. */
const PART_IS_HIDDEN = `(${displayedQuantity('part')} == 0 and ${convertedQuantity('part')} != 0)`;

/**
 * `expression`, which reads `amount` as `converted`. Ledger works out
 * `display_total` again at every mention, which doubles a long register's time.
 * The outer parentheses keep a format field from ending at the first group.
 */
const withConverted = (amount: string, expression: string): string =>
  `(((converted) -> ${expression})(scrub(${amount})))`;

/**
 * A ledger expression for `amount` as every page and export shows a converted
 * amount: ledger's own rendering, except that a value too small for its
 * commodity's decimals prints its digits (`BTC 0.0000000033333333`), never
 * 0.00. Use it in place of `%t` / `%T`. The commodity's decimals themselves
 * come from the journal, or from `exchangeFormat` when it has none. An amount
 * in several commodities prints one per line, and there only the part in the
 * currency converted to gets its digits: a leftover too small to show in any
 * other stays hidden, so a row {@link inBaseExpression} calls all in `base`
 * never prints a second currency. Pass `base` in a report that converts with
 * `market()`, which ledger cannot name; `-X` it can.
 */
export const shownAmount = (amount: string, base?: string): string => {
  const value = 'converted';
  // As `%T` does: `justify` prints a commodity such as `1INCH` without quotes.
  const rendered = (shown: string) => `justify(${shown}, 0, 0)`;
  // Put back in place of itself, so ledger still orders the lines.
  const several = `((part) -> (${PART_IS_HIDDEN} ? ${rendered(`${value} - part + ${hiddenAmount('part')}`)} : ${rendered(value)}))(${convertedPart(value, base)})`;
  // A digit other than 0 ahead of any quoted commodity name (`"1INCH"`) settles
  // it for nearly every other row; the checks after it slow a long register.
  const showsDigit = `to_string(${value}) =~ /^[^"]*[1-9]/`;
  // Compared, never tested bare: whether an amount shown as zero is true
  // depends on the price's own decimals (LEDGER-AUDIT.md).
  return withConverted(
    amount,
    `(${holdsCommodities(value)} ? ${several} : (${showsDigit} or ${displayedQuantity(value)} != 0 ? ${rendered(value)} : (${convertedQuantity(value)} == 0 ? 0 : to_string(${hiddenAmount(value)}))))`
  );
};

/**
 * {@link shownAmount}'s plain number; empty for one it prints in several
 * commodities.
 */
export const shownQuantity = (amount: string, base?: string): string => {
  const value = 'converted';
  const measured = `(${holdsCommodities(value)} ? ${convertedPart(value, base)} : ${value})`;
  return withConverted(
    amount,
    `(${spansCommodities(value)} ? "" : ((shown, part) -> (shown == 0 ? ${hiddenQuantity('part')} : (${PART_IS_HIDDEN} ? "" : shown)))(${displayedQuantity(value)}, ${measured}))`
  );
};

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

/**
 * {@link HELD_ACCOUNTS} for a report that shows each row's own amount: a
 * `register`, or a `balance` printing `display_amount`. Also leaves out the
 * `<None>` row `--empty` gives a month with no entry.
 */
export const HELD_AMOUNTS = [
  '--empty',
  '--display',
  'unrounded(scrub(amount))',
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
