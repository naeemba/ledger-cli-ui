import 'server-only';
import { BOOK_BALANCES_ARGS, CHECKABLE_BALANCES_ARGS } from './monthlyCheck';
import {
  parseLedgerAmounts,
  type LedgerAmount,
} from '@/lib/balance/ledgerAmounts';
import {
  withJournalBefore,
  type JournalFiles,
} from '@/lib/journal/journalBefore';
import { withOwnerJournal, type OwnerFiles } from '@/utils/withLedgerJournal';

type BookBalances = {
  /** What each place held on the day: the page's rows and its Books column. */
  balances: LedgerAmount[];
  /** Whether a check saved on the day would settle against what the journal held on it. */
  checkable: boolean;
};

/**
 * What the journal holds up to `date`, and whether a check can be dated then.
 * A check settles against the entries above its place in the main file, not
 * the ones dated before it (see {@link withJournalBefore}). The two differ when
 * the journal is not one file in date order, and a check would then book the
 * later entries as money gone missing.
 *
 * The verdict reads its own balances, not Books: Books leaves out places a
 * check can name, and counts virtual postings, which a check skips.
 */
export const loadBookBalances = (
  files: JournalFiles,
  userId: string,
  layout: OwnerFiles,
  date: string
): Promise<BookBalances> =>
  withJournalBefore(files, userId, layout, { date }, async (runBefore) => {
    const upToDay = ['--limit', `date <= [${date}]`];
    const [[books, onDay], before] = await Promise.all([
      withOwnerJournal(layout, '', (run) =>
        Promise.all([
          run([...BOOK_BALANCES_ARGS, ...upToDay]),
          run([...CHECKABLE_BALANCES_ARGS, ...upToDay]),
        ])
      ),
      runBefore(CHECKABLE_BALANCES_ARGS),
    ]);
    return { balances: parseLedgerAmounts(books), checkable: onDay === before };
  });
