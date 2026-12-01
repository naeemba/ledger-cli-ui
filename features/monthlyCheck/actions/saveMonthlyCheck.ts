'use server';

import {
  buildMonthlyCheckDraft,
  type MonthlyCheckInput,
} from '../monthlyCheck';
import { addTransactionAudited } from '@/features/transactions/actions/addTransactionAudited';
import { requireUser } from '@/lib/auth/require-user';
import { rateLimit, WRITE, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { userSettingService } from '@/lib/settings/instances';
import { revalidatePath } from 'next/cache';

/** Appends the check's transaction and remembers where the difference went. */
export async function saveMonthlyCheckAction(
  input: MonthlyCheckInput
): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!rateLimit(WRITE, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const built = buildMonthlyCheckDraft(input);
  if (!built.ok) return built;

  const result = await addTransactionAudited(user.id, built.draft);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.formError ??
        Object.values(result.fieldErrors)[0] ??
        'Could not save the check.',
    };
  }
  await userSettingService.saveMonthlyCheckFeeAccount(
    user.id,
    built.feeAccount
  );
  revalidatePath('/', 'layout');
  return { ok: true };
}
