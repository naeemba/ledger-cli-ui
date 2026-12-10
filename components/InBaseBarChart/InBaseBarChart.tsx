import Chart from '@/components/Chart';
import { Card, CardContent } from '@/components/ui/card';
import { parseAmountParts } from '@/utils/amountParts';

export type InBaseBar = {
  label: string;
  amount: string;
  inBaseCurrency: boolean;
};

/**
 * One bar per item. Only items ledger converted whole to the base currency
 * are plotted, and `notChartedNote` is shown whenever one is left out.
 */
const InBaseBarChart = ({
  bars,
  seriesLabel,
  notChartedNote,
}: {
  bars: InBaseBar[];
  seriesLabel: string;
  notChartedNote: string;
}) => {
  const charted = bars.filter((bar) => bar.inBaseCurrency);
  return (
    <>
      {charted.length < bars.length && (
        <p className="text-xs text-muted-foreground">{notChartedNote}</p>
      )}
      {charted.length > 0 && (
        <Card>
          <CardContent>
            <Chart
              type="bar"
              data={charted.map((bar) => ({
                label: bar.label,
                amount: parseAmountParts(bar.amount).signed,
              }))}
              xKey="label"
              series={[
                { key: 'amount', label: seriesLabel, color: 'var(--chart-1)' },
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

export default InBaseBarChart;
