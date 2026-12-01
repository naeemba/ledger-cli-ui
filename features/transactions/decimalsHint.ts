import { decimalPlaces } from './AmountInput.util';

/**
 * The entry hint for an amount typed with more decimals than its commodity is
 * set to show. A hint only: it counts typed digits (trailing zeros don't show,
 * so they don't count) and never rounds; ledger decides what the saved amount
 * displays as and whether the transaction balances.
 */
export const decimalsHint = (
  amount: string,
  currency: string,
  declaredDecimals: Record<string, number>
): string | null => {
  const declared = declaredDecimals[currency];
  if (declared === undefined) return null;
  const typed = decimalPlaces(amount.replace(/0+$/, ''));
  if (typed <= declared) return null;
  return `${currency} is set to show ${declared} decimal${declared === 1 ? '' : 's'}, so this will display rounded.`;
};
