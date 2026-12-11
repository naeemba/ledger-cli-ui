'use server';

import { afterCommodityChange } from './afterCommodityChange';
import { setNomarketSchema } from './schema';
import { auditService, auditRequestMeta } from '@/lib/audit';
import { requireUser } from '@/lib/auth/require-user';
import { commodityDefinitionService } from '@/lib/commodities';
import { rateLimit, WRITE, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit';
import { revalidatePath } from 'next/cache';

/** Adds or removes a commodity's `nomarket` line in the file it is declared
 * in, whichever journal file that is. */
export async function setNomarketAction(
  input: unknown
): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!rateLimit(WRITE, user.id).allowed) {
    return { ok: false, message: RATE_LIMIT_MESSAGE };
  }
  const parsed = setNomarketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid input',
    };
  }
  const { file, symbol, nomarket } = parsed.data;
  const result = await commodityDefinitionService.setNomarket(
    user.id,
    file,
    symbol,
    nomarket
  );
  await auditService.record(user.id, {
    action: 'commodity.update',
    result: result.ok ? 'success' : 'failure',
    detail: { symbol, file, nomarket },
    ...(await auditRequestMeta()),
  });
  // Unticked, the commodity is priceable again: fetch its rate.
  if (result.ok && !nomarket) afterCommodityChange(user.id);
  else if (result.ok) revalidatePath('/currencies');
  return result;
}
