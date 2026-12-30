import NotebookUnavailable from './NotebookUnavailable';
import type { NotebookData } from './loadNotebook';
import { total } from './notebookStyles';
import LedgerTotal from '@/components/LedgerTotal';
import { directionClass } from '@/features/debts/parse';

/** The People tile's body: the net debt, per commodity, net to zero, settled, or failed. */
const NotebookPeople = ({ people }: { people: NotebookData['people'] }) => {
  if (!people) return <NotebookUnavailable page="Debts" />;
  if (people.lines.length > 0)
    return (
      <>
        <span className="text-xs text-muted-foreground">
          net, in several currencies
        </span>
        <LedgerTotal lines={people.lines} className={total} />
      </>
    );
  if (people.cancelsOut)
    return (
      <>
        <span className="text-xs text-muted-foreground">debts still open</span>
        <span className={total}>Net to zero</span>
      </>
    );
  if (!people.net)
    return <span className="text-lg font-semibold">All settled</span>;
  // The amount is ledger's unsigned magnitude, so its colour comes from the
  // direction, as on the Debts page, not from a sign it does not carry.
  const colour = directionClass(people.net.direction);
  return (
    <>
      <span className={`text-xs ${colour}`}>
        {people.net.direction === 'owes-you'
          ? 'owed to you, net'
          : 'you owe, net'}
      </span>
      <span className={`text-lg font-semibold tabular-nums ${colour}`}>
        {people.net.amount}
      </span>
    </>
  );
};

export default NotebookPeople;
