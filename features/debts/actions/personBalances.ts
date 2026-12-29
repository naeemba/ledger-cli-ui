'use server';

import { personBalances } from '../getPersonDebts';
import type { OpenBalance } from '../parse';
import { requireUser } from '@/lib/auth/require-user';
import { rateLimit, READ } from '@/lib/rate-limit';

/**
 * A person's open balance per commodity, as ledger reports it without
 * conversion — what Settle up prefills the debt's side from.
 */
export async function personBalancesAction(
  person: string
): Promise<OpenBalance[]> {
  const user = await requireUser();
  if (typeof person !== 'string' || !rateLimit(READ, user.id).allowed) {
    return [];
  }
  return personBalances(person);
}
