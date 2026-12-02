'use client';

import { useState, useTransition } from 'react';
import { raiseDecimalsAction } from './actions';
import { forgetDeclaredDecimals } from './declaredDecimals';
import { Button } from '@/components/ui/button';
import type { CommodityRow } from '@/lib/commodities';
import type { DecimalsWarning as Warning } from '@/lib/commodities/usedDecimals';

type Props = {
  row: Pick<CommodityRow, 'file' | 'symbol' | 'formatLine'>;
  warning: Warning;
  onRaised: () => void;
};

/**
 * The precision warning under a commodity row, with a one-click raise that
 * rewrites the row's `format` line in whichever file declares it. Offered
 * only when the block has exactly one format line to rewrite. Raising is
 * verified by ledger like any edit: a transaction that only balanced because
 * of the low precision makes ledger reject it, and its error — naming that
 * transaction — is shown here for the owner to fix by hand.
 */
export default function DecimalsWarning({ row, warning, onRaised }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const raise = () =>
    startTransition(async () => {
      const result = await raiseDecimalsAction({
        file: row.file,
        symbol: row.symbol,
        decimalPlaces: warning.target,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      forgetDeclaredDecimals();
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
          {row.formatLine !== null && (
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
