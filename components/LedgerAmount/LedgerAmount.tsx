'use client';

import { useDecimalMark } from '@/components/DecimalMark';
import { groupMagnitude, parseAmountParts } from '@/utils/amountParts';

/**
 * One amount as ledger rendered it, with its thousands grouped, a negative in
 * brackets, and coloured by its sign. `tone` replaces that colour, for a figure
 * whose meaning is not its sign (an expense is positive in ledger).
 */
const LedgerAmount = ({
  amount,
  withUnit,
  tone,
}: {
  amount: string | undefined | null;
  withUnit: boolean;
  tone?: string;
}) => {
  const journalMark = useDecimalMark();
  if (!amount?.trim()) {
    return <span className="text-muted-foreground">—</span>;
  }
  const { unit, magnitude, signed } = parseAmountParts(amount, journalMark);
  // No numeric token was found (e.g. a bare commodity word): show the text
  // rather than dropping it.
  const figure =
    magnitude === '' ? amount : groupMagnitude(magnitude, journalMark);
  const shownUnit = withUnit && magnitude !== '' ? unit : '';
  return (
    <span
      className={`font-medium ${tone ?? (signed < 0 ? 'text-negative' : 'text-positive')} tabular-nums`}
    >
      {shownUnit}&nbsp;{signed < 0 ? `(${figure})` : figure}
    </span>
  );
};

export default LedgerAmount;
