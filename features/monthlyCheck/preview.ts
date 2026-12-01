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
 * holds the transaction, which is where a save appends it. Its balance
 * assignments therefore see every posting the saved transaction would.
 *
 * The journal must be read through an `include`, not a second `--file`: ledger
 * starts each `--file` from empty balances, so assignments would be computed
 * against zero.
 */
export const previewMonthlyCheck = async (
  mainPath: string,
  draft: TransactionDraft,
  feeAccount: string
): Promise<MonthlyCheckPreview> => {
  const candidate = formatTransaction({ ...draft, note: `:${PREVIEW_TAG}:` });
  const stdout = await withLedgerJournal(
    `include ${mainPath}\n\n${candidate}\n`,
    (run) => run(PREVIEW_ARGS)
  );
  return summarizePreview(stdout, feeAccount);
};
