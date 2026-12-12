import path from 'path';
import 'server-only';
import { journalConfinementRefusal } from './confinement';
import { type RecurringCreateDraft, recurringCreateSchema } from './recurring';
import type { JournalLayout, JournalRepository } from './repository';
import { sanitizeLedgerError } from './verify';
import {
  classifyAccount,
  isMoneyRole,
} from '@/features/transactions/entry/types/accountRole';
import { pullLocked } from '@/lib/storage';
import {
  formatPosting,
  lineErrorKey,
  type PostingDraft,
} from '@/lib/transactions/schema';
import { withLedgerJournal } from '@/utils/withLedgerJournal';

type SplitPosting = Pick<PostingDraft, 'account' | 'amount' | 'currency'>;

type SettledSplit<P> =
  | { ok: true; postings: P[] }
  | { ok: false; fieldErrors: Record<string, string> };

const PROBE_TAG = 'splitbillprobe';
// One row per posting ledger books: the line it came from, whether ledger
// worked its amount out (what it fills in for the amount-less line, under
// whatever name the journal's aliases give that account), its commodity after
// the alias map, and whether its amount is above zero, by ledger's own
// comparison. A posting an automated transaction adds is neither.
const PROBE_FORMAT =
  '%(tag("line"))|%(calculated)|%(commodity(scrub(amount)))|%(scrub(amount) > 0)\n';

/**
 * A bill paid from the amount-less line and the parts typed on money
 * accounts after it, by their places; null for any other entry.
 */
const splitOf = <P extends SplitPosting>(postings: P[]) => {
  const [bill] = postings;
  const remainder = postings.findIndex((posting) => posting.amount === '');
  const parts = postings.flatMap((posting, index) =>
    index > 0 &&
    posting.amount !== '' &&
    isMoneyRole(classifyAccount(posting.account))
      ? [index]
      : []
  );
  return bill &&
    classifyAccount(bill.account) === 'expense' &&
    remainder >= 0 &&
    parts.length > 0
    ? { bill, remainder, parts }
    : null;
};

/**
 * A bill or budget line paid from more than one account, as ledger reads it
 * against the owner's journal: each part's commodity after the alias map,
 * and what ledger leaves for the amount-less paying line. A part in the
 * bill's commodity is written in the bill's spelling (`AUD` on an `AU$`
 * bill); one in another commodity is refused, and so are parts that leave
 * the amount-less line taking money in rather than paying. Parts that cover
 * the bill exactly leave nothing to that line, which ledger then does not
 * book, and it is dropped rather than written as 0.
 *
 * Any other entry, a salary among them, where a line added after the first
 * two is meant to take money in, comes back as it was.
 */
export const settleSplitBill = async <P extends SplitPosting>(
  layout: Pick<JournalLayout, 'mainPath' | 'userPriceDbPath'>,
  postings: P[]
): Promise<SettledSplit<P>> => {
  const split = splitOf(postings);
  if (!split) return { ok: true, postings };
  const { bill, remainder, parts } = split;

  const probe = [
    '2000-01-01 Split bill',
    `    ; :${PROBE_TAG}:`,
    ...postings.map((posting, index) =>
      posting.amount === ''
        ? formatPosting(posting)
        : // ledger reads the tag only as the line's whole comment.
          `${formatPosting({ ...posting, comment: undefined })} ; line: ${index}`
    ),
  ].join('\n');
  // Included as the monthly check's preview does: the owner's price-db
  // carries the aliases, and the journal may declare more of them.
  const priceDbInclude = layout.userPriceDbPath
    ? `include ${layout.userPriceDbPath}\n`
    : '';
  const stdout = await withLedgerJournal(
    `${priceDbInclude}include ${layout.mainPath}\n\n${probe}\n`,
    (run) => run(['register', `%${PROBE_TAG}`, '--format', PROBE_FORMAT])
  );
  const rows = stdout
    .trim()
    .split('\n')
    .map((line) => {
      const [tag, isCalculated, commodity, isPositive] = line.split('|');
      return {
        tag,
        isCalculated: isCalculated === 'true',
        commodity,
        isPositive: isPositive === 'true',
      };
    });
  const commodityOf = (index: number) =>
    rows.find((row) => row.tag === String(index))?.commodity;
  const billCommodity = commodityOf(0);
  const filled = rows.filter((row) => row.isCalculated);

  const fieldErrors: Record<string, string> = {};
  for (const index of parts) {
    if (commodityOf(index) !== billCommodity)
      fieldErrors[lineErrorKey(index)] =
        `Pay the part from ${postings[index].account} in the bill's currency, ${bill.currency}, or use Add transaction.`;
  }
  const isPaidOver = filled.some(
    (row) => row.commodity === billCommodity && row.isPositive
  );
  if (isPaidOver)
    fieldErrors[lineErrorKey(parts[parts.length - 1])] ??=
      `Part is larger than the bill (${bill.amount}).`;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  return {
    ok: true,
    postings: postings
      .map((posting, index) =>
        parts.includes(index)
          ? { ...posting, currency: bill.currency }
          : posting
      )
      .filter((_, index) => index !== remainder || filled.length > 0),
  };
};

type ParsedEntry =
  | { ok: true; data: RecurringCreateDraft }
  | {
      ok: false;
      reason: 'invalid';
      fieldErrors: Record<string, string>;
      formError?: string;
    };

/**
 * A recurring entry or budget line as it is saved: the posted draft checked
 * against its schema, and a bill split across paying accounts settled by
 * ledger against the owner's journal ({@link settleSplitBill}).
 */
export const parseRecurringEntry = async (
  repo: JournalRepository,
  userId: string,
  rawDraft: unknown
): Promise<ParsedEntry> => {
  const parsed = recurringCreateSchema.safeParse(rawDraft);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, reason: 'invalid', fieldErrors };
  }
  if (!splitOf(parsed.data.postings)) return { ok: true, data: parsed.data };
  // The canonical journal into the local copy ledger reads, as a save does.
  await pullLocked(userId);
  const layout = await repo.ensureLayout(userId);
  const formError = await journalConfinementRefusal(
    layout.mainPath,
    layout.userPriceDbPath
  );
  if (formError)
    return { ok: false, reason: 'invalid', fieldErrors: {}, formError };
  let settled: SettledSplit<(typeof parsed.data.postings)[number]>;
  try {
    settled = await settleSplitBill(layout, parsed.data.postings);
  } catch (error) {
    // A journal ledger cannot read refuses the save as appendBlock would.
    const { stderr } = error as { stderr?: string };
    return {
      ok: false,
      reason: 'invalid',
      fieldErrors: {},
      formError: `Ledger rejected the entry: ${sanitizeLedgerError(stderr ?? '', path.dirname(layout.mainPath))}`,
    };
  }
  if (!settled.ok)
    return { ok: false, reason: 'invalid', fieldErrors: settled.fieldErrors };
  return { ok: true, data: { ...parsed.data, postings: settled.postings } };
};
