import NotebookEntryLine from './NotebookEntryLine';
import NotebookNumbers from './NotebookNumbers';
import { type NotebookData, loadNotebook } from './loadNotebook';
import { label } from './notebookStyles';
import LedgerErrorCard from '@/components/LedgerErrorCard';
import PageContainer from '@/components/PageContainer';
import RegisterList from '@/features/transactions/row/RegisterList';
import { createLogger } from '@/lib/log';
import { unstable_rethrow } from 'next/navigation';

const log = createLogger('notebook');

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
      <NotebookNumbers data={data} />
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
