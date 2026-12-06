import formatAmount from '@/utils/formatAmount';

/**
 * A ledger total, one line per commodity it could not convert. It carries no
 * size of its own: each caller passes the classes its page styles totals with.
 */
const LedgerTotal = ({
  lines,
  className = '',
}: {
  lines: string[];
  className?: string;
}) => (
  <span className={`${className} tabular-nums`}>
    {lines.length === 0
      ? formatAmount(null, true)
      : lines.map((line) => (
          <span key={line} className="block">
            {formatAmount(line, true)}
          </span>
        ))}
  </span>
);

export default LedgerTotal;
