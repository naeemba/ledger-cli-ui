'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  getFixBalancePreview,
  type FixBalancePreviewResult,
} from '../actions/getFixBalancePreview';
import { UnbookableGapWarning } from '@/features/monthlyCheck/UnbookableGapWarning';

type Props = {
  account: string;
  targetAmount: string;
  targetCurrency: string;
  /** The fix's date, which decides its place in the journal. */
  date: string;
  /** The saved entry being edited, which the figures leave out. */
  editedUid?: string;
};

/**
 * The account's balance ahead of a fix and the adjustment it would book, both
 * read by ledger in the account's own commodities, so the line shows what the
 * balance assignment changes. Shared by the full-page and quick forms.
 */
export function FixBalancePreviewLine({
  account,
  targetAmount,
  targetCurrency,
  date,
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
  const key = [
    trimmedAccount,
    targetAmount,
    targetCurrency,
    date,
    editedUid,
  ].join('|');

  useEffect(() => {
    // Bumped even with nothing to read, so a reply still in flight is dropped.
    const id = ++requestId.current;
    if (!trimmedAccount || !date) return;
    const timer = setTimeout(() => {
      void getFixBalancePreview({
        account: trimmedAccount,
        targetAmount,
        targetCurrency,
        date,
        editedUid,
      }).then(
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
  }, [key, trimmedAccount, targetAmount, targetCurrency, date, editedUid]);

  const preview = stored?.key === key ? stored.result : null;
  if (preview === null || preview === 'failed') {
    return (
      <div className="text-xs text-muted-foreground">
        {!trimmedAccount
          ? 'Enter an account to see its balance.'
          : !date
            ? 'Enter a date to see the balance on it.'
            : preview === 'failed'
              ? "Couldn't read the balance."
              : 'Reading the balance…'}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
      <div>
        Balance on {date}
        {editedUid && ', without this entry'}: {preview.before.join(', ')}
        {preview.adjustment !== null && !preview.unbookable && (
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
      {preview.unbookable && <UnbookableGapWarning gap={preview.unbookable} />}
    </div>
  );
}
