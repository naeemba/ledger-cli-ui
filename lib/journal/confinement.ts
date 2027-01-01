import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { isInsideDirectory, journalDirectoryOf } from './layout';
import { ledgerNameMatcher } from './ledgerNameMatcher';
import type { JournalLayout } from './repository';

// A directive as ledger 3.4.1 reads it: at column 0, optionally led by `!` or
// `@`, the word ending at whitespace or the line's end. `include` reads a
// file; `python` runs the block below it and `import` loads a Python module,
// both on the server, whenever ledger is built with Python.
// Matched against the line's trimEnd(): a lazy capture before `\s*$` retries
// the trailing run at every step, quadratic on a crafted line of spaces. The
// target takes any character, so a mid-line `\r` cannot fail it and send
// `\s+` back over the run one space at a time.
const DIRECTIVE_LINE_REGEX = /^[!@]?(include|python|import)(?:\s+([\s\S]*))?$/;

// ledger 3.4.1 applies any line starting with `-` as an option while parsing,
// naming it from the third character on (`-xoutput` is `--output`). Some act on
// the server: `--output <file>` writes a file, `--import <file>` runs Python.
// Only options that just change how the journal is read are let through.
const PARSING_OPTIONS = new Set([
  'check_payees',
  'day_break',
  'decimal_comma',
  'explicit',
  'input_date_format',
  'pedantic',
  'permissive',
  'strict',
]);

// The name ledger looks the option up by: cut at whitespace or `=`, `-` read as
// `_`, a trailing `_` ignored.
const optionName = (line: string): string =>
  line.slice(2).split(/[\s=]/)[0].replace(/-/g, '_').replace(/_+$/, '');

const isParsingOption = (line: string): boolean =>
  PARSING_OPTIONS.has(optionName(line));

/** Whether `line` sets `--decimal-comma`, in any spelling ledger accepts. */
export const isDecimalCommaLine = (line: string): boolean =>
  line.startsWith('-') && optionName(line) === 'decimal_comma';

// As ledger 3.4.1 reads them: either word ends a block the other one opened,
// and an `end  comment` with two spaces, or an indented one, ends nothing.
const COMMENT_BLOCK_START_REGEX = /^[!@]?(?:comment|test)(?:[ \t]|\r?$)/;
const COMMENT_BLOCK_END_REGEX = /^end (?:comment|test)/;

/**
 * The lines of a journal file, with those ledger skips as a `comment` or
 * `test` block left empty so the others keep their index. Not for the guard,
 * which judges every line.
 */
export const linesOutsideCommentBlocks = (text: string): string[] => {
  let inBlock = false;
  return text.split('\n').map((line) => {
    if (inBlock) {
      inBlock = !COMMENT_BLOCK_END_REGEX.test(line);
      return '';
    }
    inBlock = COMMENT_BLOCK_START_REGEX.test(line);
    return line;
  });
};

/** A journal line refused before ledger may run it. */
export class RefusedJournalDirectiveError extends Error {
  name = 'RefusedJournalDirectiveError';
}

export const realpathOrNull = (file: string): Promise<string | null> =>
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
export const physicalPath = async (file: string): Promise<string | null> => {
  const folder = await realpathOrNull(path.dirname(file));
  return folder && `${folder}/${path.basename(file)}`;
};

/**
 * The target of an `include` line as spelled, or null for any other line. Read
 * by the guard's own grammar, so whoever rewrites or follows an include sees
 * every one the guard judges.
 */
export const spelledIncludeTarget = (line: string): string | null => {
  const match = line.trimEnd().match(DIRECTIVE_LINE_REGEX);
  return match?.[1] === 'include' ? (match[2] ?? null) : null;
};

// The path `include <target>` spells from `hostFile`, or null for a `~name`
// target. The guard passes a physicalPath, since it compares the result; the
// OS follows the same links from an unresolved one. ledger expands `~` to
// $HOME and `~name` to that account's home, which this can't follow.
export const includeTarget = (
  hostFile: string,
  target: string
): string | null => {
  if (/^~[^/]/.test(target)) return null;
  const expanded = target.startsWith('~')
    ? os.homedir() + target.slice(1)
    : target;
  return path.isAbsolute(expanded)
    ? expanded
    : `${path.dirname(hostFile)}/${expanded}`;
};

// Every file ledger could read for an include whose target, joined onto its
// host file's physicalPath, is `joined` (see includeTarget). ledger never
// opens the named file directly: it lists the parent folder and matches every
// file name against the target's last part in its own regex dialect
// (`include a+.ledger` also reads `aa.ledger`), and for `sub/` the parent is
// `sub` itself. Rather than mirror that, every regular file in that folder
// counts, unless the last part is only ASCII letters, digits, `_`, `-` and
// `.`, which both dialects read alike (ledger matches the whole name, ignoring
// case), so `literal` (that name's ledgerNameMatcher) picks the very files
// ledger does. Only a sibling
// whose own name is printable ASCII is skipped that way: there both dialects
// see one byte per character and no line break. boost's `^`/`$` also match
// at a `\n`, `\r` or `\f` inside the name, so `x\naccounts.ledger` is read
// by `include accounts.ledger` and must still be judged, as must any name
// with a non-ASCII byte. A superset of what ledger reads, so a pattern it
// matches differently can't slip a file past, and a sibling it never opens
// (an importer script, a README, `bank import.py`) is not judged.
const includeCandidates = async (
  joined: string,
  literal: ((name: string) => boolean) | null
): Promise<string[]> => {
  const folder = await realpathOrNull(
    joined.endsWith('/') ? joined : path.dirname(joined)
  );
  if (!folder) return [];
  const files: string[] = [];
  for (const name of await fs.readdir(folder).catch(() => [])) {
    const file = `${folder}/${name}`;
    if (literal && /^[\x20-\x7e]+$/.test(name) && !literal(name)) continue;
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
 * Pass every price file the run hands ledger: ledger follows the same
 * directives in them, and an uploaded zip can ship its own.
 *
 * Every file is judged by its realpath, so a symlink, an absolute path, `~`
 * or a glob is judged by where it lands, not by how it is spelled. A target
 * whose folder doesn't exist is left for ledger to report as not found. Throws
 * {@link RefusedJournalDirectiveError} naming the refused line; nothing from
 * the target file goes into the message.
 *
 * Returns the realpath of every file ledger opens from the roots through
 * `include` lines, so a caller asking whether the journal includes a file
 * needs no second walk. An include's edges are the candidates whose names
 * match the target the way ledger does (ledgerNameMatcher), so `include
 * Price-DB.ledger` reaches `price-db.ledger` and `include 2026*.ledger`
 * reaches `2026-01.ledger` but not `old-main.ledger`. Not the judged
 * candidates themselves: those are a superset. A target the matcher can't
 * read (a group, `|`, an overlong name) counts every candidate as an edge:
 * the owner's price-db.ledger then goes unread rather than read twice.
 */
export const assertJournalConfined = async (
  mainPath: string,
  ...priceFiles: (string | null | undefined)[]
): Promise<Set<string>> => {
  const journalDirectory = await realpathOrNull(journalDirectoryOf(mainPath));
  if (!journalDirectory) return new Set();
  const isInside = async (file: string) => {
    const real = await realpathOrNull(file);
    return !real || isInsideDirectory(real, journalDirectory);
  };
  const scanned = new Set<string>();
  // host realpath -> realpaths of the files its include lines make ledger
  // open. Kept per host so only what the roots reach counts: a pattern include
  // makes every sibling a scanned host, and a stray `old-main.ledger` ledger
  // never opens must not make its own targets count as included.
  const includeEdges = new Map<string, Set<string>>();

  const scan = async (file: string): Promise<void> => {
    if (scanned.has(file) || !(await isRegularFile(file))) return;
    scanned.add(file);
    const edges = new Set<string>();
    includeEdges.set((await realpathOrNull(file)) ?? file, edges);
    const lines = (await fs.readFile(file, 'utf-8')).split('\n');
    for (const [index, line] of lines.entries()) {
      const match = line.trimEnd().match(DIRECTIVE_LINE_REGEX);
      const actingOption = line.startsWith('-') && !isParsingOption(line);
      if (!match && !actingOption) continue;
      const refuse = (why: string) =>
        new RefusedJournalDirectiveError(
          `${path.relative(journalDirectory, file) || path.basename(file)}, line ${index + 1}: "${line.trim()}" ${why}, so the journal was refused.`
        );
      if (actingOption) throw refuse('would act on the server');
      if (!match || match[1] !== 'include') {
        throw refuse('would run code on the server');
      }
      const joined = includeTarget(file, match[2] ?? '');
      if (!joined) throw refuse("reads another account's home folder");
      const pattern = joined.endsWith('/') ? null : path.basename(joined);
      const matcher = pattern === null ? null : ledgerNameMatcher(pattern);
      const candidates = await includeCandidates(
        joined,
        pattern !== null && /^[\w.-]+$/.test(pattern) ? matcher : null
      );
      // A pattern the matcher can't read counts every candidate as opened: the
      // owner file then goes unread, which loses its aliases but leaves the
      // run working. Read as "none opened", the file would be handed over a
      // second time and every ledger run for the user would abort on the
      // duplicate alias. Only edges depend on this: every candidate is still
      // judged below.
      const opened = pattern === null ? null : (matcher ?? (() => true));
      for (const candidate of candidates) {
        // ponytail: pattern syntax only boost has (`\A`, `\z`, `\Q…\E`, `\h`;
        // JS reads each as its letter) can miss a file ledger opens, with the
        // duplicate-alias abort above. Translate it in ledgerNameMatcher if a
        // journal ever uses it.
        if (opened?.(path.basename(candidate))) {
          edges.add((await realpathOrNull(candidate)) ?? candidate);
        }
        if (!(await isInside(candidate))) {
          throw refuse('includes a file outside your journal folder');
        }
        await scan(candidate);
      }
    }
  };

  const pending: string[] = [];
  for (const root of [mainPath, ...priceFiles]) {
    const file = root && (await physicalPath(root));
    if (!file) continue;
    if (!(await isInside(file))) {
      throw new RefusedJournalDirectiveError(
        `${path.basename(file)} lies outside your journal folder, so the journal was refused.`
      );
    }
    await scan(file);
    pending.push((await realpathOrNull(file)) ?? file);
  }
  const reachedFiles = new Set<string>();
  for (let host = pending.pop(); host; host = pending.pop()) {
    for (const target of includeEdges.get(host) ?? []) {
      if (reachedFiles.has(target)) continue;
      reachedFiles.add(target);
      pending.push(target);
    }
  }
  return reachedFiles;
};

/**
 * Whether any file ledger reads for this journal sets `--decimal-comma`. Read
 * from the text, so a journal ledger rejects (one an edit is about to fix)
 * still answers. False for a refused journal, which no save gets past.
 * ponytail: a file only a commented-out include names is read too; have
 * ledger print `%(1/2)` if a journal ever hides the option there.
 */
export const setsDecimalComma = async ({
  mainPath,
  priceDbPath,
  userPriceDbPath,
}: Pick<
  JournalLayout,
  'mainPath' | 'priceDbPath' | 'userPriceDbPath'
>): Promise<boolean> => {
  let included: Set<string>;
  try {
    included = await assertJournalConfined(
      mainPath,
      priceDbPath,
      userPriceDbPath
    );
  } catch (error) {
    if (error instanceof RefusedJournalDirectiveError) return false;
    throw error;
  }
  for (const file of [mainPath, priceDbPath, userPriceDbPath, ...included]) {
    if (!file) continue;
    const text = await fs.readFile(file, 'utf-8').catch(() => '');
    if (linesOutsideCommentBlocks(text).some(isDecimalCommaLine)) return true;
  }
  return false;
};
