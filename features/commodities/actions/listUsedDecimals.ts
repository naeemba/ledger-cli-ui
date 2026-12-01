'use server';

import { requireUser } from '@/lib/auth/require-user';
import {
  parseUsedDecimals,
  USED_DECIMALS_ARGS,
} from '@/lib/commodities/usedDecimals';
import { rateLimit, READ } from '@/lib/rate-limit';
import runLedger from '@/utils/runLedger';

/** Most decimals each commodity's postings use, per ledger's unrounded
 * quantities. Empty when ledger cannot answer (a journal too large for the
 * output buffer, a broken parse): the page then shows no precision warnings
 * rather than failing. */
export async function listUsedDecimalsAction(): Promise<
  Record<string, number>
> {
  const user = await requireUser();
  if (!rateLimit(READ, user.id).allowed) return {};
  try {
    const stdout = await runLedger(USED_DECIMALS_ARGS, { sortByDate: false });
    return parseUsedDecimals(stdout);
  } catch {
    return {};
  }
}
