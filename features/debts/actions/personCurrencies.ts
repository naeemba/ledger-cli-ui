'use server';

import { personBalances } from '../getPersonDebts';
import { requireUser } from '@/lib/auth/require-user';
import { rateLimit, READ } from '@/lib/rate-limit';

/**
 * The commodities a person's debt is currently held in, as ledger reports them
 * without conversion — what Settle up defaults the debt's currency to.
 */
export async function personCurrenciesAction(
  person: string
): Promise<string[]> {
  const user = await requireUser();
  if (typeof person !== 'string' || !rateLimit(READ, user.id).allowed) {
    return [];
  }
  const balances = await personBalances(person);
  return balances.map((balance) => balance.commodity);
}
