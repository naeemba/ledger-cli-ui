import type { NetWorthRow } from '@/lib/netWorth/parse';

/** Says why the chart has gaps, when any of `rows` ledger could not convert. */
const UnchartedMonthsNote = ({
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

export default UnchartedMonthsNote;
