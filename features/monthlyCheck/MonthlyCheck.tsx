import MonthlyCheckView from './MonthlyCheckView';
import {
  BOOK_BALANCES_ARGS,
  DEFAULT_FEE_ACCOUNT,
  DEFAULT_UNEXPLAINED_ACCOUNT,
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
            missing is what moving money cost you, and ledger books it to the
            fee account. Mark a row unexplained when its gap is not a fee (a
            coffee you forgot to log), and it goes to its own account instead.
          </Help>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick a date and type what each place held at the end of that day;
          leave a row empty to skip it. Books counts everything entered so far,
          including entries after that date; Preview leaves those out and shows
          the balance on the day.
        </p>
      </div>
      <MonthlyCheckView
        balances={parseLedgerAmounts(balancesStdout)}
        accounts={accounts}
        feeAccount={setting?.monthlyCheckFeeAccount ?? DEFAULT_FEE_ACCOUNT}
        unexplainedAccount={
          setting?.monthlyCheckUnexplainedAccount ?? DEFAULT_UNEXPLAINED_ACCOUNT
        }
      />
    </PageContainer>
  );
};

export default MonthlyCheck;
