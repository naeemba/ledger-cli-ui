import AmountList from './AmountList';
import LedgerTotal from '@/components/LedgerTotal';

/**
 * The "Spent This Month" card's value: ledger's spent total, one line per
 * commodity it could not convert, and the fees beside it only when there are
 * any, matching the Notebook's split.
 */
const SpentThisMonth = ({
  spent,
  fees,
}: {
  spent: string[];
  fees: string[];
}) => (
  <span className="flex flex-col gap-1">
    <LedgerTotal lines={spent} />
    {fees.length > 0 && (
      <span className="text-xs font-normal text-muted-foreground">
        plus <AmountList lines={fees} /> cost of moving money
      </span>
    )}
  </span>
);

export default SpentThisMonth;
