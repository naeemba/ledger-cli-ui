'use server';

import { requireUser } from '@/lib/auth/require-user';
import { commodityDefinitionService } from '@/lib/commodities';
import { rateLimit, READ } from '@/lib/rate-limit';

/** Decimals each commodity is declared to show (its `format` line), keyed by
 * symbol and every alias. Commodities with no format are left out. */
export async function listDeclaredDecimalsAction(): Promise<
  Record<string, number>
> {
  const user = await requireUser();
  if (!rateLimit(READ, user.id).allowed) return {};
  const declared: Record<string, number> = {};
  for (const row of await commodityDefinitionService.list(user.id)) {
    if (row.decimalPlaces === null) continue;
    for (const symbol of [row.symbol, ...row.aliases]) {
      declared[symbol] = row.decimalPlaces;
    }
  }
  return declared;
}
