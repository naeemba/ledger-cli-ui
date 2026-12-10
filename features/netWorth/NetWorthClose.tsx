import LedgerTotal from '@/components/LedgerTotal';
import type { NetWorthRow } from '@/lib/netWorth/parse';
import { totalLines } from '@/utils/totalLines';

/**
 * A month's net worth as ledger rendered it, every amount with its unit, and
 * a note when ledger had no price to convert all of it. A dash with no row.
 */
const NetWorthClose = ({
  row,
  className,
}: {
  row: NetWorthRow | undefined;
  className?: string;
}) => (
  <span className="flex flex-col gap-1">
    <LedgerTotal lines={totalLines(row?.amount ?? '')} className={className} />
    {row?.value === null && (
      <span className="text-xs font-normal text-muted-foreground">
        no price to convert all of it
      </span>
    )}
  </span>
);

/** Says why the chart has gaps, when any of `rows` ledger could not convert. */
export const UnchartedMonthsNote = ({
  rows,
  currency,
}: {
  rows: NetWorthRow[];
  currency: string;
}) =>
  rows.some((row) => row.value === null) ? (
    <p className="text-xs text-muted-foreground">
      Months holding a currency with no price in {currency.toUpperCase()} are
      not charted.
    </p>
  ) : null;

export default NetWorthClose;
