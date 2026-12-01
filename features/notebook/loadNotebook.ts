import 'server-only';
import {
  FEES_QUERY,
  SPENT_QUERY,
  chipsFrom,
  expenseHistoryArgs,
  lastPaidFrom,
  lastTotalLines,
  monthEntriesArgs,
  monthTotalArgs,
  monthViews,
  parseCategoryRows,
  peopleNetArgs,
  peopleTotalArgs,
  spentByCategoryArgs,
  totalLines,
} from './notebookLedger';
import { parseNet } from '@/features/debts/parse';
import { createLogger } from '@/lib/log';
import { getBaseCurrency } from '@/lib/settings';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import runLedger from '@/utils/runLedger';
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
 * Everyone's debts netted in `base`: one amount with its direction, or, when
 * ledger cannot read the net as one amount (a debt commodity with no price to
 * `base`), its `%T` lines with no direction.
 */
const loadPeople = async (base: string) => {
  try {
    return { net: parseNet(await unsorted(peopleNetArgs(base))), lines: [] };
  } catch (error) {
    unstable_rethrow(error);
    return {
      net: null,
      lines: lastTotalLines(await unsorted(peopleTotalArgs(base))),
    };
  }
};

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
    orNull('people', basePromise.then(loadPeople)),
  ]);
  return {
    base,
    accounts,
    chips: chipsFrom(categoryHistory, accounts),
    paidFrom: lastPaidFrom(paidFromHistory),
    entries: monthViews(entries),
    spent,
    fees,
    byCategory,
    people,
  };
};

export type NotebookData = Awaited<ReturnType<typeof loadNotebook>>;
