'use client';

import { decimalsHint } from './decimalsHint';
import { useDeclaredDecimals } from '@/features/commodities/declaredDecimals';

/** Shown under an amount field whose amount has more decimals than its
 * commodity displays. */
export default function DecimalsHint({
  amount,
  currency,
  className,
}: {
  amount: string;
  currency: string;
  className?: string;
}) {
  const hint = decimalsHint(amount, currency, useDeclaredDecimals());
  if (!hint) return null;
  return (
    <span
      role="status"
      className={`text-xs text-amber-600 dark:text-amber-400 ${className ?? ''}`}
    >
      {hint}
    </span>
  );
}
