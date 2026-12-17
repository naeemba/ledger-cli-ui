import { execFile } from 'child_process';
import { readFileSync } from 'fs';
import path from 'path';
import { promisify } from 'util';
import { journalConfinementRefusal } from './confinement';
import { isInsideDirectory } from './layout';
import { parseJournalFile, parsePostingLine } from './parser';
import type { JournalLayout } from './repository';
import type { ParsedTransaction } from '@/lib/transactions/model';
import { parseAmountParts } from '@/utils/amountParts';
import { groupThousands } from '@/utils/formatAmount';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';

const execFileP = promisify(execFile);

export type VerifyResult = { ok: true } | { ok: false; message: string };

// Strip absolute paths from ledger's error messages so we don't leak server
// filesystem layout to the client. ledger references files as
// `"path/to/file"` (quoted) or `path/to/file:LINE`, so we redact any run of a
// slash-led path up to the next quote/comma/colon/whitespace.
const PATH_REDACT = /\/[^:\s",]+/g;
const MAX_LEN = 500;

/** Replace absolute paths in a ledger diagnostic with `<journal>`. */
export const redactLedgerPaths = (line: string): string =>
  line.replace(PATH_REDACT, '<journal>');

// ledger quotes the offending journal text on lines led by `>`. Those carry
// dates (`2026/04/01`) and may carry slashed account names, which
// PATH_REDACT would eat, so there only a slash that starts a word — an
// absolute path, as in an `include` line — is redacted.
const SOURCE_PATH_REDACT = /(^|[\s"'])\/[^:\s",]+/g;
const isSourceLine = (line: string) => /^\s*>/.test(line);
const redactDiagnosticLine = (line: string): string =>
  isSourceLine(line)
    ? line.replace(SOURCE_PATH_REDACT, '$1<journal>')
    : redactLedgerPaths(line);

// True for an unredacted `While balancing transaction from "<file>"` line
// whose file lies inside `journalDir`.
const quotesJournalTransaction = (
  rawContext: string,
  journalDir: string
): boolean => {
  const file = rawContext.match(
    /^\s*While balancing transaction from "([^"]+)"/
  )?.[1];
  return file !== undefined && isInsideDirectory(file, journalDir);
};

// ledger 3.4.1 reports a failed check as
//   While parsing file "<file>", line <N>:
//   While parsing posting:
//     <the posting>
//   Error: Balance assertion off by <diff> (expected to see <running total>)
// For the first broken check, "expected to see" is the balance the account
// would have there, not the amount the check asserts; that one is on the
// posting itself. Later checks' figures leave out the entries ledger dropped
// (see describeBrokenBalanceCheck).
// The `<diff>` is always in the checked commodity, spelled as ledger knows
// it (`KIRT` for a check written `Kirt` under `alias Kirt`), and never zero;
// the running total can print as a bare `0`.
const BALANCE_CHECK_ERROR =
  /^\s*Error: Balance assertion off by (.+?) \(expected to see (.+)\)\s*$/;
const PARSING_FILE = /^\s*While parsing file "([^"]+)", line (\d+):/;

// `KIRT 25,768.4364`: the commodity first, as the app shows amounts, in
// ledger's spelling, and the number from `amount` with thousands grouped.
const displayAmount = (amount: string, commodity: string): string => {
  const { negative, magnitude } = parseAmountParts(amount);
  const grouped = groupThousands(magnitude.replaceAll(',', ''));
  return `${commodity} ${negative ? '-' : ''}${grouped}`.trim();
};

// A journal file's lines and entries, read once per sanitizeLedgerError call:
// a back-dated entry breaks every later check, each its own `Error:`.
type ReadFiles = Map<
  string,
  { lines: string[]; entries: ParsedTransaction[] } | null
>;

const readJournalFile = (file: string, readFiles: ReadFiles) => {
  if (!readFiles.has(file)) {
    try {
      const text = readFileSync(file, 'utf-8');
      readFiles.set(file, {
        lines: text.split('\n'),
        entries: parseJournalFile(file, text),
      });
    } catch {
      readFiles.set(file, null);
    }
  }
  return readFiles.get(file) ?? null;
};

// The check on `line` of `file`, when that line is a posting carrying one.
const findBalanceCheck = (file: string, line: number, readFiles: ReadFiles) => {
  const read = readJournalFile(file, readFiles);
  if (!read) return null;
  const entry = read.entries.find(
    (transaction) =>
      transaction.startLine <= line && line <= transaction.endLine
  );
  const posting = parsePostingLine(read.lines[line - 1] ?? '');
  if (!entry || !posting?.assertion) return null;
  return {
    date: entry.date,
    payee: entry.payee,
    account: posting.account,
    // Only its number is shown; the commodity comes from ledger.
    asserted: posting.assertion.amount,
  };
};

/**
 * Name the balance check a ledger `Error:` line (at `errorIndex` of the raw
 * stderr lines, `shownError` its redacted text) reports as broken: its
 * entry's date and payee and its account. `null` when the error is not a
 * failed balance check.
 *
 * Only the first broken check (`isFirst`) carries the amount it asserts and
 * the one the account would have instead. Ledger drops the whole entry
 * behind a failed check and parses on, so its "expected to see" for every
 * later check leaves those entries out and is not what the account would
 * hold after the save.
 *
 * A check that cannot be found in the journal (a file outside `journalDir`,
 * a posting the parser does not read) keeps ledger's text, with the file and
 * line it named.
 */
const describeBrokenBalanceCheck = (
  rawLines: string[],
  errorIndex: number,
  shownError: string,
  journalDir: string,
  readFiles: ReadFiles,
  isFirst: boolean
): string | null => {
  const failed = rawLines[errorIndex].match(BALANCE_CHECK_ERROR);
  if (!failed) return null;
  const [, offBy, wouldBe] = failed;
  let location: RegExpMatchArray | null = null;
  for (let i = errorIndex - 1; i >= 0 && !location; i--) {
    if (/^\s*Error:/.test(rawLines[i])) break;
    location = rawLines[i].match(PARSING_FILE);
  }
  if (!location) return null;
  const [, file, lineText] = location;
  const line = Number(lineText);
  const inJournal = isInsideDirectory(file, journalDir);
  const check = inJournal ? findBalanceCheck(file, line, readFiles) : null;
  if (check) {
    const { date, payee, account, asserted } = check;
    const named = `the balance check on ${date} ${payee} (${account})`;
    if (!isFirst) return `also breaks ${named}`;
    const { unit: commodity } = parseAmountParts(offBy);
    return `would break ${named}: expected ${displayAmount(asserted, commodity)}, would be ${displayAmount(wouldBe, commodity)}`;
  }
  const where = inJournal ? path.relative(journalDir, file) : '<journal>';
  return `${shownError.trim()} (${where}, line ${line})`;
};

/**
 * Hide the user's journal directory in raw ledger output.
 *
 * Unlike {@link redactLedgerPaths}, this is safe on output the user reads
 * verbatim: it swaps one known directory instead of every slash-led run, so a
 * date (`2024/01/01`) and an account name survive untouched. `stats` and
 * `emacs` print the journal path, and every parse error quotes it, so both
 * stdout and stderr need it.
 *
 * `getJournalDir` already returns the directory absolute, as ledger prints it;
 * `path.resolve` is a cheap guard should a caller ever pass a relative one.
 */
export const maskJournalDirectory = (text: string, dir: string): string =>
  text.split(path.resolve(dir)).join('<journal>');

/**
 * Turn ledger's multi-line stderr into one safe, *useful* message.
 *
 * ledger reports a parse error as a block: location context first
 * (`In file included from ...`, `While parsing file ...`, `While balancing
 * transaction from ...`), then the offending source lines (prefixed `>`),
 * then the real diagnostic on an `Error: ...` line. The bare first line is
 * almost always just include context ("In file included from ... line 2:") and
 * tells the user nothing, so we pair each `Error:` with its nearest location
 * line instead. Falls back to the first non-empty line when there is no
 * `Error:` marker.
 *
 * A failed balance check is named instead, by its entry and account, the
 * first with its amounts, read from the journal file ledger points at (see
 * {@link describeBrokenBalanceCheck}), so this reads files under `journalDir`.
 *
 * For a `While balancing transaction` block, the transaction's header line
 * (its first quoted line) is kept: "lines 53-56" alone doesn't tell the owner
 * which transaction to fix, `2026/04/01 Bingx transfer` does. Only the header,
 * because ledger quotes the whole transaction (postings, `; :uid:` comments)
 * and quoting all of it spends the MAX_LEN budget on two transactions, hiding
 * every later one.
 *
 * The header is quoted only when the block's file sits inside `journalDir`.
 * An `include` can name a file outside it, and echoing that file's text would
 * hand its contents to the client. assertJournalConfined refuses such an
 * include before ledger runs; this check is the second line behind it.
 */
export const sanitizeLedgerError = (
  stderr: string,
  journalDir: string
): string => {
  const rawLines = stderr.split('\n');
  const lines = rawLines.map(redactDiagnosticLine);
  const nonEmpty = lines.filter((l) => l.trim());
  if (nonEmpty.length === 0) return 'unknown error';

  const isError = (l: string) => /^\s*Error:/.test(l);
  const isLocation = (l: string) => /^\s*(While |In file included)/.test(l);

  const diagnostics: string[] = [];
  const readFiles: ReadFiles = new Map();
  let brokenChecks = 0;
  lines.forEach((line, i) => {
    if (!isError(line)) return;
    const brokenCheck = describeBrokenBalanceCheck(
      rawLines,
      i,
      line,
      journalDir,
      readFiles,
      brokenChecks === 0
    );
    if (brokenCheck) {
      brokenChecks++;
      diagnostics.push(brokenCheck);
      return;
    }
    const contextIndex = lines.findLastIndex((l, j) => j < i && isLocation(l));
    if (contextIndex < 0) {
      diagnostics.push(line.trim());
      return;
    }
    const source = quotesJournalTransaction(rawLines[contextIndex], journalDir)
      ? (lines
          .slice(contextIndex + 1, i)
          .filter(isSourceLine)
          .map((l) => l.replace(/^\s*>/, '').trim().replace(/\s+/g, ' '))
          .find(Boolean) ?? '')
      : '';
    const context = lines[contextIndex].trim();
    diagnostics.push(
      `${line.trim()} (${source ? `${context} ${source}` : context})`
    );
  });

  const message =
    diagnostics.length > 0 ? diagnostics.join('; ') : nonEmpty[0].trim();
  return message.slice(0, MAX_LEN);
};

/**
 * Runs `ledger -f <mainPath> stats` and reports whether it exited cleanly.
 * The intent is post-write defense-in-depth: even if our formatter ever
 * diverges from ledger's grammar, we catch it before the user has to find
 * out via a broken report page.
 *
 * Pass `priceDbPath` (and the owner's `userPriceDbPath`) to load the price
 * files alongside the journal, exactly as the real read paths do. This matters
 * because some parse errors only surface with the price DB present: ledger
 * auto-vivifies a commodity from a `P` line's symbol/quote, so a price DB that
 * names an alias (e.g. `BTC`) collides with the journal's `alias BTC`
 * directive and aborts (pool.cc assertion). Verifying the journal alone would
 * miss it and let a broken layout through.
 *
 * On failure, returns the actual ledger diagnostic with absolute paths
 * redacted so the message is safe to surface to the client, or, without
 * running ledger at all, the line assertJournalConfined refused.
 */
export const verifyJournalParseable = async (
  mainPath: string,
  priceDbPath?: string | null,
  userPriceDbPath?: string | null
): Promise<VerifyResult> => {
  const refusal = await journalConfinementRefusal(
    mainPath,
    priceDbPath,
    userPriceDbPath
  );
  if (refusal) return { ok: false, message: refusal };
  try {
    const { args, env } = hermeticLedgerInvocation(
      mainPath,
      priceDbPath,
      userPriceDbPath
    );
    args.push('stats');
    await execFileP('ledger', args, { env });
    return { ok: true };
  } catch (e) {
    const err = e as { stderr?: string; message?: string };
    return {
      ok: false,
      message: sanitizeLedgerError(
        err.stderr ?? err.message ?? 'unknown error',
        path.dirname(mainPath)
      ),
    };
  }
};

/**
 * Verifies the user's journal with the same files every read loads: the
 * generated price file and the owner's `price-db.ledger`. Every save checks
 * through here, because that file can declare an alias (`commodity KIRT` /
 * `alias Kirt`); without it ledger takes `Kirt` and `KIRT` for two
 * commodities, and a balance check that a read passes fails the save.
 */
export const verifyUserJournal = ({
  mainPath,
  priceDbPath,
  userPriceDbPath,
}: Pick<
  JournalLayout,
  'mainPath' | 'priceDbPath' | 'userPriceDbPath'
>): Promise<VerifyResult> =>
  verifyJournalParseable(mainPath, priceDbPath, userPriceDbPath);
