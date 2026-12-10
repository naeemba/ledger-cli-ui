import LedgerTotal from '@/components/LedgerTotal';
import { rowAmounts } from '@/lib/balance/parse';
import type { PeriodicBalanceRow } from '@/lib/balance/parsePeriodic';

/** The period's total, with a note when ledger could not convert all of it. */
const PeriodicBalanceTotal = ({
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

export default PeriodicBalanceTotal;
