import { promises as fs } from 'fs';
import path from 'path';
import {
  assertJournalConfined,
  RefusedJournalDirectiveError,
} from './confinement';
import { parseJournalFile, type ParsedJournal } from './parser';
import type { ParsedTransaction } from '@/lib/transactions/model';

// Matched against the line's trimEnd(), linear on a long run of spaces (see
// DIRECTIVE_LINE_REGEX in ./confinement).
const INCLUDE_LINE_REGEX = /^\s*include\s+(\S.*)$/;

/** {@link resolveIncludes}, or no files when the journal is refused. */
export const resolveIncludesUnlessRefused = (
  mainPath: string
): Promise<string[]> =>
  resolveIncludes(mainPath).catch((error) => {
    if (error instanceof RefusedJournalDirectiveError) return [];
    throw error;
  });

export const resolveIncludes = async (mainPath: string): Promise<string[]> => {
  await assertJournalConfined(mainPath);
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
      const includeMatch = line.trimEnd().match(INCLUDE_LINE_REGEX);
      if (includeMatch) {
        const target = path.resolve(path.dirname(abs), includeMatch[1]);
        await visit(target, [...stack, abs]);
      }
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
