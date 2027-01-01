import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { loadLastPaidFrom } from '@/features/notebook/loadNotebook';
import RecurringView from '@/features/recurring/RecurringView';
import { nextDueDate } from '@/features/recurring/dueList';
import { requireUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import { getBaseCurrency } from '@/lib/settings';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import { toISODate } from '@/utils/date';

const RecurringPage = async () => {
  const user = await requireUser();
  const [recurring, baseCurrency, accounts, paidFrom] = await Promise.all([
    journalService.listRecurring(user.id),
    getBaseCurrency(),
    getAccountSuggestions(),
    loadLastPaidFrom(),
  ]);

  const todayIso = toISODate(new Date());

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Recurring transactions
          </h1>
          <Help label="About recurring transactions">
            Bills, salaries, and subscriptions that repeat on a schedule. They
            are stored as ledger periodic (<code>~</code>) directives and power
            the upcoming-bills forecast on the dashboard — they do not post real
            transactions by themselves.
          </Help>
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          Define what repeats and when; the dashboard forecasts what is due
          next.
        </p>
      </div>
      <RecurringView
        baseCurrency={baseCurrency}
        accounts={accounts}
        paidFrom={paidFrom}
        rows={recurring
          .filter((rule) => !rule.budget)
          .map((rule) => {
            const nextDue = nextDueDate(rule, todayIso);
            return {
              uid: rule.uid,
              period: rule.period,
              note: rule.note,
              fingerprint: rule.fingerprint,
              postings: rule.postings.map(({ account, amount, currency }) => ({
                account,
                amount,
                currency,
              })),
              nextDue: nextDue ?? undefined,
              unsupported: nextDue === null,
            };
          })}
      />
    </PageContainer>
  );
};

export default RecurringPage;
