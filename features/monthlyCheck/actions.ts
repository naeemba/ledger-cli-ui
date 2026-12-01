'use server';

import {
  buildMonthlyCheckDraft,
  type MonthlyCheckInput,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import { previewMonthlyCheck } from './preview';
import { auditService, auditRequestMeta } from '@/lib/audit';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository, journalService } from '@/lib/journal';
import { getJournalDirSize } from '@/lib/journal/quota';
import { sanitizeLedgerError } from '@/lib/journal/verify';
import { rateLimit, READ, WRITE, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { userSettingService } from '@/lib/settings/instances';
import { revalidatePath } from 'next/cache';

type Failure = { ok: false; message: string };

/** ledger's verdict on the check, without writing anything. */
export async function previewMonthlyCheckAction(
  input: MonthlyCheckInput
): Promise<({ ok: true } & MonthlyCheckPreview) | Failure> {
  const user = await requireUser();
  if (!rateLimit(READ, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const built = buildMonthlyCheckDraft(input);
  if (!built.ok) return built;
  // Pulls the canonical journal into the local copy ledger reads.
  await journalRepository.getFingerprint(user.id);
  const { mainPath } = await journalRepository.ensureLayoutCached(user.id);
  try {
    return {
      ok: true,
      ...(await previewMonthlyCheck(
        mainPath,
        built.draft,
        input.feeAccount.trim()
      )),
    };
  } catch (error) {
    const { stderr } = error as { stderr?: string };
    return {
      ok: false,
      message: `Ledger rejected the check: ${sanitizeLedgerError(stderr ?? '')}`,
    };
  }
}

/** Appends the check's transaction and remembers where the difference went. */
export async function saveMonthlyCheckAction(
  input: MonthlyCheckInput
): Promise<{ ok: true } | Failure> {
  const user = await requireUser();
  if (!rateLimit(WRITE, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const built = buildMonthlyCheckDraft(input);
  if (!built.ok) return built;

  const bytesBefore = await getJournalDirSize(user.id);
  const result = await journalService.addTransaction(user.id, built.draft);
  const bytesAfter = await getJournalDirSize(user.id);
  await auditService.record(user.id, {
    action: 'tx.add',
    result: result.ok ? 'success' : 'failure',
    bytesBefore,
    bytesAfter,
    detail: result.ok ? undefined : { reason: result.reason },
    ...(await auditRequestMeta()),
  });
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
    input.feeAccount.trim()
  );
  revalidatePath('/', 'layout');
  return { ok: true };
}
