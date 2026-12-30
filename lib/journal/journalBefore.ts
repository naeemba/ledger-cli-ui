import { randomUUID } from 'crypto';
import path from 'path';
import 'server-only';
import { includeTarget, spelledIncludeTarget } from './confinement';
import { insertInDateOrder, replaceInDateOrder } from './dateOrder';
import { parseJournal } from './loader';
import { withUserLock } from './mutex';
import type { JournalRepository } from './repository';
import { withOwnerText, type OwnerFiles } from '@/utils/withLedgerJournal';

/** What finding an entry's place in a journal needs of the repository. */
export type JournalFiles = Pick<JournalRepository, 'readFile'>;

/** `text` of `file`, its includes made absolute so it reads the same elsewhere. */
const relocated = (file: string, text: string): string =>
  text
    .split('\n')
    .map((line) => {
      const trimmed = line.trimEnd();
      const target = spelledIncludeTarget(trimmed);
      if (!target) return trimmed;
      const directive = trimmed.slice(0, -target.length);
      return `${directive}${includeTarget(file, target) ?? target}`;
    })
    .join('\n');

/**
 * What ledger has read, starting at `file`, once it has read `head` of
 * `target`: the lines above each `include` on the way there, then `head`.
 * Null when no include leads to `target`. `searched` holds the files already
 * tried, so files that include each other end the search.
 */
const readUpTo = async (
  files: JournalFiles,
  file: string,
  target: string,
  head: string,
  searched = new Set<string>()
): Promise<string | null> => {
  if (path.resolve(file) === path.resolve(target)) return relocated(file, head);
  if (searched.has(path.resolve(file))) return null;
  searched.add(path.resolve(file));
  // An include can name no single file (a pattern, a folder). `target` was
  // reached by its literal name, so the way there never leads through one.
  const text = await files.readFile(file).catch(() => null);
  if (text === null) return null;
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    const spelled = spelledIncludeTarget(line);
    const included = spelled && includeTarget(file, spelled);
    if (!included) continue;
    const inner = await readUpTo(files, included, target, head, searched);
    if (inner !== null)
      return `${relocated(file, lines.slice(0, index).join('\n'))}\n${inner}`;
  }
  return null;
};

/**
 * The journal as ledger has read it when it reaches an entry dated `date`: a
 * balance assignment settles against exactly these postings, in file order,
 * whatever comes later. The place is the one the save itself picks (see
 * dateOrder.ts): for a new entry, in the main file; for the saved entry
 * `editedUid`, its own place without it, or its new date's place in its file.
 * Null when that entry is no longer in the journal.
 *
 * The text can be read from any folder. It holds only whole lines of the
 * owner's journal, so a guard that has judged the journal has judged it too,
 * as long as nothing writes in between (see {@link withJournalBefore}).
 */
const journalBefore = async (
  files: JournalFiles,
  mainPath: string,
  date: string,
  editedUid?: string
): Promise<string | null> => {
  const edited = editedUid
    ? (await parseJournal(mainPath)).transactions.find(
        (transaction) => transaction.uid === editedUid
      )
    : undefined;
  if (editedUid && !edited) return null;
  const file = edited?.file ?? mainPath;
  const text = await files.readFile(file);
  // Unguessable, so the cut always falls at this line. A fixed marker written
  // into the journal could cut a line the guard passed into one it refuses.
  const marker = `; ${randomUUID()}`;
  const placed = edited
    ? replaceInDateOrder(text, edited, date, marker)
    : insertInDateOrder(text, date, marker);
  const [head] = placed.split(marker);
  return readUpTo(files, mainPath, file, head);
};

/**
 * Runs ledger on the journal as it stands ahead of `entry` (see
 * {@link journalBefore}), then the entry's own `text` when given. Throws when
 * the edited entry is no longer in the journal.
 *
 * The guard never sees `text`: pass only `formatTransaction` of a draft that
 * `transactionDraftSchema` accepted. In raw text, ledger would follow an
 * `include` to any file on the server.
 *
 * Holds the user's lock until `body` is done, so no write lands between the
 * cut, the guard and ledger. A pull takes that lock itself: resolve `layout`
 * before calling.
 */
export const withJournalBefore = <T>(
  files: JournalFiles,
  userId: string,
  layout: OwnerFiles,
  entry: { date: string; editedUid?: string; text?: string },
  body: (run: (args: string[]) => Promise<string>) => Promise<T>
): Promise<T> =>
  withUserLock(userId, async () => {
    const before = await journalBefore(
      files,
      layout.mainPath,
      entry.date,
      entry.editedUid
    );
    if (before === null)
      throw new Error('The edited entry is no longer in the journal.');
    return withOwnerText(layout, `${before}\n${entry.text ?? ''}\n`, body);
  });
