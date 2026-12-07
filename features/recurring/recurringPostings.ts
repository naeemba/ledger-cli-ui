import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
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

/** Whether the entry line, the form's first, books income. */
export const isIncomeEntry = (rows: PostingRow[]): boolean =>
  classifyAccount(rows[0]?.account.trim() ?? '') === 'income';

/**
 * Whether a line's amount is worked out and not typed: the account an income
 * entry is paid into, the form's second line, takes what the income leaves.
 */
export const isAmountDerived = (rows: PostingRow[], index: number): boolean =>
  index === 1 && isIncomeEntry(rows);

// What the server takes as an amount, without the sign: `+5000` and `5000.`
// read as numbers here and are refused there, against a line the form shows
// no amount field for.
const UNSIGNED_AMOUNT = /^\d+(\.\d+)?$/;
const isPositiveAmount = (amount: string): boolean =>
  UNSIGNED_AMOUNT.test(amount) && Number(amount) > 0;

/**
 * The postings the form's lines save as. An income entry goes through the
 * guided income form's adapter, so the sign has one rule: the amount is typed
 * positive, the income account takes it negated and the account it is paid
 * into takes it as typed. That account's own amount field is not read; a line
 * after it is a deduction (tax, a fee) and what is left lands in the account.
 * Any other entry is saved as typed.
 *
 * The refusals are worded for this form, whose lines have no labels of their
 * own to name, and so differ from the guided income form's.
 */
export const compileRecurringPostings = (
  rows: PostingRow[]
): CompiledRecurring => {
  const lines = rows.map((row) => ({
    account: row.account.trim(),
    amount: row.amount.trim(),
    currency: row.currency.trim(),
  }));
  if (!isIncomeEntry(rows))
    return { ok: true, postings: toSavedPostings(lines) };

  const [income, paidInto, ...deductions] = lines;
  if (!isPositiveAmount(income.amount))
    return { ok: false, error: 'Enter the income as a positive amount.' };
  // A deduction left on the second line, once the account above it is
  // removed, would otherwise take the whole income.
  const paidIntoRole = classifyAccount(paidInto?.account ?? '');
  if (
    !paidInto?.account ||
    paidIntoRole === 'expense' ||
    paidIntoRole === 'income'
  )
    return { ok: false, error: 'Pick the account it is paid into.' };
  // The adapter drops a deduction with no amount; here that would save the
  // entry without the line and send the whole income to the account.
  const unfinished = deductions.find((line) => line.account && !line.amount);
  if (unfinished)
    return {
      ok: false,
      error: `Enter an amount for ${unfinished.account}, or remove the line.`,
    };

  const { postings } = incomeAdapter.compile(
    {
      ...incomeAdapter.emptyFields({ defaultCurrency: income.currency }),
      amount: income.amount,
      from: income.account,
      receivedInto: paidInto.account,
      extraItems: deductions,
    },
    { defaultCurrency: income.currency }
  );
  // The adapter puts the account paid into first. The upcoming list and the
  // table below the form name an entry by its first posting, so the income
  // goes back where it was typed.
  const isIncomeLine = (posting: Posting) => posting.account === income.account;
  return {
    ok: true,
    postings: toSavedPostings([
      ...postings.filter(isIncomeLine),
      ...postings.filter((posting) => !isIncomeLine(posting)),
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
