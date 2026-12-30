import 'server-only';
import { setsDecimalComma } from './confinement';
import { replaceInDateOrder } from './dateOrder';
import { pointAmountRefusal } from './decimalComma';
import { fingerprintDraft } from './fingerprint';
import { parseJournalFile } from './parser';
import type { JournalRepository } from './repository';
import { lockedEntryMessage, unreadableEntryOf } from './unreadableEntry';
import { verifyUserJournal } from './verify';
import { readCommodityAliasMap } from '@/lib/prices/journalDeclarations';
import { pull, push, storageFailureMessage } from '@/lib/storage';
import { droppedBalanceCheck } from '@/lib/transactions/balanceChecks';
import { Transaction } from '@/lib/transactions/model';
import {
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
  /** Saved from Raw, the one surface that may remove a balance check. */
  editedInRaw?: boolean;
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
 * Replace one transaction's block in its file with the edited draft (moved
 * to its new date's place when the date changes; see replaceInDateOrder), verify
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
  const layout = await repository.getLayout(userId);
  const usesDecimalComma = await setsDecimalComma(layout);
  // Writing the parsed transaction back would delete a line it left out, or
  // save 87,75 as 8775.
  const locked = unreadableEntryOf(current, usesDecimalComma);
  if (locked) {
    const message = lockedEntryMessage(locked);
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

  // Both edit surfaces load the entry with its commodities renamed (`Kirt`
  // to `KIRT`), so what the file's spelling refuses is judged again with both
  // sides under ledger's names. Read only when a comparison needs it.
  let aliasMap: Map<string, string> | undefined;
  const loadAliasMap = async () =>
    (aliasMap ??= await readCommodityAliasMap(repository, layout));

  // Every lens and the edit dialog land here, so a check the entry had is
  // never dropped by a path that did not show it.
  const checkOptions = { editedInRaw: input.editedInRaw };
  let dropped = droppedBalanceCheck(
    current.postings,
    parsedDraft.data.postings,
    checkOptions
  );
  if (dropped) {
    const names = await loadAliasMap();
    const draft = Transaction.from({
      ...parsedDraft.data,
      note: parsedDraft.data.note ?? '',
    });
    dropped = droppedBalanceCheck(
      current.withCommodityNames(names).postings,
      draft.withCommodityNames(names).postings,
      checkOptions
    );
  }
  if (dropped) return { ok: false, reason: 'invalid', message: dropped };

  // Saved unchanged, under the file's names or the ones the edit loaded: the
  // file keeps the entry exactly as written (its date separator, amount
  // layout and padding), which formatting it would not.
  const draftFingerprint = fingerprintDraft(parsedDraft.data);
  if (
    draftFingerprint === current.fingerprint ||
    draftFingerprint ===
      fingerprintDraft(
        current.withCommodityNames(await loadAliasMap()).toWire('edit')
      )
  ) {
    return { ok: true };
  }

  const misread = usesDecimalComma
    ? pointAmountRefusal(parsedDraft.data.postings)
    : null;
  if (misread) return { ok: false, reason: 'invalid', message: misread };

  const next = replaceInDateOrder(
    text,
    current,
    parsedDraft.data.date,
    formatTransaction(parsedDraft.data)
  );
  await repository.writeFileAtomic(stored.file, next);

  const verify = await verifyUserJournal(layout);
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
