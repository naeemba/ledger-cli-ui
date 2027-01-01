import { linesOutsideCommentBlocks } from './commentBlocks';

/**
 * Where a transaction belongs in one journal file's text. ledger checks
 * balance assertions in file order, so an entry written a few days late must
 * sit among its date's neighbours, not at the end, or every later check in
 * the file is judged without it. This is file layout by date comparison on
 * the entry headers; ledger still does every sum.
 *
 * Only the file being written is ordered. An `include` that brings in later
 * dates ahead of earlier ones is left as the owner arranged it.
 */

// A transaction header: its primary date at column 0, then whitespace or
// `=aux-date`. ledger also takes `.` and single-digit months and days.
const HEADER_REGEX = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=[=\s]|$)/;
// A whole-line comment at column 0 sits with the entry right below it.
const COMMENT_LINE_REGEX = /^[;#%|*]/;
// An entry inside `apply … end apply` takes the block's account or tag, so it
// is no place to insert.
const APPLY_START_REGEX = /^apply\s/;
const APPLY_END_REGEX = /^end\s+apply\b/;

type Header = { index: number; date: string };

const pad = (part: string) => part.padStart(2, '0');

/** Top-level transaction headers, in file order, with ISO primary dates. */
const transactionHeaders = (text: string): Header[] => {
  const headers: Header[] = [];
  let applyDepth = 0;
  linesOutsideCommentBlocks(text).forEach((line, index) => {
    if (APPLY_START_REGEX.test(line)) applyDepth++;
    else if (APPLY_END_REGEX.test(line))
      applyDepth = Math.max(0, applyDepth - 1);
    else if (applyDepth === 0) {
      const match = line.match(HEADER_REGEX);
      if (match) {
        const [, year, month, day] = match;
        headers.push({ index, date: `${year}-${pad(month)}-${pad(day)}` });
      }
    }
  });
  return headers;
};

/**
 * The header a transaction dated `date` goes right before: the one after the
 * last header dated on or before it, or the first header when none is.
 * Undefined means append. Anchoring on the last earlier date, not the first
 * later one, keeps one stray later-dated entry high in an unsorted file from
 * pulling the entry above the checks it belongs after.
 */
const insertionPoint = (headers: Header[], date: string): Header | undefined =>
  headers[headers.findLastIndex((header) => header.date <= date) + 1];

/** Appends `block` with one blank line between it and the file's last line. */
export const appendToText = (text: string, block: string): string => {
  if (text === '' || text.endsWith('\n\n')) return `${text}${block}\n`;
  return `${text}${text.endsWith('\n') ? '\n' : '\n\n'}${block}\n`;
};

/**
 * Inserts `block` (one formatted transaction dated `date`, an ISO date)
 * before the transaction after the last one dated on or before it (see
 * insertionPoint), above any comment lines directly over that transaction,
 * with a blank line on each side. Appended when that is the file's last.
 */
export const insertInDateOrder = (
  text: string,
  date: string,
  block: string
): string => {
  const lines = text.split('\n');
  const next = insertionPoint(transactionHeaders(text), date);
  if (!next) return appendToText(text, block);
  let at = next.index;
  while (at > 0 && COMMENT_LINE_REGEX.test(lines[at - 1])) at--;
  const gap = at > 0 && lines[at - 1].trim() !== '' ? [''] : [];
  lines.splice(at, 0, ...gap, ...block.split('\n'), '');
  return lines.join('\n');
};

/**
 * Removes the block on lines `startLine`..`endLine` (1-based, inclusive) with
 * the blank line after it, or the one before it when the block ends the file.
 * With another block directly under it, the blank line before it stays, to
 * separate the neighbours.
 */
export const removeBlock = (
  text: string,
  { startLine, endLine }: { startLine: number; endLine: number }
): string => {
  const lines = text.split('\n');
  const isBlank = (index: number) => lines[index]?.trim() === '';
  const endsFile = endLine === lines.length;
  const from =
    endsFile && isBlank(startLine - 2) ? startLine - 2 : startLine - 1;
  const to = isBlank(endLine) ? endLine + 1 : endLine;
  return lines.toSpliced(from, to - from).join('\n');
};

/**
 * Replaces `entry`, on lines `startLine`..`endLine` (1-based, inclusive),
 * with `block`, dated `date`. An edit that keeps the date changes only the
 * entry's own lines, and so does one whose new date still puts it before the
 * same transaction. Otherwise it moves to its date's place (see removeBlock for
 * the blank line beside it), leaving comments above it put.
 */
export const replaceInDateOrder = (
  text: string,
  entry: { startLine: number; endLine: number; date: string },
  date: string,
  block: string
): string => {
  const { startLine, endLine } = entry;
  const lines = text.split('\n');
  const headers = transactionHeaders(text);
  const own = headers.findIndex((header) => header.index === startLine - 1);
  const target = insertionPoint(
    headers.filter((_, position) => position !== own),
    date
  );
  if (entry.date === date || own === -1 || target === headers[own + 1]) {
    lines.splice(startLine - 1, endLine - startLine + 1, ...block.split('\n'));
    return lines.join('\n');
  }
  return insertInDateOrder(removeBlock(text, entry), date, block);
};
