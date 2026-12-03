'use server';

import path from 'path';
import {
  buildMonthlyCheckDrafts,
  type MonthlyCheckInput,
  type MonthlyCheckPreview,
} from '../monthlyCheck';
import { previewMonthlyCheck } from '../preview';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { journalConfinementRefusal } from '@/lib/journal/confinement';
import { sanitizeLedgerError } from '@/lib/journal/verify';
import { rateLimit, READ, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';

/** ledger's verdict on the check, without writing anything. */
export async function previewMonthlyCheckAction(
  input: MonthlyCheckInput
): Promise<
  ({ ok: true } & MonthlyCheckPreview) | { ok: false; message: string }
> {
  const user = await requireUser();
  if (!rateLimit(READ, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const built = buildMonthlyCheckDrafts(input);
  if (!built.ok) return built;
  // Pulls the canonical journal into the local copy ledger reads.
  await journalRepository.getFingerprint(user.id);
  const { mainPath } = await journalRepository.ensureLayoutCached(user.id);
  const refusal = await journalConfinementRefusal(mainPath);
  if (refusal) return { ok: false, message: refusal };
  try {
    return {
      ok: true,
      ...(await previewMonthlyCheck(
        mainPath,
        built.drafts,
        built.targetAccounts
      )),
    };
  } catch (error) {
    const { stderr } = error as { stderr?: string };
    return {
      ok: false,
      message: `Ledger rejected the check: ${sanitizeLedgerError(stderr ?? '', path.dirname(mainPath))}`,
    };
  }
}
