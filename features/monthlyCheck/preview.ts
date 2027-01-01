import 'server-only';
import {
  balancesBeforeArgs,
  parseLedgerAmounts,
  parseTypedPlaces,
  PREVIEW_ARGS,
  PREVIEW_TAG,
  summarizePreview,
  TYPED_PLACES_ARGS,
  typedBalances,
  unbookableArgs,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import {
  withJournalBefore,
  type JournalFiles,
} from '@/lib/journal/journalBefore';
import {
  formatTransaction,
  type TransactionDraft,
} from '@/lib/transactions/schema';
import type { OwnerFiles } from '@/utils/withLedgerJournal';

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
  files: JournalFiles,
  userId: string,
  layout: OwnerFiles,
  drafts: TransactionDraft[],
  targetAccounts: string[]
): Promise<MonthlyCheckPreview> => {
  const [{ date }] = drafts;
  const candidates = drafts.map((draft, index) => ({
    ...draft,
    note: `${PREVIEW_TAG}: ${index}`,
  }));
  const text = [...candidates, typedBalances(drafts)]
    .map(formatTransaction)
    .join('\n\n');
  return withJournalBefore(
    files,
    userId,
    layout,
    { date, text },
    async (run) => {
      const [postings, before, typedPlaces] = await Promise.all([
        run(PREVIEW_ARGS),
        run(balancesBeforeArgs(drafts)),
        run(TYPED_PLACES_ARGS),
      ]);
      const unbookable = await run(
        unbookableArgs(parseTypedPlaces(typedPlaces))
      );
      return {
        ...summarizePreview(postings, targetAccounts),
        date,
        before: parseLedgerAmounts(before),
        unbookable: parseLedgerAmounts(unbookable),
      };
    }
  );
};
