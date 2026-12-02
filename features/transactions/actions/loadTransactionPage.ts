'use server';

import { type TransactionFilters } from '../applyTransactionFilters';
import { loadRowAmounts, withRowAmounts } from '../ledgerRowAmounts';
import { loadJournalTransactions } from '../loadJournalTransactions';
import { pageTransactions, type TransactionPage } from '../pageTransactions';
import { requireUser } from '@/lib/auth/require-user';

export async function loadTransactionPageAction(input: {
  filters: TransactionFilters;
  offset: number;
  limit: number;
}): Promise<TransactionPage> {
  const user = await requireUser();
  const [all, amounts] = await Promise.all([
    loadJournalTransactions(user.id),
    loadRowAmounts(),
  ]);
  const page = pageTransactions(all, input.filters, input.offset, input.limit);
  return { ...page, rows: withRowAmounts(page.rows, amounts) };
}
