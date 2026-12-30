import 'server-only';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalRepository, journalService } from '@/lib/journal';
import { setsDecimalComma } from '@/lib/journal/confinement';
import type { DecimalMark } from '@/utils/amountParts';
import { unstable_rethrow } from 'next/navigation';

/**
 * The decimal mark of the signed-in user's journal, for reading an amount
 * ledger rendered and one typed into a field. Taken from the option in the
 * journal's text, so a journal ledger refuses still answers. With storage out
 * of reach the last pulled copy answers: the root layout keeps the mark while
 * the person moves between pages, and a wrong point there drops the comma of a
 * typed `1,234`.
 */
export const getDecimalMark = async (): Promise<DecimalMark> => {
  try {
    const user = await getOptionalUser();
    if (!user) return '.';
    const usesDecimalComma = await journalService
      .usesDecimalComma(user.id)
      .catch(async (error: unknown) => {
        unstable_rethrow(error);
        return setsDecimalComma(await journalRepository.getLayout(user.id));
      });
    return usesDecimalComma ? ',' : '.';
  } catch (error) {
    unstable_rethrow(error);
    return '.';
  }
};
