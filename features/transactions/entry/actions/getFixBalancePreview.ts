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
import { withJournalBefore } from '@/lib/journal/journalBefore';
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
 * precedes the entry's place in the journal (see {@link withJournalBefore}); with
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
    return await withJournalBefore(
      journalRepository,
      user.id,
      layout,
      { date: input.date, editedUid: input.editedUid },
      async (run) => {
        const [own, inCommodity] = await Promise.all([
          run(ownBalanceArgs(account)),
          aimed ? run(inCommodityArgs(account, target, unit)) : null,
        ]);
        return previewFrom(own, inCommodity, account, target, unit);
      }
    );
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as a failure.
    unstable_rethrow(error);
    return 'failed';
  }
}
