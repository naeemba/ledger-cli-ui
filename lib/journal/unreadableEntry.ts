import { misreadAmountLines, misreadAmountMessage } from './decimalComma';
import type { Transaction } from '@/lib/transactions/model';

/**
 * An entry with a line the parser could not read: its journal text and every
 * such line, as written. Its parsed postings leave those lines out, so a form,
 * or the postings formatted back, would save the entry without them.
 */
export type UnreadableEntry = {
  text: string;
  lines: readonly string[];
  /**
   * The lines did parse, but to another number: `87,75` to 8775, or 1234
   * written `1.234` to 1.234. A copy would hold that number, so it is refused
   * like an edit.
   */
  hasMisreadAmount?: true;
};

export const unreadableEntryOf = (
  transaction: Transaction,
  usesDecimalComma: boolean
): UnreadableEntry | undefined => {
  const text = transaction.rawBlock ?? '';
  const misreadLines = misreadAmountLines(text, usesDecimalComma);
  if (misreadLines.length > 0)
    return { text, lines: misreadLines, hasMisreadAmount: true };
  const lines = transaction.unparsedLines ?? [];
  if (lines.length === 0) return undefined;
  return { text: transaction.rawBlock ?? lines.join('\n'), lines };
};

export const unreadableLineMessage = (line: string): string =>
  `This entry has a line the editor cannot read: "${line.trim()}". ` +
  'Saving it here would delete that line, so change it in the journal file.';

export const unreadableRuleMessage = (line: string): string =>
  `This recurring entry has a line the app cannot read: "${line.trim()}". ` +
  'It cannot be posted or skipped here. Change that line in the journal file, ' +
  'or add a blank line above it if it is not part of this entry.';

/** Why the entry is shown read-only. */
export const lockedEntryMessage = (entry: UnreadableEntry): string =>
  entry.hasMisreadAmount
    ? misreadAmountMessage(entry.lines[0])
    : unreadableLineMessage(entry.lines[0]);

export const unreadableCopyMessage = (line: string): string =>
  `This copy leaves out a line the editor cannot read: "${line.trim()}". ` +
  'Add it to the copy in the journal file if the copy needs it.';
