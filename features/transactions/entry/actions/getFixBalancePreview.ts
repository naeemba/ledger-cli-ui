'use server';

import {
  inCommodityArgs,
  isPlainDecimal,
  ownBalanceArgs,
  previewFrom,
  type FixBalancePreview,
} from '../typeForms/fixBalancePreview';
import runLedger from '@/utils/runLedger';
import { unstable_rethrow } from 'next/navigation';

/** The preview, `null` with no account, or `'failed'` when ledger could not read it. */
export type FixBalancePreviewResult = FixBalancePreview | null | 'failed';

/**
 * What a balance assignment of `targetAmount currency` on `account` would
 * do. Every figure comes from ledger; with no number to aim at, only the
 * account's own amounts are read.
 */
export async function getFixBalancePreview(
  account: string,
  targetAmount: string,
  currency: string
): Promise<FixBalancePreviewResult> {
  const trimmedAccount = account.trim();
  const target = targetAmount.trim();
  const unit = currency.trim();
  if (!trimmedAccount) return null;
  const aimed = unit !== '' && isPlainDecimal(target);
  try {
    const [own, inCommodity] = await Promise.all([
      runLedger(ownBalanceArgs(trimmedAccount)),
      aimed ? runLedger(inCommodityArgs(trimmedAccount, target, unit)) : null,
    ]);
    return previewFrom(own, inCommodity, trimmedAccount, target, unit);
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as a failure.
    unstable_rethrow(error);
    return 'failed';
  }
}
