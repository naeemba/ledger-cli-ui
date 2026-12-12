import 'server-only';
import { fingerprintDraft } from './fingerprint';
import { parseJournalFile } from './parser';
import type { JournalRepository } from './repository';
import { unreadableLineMessage } from './unreadableEntry';
import { verifyJournalParseable } from './verify';
import { pull, push, storageFailureMessage } from '@/lib/storage';
import { isBalanceAssignment, type Posting } from '@/lib/transactions/posting';
import {
  blankedBalanceCheckMessage,
  CURRENCY_REQUIRED,
  formatTransaction,
  transactionDraftSchemaFor,
  type TransactionDraft,
} from '@/lib/transactions/schema';

export type WriteEditInput = {
  kind: 'edit';
  uid: string;
  expectedFingerprint: string;
  draft: TransactionDraft;
};

export type WriteResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        'not-found' | 'stale' | 'invalid' | 'parse-failed' | 'write-failed';
      message: string;
      fieldErrors?: Record<string, string>;
    };

/**
 * The balance check an edit would turn into a balance assignment: a posting
 * the stored entry checks after an amount, now with the check and no amount.
 * An assignment the entry already had is left alone.
 */
const blankedBalanceCheck = (
  stored: readonly Posting[],
  edited: readonly Posting[]
): Posting['assertion'] => {
  const assigned = new Set(
    stored.filter(isBalanceAssignment).map((posting) => posting.account)
  );
  const checkedAfterAmount = new Set(
    stored
      .filter(
        (posting) =>
          posting.assertion !== undefined && !assigned.has(posting.account)
      )
      .map((posting) => posting.account)
  );
  return edited.find(
    (posting) =>
      isBalanceAssignment(posting) && checkedAfterAmount.has(posting.account)
  )?.assertion;
};

/**
 * Replace one transaction's block in its file with the edited draft, verify
 * the journal still parses, and push; the file is rolled back on any failure.
 * The caller holds the user's lock and invalidates the cache on success.
 */
export const editTransaction = async (
  repository: JournalRepository,
  userId: string,
  input: WriteEditInput
): Promise<WriteResult> => {
  await pull(userId);
  if (input.uid !== input.draft.uid) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Submitted uid does not match the transaction being edited.',
    };
  }
  const stored = await repository.find(userId, input.uid);
  const text = stored ? await repository.readFile(stored.file) : '';
  const fileTransactions = stored ? parseJournalFile(stored.file, text) : [];
  const current = fileTransactions.find(
    (transaction) => transaction.uid === input.uid
  );
  if (!stored || !current) {
    return {
      ok: false,
      reason: 'not-found',
      message: 'Transaction not found.',
    };
  }
  // Writing the parsed transaction back would delete a line it left out.
  const [unreadable] = current.unparsedLines ?? [];
  if (unreadable !== undefined) {
    const message = unreadableLineMessage(unreadable);
    return { ok: false, reason: 'invalid', message };
  }

  // parseJournalFile already stamped the canonical fingerprint on `current`;
  // reuse it rather than recomputing the same hash from a rebuilt draft.
  if (current.fingerprint !== input.expectedFingerprint) {
    return {
      ok: false,
      reason: 'stale',
      message: 'This transaction was modified somewhere else.',
    };
  }

  // An edit may keep a bare amount the transaction already held.
  const parsedDraft = transactionDraftSchemaFor(current.postings).safeParse(
    input.draft
  );
  if (!parsedDraft.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsedDraft.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    // Neither edit lens renders a per-posting error, so name the posting
    // whose amount lost (or never had) its commodity in the message itself.
    // A row whose account is still blank is named by its position.
    const bareAccounts = [
      ...new Set(
        parsedDraft.error.issues
          .filter(
            (issue) =>
              issue.message === CURRENCY_REQUIRED &&
              issue.path.length === 3 &&
              issue.path[2] === 'currency'
          )
          .map((issue) => {
            const index = Number(issue.path[1]);
            return (
              input.draft.postings[index].account.trim() ||
              `posting ${index + 1}`
            );
          })
      ),
    ];
    return {
      ok: false,
      reason: 'invalid',
      message:
        bareAccounts.length === 0
          ? 'Validation failed.'
          : bareAccounts.length === 1
            ? `The amount on ${bareAccounts[0]} needs a commodity.`
            : `The amounts on ${bareAccounts.join(', ')} need a commodity.`,
      fieldErrors,
    };
  }

  const blanked = blankedBalanceCheck(
    current.postings,
    parsedDraft.data.postings
  );
  if (blanked) {
    const message = blankedBalanceCheckMessage(blanked);
    return { ok: false, reason: 'invalid', message };
  }

  // Saved unchanged: the file keeps the entry exactly as written (its date
  // separator, amount layout and padding), which formatting it would not.
  if (fingerprintDraft(parsedDraft.data) === current.fingerprint) {
    return { ok: true };
  }

  const newBlock = formatTransaction(parsedDraft.data);
  const lines = text.split('\n');
  const before = lines.slice(0, current.startLine - 1).join('\n');
  const after = lines.slice(current.endLine).join('\n');
  const next =
    (before ? before + '\n' : '') + newBlock + (after ? '\n' + after : '');
  await repository.writeFileAtomic(stored.file, next);

  const { mainPath } = await repository.getLayout(userId);
  const verify = await verifyJournalParseable(mainPath);
  if (!verify.ok) {
    // Roll the file back to its pre-edit content so the journal stays parseable.
    await repository.writeFileAtomic(stored.file, text);
    return {
      ok: false,
      reason: 'parse-failed',
      message: `Ledger rejected the edit: ${verify.message}`,
    };
  }
  try {
    await push(userId);
  } catch (error) {
    await repository.writeFileAtomic(stored.file, text); // restore pre-edit content
    return {
      ok: false,
      reason: 'stale',
      message: storageFailureMessage(error),
    };
  }
  return { ok: true };
};
