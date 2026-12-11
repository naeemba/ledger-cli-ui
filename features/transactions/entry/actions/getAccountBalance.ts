'use server';

import {
  accountBalanceArgs,
  extractAccountBalance,
  isSafeLedgerArg,
} from '../typeForms/fixBalancePreview';
import runLedger from '@/utils/runLedger';

export async function getAccountBalance(
  account: string,
  currency: string
): Promise<string> {
  const trimmedAccount = account.trim();
  const trimmedCurrency = currency.trim();
  if (!trimmedAccount) return '0';
  if (trimmedCurrency !== '' && !isSafeLedgerArg(trimmedCurrency)) return '0';
  try {
    const stdout = await runLedger(
      accountBalanceArgs(trimmedAccount, trimmedCurrency)
    );
    return extractAccountBalance(stdout, trimmedAccount);
  } catch {
    return '0';
  }
}
