import type { PostingRow } from './RecurringPostingLine';
import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import { incomeAdapter } from '@/features/transactions/entry/types/income';
import { isPositive } from '@/features/transactions/quickEntryKit';

type SavedPosting = { account: string; amount: string; currency: string };

export type CompiledRecurring =
  { ok: true; postings: SavedPosting[] } | { ok: false; error: string };

/** Whether the entry line, the form's first, books income. */
export const isIncomeEntry = (rows: PostingRow[]): boolean =>
  classifyAccount(rows[0]?.account.trim() ?? '') === 'income';

/**
 * The postings the form's lines save as. An income entry goes through the
 * guided income form's adapter, so the sign has one rule: the amount is typed
 * positive, the income account takes it negated and the account it is paid
 * into takes it as typed. That account's own amount field is not read; a line
 * after it is a deduction (tax, a fee) and what is left lands in the account.
 * Any other entry is saved as typed.
 */
export const compileRecurringPostings = (
  rows: PostingRow[]
): CompiledRecurring => {
  const lines = rows.map((row) => ({
    account: row.account.trim(),
    amount: row.amount.trim(),
    currency: row.currency.trim(),
  }));
  if (!isIncomeEntry(rows)) return { ok: true, postings: saved(lines) };

  const [income, paidInto, ...deductions] = lines;
  if (!isPositive(income.amount))
    return { ok: false, error: 'Enter the income as a positive amount.' };
  if (!paidInto?.account)
    return { ok: false, error: 'Pick the account it is paid into.' };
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
  return { ok: true, postings: saved(postings) };
};

const saved = (postings: readonly SavedPosting[]): SavedPosting[] =>
  postings
    .filter((posting) => posting.account)
    .map(({ account, amount, currency }) => ({
      account,
      amount,
      currency: amount ? currency : '',
    }));
