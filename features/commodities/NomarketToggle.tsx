'use client';

import { useState, useTransition } from 'react';
import { setNomarketAction } from './actions';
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
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = `nomarket-${row.file}-${row.symbol}`;

  const toggle = (nomarket: boolean) =>
    startTransition(async () => {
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
      onChanged();
    });

  return (
    <div className="text-xs">
      <label htmlFor={id} className="flex items-center gap-1">
        <input
          id={id}
          type="checkbox"
          checked={row.nomarket}
          disabled={pending}
          onChange={(event) => toggle(event.target.checked)}
        />
        No market
      </label>
      {error && <p className="mt-1 text-destructive">{error}</p>}
    </div>
  );
}
