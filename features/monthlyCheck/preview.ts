import 'server-only';
import {
  balancesBeforeArgs,
  parseLedgerAmounts,
  PREVIEW_ARGS,
  PREVIEW_TAG,
  summarizePreview,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import { withJournalBefore } from '@/lib/journal/journalBefore';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';
import {
  formatTransaction,
  type TransactionDraft,
} from '@/lib/transactions/schema';

/**
 * What ledger makes of the check's transactions, without touching the
 * journal: a throwaway file holds the journal up to the place the save gives
 * them, then the transactions themselves, so their balance assignments see
 * exactly the postings the saved ones will (see {@link withJournalBefore}).
 * The drafts share one date, so they are saved one after the other there.
 *
 * The owner's `price-db.ledger` is read first, as in every other run: its
 * aliases name the commodities the page lists, and without them `= 290 AU$`
 * would assign a commodity apart from the account's `AUD` and report the
 * whole 290 as a gain.
 */
export const previewMonthlyCheck = async (
  files: Pick<JournalRepository, 'readFile'>,
  userId: string,
  layout: Pick<JournalLayout, 'mainPath' | 'userPriceDbPath'>,
  drafts: TransactionDraft[],
  targetAccounts: string[]
): Promise<MonthlyCheckPreview> => {
  const [{ date }] = drafts;
  const checkedAccounts = drafts
    .flatMap((draft) => draft.postings)
    .filter((posting) => posting.assertion)
    .map((posting) => posting.account);
  const text = drafts
    .map((draft, index) =>
      formatTransaction({ ...draft, note: `${PREVIEW_TAG}: ${index}` })
    )
    .join('\n\n');
  return withJournalBefore(
    files,
    userId,
    layout,
    { date, text },
    async (run) => {
      const [candidates, before] = await Promise.all([
        run(PREVIEW_ARGS),
        run(balancesBeforeArgs(checkedAccounts)),
      ]);
      return {
        ...summarizePreview(candidates, targetAccounts),
        date,
        before: parseLedgerAmounts(before),
      };
    }
  );
};
