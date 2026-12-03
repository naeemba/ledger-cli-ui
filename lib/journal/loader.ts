import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { isInsideDirectory, journalDirectoryOf } from './layout';
import { parseJournalFile, type ParsedJournal } from './parser';
import type { ParsedTransaction } from '@/lib/transactions/model';

const INCLUDE_LINE_REGEX = /^\s*include\s+(\S.*?)\s*$/;

// A directive as ledger 3.4.1 reads it: at column 0, optionally led by `!` or
// `@`, the word ending at whitespace or the line's end. `include` reads a
// file; `python` runs the block below it and `import` loads a Python module,
// both on the server, whenever ledger is built with Python.
const DIRECTIVE_LINE_REGEX = /^[!@]?(include|python|import)(?:\s+(.*?))?\s*$/;

/** A journal line refused before ledger may run it. */
export class RefusedJournalDirectiveError extends Error {
  name = 'RefusedJournalDirectiveError';
}

const realpathOrNull = (file: string): Promise<string | null> =>
  fs.realpath(file).catch(() => null);

const isRegularFile = (file: string): Promise<boolean> =>
  fs.stat(file).then(
    (stat) => stat.isFile(),
    () => false
  );

// `<real folder>/<name>`: where the OS, and so ledger, finds `file`. ledger
// joins an include onto its host file's path without normalizing it, so a
// `..` after a symlinked folder climbs from where the link points, not from
// where it sits. path.resolve would normalize it away and judge a different
// file than the one ledger opens.
const physicalPath = async (file: string): Promise<string | null> => {
  const folder = await realpathOrNull(path.dirname(file));
  return folder && `${folder}/${path.basename(file)}`;
};

// Every file ledger could read for `include <target>` from `hostFile` (itself
// a physicalPath), or null for a `~name` target. ledger expands `~` to $HOME
// and `~name` to that account's home, which this can't follow. A target that
// names no file is a pattern over its folder's file names in ledger's own
// regex dialect (`include x.ledger` matches `xyledger`): rather than mirror
// that, every regular file in the folder counts. A superset of what ledger
// reads, so a pattern it matches differently can't slip a file past.
const includeCandidates = async (
  hostFile: string,
  target: string
): Promise<string[] | null> => {
  if (/^~[^/]/.test(target)) return null;
  const expanded = target.startsWith('~')
    ? os.homedir() + target.slice(1)
    : target;
  const joined = path.isAbsolute(expanded)
    ? expanded
    : `${path.dirname(hostFile)}/${expanded}`;
  const named = await physicalPath(joined);
  if (!named) return [];
  if (await isRegularFile(named)) return [named];
  const folder = path.dirname(named);
  const files: string[] = [];
  for (const name of await fs.readdir(folder).catch(() => [])) {
    const file = `${folder}/${name}`;
    if (await isRegularFile(file)) files.push(file);
  }
  return files;
};

/**
 * Refuses a journal that reaches outside its user's journal directory, or runs
 * code, before ledger reads it: the one guard for every ledger run, upload and
 * save. Without it, `include ../<otherUserId>/main.ledger` pulls another
 * user's transactions into a report, `include /etc/passwd` reads a server
 * file that ledger's parse error then quotes back, and a `python` block runs
 * on the server.
 *
 * Every file is judged by its realpath, so a symlink, an absolute path, `~`
 * or a glob is judged by where it lands, not by how it is spelled. A target
 * whose folder doesn't exist is left for ledger to report as not found. Throws
 * {@link RefusedJournalDirectiveError} naming the refused line; nothing from
 * the target file goes into the message.
 */
export const assertJournalConfined = async (
  mainPath: string
): Promise<void> => {
  const journalDirectory = await realpathOrNull(journalDirectoryOf(mainPath));
  const main = await physicalPath(mainPath);
  if (!journalDirectory || !main) return;
  const isInside = async (file: string) => {
    const real = await realpathOrNull(file);
    return !real || isInsideDirectory(real, journalDirectory);
  };
  const scanned = new Set<string>();

  const scan = async (file: string): Promise<void> => {
    if (scanned.has(file) || !(await isRegularFile(file))) return;
    scanned.add(file);
    const lines = (await fs.readFile(file, 'utf-8')).split('\n');
    for (const [index, line] of lines.entries()) {
      const match = line.match(DIRECTIVE_LINE_REGEX);
      if (!match) continue;
      const refuse = (why: string) =>
        new RefusedJournalDirectiveError(
          `${path.relative(journalDirectory, file) || path.basename(file)}, line ${index + 1}: "${line.trim()}" ${why}, so the journal was refused.`
        );
      if (match[1] !== 'include') throw refuse('would run code on the server');
      const candidates = await includeCandidates(file, match[2] ?? '');
      if (!candidates) throw refuse("reads another account's home folder");
      for (const candidate of candidates) {
        if (!(await isInside(candidate))) {
          throw refuse('includes a file outside your journal folder');
        }
        await scan(candidate);
      }
    }
  };

  if (!(await isInside(main))) {
    throw new RefusedJournalDirectiveError(
      `${path.basename(mainPath)} lies outside your journal folder, so the journal was refused.`
    );
  }
  await scan(main);
};

/** {@link assertJournalConfined}'s refusal as a message; null when it passes. */
export const journalConfinementRefusal = async (
  mainPath: string
): Promise<string | null> => {
  try {
    await assertJournalConfined(mainPath);
    return null;
  } catch (error) {
    if (error instanceof RefusedJournalDirectiveError) return error.message;
    throw error;
  }
};

/** {@link resolveIncludes}, or no files when the journal is refused. */
export const resolveIncludesUnlessRefused = async (
  mainPath: string
): Promise<string[]> =>
  (await journalConfinementRefusal(mainPath)) ? [] : resolveIncludes(mainPath);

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
      const m = line.match(INCLUDE_LINE_REGEX);
      if (m) {
        const target = path.resolve(path.dirname(abs), m[1]);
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
