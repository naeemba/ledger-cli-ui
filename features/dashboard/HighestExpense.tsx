import { Fragment } from 'react';
import type { HighestExpense as HighestExpenseData } from './Dashboard.utils';
import { rowAmounts } from '@/lib/balance/parse';
import formatAmount from '@/utils/formatAmount';

/**
 * The "Highest Expense This Month" card's value: the largest account ledger
 * converted to the base currency, then every account it could not, each with
 * all its amounts, so spending in an unpriced commodity never goes missing.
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
          <span>{formatAmount(top.amount, true)}</span>
        </>
      )}
      {unconverted.length > 0 && (
        <span className="flex flex-col text-xs font-normal text-muted-foreground">
          <span>Not ranked, no price to convert:</span>
          {unconverted.map((row) => (
            <span key={row.account} className="tabular-nums">
              {row.account}{' '}
              {rowAmounts(row).map((line, index) => (
                <Fragment key={line}>
                  {index > 0 && ', '}
                  {formatAmount(line, true)}
                </Fragment>
              ))}
            </span>
          ))}
        </span>
      )}
    </span>
  );
};

export default HighestExpense;
