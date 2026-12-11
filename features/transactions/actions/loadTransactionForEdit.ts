'use server';

import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import { unreadableLines } from '@/lib/journal/unreadableLines';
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
      /**
       * The entry's journal text, set only when a line of it does not parse.
       * The parsed draft leaves that line out, so the dialog shows this text
       * in Raw instead of a form that would save the entry without it.
       */
      unreadableText?: string;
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

  const [{ currencies, base: defaultCurrency }, aliasMap, accounts, payees] =
    await Promise.all([
      getAvailableCurrencies(),
      getCommodityAliasMap(),
      getAccountSuggestions(),
      getPayeeSuggestions(),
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
    ...(unreadableLines(transaction.rawBlock).length > 0
      ? { unreadableText: transaction.rawBlock }
      : {}),
  };
}
