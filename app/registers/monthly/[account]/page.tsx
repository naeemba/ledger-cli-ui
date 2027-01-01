import PageContainer from '@/components/PageContainer';
import MonthlyRegister from '@/features/registers/monthly/MonthlyRegister';
import RegisterHeader from '@/features/registers/monthly/RegisterHeader';
import {
  monthlyRegisterArgs,
  parseMonthlyRegister,
} from '@/features/registers/monthly/monthlyRegister';
import { requireUser } from '@/lib/auth/require-user';
import { HELD_ACCOUNTS, TOTAL_FORMAT } from '@/lib/balance/parse';
import { savedViewService } from '@/lib/savedViews';
import { getBaseCurrency } from '@/lib/settings';
import runLedger from '@/utils/runLedger';
import { totalLines } from '@/utils/totalLines';
import isValidAccount from '@/utils/validateAccount';
import { notFound } from 'next/navigation';

const Monthly = async ({
  params,
}: {
  params: Promise<{ account: string }>;
}) => {
  const defaultCurrency = await getBaseCurrency();
  const { account: accountParam } = await params;
  const account = decodeURIComponent(accountParam);
  if (!isValidAccount(account)) notFound();
  const user = await requireUser();
  const [existingViewNames, stdout, balance] = await Promise.all([
    savedViewService.listNames(user.id),
    runLedger(monthlyRegisterArgs(account, defaultCurrency)),
    runLedger([
      'balance',
      account,
      '-X',
      defaultCurrency,
      '--collapse',
      ...HELD_ACCOUNTS,
      '--format',
      TOTAL_FORMAT,
    ]),
  ]);
  return (
    <PageContainer>
      <RegisterHeader
        account={account}
        balance={totalLines(balance)}
        existingViewNames={existingViewNames}
      />
      <MonthlyRegister
        rows={parseMonthlyRegister(stdout)}
        currency={defaultCurrency}
      />
    </PageContainer>
  );
};

export default Monthly;
