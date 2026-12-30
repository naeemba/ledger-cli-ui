import 'server-only';
import {
  BOOK_BALANCES_ARGS,
  parseLedgerAmounts,
  type LedgerAmount,
} from './monthlyCheck';
import { withJournalBefore } from '@/lib/journal/journalBefore';
import type { JournalRepository } from '@/lib/journal/repository';
import type { OwnerFiles } from '@/utils/withLedgerJournal';

/**
 * What each place held on `date`: the page's rows and its Books column. ledger
 * reads the same part of the journal as the preview (see
 * {@link withJournalBefore}), so a place emptied since still has its row. Books
 * counts virtual postings too, which a check does not settle against.
 */
export const loadBookBalances = async (
  files: Pick<JournalRepository, 'readFile'>,
  userId: string,
  layout: OwnerFiles,
  date: string
): Promise<LedgerAmount[]> =>
  parseLedgerAmounts(
    await withJournalBefore(files, userId, layout, { date }, (run) =>
      run(BOOK_BALANCES_ARGS)
    )
  );
