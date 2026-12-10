import Chart from '@/components/Chart';
import { Card, CardContent } from '@/components/ui/card';
import type { PeriodicBalanceRow } from '@/lib/balance/parsePeriodic';
import { parseAmountParts } from '@/utils/amountParts';

/**
 * Each account's spend as a bar. Only rows ledger converted whole to the base
 * currency are plotted, and a note says so whenever one is left out.
 */
const PeriodicBalanceChart = ({
  rows,
  currency,
}: {
  rows: PeriodicBalanceRow[];
  currency: string;
}) => {
  const charted = rows.filter((row) => row.inBaseCurrency);
  return (
    <>
      {charted.length < rows.length && (
        <p className="text-xs text-muted-foreground">
          Accounts with spend that has no price in {currency} are not charted.
        </p>
      )}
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
                  label: `Spend (${currency.toUpperCase()})`,
                  color: 'var(--chart-1)',
                },
              ]}
              showLegend={false}
              height={320}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default PeriodicBalanceChart;
