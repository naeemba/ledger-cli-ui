import NotebookTotal from './NotebookTotal';
import NotebookUnavailable from './NotebookUnavailable';
import type { NotebookData } from './loadNotebook';
import { directionClass } from '@/features/debts/parse';

/** The People tile's body: the net debt, per commodity, settled, or failed. */
const NotebookPeople = ({ people }: { people: NotebookData['people'] }) => {
  if (!people) return <NotebookUnavailable page="Debts" />;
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

export default NotebookPeople;
