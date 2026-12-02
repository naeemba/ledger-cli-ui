'use server';

import { raiseDecimalsSchema } from './schema';
import { auditService, auditRequestMeta } from '@/lib/audit';
import { requireUser } from '@/lib/auth/require-user';
import { commodityDefinitionService } from '@/lib/commodities';
import { rateLimit, WRITE, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { revalidatePath } from 'next/cache';

/** Rewrites the decimals of a commodity's `format` line in the file it is
 * declared in, whichever journal file that is. */
export async function raiseDecimalsAction(
  input: unknown
): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!rateLimit(WRITE, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const parsed = raiseDecimalsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid input',
    };
  }
  const { file, symbol, decimalPlaces } = parsed.data;
  const result = await commodityDefinitionService.raiseDecimals(
    user.id,
    file,
    symbol,
    decimalPlaces
  );
  await auditService.record(user.id, {
    action: 'commodity.update',
    result: result.ok ? 'success' : 'failure',
    detail: { symbol, file },
    ...(await auditRequestMeta()),
  });
  if (result.ok) revalidatePath('/currencies');
  return result;
}
