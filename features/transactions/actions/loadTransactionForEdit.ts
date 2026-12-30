'use server';

import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import {
  unreadableEntryOf,
  type UnreadableEntry,
} from '@/lib/journal/unreadableEntry';
import { getAvailableCurrencies, getCommodityAliasMap } from '@/lib/settings';
import type { TransactionJSON } from '@/lib/transactions/model';
import {
  getAccountSuggestions,
  getPayeeSuggestions,
} from '@/lib/transactions/suggestions';

export type LoadTransactionForEditResult =
  | {
      ok: true;
      draft: TransactionJSON;
      fingerprint: string;
      accounts: string[];
      payees: string[];
      defaultCurrency: string;
      currencies: string[];
      usesDecimalComma: boolean;
      /**
       * Set only when a line of the entry does not parse, or parses to another
       * number. The parsed draft leaves that line out or misreads it, so the
       * dialog keeps it out of the forms and names the line.
       */
      unreadable?: UnreadableEntry;
    }
  | { ok: false };

export type LoadedTransaction = Extract<
  LoadTransactionForEditResult,
  { ok: true }
>;

export async function loadTransactionForEditAction(
  uid: string
): Promise<LoadTransactionForEditResult> {
  const user = await requireUser();
  const transaction = await journalService.findTransaction(user.id, uid);
  if (!transaction) return { ok: false };

  const [
    { currencies, base: defaultCurrency },
    aliasMap,
    accounts,
    payees,
    usesDecimalComma,
  ] = await Promise.all([
    getAvailableCurrencies(),
    getCommodityAliasMap(),
    getAccountSuggestions(),
    getPayeeSuggestions(),
    journalService.usesDecimalComma(user.id),
  ]);

  // Carry the parser's canonical fingerprint through unchanged — the concurrency
  // guard in editTransaction recomputes and compares this exact value.
  return {
    ok: true,
    draft: transaction
      .withCommodityNames(aliasMap)
      .withDefaultCurrency(defaultCurrency)
      .toWire('edit'),
    fingerprint: transaction.fingerprint ?? '',
    accounts,
    payees,
    defaultCurrency,
    currencies,
    usesDecimalComma,
    unreadable: unreadableEntryOf(transaction, usesDecimalComma),
  };
}
