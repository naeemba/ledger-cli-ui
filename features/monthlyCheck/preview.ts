import 'server-only';
import {
  PREVIEW_ARGS,
  PREVIEW_TAG,
  summarizePreview,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import type { JournalLayout } from '@/lib/journal/repository';
import {
  formatTransaction,
  type TransactionDraft,
} from '@/lib/transactions/schema';
import { withLedgerJournal } from '@/utils/withLedgerJournal';

/**
 * What ledger makes of the check's transaction against the journal, without
 * touching the journal: a throwaway file includes the main journal and then
 * holds the transactions. A save places them in date order, and the check is
 * dated today, so their balance assignments see every posting the saved
 * transaction would, unless the journal holds entries dated after today.
 *
 * The journal must be read through an `include`, not a second `--file`: ledger
 * starts each `--file` from empty balances, so assignments would be computed
 * against zero. The owner's `price-db.ledger` is included first, as every
 * other run reads it: its aliases name the commodities the page lists, and
 * without them `= 290 AU$` would assign a commodity apart from the account's
 * `AUD` and report the whole 290 as a gain.
 */
export const previewMonthlyCheck = async (
  {
    mainPath,
    userPriceDbPath,
  }: Pick<JournalLayout, 'mainPath' | 'userPriceDbPath'>,
  drafts: TransactionDraft[],
  targetAccounts: string[]
): Promise<MonthlyCheckPreview> => {
  const candidates = drafts
    .map((draft, index) =>
      formatTransaction({ ...draft, note: `${PREVIEW_TAG}: ${index}` })
    )
    .join('\n\n');
  const priceDbInclude = userPriceDbPath ? `include ${userPriceDbPath}\n` : '';
  const stdout = await withLedgerJournal(
    `${priceDbInclude}include ${mainPath}\n\n${candidates}\n`,
    (run) => run(PREVIEW_ARGS)
  );
  return summarizePreview(stdout, targetAccounts);
};
