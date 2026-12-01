import NotebookTotal from './NotebookTotal';
import type { NotebookData } from './loadNotebook';
import { directionClass } from '@/features/debts/parse';
import Link from 'next/link';

export const label =
  'text-xs font-medium uppercase tracking-wider text-muted-foreground';
const tile =
  'flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 shadow-sm';
const linkTile = `${tile} hover:bg-accent`;

// What a number that failed to load shows: the way to its own page.
const Unavailable = ({ page }: { page: string }) => (
  <span className="text-sm text-muted-foreground">
    Could not load. See {page} ›
  </span>
);

const People = ({ people }: { people: NotebookData['people'] }) => {
  if (!people) return <Unavailable page="Debts" />;
  if (people.lines.length > 0)
    return (
      <>
        <span className="text-xs text-muted-foreground">
          net, in several currencies
        </span>
        <NotebookTotal lines={people.lines} />
      </>
    );
  if (!people.net)
    return <span className="text-lg font-semibold">All settled</span>;
  return (
    <>
      <span className={`text-xs ${directionClass(people.net.direction)}`}>
        {people.net.direction === 'owes-you'
          ? 'owed to you, net'
          : 'you owe, net'}
      </span>
      <NotebookTotal lines={[people.net.amount]} />
    </>
  );
};

/** This month's three numbers: spent (by category), fees, and people. */
const NotebookNumbers = ({ data }: { data: NotebookData }) => (
  <section
    aria-label="This month in numbers"
    className="grid gap-2 sm:grid-cols-3"
  >
    {data.spent ? (
      <details className={`${tile} group`}>
        <summary className="flex cursor-pointer list-none flex-col gap-1">
          <span className={label}>Spent this month</span>
          <NotebookTotal lines={data.spent} />
          <span className="text-xs text-muted-foreground group-open:hidden">
            By category ›
          </span>
        </summary>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {!data.byCategory && (
            <li>
              <Link href="/monthly" className="text-muted-foreground">
                Could not load. See Monthly ›
              </Link>
            </li>
          )}
          {data.byCategory?.length === 0 && (
            <li className="text-muted-foreground">Nothing spent yet.</li>
          )}
          {data.byCategory?.map((row) => (
            <li key={row.account} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{row.account}</span>
              <NotebookTotal
                lines={row.lines}
                className="shrink-0 text-right"
              />
            </li>
          ))}
        </ul>
      </details>
    ) : (
      <Link href="/monthly" className={linkTile}>
        <span className={label}>Spent this month</span>
        <Unavailable page="Monthly" />
      </Link>
    )}
    <Link href="/monthly-check" className={linkTile}>
      <span className={label}>Cost of moving money</span>
      {data.fees ? (
        <NotebookTotal lines={data.fees} />
      ) : (
        <Unavailable page="Monthly check" />
      )}
    </Link>
    <Link href="/debts" className={linkTile}>
      <span className={label}>People</span>
      <People people={data.people} />
    </Link>
  </section>
);

export default NotebookNumbers;
