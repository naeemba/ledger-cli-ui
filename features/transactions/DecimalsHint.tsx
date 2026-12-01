'use client';

import { useEffect, useState } from 'react';
import { decimalsHint } from './decimalsHint';
import { listDeclaredDecimalsAction } from '@/features/commodities/actions';

// One fetch per open form, shared by its amount fields. Dropped when the last
// field unmounts, so a form opened after raising a commodity's decimals on the
// Currencies page sees the new value.
let declaredDecimals: Promise<Record<string, number>> | null = null;
let mountedHints = 0;

const useDeclaredDecimals = (): Record<string, number> => {
  const [declared, setDeclared] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    mountedHints += 1;
    declaredDecimals ??= listDeclaredDecimalsAction().catch(() => ({}));
    void declaredDecimals.then((value) => {
      if (live) setDeclared(value);
    });
    return () => {
      live = false;
      mountedHints -= 1;
      if (mountedHints === 0) declaredDecimals = null;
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
