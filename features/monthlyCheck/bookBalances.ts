import 'server-only';
import {
  BOOK_BALANCES_ARGS,
  parseLedgerAmounts,
  type LedgerAmount,
} from './monthlyCheck';
import {
  withJournalBefore,
  type JournalFiles,
} from '@/lib/journal/journalBefore';
import { withOwnerJournal, type OwnerFiles } from '@/utils/withLedgerJournal';

type BookBalances = {
  /** What each place held on the day: the page's rows and its Books column. */
  balances: LedgerAmount[];
  /** Whether a check saved on the day would settle against those balances. */
  checkable: boolean;
};

/**
 * What the journal holds up to `date`, and whether a check can be dated then.
 * A check settles against the entries above its place in the main file, not
 * the ones dated before it (see {@link withJournalBefore}). The two differ when
 * the journal is not one file in date order, and a check would then book the
 * later entries as money gone missing.
 *
 * Books counts virtual postings too, which a check does not settle against.
 *
 * ponytail: ledger lists no balance too small for the decimals it has seen, so
 * a leftover that only a later entry's decimals bring up refuses its day too.
 */
export const loadBookBalances = (
  files: JournalFiles,
  userId: string,
  layout: OwnerFiles,
  date: string
): Promise<BookBalances> =>
  withJournalBefore(files, userId, layout, { date }, async (runBefore) => {
    const [onDay, before] = await Promise.all([
      withOwnerJournal(layout, '', (run) =>
        run([...BOOK_BALANCES_ARGS, '--limit', `date <= [${date}]`])
      ),
      runBefore(BOOK_BALANCES_ARGS),
    ]);
    return { balances: parseLedgerAmounts(onDay), checkable: onDay === before };
  });
