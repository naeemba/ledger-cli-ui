import type { PaidFrom } from '@/features/notebook/notebookLedger';
import {
  type AccountRole,
  classifyAccount,
  isMoneyRole,
} from '@/features/transactions/entry/types/accountRole';
import { negateAmount } from '@/features/transactions/entry/types/amount';
import { expenseAdapter } from '@/features/transactions/entry/types/expense';
import { incomeAdapter } from '@/features/transactions/entry/types/income';
import { firstMoneyAccount } from '@/features/transactions/quickEntryKit';
import type { ScheduleUnit } from '@/lib/journal/schedule';
import type { Posting } from '@/lib/transactions/posting';
import { lineErrorKey } from '@/lib/transactions/schema';

/** One line of the form. `id` keys the line while the form is open. */
export type PostingRow = {
  id?: string;
  account: string;
  amount: string;
  currency: string;
};

type SavedPosting = Pick<Posting, 'account' | 'amount' | 'currency'>;

/**
 * `lines` holds the form line each saved posting came from: a blank added
 * line saves nothing, and a salary whose deductions cover it saves no
 * receiving line.
 */
type CompiledRecurring =
  | { ok: true; postings: SavedPosting[]; lines: number[] }
  | { ok: false; error: string };

type EntryKind = Extract<AccountRole, 'expense' | 'income'>;

const kindOfAccount = (account: string): EntryKind | null => {
  const role = classifyAccount(account);
  return role === 'expense' || role === 'income' ? role : null;
};

/**
 * What the entry line, the form's first, books: a bill or a budget line under
 * an expense account, a salary under an income one. Null for any other
 * account, which the form saves as typed.
 */
export const entryKind = (rows: PostingRow[]): EntryKind | null =>
  kindOfAccount(rows[0]?.account.trim() ?? '');

/**
 * Whether a line's amount is worked out and not typed: the form's second line
 * is the other side of the entry, the account a bill is paid from or a salary
 * is paid into, and takes what the entry line leaves.
 */
export const isAmountDerived = (rows: PostingRow[], index: number): boolean =>
  index === 1 && entryKind(rows) !== null;

/**
 * What an empty account picker shows. The second line's says which side it
 * is, so a refusal that names "the account it is paid from" points at a field
 * the form has; each ends in an example marked as one, so an empty line never
 * reads as a filled one.
 */
export const accountPlaceholder = (
  kind: EntryKind | null,
  index: number
): string => {
  if (index === 0) return 'e.g. Netflix or Salary';
  if (index === 1)
    return kind === 'income'
      ? 'Paid into, e.g. Checking'
      : 'Paid from, e.g. Checking';
  return kind === 'income'
    ? 'Deduction, e.g. Tax'
    : 'Also paid for or from, e.g. Parking or Cash';
};

/**
 * What the form says under its lines about how they are read. Until the first
 * line names an account the form does not know which way the entry runs, so
 * it says what to pick there.
 */
export const entryHint = (rows: PostingRow[]): string => {
  const kind = entryKind(rows);
  if (kind === 'expense')
    return 'Type the amount: it is paid from the second account, in the same currency. A line added after it is one more thing paid for, or an account that pays part of it.';
  if (kind === 'income')
    return 'Type the income: it lands in the second account, less any line added after it.';
  if (!rows[0]?.account.trim())
    return 'Pick what it is for on the first line, a bill under Expenses or a salary under Income: the second line is the account that pays or is paid into, and its amount is worked out.';
  return 'Leave one amount blank to auto-balance, just like a normal transaction.';
};

/**
 * The server's refusals, placed: one of a saved posting's amount goes under
 * the form line that posting came from (`lines`, from
 * {@link compileRecurringPostings}), and the rest are listed below the form.
 * With no `lines`, while the form's lines do not compile, a refusal of an
 * amount is stale and not shown at all.
 */
export const placeErrors = (
  fieldErrors: Record<string, string> | undefined,
  lines: number[] | null
): { byLine: Map<number, string>; unplaced: [string, string][] } => {
  const lineOfField = new Map(
    (lines ?? []).map((line, savedIndex) => [lineErrorKey(savedIndex), line])
  );
  const byLine = new Map<number, string>();
  const unplaced: [string, string][] = [];
  for (const [field, message] of Object.entries(fieldErrors ?? {})) {
    if (!lines && /^postings\.\d+\.amount$/.test(field)) continue;
    const line = lineOfField.get(field);
    if (line === undefined) unplaced.push([field, message]);
    else byLine.set(line, message);
  }
  return { byLine, unplaced };
};

/** The lines without line `index`; the first two always stay. */
export const withoutPosting = (
  postings: PostingRow[],
  index: number
): PostingRow[] =>
  postings.length > 2
    ? postings.filter((_, otherIndex) => otherIndex !== index)
    : postings;

/** A line with nothing typed on it yet. */
export const blankPosting = (currency: string): PostingRow => ({
  id: crypto.randomUUID(),
  account: '',
  amount: '',
  currency,
});

/** A saved entry's lines as its table row reads them. */
export const postingsText = (postings: PostingRow[]): string =>
  postings
    .map((posting) =>
      posting.amount
        ? `${posting.account} ${posting.currency} ${posting.amount}`
        : posting.account
    )
    .join(' → ');

/**
 * What a delete's confirmation names: the note, the lines and the schedule,
 * so that of two entries with the same schedule the one going is the one
 * read.
 */
export const removalText = (entry: {
  note?: string;
  period: string;
  postings: PostingRow[];
}): string =>
  `${entry.note ? `"${entry.note}": ` : ''}${postingsText(entry.postings)}, ${entry.period}. It is removed from the journal.`;

/**
 * The lines an empty form opens on, and goes back to after a save: the entry
 * line blank in the currency the account it is paid from was last paid in,
 * and that account on the second line, as the Notebook's entry line opens.
 * With no expense paid yet, the first money account the journal has and the
 * base currency; never an account the journal does not have, which ledger
 * refuses under --strict.
 */
export const openingPostings = (
  paidFrom: PaidFrom,
  accounts: string[],
  baseCurrency: string
): PostingRow[] => [
  blankPosting(paidFrom.commodity || baseCurrency),
  {
    ...blankPosting(''),
    account: paidFrom.account || firstMoneyAccount(accounts),
  },
];

/**
 * The lines with a blank one added, in the entry line's currency: a bill in
 * KIRT takes its fee in KIRT, not in a base currency nobody picked.
 */
export const withAddedPosting = (
  postings: PostingRow[],
  baseCurrency: string
): PostingRow[] => [
  ...postings,
  blankPosting(postings[0]?.currency || baseCurrency),
];

// The server's amount pattern (`amountSchema` in lib/transactions/schema.ts)
// without its sign, and it must follow that one: `+5000` and `5000.` read as
// numbers here and are refused there, against a line the form shows no
// amount field for.
const UNSIGNED_AMOUNT = /^\d+(\.\d+)?$/;
const isPositiveAmount = (amount: string): boolean =>
  UNSIGNED_AMOUNT.test(amount) && Number(amount) > 0;

// Worded for this form, whose lines have no labels of their own to name, and
// so not the guided forms' messages.
const REFUSALS: Record<EntryKind, { amount: string; account: string }> = {
  expense: {
    amount: 'Enter the amount as a number like 500 or 500.00, with no sign.',
    account: 'Pick the account it is paid from, on the second line.',
  },
  income: {
    amount: 'Enter the income as a number like 5000 or 5000.00, with no sign.',
    account: 'Pick the account it is paid into, on the second line.',
  },
};

type Line = Pick<PostingRow, 'account' | 'amount' | 'currency'>;

// A name typed into the picker and not picked leaves a line like this, and
// saving the entry without it would drop the amount without a word.
const refuseAmountAlone = (line: Line): string | null =>
  !line.account && line.amount
    ? `Pick an account for the ${line.amount} on the added line, or remove the line.`
    : null;

// A line added to a bill under Assets or Liabilities is a second account
// that pays part of it: typed positive like every line, booked negated. The
// server has ledger check it against the bill (settleSplitBill).
const isSecondPayer = (line: Line): boolean =>
  isMoneyRole(classifyAccount(line.account));

/**
 * Why a line added after the first two cannot be saved, or null. The
 * adapters book such a line as typed and drop one that is half filled, so
 * each of these would otherwise save an entry that is not what was typed.
 */
const refuseItem = (line: Line): string | null => {
  if (!line.account) return refuseAmountAlone(line);
  if (classifyAccount(line.account) === 'income')
    return `${line.account} is an income account: save it as a recurring entry of its own.`;
  if (!isPositiveAmount(line.amount))
    return `Enter an amount for ${line.account} as a number like 500, with no sign, or remove the line.`;
  return null;
};

/**
 * The postings the form's lines save as. A bill and a salary go through the
 * guided expense and income forms' adapters, so the sign has one rule and is
 * never typed: the amount is positive, an expense account takes it as typed
 * and the account that pays takes it negated; an income account takes it
 * negated and the account it lands in takes it as typed. The second line's
 * own amount field is not read. A line after it is one more item: a second
 * thing the bill pays for or a second account that pays part of it, or a
 * deduction (tax, a fee) from the salary; the second line is left for ledger
 * to fill with what is left. An entry under any other account is saved as
 * typed.
 *
 * Only what the form is about to save comes through here. An entry saved
 * earlier is never read back into the form.
 */
export const compileRecurringPostings = (
  rows: PostingRow[]
): CompiledRecurring => {
  const lines = rows.map((row) => ({
    account: row.account.trim(),
    amount: row.amount.trim(),
    currency: row.currency.trim(),
  }));
  const kind = entryKind(rows);
  if (!kind) {
    const error = lines.slice(2).map(refuseAmountAlone).find(Boolean);
    return error
      ? { ok: false, error }
      : {
          ok: true,
          postings: toSavedPostings(lines),
          lines: lines.flatMap((line, index) => (line.account ? [index] : [])),
        };
  }

  const [entry, otherSide, ...items] = lines;
  if (!isPositiveAmount(entry.amount))
    return { ok: false, error: REFUSALS[kind].amount };
  // The other side is an account money sits in. An expense or income account
  // there is an item that moved up when the line above it was removed, and
  // would take the whole amount.
  if (!otherSide?.account || kindOfAccount(otherSide.account) !== null)
    return { ok: false, error: REFUSALS[kind].account };
  for (const line of items) {
    const error = refuseItem(line);
    if (error) return { ok: false, error };
  }

  const context = { defaultCurrency: entry.currency };
  const { postings } =
    kind === 'income'
      ? incomeAdapter.compile(
          {
            ...incomeAdapter.emptyFields(context),
            amount: entry.amount,
            from: entry.account,
            receivedInto: otherSide.account,
            extraItems: items,
          },
          context
        )
      : expenseAdapter.compile(
          {
            ...expenseAdapter.emptyFields(context),
            amount: entry.amount,
            spentOn: entry.account,
            paidFrom: otherSide.account,
            extraItems: items.map((line) =>
              isSecondPayer(line)
                ? { ...line, amount: negateAmount(line.amount) }
                : line
            ),
          },
          context
        );
  // Saved in the order the lines are typed: the upcoming list and the table
  // below the form name an entry by its first posting. The adapters book the
  // entry line, the added lines that are not blank in their order, and the
  // other side; a bill puts the other side last, a salary first.
  const kept = items.flatMap((line, index) =>
    line.account ? [index + 2] : []
  );
  const count = kept.length;
  const [entryPosting, otherSidePostings, itemPostings] =
    kind === 'expense'
      ? [postings[0], postings.slice(1 + count), postings.slice(1, 1 + count)]
      : [
          postings[postings.length - 1 - count],
          postings.slice(0, postings.length - 1 - count),
          postings.slice(postings.length - count),
        ];
  // A bill with added lines keeps its paying line amount-less even when its
  // parts cover it: whether anything is left is ledger's to say, and the
  // server drops the line when ledger leaves it nothing (settleSplitBill).
  const otherSideSaved =
    kind === 'expense' && count > 0
      ? [{ account: otherSide.account, amount: '', currency: '' }]
      : otherSidePostings;
  return {
    ok: true,
    postings: toSavedPostings([
      entryPosting,
      ...otherSideSaved,
      ...itemPostings,
    ]),
    lines: [0, ...(otherSideSaved.length > 0 ? [1] : []), ...kept],
  };
};

const toSavedPostings = (postings: readonly SavedPosting[]): SavedPosting[] =>
  postings
    .filter((posting) => posting.account)
    .map(({ account, amount, currency }) => ({
      account,
      amount,
      currency: amount ? currency : '',
    }));

type RecurringSchedule = {
  unit: ScheduleUnit;
  count: string;
  anchor: string;
};

/**
 * The payload the form posts, and why it cannot be saved when it cannot. The
 * draft of an entry that does not compile holds no postings, so one that
 * slips past the form is refused by the server. A budget is an allowance for
 * spending, so its first line is refused here unless it is an expense
 * account, in the form's own words and before the server's.
 */
export const buildRecurringDraft = (
  schedule: RecurringSchedule,
  note: string,
  rows: PostingRow[],
  { budget = false }: { budget?: boolean } = {}
): { draft: string; error: string | null } => {
  const isBudgetForSpending =
    !budget || !rows[0]?.account.trim() || entryKind(rows) === 'expense';
  const compiled: CompiledRecurring = isBudgetForSpending
    ? compileRecurringPostings(rows)
    : {
        ok: false,
        error: 'A budget is for spending: pick an account under Expenses.',
      };
  return {
    draft: JSON.stringify({
      schedule: { ...schedule, count: Number(schedule.count) },
      note: note.trim() || undefined,
      postings: compiled.ok ? compiled.postings : [],
    }),
    error: compiled.ok ? null : compiled.error,
  };
};
