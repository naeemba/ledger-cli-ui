'use client';

import { useState, useTransition } from 'react';
import { updateCommodityAction } from './actions';
import { Button } from '@/components/ui/button';
import type { CommodityRow } from '@/lib/commodities';
import type { DecimalsWarning as Warning } from '@/lib/commodities/usedDecimals';

type Props = {
  row: CommodityRow;
  warning: Warning;
  onRaised: () => void;
};

/**
 * The precision warning under a commodity row, with a one-click raise for rows
 * the block writer can rewrite. Raising is verified by ledger like any edit: a
 * transaction that only balanced because of the low precision makes ledger
 * reject it, and its error — naming that transaction — is shown here for the
 * owner to fix by hand.
 */
export default function DecimalsWarning({ row, warning, onRaised }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canRaise = row.editable && !row.opaque;

  const raise = () =>
    startTransition(async () => {
      const result = await updateCommodityAction({
        symbol: row.symbol,
        definition: {
          symbol: row.symbol,
          note: row.note,
          aliases: row.aliases,
          decimalPlaces: warning.target,
          nomarket: row.nomarket,
          isDefault: row.isDefault,
        },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      onRaised();
    });

  return (
    <tr className="border-b last:border-0">
      <td colSpan={6} className="pb-2">
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <span className="flex-1">{warning.message}</span>
          {canRaise && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={raise}
            >
              Raise to {warning.target}
            </Button>
          )}
        </div>
        {error && <p className="mt-1 text-destructive text-sm">{error}</p>}
      </td>
    </tr>
  );
}
