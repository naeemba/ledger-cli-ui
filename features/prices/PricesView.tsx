'use client';

import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import Combobox from '@/components/Combobox/Combobox';
import CommodityCombobox from '@/components/CommodityCombobox';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';
import type { ManualPrice } from '@/db/schema';
import { upsertMappingAction } from '@/features/currencies/actions';
import {
  addManualPricesAction,
  deleteManualPriceAction,
  type PriceActionState,
} from '@/features/prices/actions';
import { ratePreview } from '@/features/prices/format.util';
import { useIsClient } from '@/hooks/useIsClient';
import { browserUtcOffsetMinutes } from '@/lib/prices/manualSchema';
import { toISODate } from '@/utils/date';
import {
  formatLedgerInstant,
  formatLocalInstant,
} from '@/utils/formatDateCore';
import { quantityFormatter } from '@/utils/quantityFormatter';

type Row = { symbol: string; price: string };

type Props = {
  prices: ManualPrice[];
  commodities: string[];
  baseCurrency: string;
};

export const PricesView = ({ prices, commodities, baseCurrency }: Props) => {
  const [state, formAction, isPending] = useActionState<
    PriceActionState,
    FormData
  >(addManualPricesAction, { ok: false });

  const [date, setDate] = useState(() => toISODate(new Date()));
  const [time, setTime] = useState('');
  const [quote, setQuote] = useState(baseCurrency);
  // Off: "1 commodity = rate quote". On: "1 quote = rate commodity".
  const [inverted, setInverted] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ symbol: '', price: '' }]);
  // "1 from = rate × to": which side of the rate the commodity sits on.
  const sides = (symbol: string): [string, string] =>
    inverted ? [quote, symbol] : [symbol, quote];
  const [readFrom, readTo] = sides('commodity').map((side) => side || 'quote');

  // History times are shown in the browser's time zone, which the server
  // render cannot know: it and hydration show UTC.
  const inBrowser = useIsClient();
  const formatWhen = inBrowser ? formatLocalInstant : formatLedgerInstant;

  const [isDeleting, startDelete] = useTransition();
  const [, startPersist] = useTransition();
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDelete = (id: number) => {
    setDeleteError(null);
    setDeletingId(id);
    startDelete(async () => {
      const result = await deleteManualPriceAction(id);
      setDeletingId(null);
      if (!result.ok) setDeleteError(result.message);
    });
  };

  const updateRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => setRows((rs) => [...rs, { symbol: '', price: '' }]);
  const removeRow = (i: number) =>
    setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs));

  const draft = JSON.stringify({
    date,
    time: time || undefined,
    utcOffsetMinutes: browserUtcOffsetMinutes(date, time),
    quote,
    inverted,
    rows: rows
      .filter((r) => r.symbol.trim() && r.price.trim())
      .map((r) => ({ symbol: r.symbol.trim(), price: Number(r.price) })),
  });

  return (
    <div className="space-y-8">
      <form action={formAction} className="space-y-4 rounded-lg border p-4">
        <input type="hidden" name="draft" value={draft} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="price-date">Date</Label>
            <Input
              id="price-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="price-time">Time (optional)</Label>
            <Input
              id="price-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="price-quote">
              {inverted ? 'Priced per 1' : 'Quote currency'}
            </Label>
            <Combobox
              id="price-quote"
              value={quote}
              onChange={setQuote}
              options={commodities}
              placeholder="USD"
              allowFreeText
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            Rates read: 1 {readFrom} = rate × {readTo}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={inverted}
            onClick={() => setInverted((on) => !on)}
          >
            <ArrowLeftRight className="h-4 w-4" />
            Flip
          </Button>
        </div>

        <div className="space-y-2">
          {rows.map((row, i) => {
            const symbol = row.symbol.trim();
            const [from, to] = sides(symbol);
            const preview = ratePreview(from, row.price, to);
            return (
              <div key={i} className="space-y-1">
                <div className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-end sm:rounded-none sm:border-0 sm:p-0">
                  <div className="flex-1 space-y-1">
                    {i === 0 && (
                      <Label htmlFor="price-commodity-0">Commodity</Label>
                    )}
                    <CommodityCombobox
                      id={`price-commodity-${i}`}
                      // Only the first row shows the label; every row reads it.
                      aria-label="Commodity"
                      value={row.symbol}
                      onSelect={(suggestion) => {
                        updateRow(i, { symbol: suggestion.symbol });
                        startPersist(
                          () =>
                            void upsertMappingAction({
                              symbol: suggestion.symbol,
                              kind: suggestion.kind,
                              providerId: suggestion.providerId,
                            })
                        );
                      }}
                      onFreeText={(raw) =>
                        updateRow(i, { symbol: raw.toUpperCase() })
                      }
                    />
                  </div>
                  <div className="flex items-end gap-2 sm:contents">
                    <div className="flex-1 space-y-1">
                      {i === 0 && <Label htmlFor={`price-${i}`}>Rate</Label>}
                      <Input
                        id={`price-${i}`}
                        // Only the first row shows the label; every row reads it.
                        aria-label="Rate"
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        value={row.price}
                        onChange={(e) =>
                          updateRow(i, { price: e.target.value })
                        }
                        placeholder={inverted ? '301644' : '0.0000033'}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove row"
                      onClick={() => removeRow(i)}
                      disabled={rows.length === 1}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {preview && (
                  <p className="text-muted-foreground text-sm tabular-nums">
                    {preview}
                  </p>
                )}
              </div>
            );
          })}
          <Button type="button" variant="outline" size="sm" onClick={addRow}>
            Add another commodity
          </Button>
        </div>

        {state.formError && (
          <p className="text-destructive text-sm">{state.formError}</p>
        )}
        {state.ok && <p className="text-sm text-green-600">Prices saved.</p>}

        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save prices'}
        </Button>
      </form>

      <section className="space-y-2">
        <h2 className="text-lg font-medium">History</h2>
        {deleteError && (
          <p className="text-destructive text-sm">{deleteError}</p>
        )}
        {prices.length === 0 ? (
          <p className="text-muted-foreground text-sm">No manual prices yet.</p>
        ) : (
          <TableScroll>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground text-left">
                  <th className="py-1 whitespace-nowrap">When</th>
                  <th>Rate</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {prices.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-1 whitespace-nowrap">
                      {formatWhen(new Date(p.pricedAt))}
                    </td>
                    <td className="tabular-nums whitespace-nowrap">
                      1 {p.symbol} = {quantityFormatter.format(p.price)}{' '}
                      {p.quote}
                    </td>
                    <td className="text-right">
                      <ConfirmDialog
                        title="Delete this rate?"
                        description={`1 ${p.symbol} = ${quantityFormatter.format(p.price)} ${p.quote}, set ${formatWhen(new Date(p.pricedAt))}. Any value worked out with it will change.`}
                        confirmLabel="Delete"
                        onConfirm={() => handleDelete(p.id)}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${p.symbol} rate`}
                          disabled={isDeleting && deletingId === p.id}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </ConfirmDialog>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    </div>
  );
};
