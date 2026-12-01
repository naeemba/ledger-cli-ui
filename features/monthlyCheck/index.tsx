import MonthlyCheckView from './MonthlyCheckView';
import {
  BOOK_BALANCES_ARGS,
  DEFAULT_FEE_ACCOUNT,
  parseLedgerAmounts,
} from './monthlyCheck';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { requireUser } from '@/lib/auth/require-user';
import { userSettingRepository } from '@/lib/settings';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import runLedger from '@/utils/runLedger';

const MonthlyCheck = async () => {
  const user = await requireUser();
  const [balancesStdout, accounts, setting] = await Promise.all([
    runLedger(BOOK_BALANCES_ARGS, { sortByDate: false }),
    getAccountSuggestions(),
    userSettingRepository.get(user.id),
  ]);

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Monthly check
          </h1>
          <Help label="About the monthly check">
            Copy the balance each wallet, exchange or bank app shows. Moves
            between your own places don&apos;t need recording: whatever is
            missing is what moving money cost you, and ledger books it to one
            expense in a single transaction.
          </Help>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Type what each place shows; leave a row empty to skip it.
        </p>
      </div>
      <MonthlyCheckView
        balances={parseLedgerAmounts(balancesStdout)}
        assetAccounts={accounts.filter((a) => a.startsWith('Assets:'))}
        expenseAccounts={accounts.filter((a) => a.startsWith('Expenses:'))}
        feeAccount={setting?.monthlyCheckFeeAccount ?? DEFAULT_FEE_ACCOUNT}
      />
    </PageContainer>
  );
};

export default MonthlyCheck;
