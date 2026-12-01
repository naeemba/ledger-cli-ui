'use server';

import {
  buildMonthlyCheckDrafts,
  type MonthlyCheckInput,
} from '../monthlyCheck';
import { addTransactionsAudited } from '@/features/transactions/actions/addTransactionAudited';
import { requireUser } from '@/lib/auth/require-user';
import { rateLimit, WRITE, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { userSettingService } from '@/lib/settings';
import { revalidatePath } from 'next/cache';

/** Appends the check's transactions and remembers where differences went. */
export async function saveMonthlyCheckAction(
  input: MonthlyCheckInput
): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!rateLimit(WRITE, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const built = buildMonthlyCheckDrafts(input);
  if (!built.ok) return built;

  const result = await addTransactionsAudited(user.id, built.drafts);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.formError ??
        Object.values(result.fieldErrors)[0] ??
        'Could not save the check.',
    };
  }
  await userSettingService.saveMonthlyCheckAccounts(user.id, {
    feeAccount: built.feeAccount,
    unexplainedAccount: built.unexplainedAccount,
  });
  revalidatePath('/', 'layout');
  return { ok: true };
}
