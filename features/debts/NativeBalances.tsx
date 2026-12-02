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

/**
 * Stands in for the net when ledger cannot convert a person's balance to the
 * base currency: says so rather than show a figure ledger did not produce.
 */
export const UnconvertedNet = ({ base }: { base: string }) => (
  <span className="text-muted-foreground">
    Can&apos;t convert to {base.toUpperCase()}: a currency below has no price
  </span>
);
