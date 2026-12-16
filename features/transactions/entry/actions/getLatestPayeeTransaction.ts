'use server';

import {
  latestPayeeTransactionArgs,
  parseLatestPayeeTransaction,
} from '../latestPayeeTransaction';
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
    return parseLatestPayeeTransaction(
      await runLedger(latestPayeeTransactionArgs(payee))
    );
  } catch (error) {
    // An expired session redirects to sign-in rather than reading as no match.
    unstable_rethrow(error);
    return null;
  }
}
