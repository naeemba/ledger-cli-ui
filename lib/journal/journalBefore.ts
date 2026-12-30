import path from 'path';
import 'server-only';
import { includeTarget } from './confinement';
import { insertInDateOrder, replaceInDateOrder } from './dateOrder';
import { parseJournal } from './loader';
import type { JournalRepository } from './repository';

type Files = Pick<JournalRepository, 'readFile'>;

// Column 0 only: ledger reads an indented `include` as part of an entry.
const INCLUDE_REGEX = /^([!@]?include\s+)(\S.*)$/;
// Placed where the entry goes, then cut at. A comment to ledger, so it would
// be harmless even if it were read.
const MARKER = '; fix-balance-preview-position';

/** `text` of `file`, its includes made absolute so it reads the same elsewhere. */
const relocated = (file: string, text: string): string =>
  text
    .split('\n')
    .map((line) =>
      line
        .trimEnd()
        .replace(
          INCLUDE_REGEX,
          (_, directive: string, target: string) =>
            `${directive}${includeTarget(file, target) ?? target}`
        )
    )
    .join('\n');

/**
 * What ledger has read, starting at `file`, once it has read `head` of
 * `target`: the lines above each `include` on the way there, then `head`.
 * Null when no include leads to `target`.
 */
const readUpTo = async (
  files: Files,
  file: string,
  target: string,
  head: string
): Promise<string | null> => {
  if (path.resolve(file) === path.resolve(target)) return relocated(file, head);
  const lines = (await files.readFile(file)).split('\n');
  for (const [index, line] of lines.entries()) {
    const match = line.trimEnd().match(INCLUDE_REGEX);
    const included = match && includeTarget(file, match[2]);
    if (!included) continue;
    const inner = await readUpTo(files, included, target, head);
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
 * The text can be read from any folder. It holds only lines of the owner's
 * journal, so a guard that has judged the journal has judged it too.
 */
export const journalBefore = async (
  files: Files,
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
  const placed = edited
    ? replaceInDateOrder(text, edited, date, MARKER)
    : insertInDateOrder(text, date, MARKER);
  const [head] = placed.split(MARKER);
  return readUpTo(files, mainPath, file, head);
};
