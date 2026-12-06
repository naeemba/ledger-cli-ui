import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { isInsideDirectory, journalDirectoryOf } from './layout';

// A directive as ledger 3.4.1 reads it: at column 0, optionally led by `!` or
// `@`, the word ending at whitespace or the line's end. `include` reads a
// file; `python` runs the block below it and `import` loads a Python module,
// both on the server, whenever ledger is built with Python.
const DIRECTIVE_LINE_REGEX = /^[!@]?(include|python|import)(?:\s+(.*?))?\s*$/;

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
const isParsingOption = (line: string): boolean =>
  PARSING_OPTIONS.has(
    line.slice(2).split(/[\s=]/)[0].replace(/-/g, '_').replace(/_+$/, '')
  );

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

// The path `include <target>` spells from `hostFile` (a physicalPath), or null
// for a `~name` target. ledger expands `~` to $HOME and `~name` to that
// account's home, which this can't follow.
const includeTarget = (hostFile: string, target: string): string | null => {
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
// case), so the JS regex picks the very files ledger does. Only a sibling
// whose own name is printable ASCII is skipped that way: there both dialects
// see one byte per character and no line break. boost's `^`/`$` also match
// at a `\n`, `\r` or `\f` inside the name, so `x\naccounts.ledger` is read
// by `include accounts.ledger` and must still be judged, as must any name
// with a non-ASCII byte. A superset of what ledger reads, so a pattern it
// matches differently can't slip a file past, and a sibling it never opens
// (an importer script, a README, `bank import.py`) is not judged.
const includeCandidates = async (joined: string): Promise<string[]> => {
  const folder = await realpathOrNull(
    joined.endsWith('/') ? joined : path.dirname(joined)
  );
  if (!folder) return [];
  const pattern = joined.endsWith('/') ? '' : path.basename(joined);
  const plain = /^[\w.-]+$/;
  const literal = plain.test(pattern) ? new RegExp(`^${pattern}$`, 'is') : null;
  const files: string[] = [];
  for (const name of await fs.readdir(folder).catch(() => [])) {
    const file = `${folder}/${name}`;
    if (literal && /^[\x20-\x7e]+$/.test(name) && !literal.test(name)) continue;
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
 * the target file goes into the message. Returns the realpath of every file reached from the roots through
 * `include` lines that name it literally, so a caller asking whether the journal includes
 * a file needs no second walk. Not the judged candidates: those are a
 * superset, and `include 2026*.ledger` would count every sibling as included.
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
  // host realpath -> realpaths its include lines name literally. Kept per host
  // so only what the roots reach counts: a pattern include makes every sibling
  // a scanned host, and a stray `old-main.ledger` ledger never opens must not
  // make its own literal targets count as included.
  const literalEdges = new Map<string, Set<string>>();

  const scan = async (file: string): Promise<void> => {
    if (scanned.has(file) || !(await isRegularFile(file))) return;
    scanned.add(file);
    const edges = new Set<string>();
    literalEdges.set((await realpathOrNull(file)) ?? file, edges);
    const lines = (await fs.readFile(file, 'utf-8')).split('\n');
    for (const [index, line] of lines.entries()) {
      const match = line.match(DIRECTIVE_LINE_REGEX);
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
      const literal = await realpathOrNull(joined);
      if (literal) edges.add(literal);
      const candidates = await includeCandidates(joined);
      for (const candidate of candidates) {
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
  const literalTargets = new Set<string>();
  for (let host = pending.pop(); host; host = pending.pop()) {
    for (const target of literalEdges.get(host) ?? []) {
      if (literalTargets.has(target)) continue;
      literalTargets.add(target);
      pending.push(target);
    }
  }
  return literalTargets;
};

/** {@link assertJournalConfined}'s refusal as a message; null when it passes. */
export const journalConfinementRefusal = async (
  mainPath: string,
  ...priceFiles: (string | null | undefined)[]
): Promise<string | null> => {
  try {
    await assertJournalConfined(mainPath, ...priceFiles);
    return null;
  } catch (error) {
    if (error instanceof RefusedJournalDirectiveError) return error.message;
    throw error;
  }
};
