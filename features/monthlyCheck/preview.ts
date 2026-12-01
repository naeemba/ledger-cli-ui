import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import 'server-only';
import {
  PREVIEW_ARGS,
  PREVIEW_TAG,
  summarizePreview,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import {
  formatTransaction,
  type TransactionDraft,
} from '@/lib/transactions/schema';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';

const execFilePromise = promisify(execFile);

/**
 * Runs ledger on the journal as if `candidate` were appended to it, without
 * touching the journal: a throwaway file includes the main journal and then
 * holds the candidate, which is where a save appends it. Balance assignments
 * in the candidate therefore see every posting the saved transaction would.
 *
 * The journal must be read through an `include`, not a second `--file`: ledger
 * starts each `--file` from empty balances, so assignments would be computed
 * against zero.
 */
export const runLedgerWithCandidate = async (
  mainPath: string,
  candidate: string,
  args: string[]
): Promise<string> => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'ledger-candidate-')
  );
  try {
    const wrapper = path.join(directory, 'candidate.ledger');
    await fs.writeFile(wrapper, `include ${mainPath}\n\n${candidate}\n`);
    const { args: baseArgs, env } = hermeticLedgerInvocation(wrapper);
    const { stdout } = await execFilePromise('ledger', [...baseArgs, ...args], {
      env,
    });
    return stdout;
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
};

/** What ledger makes of the check's transaction against the journal. */
export const previewMonthlyCheck = async (
  mainPath: string,
  draft: TransactionDraft,
  feeAccount: string
): Promise<MonthlyCheckPreview> =>
  summarizePreview(
    await runLedgerWithCandidate(
      mainPath,
      formatTransaction({ ...draft, note: `:${PREVIEW_TAG}:` }),
      PREVIEW_ARGS
    ),
    feeAccount
  );
