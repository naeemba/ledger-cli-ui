import NotebookEntryLine from './NotebookEntryLine';
import { type NotebookData, loadNotebook } from './loadNotebook';
import LedgerErrorCard from '@/components/LedgerErrorCard';
import PageContainer from '@/components/PageContainer';
import { directionClass } from '@/features/debts/parse';
import RegisterList from '@/features/transactions/row/RegisterList';
import { createLogger } from '@/lib/log';
import formatAmount from '@/utils/formatAmount';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';

const log = createLogger('notebook');

const label =
  'text-xs font-medium uppercase tracking-wider text-muted-foreground';
const tile =
  'flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-sm';

// A ledger total, one line per commodity it could not convert.
const Total = ({ lines }: { lines: string[] }) => (
  <span className="text-lg font-semibold tabular-nums">
    {lines.length === 0
      ? formatAmount(null, true)
      : lines.map((line) => (
          <span key={line} className="block">
            {formatAmount(line, true)}
          </span>
        ))}
  </span>
);

const Numbers = ({ data }: { data: NotebookData }) => (
  <section
    aria-label="This month in numbers"
    className="grid gap-2 sm:grid-cols-3"
  >
    <details className={`${tile} group`}>
      <summary className="flex cursor-pointer list-none flex-col gap-1">
        <span className={label}>Spent this month</span>
        <Total lines={data.spent} />
        <span className="text-xs text-muted-foreground group-open:hidden">
          By category ›
        </span>
      </summary>
      <ul className="mt-2 flex flex-col gap-1 text-sm">
        {data.byCategory.length === 0 && (
          <li className="text-muted-foreground">Nothing spent yet.</li>
        )}
        {data.byCategory.map((row) => (
          <li key={row.account} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{row.account}</span>
            <span className="shrink-0">{formatAmount(row.amount, true)}</span>
          </li>
        ))}
      </ul>
    </details>
    <Link href="/monthly-check" className={`${tile} hover:bg-accent`}>
      <span className={label}>Cost of moving money</span>
      <Total lines={data.fees} />
    </Link>
    <Link href="/debts" className={`${tile} hover:bg-accent`}>
      <span className={label}>People</span>
      {data.people ? (
        <span className="text-lg font-semibold tabular-nums">
          <span
            className={`block text-xs font-normal ${directionClass(data.people.direction)}`}
          >
            {data.people.direction === 'owes-you'
              ? 'owed to you, net'
              : 'you owe, net'}
          </span>
          {formatAmount(data.people.amount, true)}
        </span>
      ) : (
        <span className="text-lg font-semibold">All settled</span>
      )}
    </Link>
  </section>
);

/**
 * The signed-in home: write what you spent, see this month. Every number and
 * row comes from ledger (loadNotebook); this file only lays them out.
 */
const Notebook = async () => {
  let data: NotebookData;
  try {
    data = await loadNotebook();
  } catch (error) {
    unstable_rethrow(error);
    log.error({ err: error }, 'failed to load notebook');
    return <LedgerErrorCard what="this month" />;
  }
  return (
    <PageContainer>
      <h1 className="sr-only">Notebook</h1>
      <NotebookEntryLine
        accounts={data.accounts}
        base={data.base}
        chips={data.chips}
        paidFrom={data.paidFrom}
      />
      <Numbers data={data} />
      <section
        aria-label="This month's entries"
        className="flex flex-col gap-2"
      >
        <h2 className={label}>This month</h2>
        <RegisterList views={data.entries} />
      </section>
    </PageContainer>
  );
};

export default Notebook;
