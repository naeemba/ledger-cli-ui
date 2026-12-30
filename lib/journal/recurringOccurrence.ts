import 'server-only';
import { setsDecimalComma } from './confinement';
import { insertInDateOrder } from './dateOrder';
import { decimalCommaRefusal } from './decimalComma';
import type { WriteResult } from './editTransaction';
import { resolveIncludes } from './loader';
import { journalQuotaMb, rewriteExceedsQuota } from './quota';
import {
  formatOccurrence,
  formatRecurring,
  parseRecurringFile,
  type ParsedRecurring,
  type RecurringDraft,
} from './recurring';
import type { JournalRepository } from './repository';
import { dayBefore, expandSchedule, parseSchedule } from './schedule';
import { generateUid } from './uid';
import { verifyUserJournal } from './verify';
import { pull, push, storageFailureMessage } from '@/lib/storage';

export type RecurringOccurrenceInput = {
  uid: string;
  expectedFingerprint: string;
  dueDate: string;
  today: string;
};

/**
 * Post or skip a recurring rule's oldest due occurrence: posting adds the entry
 * to the main file, and both mark the date handled on the rule. Verified and
 * pushed as one change; every file is rolled back on any failure. The caller
 * holds the user's lock and invalidates the cache on success.
 */
export const handleRecurringOccurrence = async (
  repository: JournalRepository,
  userId: string,
  input: RecurringOccurrenceInput,
  mode: 'post' | 'skip'
): Promise<WriteResult> => {
  await pull(userId);
  const layout = await repository.getLayout(userId);
  const { mainPath } = layout;
  const files = await resolveIncludes(mainPath);

  let rule: ParsedRecurring | null = null;
  let ruleFileText = '';
  for (const file of files) {
    const fileText = await repository.readFile(file);
    const match = parseRecurringFile(file, fileText).find(
      (candidate) => candidate.uid === input.uid
    );
    if (match) {
      rule = match;
      ruleFileText = fileText;
      break;
    }
  }
  if (!rule) {
    return {
      ok: false,
      reason: 'not-found',
      message: 'Recurring entry not found.',
    };
  }
  if (rule.budget) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Budget lines cannot be posted.',
    };
  }
  if (rule.fingerprint !== input.expectedFingerprint) {
    return {
      ok: false,
      reason: 'stale',
      message: 'This recurring entry was modified somewhere else.',
    };
  }

  // Posting and skipping both write the rule back from its parsed amounts.
  const misread = decimalCommaRefusal(
    rule.rawBlock,
    await setsDecimalComma(layout)
  );
  if (misread) return { ok: false, reason: 'invalid', message: misread };

  const schedule = parseSchedule(rule.period);
  if (!schedule) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'This rule has an unsupported schedule.',
    };
  }

  const floor = rule.handled ?? dayBefore(input.today);
  const oldestDue = expandSchedule(schedule, floor, input.today)[0];
  if (oldestDue === undefined || oldestDue !== input.dueDate) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'This occurrence is not the oldest unhandled one.',
    };
  }

  const snapshots = new Map<string, string>();
  const rollback = async () => {
    for (const [file, snapshot] of snapshots) {
      await repository.writeFileAtomic(file, snapshot);
    }
  };
  snapshots.set(rule.file, ruleFileText);

  if (mode === 'post') {
    // Due dates are often past: the entry goes in date order, as an add.
    const mainText =
      snapshots.get(mainPath) ?? (await repository.readFile(mainPath));
    snapshots.set(mainPath, mainText);
    const posted = insertInDateOrder(
      mainText,
      input.dueDate,
      formatOccurrence(rule, input.dueDate, generateUid())
    );
    if (await rewriteExceedsQuota(userId, mainText, posted)) {
      return {
        ok: false,
        reason: 'invalid',
        message: `This entry would exceed your ${journalQuotaMb()} MB journal limit.`,
      };
    }
    try {
      await repository.writeFileAtomic(mainPath, posted);
    } catch (error) {
      await rollback();
      return {
        ok: false,
        reason: 'write-failed',
        message:
          error instanceof Error ? error.message : 'Failed to write journal',
      };
    }
  }

  // Re-read the rule's file and find the rule again: when it is mainPath,
  // the posted entry may have landed above it and shifted its lines.
  const currentRuleFileText = await repository.readFile(rule.file);
  const placed =
    parseRecurringFile(rule.file, currentRuleFileText).find(
      (current) => current.uid === rule.uid
    ) ?? rule;

  const ruleDraft: RecurringDraft = {
    period: rule.period,
    note: rule.note,
    uid: rule.uid,
    handled: input.dueDate,
    postings: rule.postings,
  };
  const lines = currentRuleFileText.split('\n');
  const before = lines.slice(0, placed.startLine - 1).join('\n');
  const after = lines.slice(placed.endLine).join('\n');
  const next =
    (before ? before + '\n' : '') +
    formatRecurring(ruleDraft) +
    (after ? '\n' + after : '');
  try {
    await repository.writeFileAtomic(rule.file, next);
  } catch (error) {
    await rollback();
    return {
      ok: false,
      reason: 'write-failed',
      message:
        error instanceof Error ? error.message : 'Failed to write journal',
    };
  }

  const verify = await verifyUserJournal(layout);
  if (!verify.ok) {
    await rollback();
    return {
      ok: false,
      reason: 'parse-failed',
      message: `Ledger rejected the change: ${verify.message}`,
    };
  }
  try {
    await push(userId);
  } catch (error) {
    await rollback();
    return {
      ok: false,
      reason: 'stale',
      message: storageFailureMessage(error),
    };
  }
  return { ok: true };
};
