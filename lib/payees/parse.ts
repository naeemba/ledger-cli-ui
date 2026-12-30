import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
  isPseudoPayee,
} from '@/features/transactions/row/registerRows';
import {
  byCommodityOptions,
  parseByCommodity,
  type CommodityAmount,
} from '@/lib/balance/byCommodity';
import {
  inBaseExpression,
  inBaseField,
  parseQuantity,
  shownAmount,
  shownQuantity,
  type BalanceRow,
} from '@/lib/balance/parse';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';
import { totalLines } from '@/utils/totalLines';

/**
 * One payee's spend in the period, as ledger rendered it. A spend in a
 * commodity ledger had no price for keeps it, one line per commodity, and
 * `inBaseCurrency` is false.
 */
export type PayeeRow = Pick<BalanceRow, 'amount' | 'otherAmounts'> & {
  payee: string;
  inBaseCurrency: boolean;
  /**
   * Ledger's quantity of `amount`, a plain number whatever the commodity's
   * display format, rounded as `amount` is displayed. 0 when the payee is not wholly in the base currency.
   */
  quantity: number;
  /**
   * Ledger's running total through this row. Payees wholly in the base
   * currency come first, so for one of those it is the total of it and every
   * such payee ranked above it.
   */
  runningTotal: string[];
};

/**
 * The by-payee register the Payees page and its CSV export both run, each
 * adding its own sort and format: one converted row per payee over the
 * range, `start` and `end` both inclusive, every posting valued at the end of
 * the To day. `--empty` keeps a payee whose spend is too small to show at the
 * currency's decimals; both print its digits.
 */
const payeeRegisterScope = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  'reg',
  '^Expenses',
  ...valuedAtEndOf(currency, end),
  '--by-payee',
  '--collapse',
  '--empty',
  ...(start ? ['-b', start] : []),
  ...(end ? ['-e', dayAfter(end)] : []),
];

/**
 * The by-payee register with one row per payee and commodity, so every amount
 * comes as ledger's quantity beside its commodity. Each commodity's payees
 * come ranked by spend. The Payees CSV export is this; the page reads it for
 * which payees spent anything.
 */
export const payeeByCommodityArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  ...payeeRegisterScope(currency, start, end),
  '--sort',
  '-display_amount',
  ...byCommodityOptions('%P'),
];

/**
 * The payees with a spend in some commodity, from {@link payeeByCommodityArgs}'
 * rows: a positive quantity as ledger gives it, so a commodity named `1INCH`
 * is never read as an amount. Leaves out the revaluation pseudo-payee.
 */
export const payeesWithSpend = (rows: CommodityAmount[]): Set<string> =>
  new Set(
    rows
      .filter(
        (row) => !isPseudoPayee(row.name) && parseQuantity(row.quantity) > 0
      )
      .map((row) => row.name)
  );

/**
 * The Payees page's register.
 * `--by-payee --collapse` makes ledger emit one converted row per payee, and
 * the sort puts the payees ledger converted whole first, ranked descending,
 * then the ones it could not: its own order compares commodities by name, so
 * a payee in an unpriced `ZZZ` would otherwise outrank every converted one.
 * No JS summing or sorting, and no plain register, which segfaults ledger
 * 3.4.1 under `-X` (LEDGER-AUDIT.md #5). `start` and `end` are the range as
 * shown, both inclusive. Every posting is valued at the end of the To day, as
 * the balance reports are: `-X` in a register would price each one on its own
 * date and leave later rates out.
 *
 * Each record is `<payee>|<in base>|<quantity>|<own>|<running>`; the amounts go last
 * because one in several commodities spans several lines. The quantity is
 * asked of ledger only for an in-base row: `quantity` errors on an amount in
 * several commodities. Round-tripping it through `to_string` rounds it at the
 * base's display precision, so the chart matches the table.
 */
const payeeRegisterArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => [
  ...payeeRegisterScope(currency, start, end),
  '--sort',
  `-(${inBaseExpression(currency, 'display_amount')} ? 1 : 0), -display_amount`,
  '--format',
  [
    `${RECORD_SEPARATOR}%P`,
    inBaseField(currency, 'display_amount'),
    `%(${inBaseExpression(currency, 'display_amount')} ? ${shownQuantity('display_amount', currency)} : 0)`,
    `%${shownAmount('display_amount', currency)}`,
    `%${shownAmount('display_total', currency)}\n`,
  ].join(FIELD_SEPARATOR),
];

/**
 * Parse the output of the {@link payeeRegisterArgs} command, in ledger's
 * order, keeping only `spenders` (see {@link payeesWithSpend}), so a refund
 * and the revaluation pseudo-payee drop out as they do from the CSV. Keeps
 * every commodity of an amount, so a spend ledger could not convert is never
 * read as the base currency.
 */
export const parsePayeeRows = (
  stdout: string,
  spenders: Set<string>
): PayeeRow[] =>
  stdout.split(RECORD_SEPARATOR).flatMap((chunk) => {
    const [name, inBase, quantity, own, running] = chunk.split(FIELD_SEPARATOR);
    const payee = name.trim();
    if (running === undefined || !spenders.has(payee)) return [];
    const [amount = '', ...otherAmounts] = totalLines(own);
    return [
      {
        payee,
        amount,
        ...(otherAmounts.length > 0 && { otherAmounts }),
        inBaseCurrency: inBase === 'true',
        quantity: parseQuantity(quantity),
        runningTotal: totalLines(running),
      },
    ];
  });

/**
 * The Payees page's rows: both registers through `run`, the page's for the
 * amounts and the per-commodity one for which payees spent anything.
 */
export const payeePageRows = async (
  run: (args: string[]) => Promise<string>,
  currency: string,
  start?: string,
  end?: string
): Promise<PayeeRow[]> => {
  const [register, byCommodity] = await Promise.all([
    run(payeeRegisterArgs(currency, start, end)),
    run(payeeByCommodityArgs(currency, start, end)),
  ]);
  return parsePayeeRows(
    register,
    payeesWithSpend(parseByCommodity(byCommodity))
  );
};

/**
 * Split {@link parsePayeeRows}' rows for the page: the first `topN` payees
 * ledger converted whole, ranked; every payee it could not convert; and the
 * ranked payees' total, ledger's running total where the last of them ends.
 */
export const rankPayees = (rows: PayeeRow[], topN: number) => {
  const ranked = rows.filter((row) => row.inBaseCurrency).slice(0, topN);
  return {
    ranked,
    unconverted: rows.filter((row) => !row.inBaseCurrency),
    total: ranked.at(-1)?.runningTotal ?? [],
  };
};
