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
  const acct = account.trim();
  const ccy = currency.trim();
  if (!acct) return '0';
  if (ccy !== '' && !isSafeLedgerArg(ccy)) return '0';
  try {
    const stdout = await runLedger(accountBalanceArgs(acct, ccy));
    return extractAccountBalance(stdout, acct);
  } catch {
    return '0';
  }
}
