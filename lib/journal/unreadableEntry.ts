import type { Transaction } from '@/lib/transactions/model';

/**
 * The entry's journal text when a line of it did not parse, for an editor to
 * show as is: its parsed postings leave that line out, so a form, or the
 * postings formatted back, would save the entry without it.
 */
export const unreadableTextOf = (
  transaction: Transaction
): string | undefined =>
  transaction.unparsedLines?.length ? transaction.rawBlock : undefined;

export const unreadableLineMessage = (line: string): string =>
  `This entry has a line the editor cannot read: "${line.trim()}". ` +
  'Saving it here would delete that line, so change it in the journal file.';
