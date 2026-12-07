import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import { expenseAdapter } from '@/features/transactions/entry/types/expense';
import { incomeAdapter } from '@/features/transactions/entry/types/income';
import type { Posting } from '@/lib/transactions/posting';

/** One line of the form. `id` keys the line while the form is open. */
export type PostingRow = {
  id?: string;
  account: string;
  amount: string;
  currency: string;
};

type SavedPosting = Pick<Posting, 'account' | 'amount' | 'currency'>;

export type CompiledRecurring =
  { ok: true; postings: SavedPosting[] } | { ok: false; error: string };

/**
 * What the entry line, the form's first, books: a bill or a budget line under
 * an expense account, a salary under an income one. Null for any other
 * account, which the form saves as typed.
 */
export type EntryKind = 'expense' | 'income';
export const entryKind = (rows: PostingRow[]): EntryKind | null =>
  kindOfAccount(rows[0]?.account.trim() ?? '');

const kindOfAccount = (account: string): EntryKind | null => {
  const role = classifyAccount(account);
  return role === 'expense' || role === 'income' ? role : null;
};

/**
 * Whether a line's amount is worked out and not typed: the form's second line
 * is the other side of the entry, the account a bill is paid from or a salary
 * is paid into, and takes what the entry line leaves.
 */
export const isAmountDerived = (rows: PostingRow[], index: number): boolean =>
  index === 1 && entryKind(rows) !== null;

// What the server takes as an amount, without the sign: `+5000` and `5000.`
// read as numbers here and are refused there, against a line the form shows
// no amount field for.
const UNSIGNED_AMOUNT = /^\d+(\.\d+)?$/;
const isPositiveAmount = (amount: string): boolean =>
  UNSIGNED_AMOUNT.test(amount) && Number(amount) > 0;

// Worded for this form, whose lines have no labels of their own to name, and
// so not the guided forms' messages.
const REFUSALS: Record<EntryKind, { amount: string; account: string }> = {
  expense: {
    amount: 'Enter the amount as a positive number.',
    account: 'Pick the account it is paid from.',
  },
  income: {
    amount: 'Enter the income as a positive amount.',
    account: 'Pick the account it is paid into.',
  },
};

/**
 * The postings the form's lines save as. A bill and a salary go through the
 * guided expense and income forms' adapters, so the sign has one rule and is
 * never typed: the amount is positive, an expense account takes it as typed
 * and the account that pays takes it negated; an income account takes it
 * negated and the account it lands in takes it as typed. The second line's
 * own amount field is not read. A line after it is one more item: a second
 * thing the bill pays for, or a deduction (tax, a fee) from the salary; the
 * second line takes what is left. An entry under any other account is saved
 * as typed.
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
  if (!kind) return { ok: true, postings: toSavedPostings(lines) };

  const [entry, otherSide, ...items] = lines;
  if (!isPositiveAmount(entry.amount))
    return { ok: false, error: REFUSALS[kind].amount };
  // An item left on the second line, once the account above it is removed,
  // would otherwise take the whole amount.
  if (!otherSide?.account || kindOfAccount(otherSide.account) !== null)
    return { ok: false, error: REFUSALS[kind].account };
  // The adapters drop an item with no amount; here that would save the entry
  // without the line and put its share on the other side.
  const unfinished = items.find(
    (line) => line.account && !isPositiveAmount(line.amount)
  );
  if (unfinished)
    return {
      ok: false,
      error: `Enter a positive amount for ${unfinished.account}, or remove the line.`,
    };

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
            extraItems: items,
          },
          context
        );
  // The income adapter puts the account paid into first. The upcoming list
  // and the table below the form name an entry by its first posting, so the
  // entry line goes back where it was typed.
  const isEntryLine = (posting: Posting) => posting.account === entry.account;
  return {
    ok: true,
    postings: toSavedPostings([
      ...postings.filter(isEntryLine),
      ...postings.filter((posting) => !isEntryLine(posting)),
    ]),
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

export type RecurringSchedule = {
  unit: 'day' | 'week' | 'month' | 'year';
  count: string;
  anchor: string;
};

/**
 * The payload the form posts, and why it cannot be saved when it cannot. The
 * draft of an entry that does not compile holds no postings, so one that
 * slips past the form is refused by the server.
 */
export const buildRecurringDraft = (
  schedule: RecurringSchedule,
  note: string,
  rows: PostingRow[]
): { draft: string; error: string | null } => {
  const compiled = compileRecurringPostings(rows);
  return {
    draft: JSON.stringify({
      schedule: { ...schedule, count: Number(schedule.count) },
      note: note.trim() || undefined,
      postings: compiled.ok ? compiled.postings : [],
    }),
    error: compiled.ok ? null : compiled.error,
  };
};
