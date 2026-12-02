import { type DebtAmount, directionClass, directionLabel } from './parse';

/**
 * A person's balance per commodity as ledger booked it (no base conversion),
 * one line each, colored by who owes whom.
 */
export const NativeBalances = ({ balances }: { balances: DebtAmount[] }) => (
  <div className="flex flex-col tabular-nums">
    {balances.map((balance) => (
      <span
        key={balance.commodity}
        className={`whitespace-nowrap ${directionClass(balance.direction)}`}
      >
        {directionLabel(balance.direction)} {balance.amount}
      </span>
    ))}
  </div>
);
