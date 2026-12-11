import Chart from '@/components/Chart';
import type { ChartSeries } from '@/components/Chart/Chart';
import { Card, CardContent } from '@/components/ui/card';

/** One bar group: a number per series key, null where there is none. */
export type InBaseBar = {
  label: string;
  values: Record<string, number | null>;
  inBaseCurrency: boolean;
};

/**
 * One bar group per item, one bar per series. Only items ledger converted
 * whole to the base currency are plotted, and `notChartedNote` is shown
 * whenever one is left out.
 */
const InBaseBarChart = ({
  bars,
  series,
  notChartedNote,
}: {
  bars: InBaseBar[];
  series: ChartSeries[];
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
              data={charted.map((bar) => ({ label: bar.label, ...bar.values }))}
              xKey="label"
              series={series}
              height={320}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default InBaseBarChart;
