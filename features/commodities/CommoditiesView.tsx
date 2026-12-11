'use client';

import { Fragment, useState } from 'react';
import CommodityDialog, { type CommodityDialogMode } from './CommodityDialog';
import DecimalsWarning from './DecimalsWarning';
import NomarketToggle from './NomarketToggle';
import { Button } from '@/components/ui/button';
import { TableScroll } from '@/components/ui/table';
import type { CommodityRow } from '@/lib/commodities';
import { decimalsWarning } from '@/lib/commodities/usedDecimals';
import { useRouter } from 'next/navigation';

type UndefinedRow = { symbol: string; undefined: true };

type Props = {
  rows: CommodityRow[];
  observedSymbols: string[];
  /** Most decimals each commodity's postings use, from ledger. */
  usedDecimals: Record<string, number>;
  /** Symbols the user mapped as crypto; a new one defaults to 8 decimals. */
  cryptoSymbols: string[];
};

export default function CommoditiesView({
  rows,
  observedSymbols,
  usedDecimals,
  cryptoSymbols,
}: Props) {
  const router = useRouter();
  const [dialogMode, setDialogMode] = useState<CommodityDialogMode | null>(
    null
  );

  const knownSymbols = new Set(
    rows.flatMap((row) => [row.symbol, ...row.aliases])
  );
  const undefinedRows: UndefinedRow[] = observedSymbols
    .filter((symbol) => !knownSymbols.has(symbol))
    .map((symbol) => ({ symbol, undefined: true }));

  const closeDialog = () => setDialogMode(null);
  const onSaved = () => {
    closeDialog();
    router.refresh();
  };

  return (
    <>
      <TableScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="pb-2 pr-4 font-medium">Symbol</th>
              <th className="hidden pb-2 pr-4 font-medium sm:table-cell">
                Note
              </th>
              <th className="hidden pb-2 pr-4 font-medium sm:table-cell">
                Aliases
              </th>
              <th className="pb-2 pr-4 font-medium">Decimals</th>
              <th className="hidden pb-2 pr-4 font-medium sm:table-cell">
                Flags
              </th>
              <th className="pb-2 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const warning = decimalsWarning(
                row.symbol,
                row.decimalPlaces,
                usedDecimals[row.symbol]
              );
              return (
                <Fragment key={`${row.file}:${row.symbol}`}>
                  <tr className={warning ? '' : 'border-b last:border-0'}>
                    <td className="py-2 pr-4 font-mono font-medium">
                      {row.symbol}
                    </td>
                    <td className="hidden py-2 pr-4 sm:table-cell">
                      {row.note}
                    </td>
                    <td className="hidden py-2 pr-4 sm:table-cell">
                      {row.aliases.join(', ')}
                    </td>
                    <td className="py-2 pr-4">
                      {row.decimalPlaces == null ? '—' : row.decimalPlaces}
                    </td>
                    <td className="hidden py-2 pr-4 sm:table-cell">
                      <div className="flex gap-1">
                        {row.nomarket && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
                            nomarket
                          </span>
                        )}
                        {row.isDefault && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
                            default
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2">
                      {row.editable ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDialogMode(
                              row.opaque
                                ? { kind: 'edit-raw', row }
                                : { kind: 'edit', row }
                            )
                          }
                        >
                          {row.opaque ? 'Edit raw' : 'Edit'}
                        </Button>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <span className="text-muted-foreground text-xs">
                            defined in {row.file}
                          </span>
                          <NomarketToggle
                            row={row}
                            onChanged={() => router.refresh()}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                  {warning && (
                    <DecimalsWarning
                      row={row}
                      warning={warning}
                      onRaised={() => router.refresh()}
                    />
                  )}
                </Fragment>
              );
            })}
            {undefinedRows.map((row) => (
              <tr
                key={`undefined:${row.symbol}`}
                className="border-b last:border-0"
              >
                <td className="py-2 pr-4 font-mono font-medium">
                  {row.symbol}
                </td>
                <td className="hidden sm:table-cell" colSpan={2} />
                <td className="py-2 pr-4 text-muted-foreground">
                  No definition
                </td>
                <td className="hidden sm:table-cell" />
                <td className="py-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDialogMode({ kind: 'create', symbol: row.symbol })
                    }
                  >
                    Add definition
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>

      {dialogMode && (
        <CommodityDialog
          open={dialogMode !== null}
          onOpenChange={(next) => {
            if (!next) closeDialog();
          }}
          mode={dialogMode}
          cryptoSymbols={cryptoSymbols}
          onSaved={onSaved}
        />
      )}
    </>
  );
}
