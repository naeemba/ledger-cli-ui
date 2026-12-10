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

export default NetWorthClose;
