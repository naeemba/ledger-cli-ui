import Chart from '@/components/Chart';
import DateFilter from '@/components/DateFilter';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { Card, CardContent } from '@/components/ui/card';
import SaveViewButton from '@/features/savedViews/SaveViewButton';
import { requireUser } from '@/lib/auth/require-user';
import { rowAmounts } from '@/lib/balance/parse';
import {
  parsePeriodicBalance,
  periodicBalanceArgs,
  type PeriodicBalanceRow,
} from '@/lib/balance/parsePeriodic';
import { savedViewService } from '@/lib/savedViews';
import { getBaseCurrency } from '@/lib/settings';
import { parseAmountParts } from '@/utils/amountParts';
import { parseISODate, toISODate } from '@/utils/date';
import formatAmount from '@/utils/formatAmount';
import formatDate, { Format } from '@/utils/formatDate';
import runLedger from '@/utils/runLedger';
import Link from 'next/link';

const PeriodBalance = async ({
  params,
}: {
  params: Promise<{ from: string; to: string }>;
}) => {
  const { from: fromParam, to: toParam } = await params;
  const from = parseISODate(fromParam);
  const to = parseISODate(toParam);
  const user = await requireUser();
  const existingViewNames = await savedViewService.listNames(user.id);
  const currentPath = `/balance/${fromParam}/${toParam}`;
  const defaultCurrency = await getBaseCurrency();
  const stdout = await runLedger(
    periodicBalanceArgs(defaultCurrency, toISODate(from), toISODate(to))
  );
  const { rows: results, total } = parsePeriodicBalance(stdout);
  // Every commodity of an amount, each on its own line. One ledger found no
  // price for keeps its unit, so it is never read as the base currency.
  const amounts = (row: PeriodicBalanceRow | null, withUnit = false) =>
    row
      ? rowAmounts(row).map((amount) => (
          <div key={amount}>
            {formatAmount(amount, withUnit || !row.inBaseCurrency)}
          </div>
        ))
      : formatAmount('', withUnit);
  const charted = results.filter((row) => row.inBaseCurrency);

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Periodic Balance
          </h1>
          <Help label="About periodic balance">
            Expenses by category within the chosen date range. Use the date
            filter below to pick a month, quarter, year, or custom span.
          </Help>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatDate(from.toISOString(), Format.DATE)} –{' '}
          {formatDate(to.toISOString(), Format.DATE)}
        </p>
      </div>

      <DateFilter
        urlPattern="/balance/{from}/{to}"
        from={fromParam}
        to={toParam}
        saveViewSlot={
          <SaveViewButton
            targetPath={currentPath}
            existingNames={existingViewNames}
          />
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-medium text-fg">Total Expenses</h2>
        <div className="flex items-end gap-3">
          <div className="text-right">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total
            </div>
            <div className="text-2xl font-semibold tracking-tight">
              {amounts(total, true)}
            </div>
            {total && !total.inBaseCurrency && (
              <div className="text-xs text-muted-foreground">
                Part has no price in {defaultCurrency}, shown in its own
                currency
              </div>
            )}
          </div>
          <ExportButton
            href={`/api/balance/periodic/export?start=${fromParam}&end=${toParam}`}
          />
        </div>
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th className="text-right">
                Spend ({defaultCurrency.toUpperCase()})
              </th>
            </tr>
          </thead>
          <tbody>
            {results.length === 0 ? (
              <tr>
                <td
                  colSpan={2}
                  className="py-6 text-center text-muted-foreground"
                >
                  No expenses in this period
                </td>
              </tr>
            ) : (
              results.map((row, index) => (
                <tr key={index}>
                  <td>
                    <Link
                      className="block text-fg hover:text-accent-text"
                      href={`/accounts/${encodeURIComponent(row.account)}`}
                    >
                      {row.account}
                    </Link>
                  </td>
                  <td className="text-right">{amounts(row)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      {charted.length > 0 && (
        <Card>
          <CardContent>
            {charted.length < results.length && (
              <p className="mb-2 text-xs text-muted-foreground">
                Accounts with spend that has no price in {defaultCurrency} are
                not charted.
              </p>
            )}
            <Chart
              type="bar"
              data={charted.map((row) => ({
                account: row.account,
                spend: parseAmountParts(row.amount).signed,
              }))}
              xKey="account"
              series={[
                {
                  key: 'spend',
                  label: `Spend (${defaultCurrency.toUpperCase()})`,
                  color: 'var(--chart-1)',
                },
              ]}
              showLegend={false}
              height={320}
            />
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
};

export default PeriodBalance;
