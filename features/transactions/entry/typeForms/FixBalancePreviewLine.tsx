'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  getFixBalancePreview,
  type FixBalancePreviewResult,
} from '../actions/getFixBalancePreview';

type Props = {
  account: string;
  targetAmount: string;
  targetCurrency: string;
  /** The saved entry being edited, which the figures leave out. */
  editedUid?: string;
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
  editedUid,
}: Props): React.JSX.Element {
  // A reply is kept with the inputs it was read for, so it is never shown
  // under an account or target it does not belong to.
  const [stored, setStored] = useState<{
    key: string;
    result: FixBalancePreviewResult;
  } | null>(null);
  const requestId = useRef(0);
  const trimmedAccount = account.trim();
  const key = [trimmedAccount, targetAmount, targetCurrency, editedUid].join(
    '|'
  );

  useEffect(() => {
    // Bumped even with no account, so a reply still in flight is dropped.
    const id = ++requestId.current;
    if (!trimmedAccount) return;
    const timer = setTimeout(() => {
      void getFixBalancePreview(
        trimmedAccount,
        targetAmount,
        targetCurrency,
        editedUid
      ).then(
        (result) => {
          if (id === requestId.current) setStored({ key, result });
        },
        // The call itself failed (offline, or a redeploy dropped the action).
        () => {
          if (id === requestId.current) setStored({ key, result: 'failed' });
        }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [key, trimmedAccount, targetAmount, targetCurrency, editedUid]);

  const preview = stored?.key === key ? stored.result : null;
  if (!trimmedAccount || preview === null || preview === 'failed') {
    return (
      <div className="text-xs text-muted-foreground">
        {!trimmedAccount
          ? 'Enter an account to see its current balance.'
          : preview === 'failed'
            ? "Couldn't read the balance."
            : 'Reading the balance…'}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
      <div>
        {editedUid ? 'Now, without this entry' : 'Now'}:{' '}
        {preview.now.join(', ')}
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
