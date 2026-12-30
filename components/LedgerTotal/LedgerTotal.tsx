import LedgerAmount from '@/components/LedgerAmount';

/**
 * A ledger total, one line per commodity it could not convert. It carries no
 * size of its own: each caller passes the classes its page styles totals with.
 * `withUnit={false}` drops the unit, for a total its column already names.
 * `tone` colours every line alike instead of by its sign.
 */
const LedgerTotal = ({
  lines,
  className = '',
  withUnit = true,
  tone,
}: {
  lines: string[];
  className?: string;
  withUnit?: boolean;
  tone?: string;
}) => (
  <span className={`${className} tabular-nums`}>
    {lines.length === 0 ? (
      <LedgerAmount amount={null} withUnit={withUnit} />
    ) : (
      lines.map((line) => (
        <span key={line} className="block">
          <LedgerAmount amount={line} withUnit={withUnit} tone={tone} />
        </span>
      ))
    )}
  </span>
);

export default LedgerTotal;
