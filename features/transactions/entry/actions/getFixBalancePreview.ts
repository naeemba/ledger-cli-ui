'use server';

import {
  inCommodityArgs,
  isPlainDecimal,
  ownBalanceArgs,
  previewFrom,
  type FixBalancePreview,
} from '../typeForms/fixBalancePreview';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { journalBefore } from '@/lib/journal/journalBefore';
import { withUserLock } from '@/lib/journal/mutex';
import { withOwnerText } from '@/utils/withLedgerJournal';
import { unstable_rethrow } from 'next/navigation';

/** The preview, `null` with no account or date, or `'failed'` when ledger could not read it. */
export type FixBalancePreviewResult = FixBalancePreview | null | 'failed';

type FixBalancePreviewInput = {
  account: string;
  targetAmount: string;
  targetCurrency: string;
  date: string;
  /** The saved entry being edited; none for a new one. */
  editedUid?: string;
};

/**
 * What a balance assignment of `targetAmount targetCurrency` on `account`
 * would do, dated `date`. Every figure comes from ledger, reading only what
 * precedes the entry's place in the journal (see {@link journalBefore}); with
 * no number to aim at, only the account's own amounts are read.
 */
export async function getFixBalancePreview(
  input: FixBalancePreviewInput
): Promise<FixBalancePreviewResult> {
  const account = input.account.trim();
  const target = input.targetAmount.trim();
  const unit = input.targetCurrency.trim();
  if (!account || !input.date) return null;
  const aimed = unit !== '' && isPlainDecimal(target);
  try {
    const user = await requireUser();
    const { layout } = await journalRepository.pullAndResolveLayout(user.id);
    // The pull takes this lock itself, so it stays outside.
    return await withUserLock(user.id, async () => {
      const before = await journalBefore(
        journalRepository,
        layout.mainPath,
        input.date,
        input.editedUid
      );
      if (before === null) return 'failed';
      return withOwnerText(layout, before, async (run) => {
        const [own, inCommodity] = await Promise.all([
          run(ownBalanceArgs(account)),
          aimed ? run(inCommodityArgs(account, target, unit)) : null,
        ]);
        return previewFrom(own, inCommodity, account, target, unit);
      });
    });
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as a failure.
    unstable_rethrow(error);
    return 'failed';
  }
}
