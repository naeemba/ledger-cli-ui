import { type DebtAmount, directionClass } from './parse';

/**
 * A person's balance per commodity as ledger booked it (no base conversion),
 * one line each, colored by who owes whom.
 */
export const NativeBalances = ({ balances }: { balances: DebtAmount[] }) => (
  <div className="flex flex-col tabular-nums">
    {balances.map((balance) => (
      <span
        key={balance.commodity}
        className={directionClass(balance.direction)}
      >
        {balance.direction === 'owes-you' ? 'owes you' : 'you owe'}{' '}
        {balance.amount}
      </span>
    ))}
  </div>
);

/**
 * Shown when one person holds more than one currency: most often a debt in one
 * currency and its repayment in another, entered as two unrelated amounts, so
 * the base-converted net reads as a debt although the two are square.
 */
export const SeveralCurrenciesNote = ({
  balances,
}: {
  balances: DebtAmount[];
}) =>
  balances.length > 1 ? (
    <p className="text-xs text-muted-foreground">
      Balances in several currencies. If a repayment was entered in a different
      currency than the debt, use Settle up with the paid-in-another-currency
      amount to fix it.
    </p>
  ) : null;
