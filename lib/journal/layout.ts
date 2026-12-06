import path from 'path';

export const DEFAULT_MAIN = 'main.ledger';
// The owner's hand-kept prices and commodity declarations, handed to ledger
// ahead of the journal on every run (see JournalLayout.userPriceDbPath) so
// its aliases decide what each commodity is called. When it carries the
// generated banner it is instead the old fetcher's output, read until the next
// refresh writes GENERATED_PRICE_DB_NAME.
export const PRICE_DB_NAME = 'price-db.ledger';
// System-owned file the price fetcher writes and `--price-db` points at. Kept
// separate from any user-authored file so regeneration can never clobber
// hand-maintained content.
export const GENERATED_PRICE_DB_NAME = 'generated-prices.ledger';
// Relocated home for user commodity/account declarations, included by the main
// journal so ledger loads them and the fetcher never touches them.
export const DEFINITIONS_NAME = 'definitions.ledger';
export const VALID_EXTS = ['.ledger', '.dat', '.journal', '.txt'];

// DATA_DIR is read lazily (via process.env) so this module stays free of
// module-load-time env validation. The Zod-validated `env` from `@/lib/env`
// is the source of truth in production; tests set process.env directly.
// Absolute even under the relative default: a scratch journal in a temp dir
// that `include`s the main file must not resolve it against the temp dir.
export const getJournalsRoot = (): string =>
  path.resolve(process.env.DATA_DIR ?? './data', 'journals');

export const getJournalDir = (userId: string): string =>
  path.join(getJournalsRoot(), userId);

export const getJournalCacheTag = (userId: string): string =>
  `ledger:${userId}`;

/**
 * True when `file` is `directory` itself or lies below it. Lexical: pass both
 * through `fs.realpath` first when a symlink must not count as inside.
 */
export const isInsideDirectory = (file: string, directory: string): boolean => {
  const relative = path.relative(path.resolve(directory), path.resolve(file));
  return (
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

/**
 * The user journal directory a main file belongs to. The main file can sit in
 * a subfolder (a zip's `books/main.ledger`) and still include its siblings
 * further up, so the boundary is the `journals/<userId>` folder, not the main
 * file's own folder. A file outside the journals root (a test's temp journal)
 * is bounded by its own folder.
 */
export const journalDirectoryOf = (mainPath: string): string => {
  const root = getJournalsRoot();
  const relative = path.relative(root, path.resolve(mainPath));
  const [userFolder, ...rest] = relative.split(path.sep);
  return rest.length > 0 && isInsideDirectory(mainPath, root)
    ? path.join(root, userFolder)
    : path.dirname(path.resolve(mainPath));
};
