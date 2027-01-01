import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import { absAmount } from '@/features/transactions/entry/types/amount';
import type { ParsedRecurring } from '@/lib/journal/recurring';
import {
  parseSchedule,
  expandSchedule,
  nextOccurrence,
  dayBefore,
} from '@/lib/journal/schedule';

export type RecurringOccurrenceView = {
  ruleUid: string;
  fingerprint: string;
  date: string; // YYYY-MM-DD
  label: string; // rule note first line, or first posting account
  postings: { account: string; amount: string; currency: string }[];
  overdue: boolean;
};

export type RecurringDueList = {
  due: RecurringOccurrenceView[]; // date <= today, oldest first
  upcoming: RecurringOccurrenceView[]; // today < date <= horizon
  unsupported: { ruleUid: string | undefined; period: string }[];
};

/** A rule never posted or skipped owes nothing from before today. */
const handledThrough = (rule: ParsedRecurring, today: string): string =>
  rule.handled ?? dayBefore(today);

/**
 * The rule's oldest date not yet posted or skipped, past or future, or null
 * when its schedule can't be followed.
 */
export const nextDueDate = (
  rule: ParsedRecurring,
  today: string
): string | null => {
  const schedule = rule.uid ? parseSchedule(rule.period) : null;
  return schedule && nextOccurrence(schedule, handledThrough(rule, today));
};

export const buildDueList = (
  rules: readonly ParsedRecurring[],
  today: string,
  horizon: string
): RecurringDueList => {
  const due: RecurringOccurrenceView[] = [];
  const upcoming: RecurringOccurrenceView[] = [];
  const unsupported: { ruleUid: string | undefined; period: string }[] = [];

  for (const rule of rules) {
    if (rule.budget) continue;

    const schedule = rule.uid ? parseSchedule(rule.period) : null;
    if (!rule.uid || !schedule) {
      unsupported.push({ ruleUid: rule.uid, period: rule.period });
      continue;
    }

    const floor = handledThrough(rule, today);
    const label =
      (rule.note ?? '').split('\n')[0] || rule.postings[0]?.account || '';
    const postings = rule.postings.map((posting) => ({
      account: posting.account,
      amount: posting.amount,
      currency: posting.currency,
    }));

    for (const date of expandSchedule(schedule, floor, horizon)) {
      const occurrence: RecurringOccurrenceView = {
        ruleUid: rule.uid,
        fingerprint: rule.fingerprint,
        date,
        label,
        postings,
        overdue: date < today,
      };
      if (date <= today) due.push(occurrence);
      else upcoming.push(occurrence);
    }
  }

  due.sort((a, b) => a.date.localeCompare(b.date));
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  return { due, upcoming, unsupported };
};

/**
 * The amount an occurrence is listed with: its first posting that has one,
 * which is what the entry is for. An income is booked negative; in a list it
 * is money coming, so it is shown without the sign the form never asked for.
 */
export const occurrenceAmount = (
  occurrence: Pick<RecurringOccurrenceView, 'postings'>
): string => {
  const posting = occurrence.postings.find((p) => p.amount.trim() !== '');
  if (!posting) return '';
  const amount =
    classifyAccount(posting.account) === 'income'
      ? absAmount(posting.amount)
      : posting.amount;
  return `${posting.currency} ${amount}`;
};
