import 'server-only';
import {
  FEES_QUERY,
  SPENT_QUERY,
  lastPaidFrom,
  expenseHistoryArgs,
  monthEntriesArgs,
  monthTotalArgs,
  peopleNetArgs,
  recentCategories,
  spentByCategoryArgs,
  totalLines,
} from './notebookLedger';
import { parseNet } from '@/features/debts/parse';
import { splitRegisterRows } from '@/features/transactions/row/registerRows';
import type { TransactionRowView } from '@/features/transactions/row/rowView';
import { parseBalanceRows } from '@/lib/balance/parse';
import { getBaseCurrency } from '@/lib/settings';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import runLedger from '@/utils/runLedger';

const CHIP_COUNT = 8;
const HOUSEHOLD = 'Expenses:Household';

// Every list below needs its own order, so none takes runLedger's -date sort.
const unsorted = (args: string[]) => runLedger(args, { sortByDate: false });

/**
 * The chips: the newest categories used, with Expenses:Household offered among
 * them whenever the journal has it, so "spent on us" is always one tap.
 */
const chipsFrom = (history: string, accounts: string[]): string[] => {
  const recent = recentCategories(history, CHIP_COUNT);
  if (!accounts.includes(HOUSEHOLD) || recent.includes(HOUSEHOLD))
    return recent;
  return [...recent.slice(0, CHIP_COUNT - 1), HOUSEHOLD];
};

const monthViews = (stdout: string): TransactionRowView[] =>
  splitRegisterRows(stdout)
    .map(({ cols, uid }) => ({
      date: cols[0],
      payee: cols[1],
      account: cols[2],
      amount: cols[3],
      uid,
    }))
    .reverse();

export const loadNotebook = async () => {
  // Whatever needs the base currency waits for it; nothing else does.
  const basePromise = getBaseCurrency();
  const inBase = (args: (base: string) => string[]) =>
    basePromise.then((base) => unsorted(args(base)));
  const [
    base,
    accounts,
    categoryHistory,
    paidFromHistory,
    entries,
    spent,
    fees,
    byCategory,
    people,
  ] = await Promise.all([
    basePromise,
    getAccountSuggestions(),
    unsorted(expenseHistoryArgs()),
    unsorted(expenseHistoryArgs(true)),
    unsorted(monthEntriesArgs()),
    inBase((base) => monthTotalArgs(SPENT_QUERY, base)),
    inBase((base) => monthTotalArgs(FEES_QUERY, base)),
    inBase(spentByCategoryArgs),
    inBase(peopleNetArgs),
  ]);
  return {
    base,
    accounts,
    chips: chipsFrom(categoryHistory, accounts),
    paidFrom: lastPaidFrom(paidFromHistory),
    entries: monthViews(entries),
    spent: totalLines(spent),
    fees: totalLines(fees),
    byCategory: parseBalanceRows(byCategory),
    people: parseNet(people),
  };
};

export type NotebookData = Awaited<ReturnType<typeof loadNotebook>>;
