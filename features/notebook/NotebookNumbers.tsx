import NotebookPeople from './NotebookPeople';
import NotebookTotal from './NotebookTotal';
import NotebookUnavailable from './NotebookUnavailable';
import type { NotebookData } from './loadNotebook';
import { label, tile } from './notebookStyles';
import Link from 'next/link';

const linkTile = `${tile} hover:bg-accent`;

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
              <Link href="/monthly">
                <NotebookUnavailable page="Monthly" />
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
        <NotebookUnavailable page="Monthly" />
      </Link>
    )}
    <Link href="/monthly-check" className={linkTile}>
      <span className={label}>Cost of moving money</span>
      {data.fees ? (
        <NotebookTotal lines={data.fees} />
      ) : (
        <NotebookUnavailable page="Monthly check" />
      )}
    </Link>
    <Link href="/debts" className={linkTile}>
      <span className={label}>People</span>
      <NotebookPeople people={data.people} />
    </Link>
  </section>
);

export default NotebookNumbers;
