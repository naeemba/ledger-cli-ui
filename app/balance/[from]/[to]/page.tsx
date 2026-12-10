import Chart from '@/components/Chart';
import DateFilter from '@/components/DateFilter';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { Card, CardContent } from '@/components/ui/card';
import PeriodicBalanceTable from '@/features/balance/PeriodicBalanceTable';
import PeriodicBalanceTotal from '@/features/balance/PeriodicBalanceTotal';
import SaveViewButton from '@/features/savedViews/SaveViewButton';
import { requireUser } from '@/lib/auth/require-user';
import {
  parsePeriodicBalance,
  periodicBalanceArgs,
} from '@/lib/balance/parsePeriodic';
import { savedViewService } from '@/lib/savedViews';
import { getBaseCurrency } from '@/lib/settings';
import { parseAmountParts } from '@/utils/amountParts';
import { parseISODate, toISODate } from '@/utils/date';
import formatDate, { Format } from '@/utils/formatDate';
import runLedger from '@/utils/runLedger';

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
            <PeriodicBalanceTotal total={total} currency={defaultCurrency} />
          </div>
          <ExportButton
            href={`/api/balance/periodic/export?start=${fromParam}&end=${toParam}`}
          />
        </div>
      </div>

      <PeriodicBalanceTable rows={results} currency={defaultCurrency} />

      {charted.length > 0 && (
        <Card>
          <CardContent>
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
