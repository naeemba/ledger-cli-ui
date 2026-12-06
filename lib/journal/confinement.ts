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

// The JS spelling of each POSIX class boost accepts inside a `[...]`. JS has
// none, and reads `[[:digit:]]` as a class of `[ : d i g t` then a `]`. The
// regex is case-insensitive, so `upper` and `lower` both cover every letter.
const POSIX_CLASSES: Record<string, string> = {
  alnum: 'A-Za-z0-9',
  alpha: 'A-Za-z',
  blank: ' \\t',
  digit: '0-9',
  lower: 'A-Za-z',
  punct: '!-\\/:-@\\[-`{-~',
  space: '\\s',
  upper: 'A-Za-z',
  word: '\\w',
  xdigit: '0-9A-Fa-f',
};

type NameAtom = { test: RegExp; skippable: boolean; repeats: boolean };

// The regex ledger 3.4.1 makes of an include target's last part
// (mask_t::assign_glob): `*` is `.*`, `?` is `.`, `\x` is `x`, a `[...]` and
// every other character pass through as regex, matched against the whole
// file name ignoring case. The target is uploaded text, so it is never handed
// to the JS regex engine whole: `include (a+)+$` beside a long file name
// would backtrack for minutes on the server's only thread. It is split into
// single-character atoms with `*`, `+` and `?` quantifiers and matched by
// stepping a set of positions, linear in the name. Null when it uses syntax
// outside that (a group, `|`, `{n}`, an anchor) or JS can't compile an atom.
export const ledgerNameMatcher = (
  pattern: string
): ((name: string) => boolean) | null => {
  const source = pattern.replace(
    /\[(?:\[:[a-z]+:\]|[^\]])*\]?|\\(.)|[*?]/g,
    (token, escaped?: string) => {
      if (escaped !== undefined) return escaped;
      if (token === '*') return '.*';
      if (token === '?') return '.';
      return token.replace(
        /\[:([a-z]+):\]/g,
        (posix, name: string) => POSIX_CLASSES[name] ?? posix
      );
    }
  );
  const atoms: NameAtom[] = [];
  const parts = source.match(/\[(?:\\.|[^\]\\])*\]|\\.|[\s\S]/g) ?? [];
  for (const part of parts) {
    const last = atoms.at(-1);
    if (part === '*' || part === '?' || part === '+') {
      if (!last || last.skippable) return null;
      if (part === '+') atoms.push({ ...last, skippable: true, repeats: true });
      else {
        last.skippable = true;
        last.repeats = part === '*';
      }
      continue;
    }
    if (/^[()|{}^$[]$/.test(part)) return null;
    const fragment =
      part === '.' || part.length > 1
        ? part
        : part.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
    try {
      const test = new RegExp(`^${fragment}$`, 'is');
      atoms.push({ test, skippable: false, repeats: false });
    } catch {
      return null;
    }
  }
  // Positions in `atoms` still able to match; a skippable atom also lets the
  // next one start where it stands.
  const close = (positions: Set<number>) => {
    for (const position of positions) {
      if (atoms[position]?.skippable) positions.add(position + 1);
    }
    return positions;
  };
  return (name) => {
    let positions = close(new Set([0]));
    // Code units, as the `[...]` atoms read them without the `u` flag.
    for (let index = 0; index < name.length; index++) {
      const character = name[index] ?? '';
      const next = new Set<number>();
      for (const position of positions) {
        const atom = atoms[position];
        if (!atom?.test.test(character)) continue;
        next.add(atom.repeats ? position : position + 1);
      }
      positions = close(next);
      if (positions.size === 0) return false;
    }
    return positions.has(atoms.length);
  };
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
  const literal = plain.test(pattern) ? ledgerNameMatcher(pattern) : null;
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
 * candidates themselves: those are a superset.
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
      const candidates = await includeCandidates(joined);
      const opened = joined.endsWith('/')
        ? null
        : (ledgerNameMatcher(path.basename(joined)) ?? (() => true));
      for (const candidate of candidates) {
        // ponytail: pattern syntax only boost has (`\A`, `\z`, `\Q…\E`, `\h`;
        // JS reads each as its letter) can miss a file ledger opens. The owner
        // file is then handed over a second time and every ledger run for the
        // user aborts on the duplicate alias. Translate it in ledgerNameMatcher
        // if a journal ever uses it. A pattern the matcher can't read counts
        // every candidate as opened: the owner file then goes unread, which
        // loses its aliases but leaves the run working.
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
