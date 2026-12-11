import { parseBlock } from './parser';

/**
 * The lines of a journal entry the parser could not read as a posting, a uid
 * or a comment: an inline posting comment (`Assets:Cash  -10 KIRT  ; note`),
 * an amount with an assertion (`-649 Kirt = 15,124.1064 Kirt`). The parsed
 * transaction leaves each one out, so any editor that writes the parsed
 * transaction back deletes that posting from the journal.
 */
export const unreadableLines = (rawBlock: string | undefined): string[] =>
  rawBlock ? (parseBlock(rawBlock)?.unparsedLines ?? []) : [];

export const unreadableLineMessage = (line: string): string =>
  `This entry has a line the editor cannot read: "${line.trim()}". ` +
  'Saving it here would delete that line, so change it in the journal file.';
