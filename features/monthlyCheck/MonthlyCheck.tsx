import MonthlyCheckView from './MonthlyCheckView';
import { loadBookBalances } from './bookBalances';
import {
  DEFAULT_FEE_ACCOUNT,
  DEFAULT_UNEXPLAINED_ACCOUNT,
} from './monthlyCheck';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { userSettingRepository } from '@/lib/settings';
import { dateSchema } from '@/lib/transactions/schema';
import { getAccountSuggestions } from '@/lib/transactions/suggestions';
import { toISODate } from '@/utils/date';

type Props = {
  /** The `?date=` of the page's address, as typed there. */
  date?: string | string[];
};

const MonthlyCheck = async ({ date }: Props) => {
  const user = await requireUser();
  const pickedDate = dateSchema.safeParse(date).data;
  const booksDate = pickedDate ?? toISODate(new Date());
  // Resolved first: a pull takes the lock loadBookBalances holds.
  const { layout } = await journalRepository.pullAndResolveLayout(user.id);
  const [{ balances, checkable }, accounts, setting] = await Promise.all([
    loadBookBalances(journalRepository, user.id, layout, booksDate),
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
          leave a row empty to skip it. The rows and Books show what your
          journal held on that day, without the entries after it.
        </p>
      </div>
      <MonthlyCheckView
        balances={balances}
        checkable={checkable}
        booksDate={booksDate}
        pickedDate={pickedDate}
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
