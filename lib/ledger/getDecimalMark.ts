import 'server-only';
import { DECIMAL_MARK_ARGS, parseDecimalMark } from './decimalMark';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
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
    const user = await getOptionalUser();
    if (!user) return '.';
    const mark = parseDecimalMark(
      await runLedger(DECIMAL_MARK_ARGS, { sortByDate: false })
    );
    if (mark === ',') return mark;
    // With no posting yet ledger prints no row, though the first amount typed
    // already needs the mark.
    return (await journalService.usesDecimalComma(user.id)) ? ',' : '.';
  } catch (error) {
    unstable_rethrow(error);
    return '.';
  }
};
