import AmountList from './AmountList';
import type { HighestExpenseData } from './Dashboard.utils';
import LedgerAmount from '@/components/LedgerAmount';
import { rowAmounts } from '@/lib/balance/parse';

const UNRANKED_SHOWN = 3;

/**
 * The "Highest Expense This Month" card's value: the largest account ledger
 * converted to the base currency, then the accounts it could not, each with
 * all its amounts, so spending in an unpriced commodity never goes missing.
 * Past UNRANKED_SHOWN accounts the rest collapse to a count; the card's
 * "More details" link to the month's balance shows every amount.
 */
const HighestExpense = ({ top, unconverted }: HighestExpenseData) => {
  if (!top && unconverted.length === 0) {
    return (
      <span className="text-base font-normal text-muted-foreground">
        No expenses this month
      </span>
    );
  }
  return (
    <span className="flex flex-col gap-1">
      {top && (
        <>
          <span className="text-base font-medium text-muted-foreground">
            {top.account}
          </span>
          <span>
            <LedgerAmount amount={top.amount} withUnit />
          </span>
        </>
      )}
      {unconverted.length > 0 && (
        <span className="flex flex-col text-xs font-normal text-muted-foreground">
          <span>Not ranked, no price to convert:</span>
          {unconverted.slice(0, UNRANKED_SHOWN).map((row) => (
            <span key={row.account} className="tabular-nums">
              {row.account} <AmountList lines={rowAmounts(row)} />
            </span>
          ))}
          {unconverted.length > UNRANKED_SHOWN && (
            <span>and {unconverted.length - UNRANKED_SHOWN} more</span>
          )}
        </span>
      )}
    </span>
  );
};

export default HighestExpense;
