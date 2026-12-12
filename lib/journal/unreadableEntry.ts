import type { Transaction } from '@/lib/transactions/model';

/**
 * An entry with a line the parser could not read: its journal text and every
 * such line, as written. Its parsed postings leave those lines out, so a form,
 * or the postings formatted back, would save the entry without them.
 */
export type UnreadableEntry = {
  text: string;
  lines: readonly [string, ...string[]];
};

export const unreadableEntryOf = (
  transaction: Transaction
): UnreadableEntry | undefined => {
  const [first, ...rest] = transaction.unparsedLines ?? [];
  if (first === undefined) return undefined;
  const lines = [first, ...rest] as const;
  return { text: transaction.rawBlock ?? lines.join('\n'), lines };
};

export const unreadableLineMessage = (line: string): string =>
  `This entry has a line the editor cannot read: "${line.trim()}". ` +
  'Saving it here would delete that line, so change it in the journal file.';

export const unreadableCopyMessage = (line: string): string =>
  `This copy leaves out a line the editor cannot read: "${line.trim()}". ` +
  'Add it to the copy in the journal file if the copy needs it.';
