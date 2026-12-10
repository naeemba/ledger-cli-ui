import LedgerTotal from '@/components/LedgerTotal';
import { Card } from '@/components/ui/card';
import { rowAmounts } from '@/lib/balance/parse';
import type { PeriodicBalanceRow } from '@/lib/balance/parsePeriodic';
import Link from 'next/link';

/** The period's total, with a note when ledger could not convert all of it. */
export const PeriodicBalanceTotal = ({
  total,
  currency,
}: {
  total: PeriodicBalanceRow | null;
  currency: string;
}) => (
  <>
    <div className="text-2xl font-semibold tracking-tight">
      <LedgerTotal lines={total ? rowAmounts(total) : []} />
    </div>
    {total && !total.inBaseCurrency && (
      <div className="text-xs text-muted-foreground">
        No price to convert all of it to {currency}, shown in its own currency
      </div>
    )}
  </>
);

/**
 * Each account's spend in the period. An amount ledger found no price for
 * keeps its unit, so it is never read as the base currency, and a note says
 * why such accounts are missing from the chart.
 */
const PeriodicBalanceTable = ({
  rows,
  currency,
}: {
  rows: PeriodicBalanceRow[];
  currency: string;
}) => (
  <>
    <Card className="gap-0 overflow-hidden p-0">
      <table>
        <thead>
          <tr>
            <th>Account</th>
            <th className="text-right">Spend ({currency.toUpperCase()})</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={2}
                className="py-6 text-center text-muted-foreground"
              >
                No expenses in this period
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index}>
                <td>
                  <Link
                    className="block text-fg hover:text-accent-text"
                    href={`/accounts/${encodeURIComponent(row.account)}`}
                  >
                    {row.account}
                  </Link>
                </td>
                <td className="text-right">
                  <LedgerTotal
                    lines={rowAmounts(row)}
                    withUnit={!row.inBaseCurrency}
                  />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </Card>
    {rows.some((row) => !row.inBaseCurrency) && (
      <p className="text-xs text-muted-foreground">
        Accounts with spend that has no price in {currency} are not charted.
      </p>
    )}
  </>
);

export default PeriodicBalanceTable;
