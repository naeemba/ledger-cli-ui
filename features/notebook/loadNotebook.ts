import 'server-only';
import {
  FEES_QUERY,
  SPENT_QUERY,
  chipsFrom,
  expenseHistoryArgs,
  lastPaidFrom,
  loadPeople,
  monthEntriesArgs,
  monthTotalArgs,
  monthViews,
  parseCategoryRows,
  spentByCategoryArgs,
} from './notebookLedger';
import { createLogger } from '@/lib/log';
import { getBaseCurrency } from '@/lib/settings';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import runLedger from '@/utils/runLedger';
import { totalLines } from '@/utils/totalLines';
import { unstable_rethrow } from 'next/navigation';

const log = createLogger('notebook');

// Every list below needs its own order, so none takes runLedger's -date sort.
const unsorted = (args: string[]) => runLedger(args, { sortByDate: false });

// A number that fails to load renders as a link to its page instead of taking
// the entry line down with it.
const orNull = <T>(what: string, promise: Promise<T>): Promise<T | null> =>
  promise.catch((error: unknown) => {
    unstable_rethrow(error);
    log.error({ err: error }, `failed to load ${what}`);
    return null;
  });

/**
 * The account the newest expense was paid from and its commodity: the
 * Notebook's entry line, and the recurring and budget forms, open on both.
 */
export const loadLastPaidFrom = () =>
  unsorted(expenseHistoryArgs(true)).then(lastPaidFrom);

export const loadNotebook = async () => {
  // Whatever needs the base currency waits for it; nothing else does.
  const basePromise = getBaseCurrency();
  const inBase = (args: (base: string) => string[]) =>
    basePromise.then((base) => unsorted(args(base)));
  const [
    base,
    accounts,
    categoryHistory,
    paidFrom,
    entries,
    spent,
    fees,
    byCategory,
    people,
  ] = await Promise.all([
    basePromise,
    getAccountSuggestions(),
    unsorted(expenseHistoryArgs()),
    loadLastPaidFrom(),
    unsorted(monthEntriesArgs()),
    orNull(
      'spending',
      inBase((base) => monthTotalArgs(SPENT_QUERY, base)).then(totalLines)
    ),
    orNull(
      'fees',
      inBase((base) => monthTotalArgs(FEES_QUERY, base)).then(totalLines)
    ),
    orNull(
      'spending by category',
      inBase(spentByCategoryArgs).then(parseCategoryRows)
    ),
    orNull(
      'people',
      basePromise.then((base) => loadPeople(base, unsorted))
    ),
  ]);
  return {
    base,
    accounts,
    chips: chipsFrom(categoryHistory, accounts),
    paidFrom,
    entries: monthViews(entries),
    spent,
    fees,
    byCategory,
    people,
  };
};

export type NotebookData = Awaited<ReturnType<typeof loadNotebook>>;
