'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getFixBalancePreview } from '../actions/getFixBalancePreview';
import type { FixBalancePreview } from './fixBalancePreview';

type Props = {
  account: string;
  targetAmount: string;
  targetCurrency: string;
};

/**
 * The account's balance now and the adjustment a fix would book, both read
 * by ledger in the account's own commodities, so the line shows what the
 * balance assignment changes. Shared by the full-page and quick forms.
 */
export function FixBalancePreviewLine({
  account,
  targetAmount,
  targetCurrency,
}: Props): React.JSX.Element {
  const [preview, setPreview] = useState<FixBalancePreview | null>(null);
  const requestId = useRef(0);
  const trimmedAccount = account.trim();

  useEffect(() => {
    // Bumped even with no account, so a reply still in flight is dropped.
    const id = ++requestId.current;
    if (!trimmedAccount) return;
    const timer = setTimeout(() => {
      void getFixBalancePreview(
        trimmedAccount,
        targetAmount,
        targetCurrency
      ).then((next) => {
        if (id === requestId.current) setPreview(next);
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [trimmedAccount, targetAmount, targetCurrency]);

  if (!trimmedAccount || preview === null) {
    return (
      <div className="text-xs text-muted-foreground">
        {trimmedAccount
          ? 'Reading the balance…'
          : 'Enter an account to see its current balance.'}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
      <div>
        Now: {preview.now.join(', ')}
        {preview.adjustment !== null && (
          <span className="ml-2">
            · Implied adjustment: {preview.adjustment}
          </span>
        )}
      </div>
      {preview.children !== null && (
        <div>
          Children hold {preview.children} more; this fixes {trimmedAccount}
          &apos;s own postings only.
        </div>
      )}
    </div>
  );
}
