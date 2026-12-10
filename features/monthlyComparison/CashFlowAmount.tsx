import LedgerTotal from '@/components/LedgerTotal';
import type { CashFlowFigure } from '@/lib/monthly/parse';

/**
 * A Cash Flow figure as ledger printed it, one line per commodity. The unit
 * shows on a figure ledger could not convert wholly, with a note saying so,
 * and on every figure when `withUnit` is set, for a place no column names
 * the currency. Net takes the colour of its sign; income and expenses take
 * `tone`, since ledger prints an expense as a positive amount.
 */
const CashFlowAmount = ({
  figure,
  tone,
  withUnit = !figure.inBaseCurrency,
}: {
  figure: CashFlowFigure;
  tone?: 'text-positive' | 'text-negative';
  withUnit?: boolean;
}) => (
  <>
    <LedgerTotal lines={figure.lines} withUnit={withUnit} tone={tone} />
    {!figure.inBaseCurrency && (
      <span className="block text-xs font-normal text-muted-foreground">
        no price to convert all of it
      </span>
    )}
  </>
);

export default CashFlowAmount;
