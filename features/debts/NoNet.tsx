import type { PersonDebt } from './parse';

type Reason = Extract<PersonDebt, { noNet: unknown }>['noNet'];

/**
 * Stands in for the net of a person whose debt is open but has no figure in the
 * base currency to show, and says why. Their balances are listed below it.
 */
export const NoNet = ({ base, reason }: { base: string; reason: Reason }) => (
  <span className="text-muted-foreground">
    {reason === 'unconverted'
      ? `Can't convert to ${base.toUpperCase()}: a currency below has no price`
      : `These balances net to zero in ${base.toUpperCase()}, but each currency is still open.`}
  </span>
);
