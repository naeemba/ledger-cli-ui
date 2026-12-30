import 'server-only';
import { DECIMAL_MARK_ARGS, parseDecimalMark } from './decimalMark';
import { getOptionalUser } from '@/lib/auth/require-user';
import type { DecimalMark } from '@/utils/amountParts';
import runLedger from '@/utils/runLedger';
import { unstable_rethrow } from 'next/navigation';

/**
 * The decimal mark of the signed-in user's journal, for reading an amount
 * ledger rendered. A point when ledger refuses the journal: the page reports
 * that itself, and the root layout, which asks this too, must not fail on it.
 */
export const getDecimalMark = async (): Promise<DecimalMark> => {
  try {
    if (!(await getOptionalUser())) return '.';
    return parseDecimalMark(
      await runLedger(DECIMAL_MARK_ARGS, { sortByDate: false })
    );
  } catch (error) {
    unstable_rethrow(error);
    return '.';
  }
};
