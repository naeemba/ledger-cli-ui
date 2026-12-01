import 'server-only';
import { auditService, auditRequestMeta } from '@/lib/audit';
import { journalService } from '@/lib/journal';
import { getJournalDirSize } from '@/lib/journal/quota';

/**
 * Appends a transaction and records the `tx.add` audit entry with the journal
 * size around it. Every action that adds a transaction goes through here, so
 * they are all audited the same way.
 */
export const addTransactionAudited = async (userId: string, draft: unknown) => {
  const bytesBefore = await getJournalDirSize(userId);
  const result = await journalService.addTransaction(userId, draft);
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
