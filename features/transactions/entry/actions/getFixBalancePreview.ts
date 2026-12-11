'use server';

import {
  extractInCommodity,
  extractOwnAmounts,
  inCommodityArgs,
  isPlainDecimal,
  ownBalanceArgs,
  type FixBalancePreview,
} from '../typeForms/fixBalancePreview';
import { groupAmountInput } from '@/features/transactions/AmountInput.util';
import runLedger from '@/utils/runLedger';

/**
 * What a balance assignment of `targetAmount currency` on `account` would
 * do. Every figure comes from ledger; with no number to aim at, only the
 * account's own amounts are read.
 */
export async function getFixBalancePreview(
  account: string,
  targetAmount: string,
  currency: string
): Promise<FixBalancePreview | null> {
  const trimmedAccount = account.trim();
  const target = targetAmount.trim();
  const unit = currency.trim();
  if (!trimmedAccount) return null;
  const aimed = unit !== '' && isPlainDecimal(target);
  try {
    const [own, inCommodity] = await Promise.all([
      runLedger(ownBalanceArgs(trimmedAccount)),
      aimed
        ? runLedger(inCommodityArgs(trimmedAccount, target, unit))
        : Promise.resolve(null),
    ]);
    const read =
      inCommodity === null
        ? null
        : extractInCommodity(inCommodity, trimmedAccount);
    return {
      now: extractOwnAmounts(own, trimmedAccount),
      adjustment: aimed
        ? (read?.adjustment ?? `${groupAmountInput(target)} ${unit}`)
        : null,
      children: read?.children ?? null,
    };
  } catch {
    return null;
  }
}
