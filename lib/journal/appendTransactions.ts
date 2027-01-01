import 'server-only';
import { setsDecimalComma } from './confinement';
import { insertInDateOrder } from './dateOrder';
import { pointAmountRefusal } from './decimalComma';
import { withUserLock } from './mutex';
import { journalQuotaMb, rewriteExceedsQuota } from './quota';
import type { JournalRepository } from './repository';
import { generateUid } from './uid';
import { verifyUserJournal } from './verify';
import { pull, push, storageFailureMessage } from '@/lib/storage';
import type { Posting } from '@/lib/transactions/posting';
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

/** How a failure names what was being written, in its two messages. */
type BlockWording = {
  /** Subject of "… would exceed your journal limit", e.g. "This entry". */
  quota: string;
  /** Object of "Ledger rejected …", e.g. "the recurring entry". */
  rejected: string;
};

/**
 * Adds journal text to the main file under the user's lock: `place` turns
 * the file's current text into the text with the addition, whose amounts are
 * `postings`. Decimal mark check, quota check,
 * write, ledger verify, push, and a rollback to the snapshot when any step
 * after the write fails, so the journal is never left half-written. Every
 * add path (transactions, periodic directives) goes through here.
 */
export const addBlock = (
  repository: JournalRepository,
  userId: string,
  place: (text: string) => string,
  postings: readonly Posting[],
  wording: BlockWording
): Promise<{ ok: true } | AddFailure> =>
  withUserLock(userId, async () => {
    await pull(userId);
    const layout = await repository.ensureLayout(userId);
    const { mainPath } = layout;
    const misread = pointAmountRefusal(postings);
    if (misread && (await setsDecimalComma(layout))) {
      return {
        ok: false,
        reason: 'invalid',
        fieldErrors: {},
        formError: misread,
      };
    }
    // Snapshot the file so we can roll back if ledger rejects the result.
    const snapshot = await repository.readFile(mainPath);
    const next = place(snapshot);
    if (await rewriteExceedsQuota(userId, snapshot, next)) {
      return {
        ok: false,
        reason: 'quota',
        fieldErrors: {},
        formError: `${wording.quota} would exceed your ${journalQuotaMb()} MB journal limit.`,
      };
    }
    try {
      await repository.writeFileAtomic(mainPath, next);
    } catch (error) {
      return {
        ok: false,
        reason: 'write-failed',
        fieldErrors: {},
        formError:
          error instanceof Error ? error.message : 'Failed to write journal',
      };
    }
    // ledger is the authority on what the block says: a bad amount or period
    // expression fails `ledger stats` here and the write rolls back.
    const verify = await verifyUserJournal(layout);
    if (!verify.ok) {
      await repository.writeFileAtomic(mainPath, snapshot);
      return {
        ok: false,
        reason: 'parse-failed',
        fieldErrors: {},
        formError: `Ledger rejected ${wording.rejected}: ${verify.message}`,
      };
    }
    try {
      await push(userId);
    } catch (error) {
      // Local is ahead of canonical — roll back so we never diverge.
      await repository.writeFileAtomic(mainPath, snapshot);
      const formError = storageFailureMessage(error);
      return { ok: false, reason: 'stale', fieldErrors: {}, formError };
    }
    return { ok: true };
  });

/**
 * Adds the drafts to the main journal, each in date order (see
 * insertInDateOrder), as one write: either every one lands
 * and is pushed, or the journal is put back as it was. A caller whose
 * transactions only make sense together (the monthly check's balance
 * assignments, one transaction per commodity and account the difference goes
 * to) gets no half-saved state. Field errors are keyed by the first failing
 * draft's path.
 */
export const appendTransactions = async (
  repository: JournalRepository,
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
  const uids = drafts.map(() => generateUid());
  const place = (text: string) =>
    drafts.reduce(
      (current, draft, index) =>
        insertInDateOrder(
          current,
          draft.date,
          formatTransaction({ ...draft, uid: uids[index] })
        ),
      text
    );
  const postings = drafts.flatMap((draft) => draft.postings);
  const single = drafts.length === 1;
  const result = await addBlock(repository, userId, place, postings, {
    quota: single ? 'This transaction' : 'These transactions',
    rejected: single ? 'the new transaction' : 'the new transactions',
  });
  return result.ok ? { ok: true, uids } : result;
};
