import { displayedQuantity, inBaseField } from '@/lib/balance/parse';
import { quotedCommodity } from '@/lib/ledger/valuation';
import { monthsBackStart, toISODate } from '@/utils/date';
import { totalLines } from '@/utils/totalLines';

/**
 * One Cash Flow figure as ledger printed it: one line per commodity it had no
 * price for, `inBaseCurrency` false then. No lines when the month had no
 * posting on that side. `value` is its quantity, as ledger gives it, when the
 * figure is wholly in the base currency (0 for no posting), and null
 * otherwise, since a figure holding a commodity with no price is no one
 * number.
 */
export type CashFlowFigure = {
  lines: string[];
  value: number | null;
  inBaseCurrency: boolean;
};

export type CashFlowRow = {
  /** The month's first day, `YYYY-MM-DD`. */
  month: string;
  income: CashFlowFigure;
  expenses: CashFlowFigure;
  /** Income minus expenses, totalled by ledger in a run of its own. */
  net: CashFlowFigure;
};

const NO_FIGURE: CashFlowFigure = {
  lines: [],
  value: 0,
  inBaseCurrency: true,
};

const MONTHS_BACK = 36;

/**
 * One Cash Flow figure per month: a monthly register of `queries` over the
 * last MONTHS_BACK calendar months, the current one included, folded by
 * `--collapse` into one row per month.
 *
 * - Valued like `-X`, each month at its own end (`value_date`), but without
 *   `-X`'s `<Adjustment>` rows, which would add a price move on earlier
 *   months' amounts to this one.
 * - `negate` prints the amount negated, so income (a credit) arrives
 *   positive, and so does net over `^Income ^Expenses`. Not `--invert`: with
 *   `--collapse` it double-counts on 3.4.1.
 * - `--empty` keeps a month that totals zero, which `--collapse` drops: a
 *   month whose income equals its expenses shows a net of 0. The `<None>`
 *   rows it adds for months with no posting at all are dropped by the parser.
 * - Each chunk is `<month>|<account>|<in base>|<quantity>|<amount>`. The
 *   quantity comes from ledger, not a regex over the rendered amount, so a
 *   base written `1.234,56` reads right, and is rounded as the amount is
 *   shown; it is empty for a multi-line amount, where `quantity()` has no
 *   single answer. The amount is scrubbed, as `%t` is, so a lot price never
 *   shows; `scrub` of a zero prints nothing, so a zero prints `0`. It goes
 *   last because an amount in several commodities spans several lines.
 * - The window is `-b <first day of the month MONTHS_BACK - 1 back>`, NOT
 *   `-p 'last N months'`, which ends before the current month. `-e` is
 *   exclusive: the first of next month keeps this month whole and drops
 *   post-dated entries.
 */
const cashFlowArgs = (
  queries: string[],
  currency: string,
  negate: boolean,
  now: Date = new Date()
): string[] => {
  const cutoff = toISODate(monthsBackStart(MONTHS_BACK, now));
  const nextMonth = toISODate(
    new Date(now.getFullYear(), now.getMonth() + 1, 1)
  );
  const amount = negate ? '-display_amount' : 'display_amount';
  return [
    'reg',
    ...queries,
    '--monthly',
    '--collapse',
    '--empty',
    '--display-amount',
    `market(display_amount, value_date, ${quotedCommodity(currency)})`,
    '-b',
    cutoff,
    '-e',
    nextMonth,
    '--date-format',
    '%Y-%m-%d',
    '--format',
    `NNN%D|%A|${inBaseField(currency, 'display_amount')}|%(to_string(display_amount) =~ /\\n/ ? "" : ${displayedQuantity(amount)})|%(display_amount ? scrub(${amount}) : 0)\n`,
  ];
};

/**
 * Parse `cashFlowArgs` output into each month's figure, every line of an
 * amount in several commodities kept.
 */
const parseCashFlowFigures = (stdout: string): Map<string, CashFlowFigure> => {
  const figures = new Map<string, CashFlowFigure>();
  for (const chunk of stdout.split('NNN')) {
    const [month, account, inBase, quantity, amount] = chunk.split('|');
    if (amount === undefined || account === '<None>') continue;
    const inBaseCurrency = inBase === 'true';
    figures.set(month.trim(), {
      lines: totalLines(amount),
      value: inBaseCurrency ? Number(quantity) : null,
      inBaseCurrency,
    });
  }
  return figures;
};

/**
 * Income, expenses and net per month, each totalled and converted by ledger.
 * The net run covers every month with a posting on either side, so its
 * months are the rows; a side with no posting that month has no lines.
 */
export const loadCashFlow = async (
  run: (args: string[]) => Promise<string>,
  currency: string,
  now?: Date
): Promise<CashFlowRow[]> => {
  const figures = (queries: string[], negate: boolean) =>
    run(cashFlowArgs(queries, currency, negate, now)).then(
      parseCashFlowFigures
    );
  const [income, expenses, net] = await Promise.all([
    figures(['^Income'], true),
    figures(['^Expenses'], false),
    figures(['^Income', '^Expenses'], true),
  ]);
  // Ledger prints the months oldest first, and a Map keeps that order.
  return [...net].map(([month, netFigure]) => ({
    month,
    income: income.get(month) ?? NO_FIGURE,
    expenses: expenses.get(month) ?? NO_FIGURE,
    net: netFigure,
  }));
};
