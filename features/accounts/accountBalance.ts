import 'server-only';
import { HELD_ACCOUNTS, TOTAL_FORMAT } from '@/lib/balance/parse';
import { accountPattern } from '@/lib/ledger/accountPattern';
import runLedger from '@/utils/runLedger';
import { totalLines } from '@/utils/totalLines';

/**
 * One account's balance in `base`, its sub-accounts included: one line, plus
 * one per commodity ledger has no price for.
 */
export const accountBalance = async (
  account: string,
  base: string
): Promise<string[]> =>
  totalLines(
    await runLedger(
      [
        'balance',
        accountPattern(account),
        '-X',
        base,
        '--collapse',
        ...HELD_ACCOUNTS,
        '--format',
        TOTAL_FORMAT,
      ],
      { sortByDate: false }
    )
  );
