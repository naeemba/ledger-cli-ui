'use server';

import {
  inCommodityArgs,
  isPlainDecimal,
  ownBalanceArgs,
  previewFrom,
  type FixBalancePreview,
} from '../typeForms/fixBalancePreview';
import { ADJUSTMENTS_ACCOUNT } from '../types/fixBalance';
import {
  readUnbookable,
  typedBalances,
} from '@/features/monthlyCheck/monthlyCheck';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { withJournalBefore } from '@/lib/journal/journalBefore';
import {
  formatTransaction,
  transactionDraftSchema,
} from '@/lib/transactions/schema';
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
 * The typed balance, for ledger to read after the journal and tell whether its
 * gap is too small to book. Undefined when a save would refuse the fix.
 */
const typedBalanceText = (
  date: string,
  account: string,
  amount: string,
  currency: string
): string | undefined => {
  const fix = transactionDraftSchema.safeParse({
    date,
    payee: 'Balance adjustment',
    postings: [
      { account, amount: '', currency: '', assertion: { amount, currency } },
      { account: ADJUSTMENTS_ACCOUNT, amount: '', currency: '' },
    ],
  });
  return fix.success ? formatTransaction(typedBalances([fix.data])) : undefined;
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
  const text = aimed
    ? typedBalanceText(input.date, account, target, unit)
    : undefined;
  try {
    const user = await requireUser();
    const { layout } = await journalRepository.pullAndResolveLayout(user.id);
    return await withJournalBefore(
      journalRepository,
      user.id,
      layout,
      { date: input.date, editedUid: input.editedUid, text },
      async (run) => {
        const [own, inCommodity, unbookable] = await Promise.all([
          run(ownBalanceArgs(account)),
          aimed ? run(inCommodityArgs(account, target, unit)) : null,
          text ? readUnbookable(run) : [],
        ]);
        return {
          ...previewFrom(own, inCommodity, account, target, unit),
          unbookable: unbookable[0] ?? null,
        };
      }
    );
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as a failure.
    unstable_rethrow(error);
    return 'failed';
  }
}
