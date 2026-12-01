import formatAmount from '@/utils/formatAmount';

/** A ledger total, one line per commodity it could not convert. */
const NotebookTotal = ({
  lines,
  className = 'text-lg font-semibold',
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

export default NotebookTotal;
