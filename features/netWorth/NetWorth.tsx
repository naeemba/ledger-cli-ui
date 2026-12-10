import Chart from '@/components/Chart';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import LedgerTotal from '@/components/LedgerTotal';
import PageContainer from '@/components/PageContainer';
import { Card, CardContent } from '@/components/ui/card';
import { loadNetWorthRows } from '@/lib/netWorth/load';
import { getBaseCurrency } from '@/lib/settings';
import formatDate, { Format } from '@/utils/formatDate';
import { totalLines } from '@/utils/totalLines';

const MONTHS_BACK = 36;

const NetWorth = async () => {
  const currency = await getBaseCurrency();
  // One row per month up to today's, so the last row is today's net worth.
  const rows = (await loadNetWorthRows(currency)).slice(-MONTHS_BACK);
  const labels = rows.map((r) => formatDate(r.date, Format.SHORT_MONTH_YEAR));
  const data = rows.map((r) => r.value);
  const latest = rows.at(-1);
  const unconverted = rows.some((row) => !row.inBaseCurrency);

  return (
    <PageContainer>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Net Worth</h1>
            <Help label="About net worth">
              Total of all Assets plus all Liabilities at the end of each month,
              converted to your default currency. Liabilities are recorded as
              negative, so this number rises as you save and falls as you take
              on debt.
            </Help>
            <ExportButton href="/api/net-worth/export" />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Trend over the last {MONTHS_BACK} months
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Current
          </div>
          <LedgerTotal
            lines={totalLines(latest?.amount ?? '')}
            className="text-2xl font-semibold tracking-tight"
          />
          {latest?.inBaseCurrency === false && (
            <div className="text-xs text-muted-foreground">
              no price to convert all of it
            </div>
          )}
        </div>
      </div>

      {unconverted && (
        <p className="text-xs text-muted-foreground">
          Months holding a currency with no price in {currency.toUpperCase()}{' '}
          are not charted.
        </p>
      )}

      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No data
            </div>
          ) : (
            <Chart
              type="area"
              data={labels.map((month, i) => ({ month, netWorth: data[i] }))}
              xKey="month"
              series={[
                {
                  key: 'netWorth',
                  label: `Net worth (${currency.toUpperCase()})`,
                  color: 'var(--chart-2)',
                },
              ]}
              showLegend={false}
              height={320}
            />
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
};

export default NetWorth;
