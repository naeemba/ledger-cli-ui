import { quantityFormatter } from '@/utils/quantityFormatter';

/**
 * "1 KIRT = 301,644 USDT · 1 USDT = 0.0000033 KIRT" for the row being typed,
 * so which way round the number goes cannot be missed. The second half divides
 * in the browser: a per-keystroke hint only (CLAUDE.md), never saved. What is
 * saved is the typed rate, and ledger inverts it.
 */
export const ratePreview = (
  from: string,
  rate: string,
  to: string
): string | null => {
  const value = Number(rate);
  if (!from || !to || !(value > 0)) return null;
  return `1 ${from} = ${quantityFormatter.format(value)} ${to}  ·  1 ${to} = ${quantityFormatter.format(1 / value)} ${from}`;
};
