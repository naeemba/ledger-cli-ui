'use client';

import { useId, useOptimistic, useState, useTransition } from 'react';
import { setNomarketAction } from './actions';
import { Label } from '@/components/ui/label';
import type { CommodityRow } from '@/lib/commodities';

type Props = {
  row: Pick<CommodityRow, 'file' | 'symbol' | 'nomarket'>;
  onChanged: () => void;
};

/**
 * The `nomarket` checkbox on a row declared outside definitions.ledger: it
 * adds or removes only that block's `nomarket` line, in its own file. Ledger
 * hides a nomarket commodity's price history, so unticking it is how a block
 * in price-db.ledger gets its history back.
 */
export default function NomarketToggle({ row, onChanged }: Props) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Shows the requested value until the refreshed row replaces it.
  const [checked, setChecked] = useOptimistic(row.nomarket);

  const toggle = (nomarket: boolean) =>
    startTransition(async () => {
      setChecked(nomarket);
      const result = await setNomarketAction({
        file: row.file,
        symbol: row.symbol,
        nomarket,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      startTransition(onChanged);
    });

  return (
    <div className="text-xs">
      <Label htmlFor={id} className="gap-1 text-xs font-normal">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={pending}
          onChange={(event) => toggle(event.target.checked)}
        />
        No market
      </Label>
      {error && <p className="mt-1 text-destructive">{error}</p>}
    </div>
  );
}
