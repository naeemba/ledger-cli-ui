import 'server-only';
import { UnreadableEntryView } from './UnreadableEntryView';
import { updateTransactionAction } from './actions';
import TransactionEntry from './entry/TransactionEntry';
import { getEntryCurrency } from './getEntryCurrency';
import PageContainer from '@/components/PageContainer';
import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import { unreadableEntryOf } from '@/lib/journal/unreadableEntry';
import {
  getAvailableCurrencies,
  getCommodityAliasMap,
  getEntryTabOrder,
} from '@/lib/settings';
import {
  getAccountSuggestions,
  getPayeeSuggestions,
} from '@/lib/transactions/suggestions';
import { notFound } from 'next/navigation';

const EditTransaction = async ({ uid }: { uid: string }) => {
  const user = await requireUser();
  const tx = await journalService.findTransaction(user.id, uid);
  if (!tx) notFound();

  // The server refuses any edit of an entry with a line the parser cannot
  // read, so show it as the dialog does rather than a form that cannot save.
  const usesDecimalComma = await journalService.usesDecimalComma(user.id);
  const unreadable = unreadableEntryOf(tx, usesDecimalComma);
  if (unreadable)
    return (
      <PageContainer>
        <h1 className="text-2xl font-semibold">Edit transaction</h1>
        <UnreadableEntryView entry={unreadable} />
      </PageContainer>
    );

  const [{ currencies, base }, aliasMap, entryCurrency, tabOrder] =
    await Promise.all([
      getAvailableCurrencies(),
      getCommodityAliasMap(),
      getEntryCurrency(),
      getEntryTabOrder(),
    ]);
  const initialDraft = tx
    .withCommodityNames(aliasMap)
    .withDefaultCurrency(base)
    .toWire('edit');
  // Carry the parser's canonical fingerprint through unchanged — never re-hash
  // a reconstruction of the transaction. The concurrency guard in performEdit
  // compares against this exact value (recomputed from the parsed postings), so
  // any lossy reconstruction here would make every such edit falsely "stale".
  const expectedFingerprint = tx.fingerprint;
  const [accounts, payees] = await Promise.all([
    getAccountSuggestions(),
    getPayeeSuggestions(),
  ]);

  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">Edit transaction</h1>
      <TransactionEntry
        mode="edit"
        initialDraft={initialDraft}
        uid={uid}
        expectedFingerprint={expectedFingerprint}
        submitAction={updateTransactionAction}
        accounts={accounts}
        payees={payees}
        // Fallback for an added posting and for an empty type form when the
        // draft carries no commodity; FormLens prefers the transaction's own.
        defaultCurrency={entryCurrency}
        currencies={currencies}
        tabOrder={tabOrder}
        usesDecimalComma={usesDecimalComma}
      />
    </PageContainer>
  );
};

export default EditTransaction;
