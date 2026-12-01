'use client';

import { useEffect, useState } from 'react';
import { decimalsHint } from './decimalsHint';
import { listDeclaredDecimalsAction } from '@/features/commodities/actions';

// Fetched once and shared by every amount field; dropped when a commodity is
// saved, so the next form sees the new decimals.
let declaredDecimals: Promise<Record<string, number>> | null = null;

export const forgetDeclaredDecimals = () => {
  declaredDecimals = null;
};

const useDeclaredDecimals = (): Record<string, number> => {
  const [declared, setDeclared] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    declaredDecimals ??= listDeclaredDecimalsAction().catch(() => ({}));
    void declaredDecimals.then((value) => {
      if (live) setDeclared(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return declared;
};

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
