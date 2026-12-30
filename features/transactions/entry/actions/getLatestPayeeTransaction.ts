'use server';

import {
  latestPayeeTransactionArgs,
  parseLatestPayeeTransaction,
} from '../latestPayeeTransaction';
import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import type { TransactionData } from '@/lib/transactions/model';
import runLedger from '@/utils/runLedger';
import { unstable_rethrow } from 'next/navigation';

/**
 * The newest transaction booked to exactly `payee`, for a form to prefill
 * from. `null` when there is none or ledger could not read the journal: a
 * prefill that does not come is no worse than an empty form.
 */
export async function getLatestPayeeTransaction(
  payee: string
): Promise<TransactionData | null> {
  if (typeof payee !== 'string' || payee.trim() === '' || payee.includes('\n'))
    return null;
  try {
    const user = await requireUser();
    // First: it pulls the journal the option is then read from.
    const stdout = await runLedger(latestPayeeTransactionArgs(payee));
    return parseLatestPayeeTransaction(
      stdout,
      await journalService.usesDecimalComma(user.id)
    );
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as no match.
    unstable_rethrow(error);
    return null;
  }
}
