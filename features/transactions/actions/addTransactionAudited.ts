import 'server-only';
import { auditService, auditRequestMeta } from '@/lib/audit';
import { journalService } from '@/lib/journal';
import { getJournalDirSize } from '@/lib/journal/quota';

/**
 * Appends transactions and records the `tx.add` audit entry with the journal
 * size around it. Every action that adds a transaction goes through here, so
 * they are all audited the same way.
 */
const audited = async <Result extends { ok: boolean; reason?: string }>(
  userId: string,
  write: () => Promise<Result>
): Promise<Result> => {
  const bytesBefore = await getJournalDirSize(userId);
  const result = await write();
  const bytesAfter = await getJournalDirSize(userId);
  await auditService.record(userId, {
    action: 'tx.add',
    result: result.ok ? 'success' : 'failure',
    bytesBefore,
    bytesAfter,
    detail: result.ok ? undefined : { reason: result.reason },
    ...(await auditRequestMeta()),
  });
  return result;
};

export const addTransactionAudited = (userId: string, draft: unknown) =>
  audited(userId, () => journalService.addTransaction(userId, draft));

/** Several transactions that land together or not at all, audited as one. */
export const addTransactionsAudited = (userId: string, drafts: unknown[]) =>
  audited(userId, () => journalService.addTransactions(userId, drafts));
