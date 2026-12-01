import 'server-only';
import {
  PREVIEW_ARGS,
  PREVIEW_TAG,
  summarizePreview,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import {
  formatTransaction,
  type TransactionDraft,
} from '@/lib/transactions/schema';
import { withLedgerJournal } from '@/utils/withLedgerJournal';

/**
 * What ledger makes of the check's transaction against the journal, without
 * touching the journal: a throwaway file includes the main journal and then
 * holds the transactions, which is where a save appends them. Their balance
 * assignments therefore see every posting the saved transaction would.
 *
 * The journal must be read through an `include`, not a second `--file`: ledger
 * starts each `--file` from empty balances, so assignments would be computed
 * against zero.
 */
export const previewMonthlyCheck = async (
  mainPath: string,
  drafts: TransactionDraft[],
  targetAccounts: string[]
): Promise<MonthlyCheckPreview> => {
  const candidates = drafts
    .map((draft, index) =>
      formatTransaction({ ...draft, note: `${PREVIEW_TAG}: ${index}` })
    )
    .join('\n\n');
  const stdout = await withLedgerJournal(
    `include ${mainPath}\n\n${candidates}\n`,
    (run) => run(PREVIEW_ARGS)
  );
  return summarizePreview(stdout, targetAccounts);
};
