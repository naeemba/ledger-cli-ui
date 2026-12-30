import { createTransactionAction } from './actions';
import TransactionEntry from './entry/TransactionEntry';
import { getEntryCurrency } from './getEntryCurrency';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import TemplatePicker from '@/features/templates/TemplatePicker';
import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import { getAvailableCurrencies, getEntryTabOrder } from '@/lib/settings';
import { templateRepository } from '@/lib/templates';
import { Transaction } from '@/lib/transactions/model';
import type { TransactionDraft } from '@/lib/transactions/schema';
import {
  getAccountSuggestions,
  getPayeeSuggestions,
} from '@/lib/transactions/suggestions';

type Props = { templateId?: string };

const NewTransaction = async ({ templateId }: Props) => {
  const user = await requireUser();
  const [
    accounts,
    payees,
    templates,
    { currencies },
    defaultCurrency,
    tabOrder,
    usesDecimalComma,
  ] = await Promise.all([
    getAccountSuggestions(),
    getPayeeSuggestions(),
    templateRepository.list(user.id),
    getAvailableCurrencies(),
    getEntryCurrency(),
    getEntryTabOrder(),
    journalService.usesDecimalComma(user.id),
  ]);

  // `date` is deliberately set to '' in the template seed so TransactionEntry's
  // `||` fallback to `todayISO()` resolves today in the client's local timezone,
  // avoiding a server/client tz skew at midnight boundaries.
  let initialDraft: TransactionDraft | undefined;
  let templateMissing = false;
  if (templateId) {
    const t = await templateRepository.find(user.id, templateId);
    if (t) {
      initialDraft = Transaction.fromTemplate(t.draft, defaultCurrency).toWire(
        'create'
      );
    } else {
      templateMissing = true;
    }
  }

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Add transaction
          </h1>
          <Help label="About adding transactions">
            Appends a balanced posting block to your journal&apos;s main file.
            All postings must sum to zero per currency, or leave exactly one
            amount blank to let ledger auto-balance it.
          </Help>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          A new entry is appended to your journal file. Reports refresh
          immediately.
        </p>
      </div>

      <TemplatePicker templates={templates} />

      <TransactionEntry
        accounts={accounts}
        payees={payees}
        defaultCurrency={defaultCurrency}
        currencies={currencies}
        tabOrder={tabOrder}
        usesDecimalComma={usesDecimalComma}
        submitAction={createTransactionAction}
        initialDraft={initialDraft}
        templateMissing={templateMissing}
      />
    </PageContainer>
  );
};

export default NewTransaction;
