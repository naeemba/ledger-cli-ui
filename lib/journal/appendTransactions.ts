import 'server-only';
import { withUserLock } from './mutex';
import { getJournalDirSize, journalQuotaBytes, journalQuotaMb } from './quota';
import type { JournalRepository } from './repository';
import { generateUid } from './uid';
import { verifyJournalParseable } from './verify';
import { pull, push, storageFailureMessage } from '@/lib/storage';
import {
  formatTransaction,
  transactionDraftSchema,
  type TransactionDraft,
} from '@/lib/transactions/schema';

type AddFailure = {
  ok: false;
  reason: 'invalid' | 'quota' | 'write-failed' | 'parse-failed' | 'stale';
  fieldErrors: Record<string, string>;
  formError?: string;
};

export type AddTransactionResult = { ok: true; uid: string } | AddFailure;
export type AddTransactionsResult = { ok: true; uids: string[] } | AddFailure;

/**
 * Appends the drafts to the main journal as one write: either every one lands
 * and is pushed, or the journal is put back as it was. A caller whose
 * transactions only make sense together (the monthly check's balance
 * assignments, one transaction per account the difference goes to) gets no
 * half-saved state. Field errors are keyed by the first failing draft's path.
 */
export const appendTransactions = async (
  repo: JournalRepository,
  userId: string,
  rawDrafts: unknown[]
): Promise<AddTransactionsResult> => {
  const drafts: TransactionDraft[] = [];
  for (const rawDraft of rawDrafts) {
    const parsed = transactionDraftSchema.safeParse(rawDraft);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return { ok: false, reason: 'invalid', fieldErrors };
    }
    drafts.push(parsed.data);
  }

  return withUserLock(userId, async () => {
    const uids = drafts.map(() => generateUid());
    await pull(userId);
    const { mainPath } = await repo.ensureLayout(userId);
    // Snapshot the file so we can roll back if ledger rejects the result.
    const snapshot = await repo.readFile(mainPath);
    // Leading "\n\n" guards against imported files that lack a trailing newline.
    const block = drafts
      .map(
        (draft, index) =>
          `\n\n${formatTransaction({ ...draft, uid: uids[index] })}\n`
      )
      .join('');
    const projected =
      (await getJournalDirSize(userId)) + Buffer.byteLength(block);
    if (projected > journalQuotaBytes()) {
      return {
        ok: false,
        reason: 'quota',
        fieldErrors: {},
        formError: `This transaction would exceed your ${journalQuotaMb()} MB journal limit.`,
      };
    }
    try {
      await repo.appendFile(mainPath, block);
    } catch (e) {
      return {
        ok: false,
        reason: 'write-failed',
        fieldErrors: {},
        formError: e instanceof Error ? e.message : 'Failed to write journal',
      };
    }
    const verify = await verifyJournalParseable(mainPath);
    if (!verify.ok) {
      // Roll back so the journal stays parseable.
      await repo.writeFileAtomic(mainPath, snapshot);
      return {
        ok: false,
        reason: 'parse-failed',
        fieldErrors: {},
        formError: `Ledger rejected the new transaction: ${verify.message}`,
      };
    }
    try {
      await push(userId);
    } catch (e) {
      // Local is ahead of canonical — roll back so we never diverge.
      await repo.writeFileAtomic(mainPath, snapshot);
      const formError = storageFailureMessage(e);
      return { ok: false, reason: 'stale', fieldErrors: {}, formError };
    }
    return { ok: true, uids };
  });
};
