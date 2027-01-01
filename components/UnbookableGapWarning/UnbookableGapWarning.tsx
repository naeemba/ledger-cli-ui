import { Alert } from '@/components/ui/alert';
import {
  formatLedgerAmount,
  type LedgerAmount,
} from '@/lib/balance/ledgerAmounts';

/** Says how far off a typed balance is when ledger would book nothing for it. */
export default function UnbookableGapWarning({
  gap,
}: {
  gap: LedgerAmount;
}): React.JSX.Element {
  return (
    <Alert variant="warning">
      {gap.account} is off by {formatLedgerAmount(gap)}. {gap.commodity} shows
      too few decimals to book that, so a save leaves it out. Raise the decimals
      of {gap.commodity} on the Currencies page first to book it.
    </Alert>
  );
}
