import type { Transaction } from '@/lib/transactions/model';

/**
 * An entry with a line the parser could not read: its journal text and the
 * first such line. Its parsed postings leave that line out, so a form, or the
 * postings formatted back, would save the entry without it.
 */
export type UnreadableEntry = { text: string; line: string };

export const unreadableEntryOf = (
  transaction: Transaction
): UnreadableEntry | undefined => {
  const [line] = transaction.unparsedLines ?? [];
  if (line === undefined) return undefined;
  return { text: transaction.rawBlock ?? line, line };
};

export const unreadableLineMessage = (line: string): string =>
  `This entry has a line the editor cannot read: "${line.trim()}". ` +
  'Saving it here would delete that line, so change it in the journal file.';

export const unreadableCopyMessage = (line: string): string =>
  `This copy leaves out a line the editor cannot read: "${line.trim()}". ` +
  'Add it to the copy in the journal file if the copy needs it.';
