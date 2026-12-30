'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NomarketNote } from './NomarketNote';
import PageContainer from '@/components/PageContainer';
import { TableScroll } from '@/components/ui/table';
import type { PricePoint } from '@/lib/prices';
import type { NomarketDeclaration } from '@/lib/prices/nomarket';
import { normalizeCommoditySymbol } from '@/lib/prices/symbols';
import { quantityFormatter } from '@/utils/quantityFormatter';
import Link from 'next/link';

type Props = {
  symbol: string;
  points: PricePoint[];
  /** Where the journal marks the commodity `nomarket`, if it does. */
  nomarket?: NomarketDeclaration;
};

// Match the known-prices list, which renders the normalized quote (e.g. `$`
// becomes `USD`) so the same commodity reads identically on both pages.
const displayQuote = (raw: string): string =>
  raw ? (normalizeCommoditySymbol(raw) ?? raw) : raw;

export const PriceHistoryView = ({ symbol, points, nomarket }: Props) => {
  const quote = displayQuote(points.at(-1)?.quote ?? '');

  return (
    <PageContainer>
      <header className="space-y-1">
        <Link
          href="/prices"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Back to prices
        </Link>
        <h1 className="text-2xl font-semibold">{symbol} price history</h1>
      </header>

      {points.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Ledger has no price history for {symbol}.
          {nomarket && <NomarketNote files={nomarket.files} />}
        </p>
      ) : (
        <>
          <div className="h-72 w-full rounded-2xl border border-border bg-card p-4 shadow-sm">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={points}
                margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  className="stroke-border"
                />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} minTickGap={24} />
                <YAxis
                  tick={{ fontSize: 12 }}
                  width={72}
                  domain={['auto', 'auto']}
                  tickFormatter={(value) =>
                    quantityFormatter.format(value as number)
                  }
                />
                <Tooltip
                  formatter={(value) => [
                    `${quantityFormatter.format(value as number)} ${quote}`,
                    'Price',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="price"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <TableScroll bleed={false}>
              <table>
                <thead>
                  <tr>
                    <th>Date (UTC)</th>
                    <th className="text-right">Price</th>
                    <th>Quote</th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((point) => (
                    <tr key={`${point.date}-${point.price}`}>
                      <td className="whitespace-nowrap text-muted-foreground">
                        {point.date}
                      </td>
                      <td className="text-right tabular-nums whitespace-nowrap">
                        {quantityFormatter.format(point.price)}
                      </td>
                      <td className="whitespace-nowrap">
                        {displayQuote(point.quote)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </div>
        </>
      )}
    </PageContainer>
  );
};
