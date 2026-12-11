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
 * whenever one is left out. `horizontalBars` lays one bar per row with every
 * label down the side, for labels too long to fit under a column.
 * `keepLabelEnd` cuts a long label from the front, for account paths.
 */
const InBaseBarChart = ({
  bars,
  series,
  notChartedNote,
  horizontalBars = false,
  keepLabelEnd = false,
}: {
  bars: InBaseBar[];
  series: ChartSeries[];
  notChartedNote: string;
  horizontalBars?: boolean;
  keepLabelEnd?: boolean;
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
              height={horizontalBars ? undefined : 320}
              horizontalBars={horizontalBars}
              keepLabelEnd={keepLabelEnd}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default InBaseBarChart;
