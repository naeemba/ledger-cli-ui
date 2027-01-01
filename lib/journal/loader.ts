import { promises as fs } from 'fs';
import path from 'path';
import {
  assertJournalConfined,
  includeTarget,
  RefusedJournalDirectiveError,
} from './confinement';
import { parseJournalFile, type ParsedJournal } from './parser';
import type { ParsedTransaction } from '@/lib/transactions/model';

// Matched against the line's trimEnd(), linear on a long run of spaces (see
// DIRECTIVE_LINE_REGEX in ./confinement). Leaves out `!include`, which may name
// a pattern, as this loader opens only literal names.
const INCLUDE_LINE_REGEX = /^include\s+(\S.*)$/;

/** {@link resolveIncludes}, or no files when the journal is refused. */
export const resolveIncludesUnlessRefused = (
  mainPath: string
): Promise<string[]> =>
  resolveIncludes(mainPath).catch((error) => {
    if (error instanceof RefusedJournalDirectiveError) return [];
    throw error;
  });

/**
 * The main file and every file its `include` lines reach, in reading order.
 * Callers read and write these files, so only ones the guard approved are
 * returned. Throws {@link RefusedJournalDirectiveError} for any other.
 */
export const resolveIncludes = async (mainPath: string): Promise<string[]> => {
  const approved = await assertJournalConfined(mainPath);
  const seen = new Set<string>();
  const order: string[] = [];

  const visit = async (filePath: string, stack: string[]): Promise<void> => {
    const abs = path.resolve(filePath);
    if (stack.includes(abs)) {
      throw new Error(
        `Include cycle detected: ${[...stack, abs].join(' -> ')}`
      );
    }
    if (seen.has(abs)) return;
    seen.add(abs);
    order.push(abs);
    const text = await fs.readFile(abs, 'utf-8');
    for (const line of text.split('\n')) {
      const spelled = line.trimEnd().match(INCLUDE_LINE_REGEX)?.[1];
      const target = spelled && includeTarget(abs, spelled);
      if (!target) continue;
      const resolved = path.resolve(target);
      if (!approved.has(await fs.realpath(resolved))) {
        throw new RefusedJournalDirectiveError(
          `"${line.trim()}" is not an include the journal may use, so the journal was refused.`
        );
      }
      await visit(resolved, [...stack, abs]);
    }
  };

  await visit(mainPath, []);
  return order;
};

export const parseJournal = async (
  mainPath: string
): Promise<ParsedJournal> => {
  const filePaths = await resolveIncludes(mainPath);
  const files: Array<{ path: string; mtimeMs: number }> = [];
  const transactions: ParsedTransaction[] = [];
  for (const filePath of filePaths) {
    const [stat, text] = await Promise.all([
      fs.stat(filePath),
      fs.readFile(filePath, 'utf-8'),
    ]);
    files.push({ path: filePath, mtimeMs: stat.mtimeMs });
    transactions.push(...parseJournalFile(filePath, text));
  }
  return { files, transactions };
};
