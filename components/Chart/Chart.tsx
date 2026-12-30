'use client';

import * as React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { cn } from '@/lib/utils';
import { quantityFormatter } from '@/utils/quantityFormatter';

export type ChartSeries = {
  key: string;
  label: string;
  color?: string;
};

type Props = {
  type?: 'bar' | 'line' | 'area';
  /** A null value is a gap in the line, not a zero. */
  data: Array<Record<string, string | number | null>>;
  xKey: string;
  series: ChartSeries[];
  /** Defaults to 280, or a 28px row per bar with `horizontalBars`. */
  height?: number;
  className?: string;
  stacked?: boolean;
  valueFormatter?: (value: number) => string;
  showLegend?: boolean;
  hideXAxis?: boolean;
  hideYAxis?: boolean;
  /** Bar charts only: one bar per row, with every `xKey` label on the Y axis.
   * Column labels drop whichever ones would collide; rows never skip one. */
  horizontalBars?: boolean;
  /** Cut a long row label from the front instead of the back, for labels whose
   * end tells them apart, such as full account paths. */
  keepLabelEnd?: boolean;
};

const ROW_LABEL_MAX = 24;

/** Shortens a horizontal-bar row label to `ROW_LABEL_MAX` characters. */
export const truncateRowLabel = (value: string, keepEnd = false) => {
  const characters = Array.from(value);
  if (characters.length <= ROW_LABEL_MAX) return value;
  return keepEnd
    ? `…${characters.slice(-(ROW_LABEL_MAX - 1)).join('')}`
    : `${characters.slice(0, ROW_LABEL_MAX - 1).join('')}…`;
};

const DEFAULT_PALETTE = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
];

const Chart = ({
  type = 'bar',
  data,
  xKey,
  series,
  height,
  className,
  stacked = false,
  valueFormatter,
  showLegend = true,
  hideXAxis = false,
  hideYAxis = false,
  horizontalBars = false,
  keepLabelEnd = false,
}: Props) => {
  const config = React.useMemo<ChartConfig>(() => {
    return Object.fromEntries(
      series.map((s, idx) => [
        s.key,
        {
          label: s.label,
          color: s.color ?? DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length],
        },
      ])
    );
  }, [series]);

  const tooltip = (
    <ChartTooltip
      // recharts 3.11 strokes the bar cursor #ccc by default; keep it a
      // fill-only band. Line/area cursors are drawn by stroke, so leave them.
      cursor={{
        fill: 'var(--muted)',
        fillOpacity: 0.3,
        ...(type === 'bar' && { stroke: 'none' }),
      }}
      content={
        <ChartTooltipContent
          indicator={type === 'line' ? 'line' : 'dot'}
          formatter={
            valueFormatter
              ? (value) => valueFormatter(Number(value))
              : undefined
          }
        />
      }
    />
  );

  const legend =
    showLegend && series.length > 1 ? (
      <ChartLegend content={<ChartLegendContent />} />
    ) : null;

  // Horizontal bars swap the axes: the categories run down the Y axis, every
  // label drawn, and the values along the X axis. Bar charts only.
  const horizontal = horizontalBars && type === 'bar';
  const formatTick = valueFormatter ?? quantityFormatter.format;
  const axisStyle = { tickLine: false, axisLine: false, tickMargin: 8 };
  const xAxis = hideXAxis ? null : horizontal ? (
    <XAxis {...axisStyle} type="number" tickFormatter={formatTick} />
  ) : (
    <XAxis {...axisStyle} dataKey={xKey} minTickGap={16} />
  );
  const yAxis = hideYAxis ? null : horizontal ? (
    <YAxis
      {...axisStyle}
      type="category"
      dataKey={xKey}
      interval={0}
      width="auto"
      // Auto width has no ceiling, so a long payee would squeeze the bars on a
      // phone. The tooltip still shows the full name from the row's value.
      tickFormatter={(value: string) => truncateRowLabel(value, keepLabelEnd)}
    />
  ) : (
    <YAxis {...axisStyle} width={64} tickFormatter={formatTick} />
  );

  const grid = (
    <CartesianGrid
      vertical={horizontal}
      horizontal={!horizontal}
      strokeDasharray="3 3"
    />
  );

  const containerProps = {
    config,
    className: cn('aspect-auto w-full', className),
    style: { height: height ?? (horizontal ? 40 + data.length * 28 : 280) },
  } as const;

  if (type === 'line') {
    return (
      <ChartContainer {...containerProps}>
        <LineChart
          accessibilityLayer
          data={data}
          margin={{ left: 4, right: 12, top: 8, bottom: 4 }}
        >
          {grid}
          {xAxis}
          {yAxis}
          {tooltip}
          {legend}
          {series.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              type="monotone"
              stroke={`var(--color-${s.key})`}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          ))}
        </LineChart>
      </ChartContainer>
    );
  }

  if (type === 'area') {
    return (
      <ChartContainer {...containerProps}>
        <AreaChart
          accessibilityLayer
          data={data}
          margin={{ left: 4, right: 12, top: 8, bottom: 4 }}
        >
          <defs>
            {series.map((s) => (
              <linearGradient
                key={s.key}
                id={`fill-${s.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor={`var(--color-${s.key})`}
                  stopOpacity={0.35}
                />
                <stop
                  offset="100%"
                  stopColor={`var(--color-${s.key})`}
                  stopOpacity={0.02}
                />
              </linearGradient>
            ))}
          </defs>
          {grid}
          {xAxis}
          {yAxis}
          {tooltip}
          {legend}
          {series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              type="monotone"
              stroke={`var(--color-${s.key})`}
              fill={`url(#fill-${s.key})`}
              strokeWidth={2}
              stackId={stacked ? 'a' : undefined}
            />
          ))}
        </AreaChart>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer {...containerProps}>
      <BarChart
        accessibilityLayer
        layout={horizontal ? 'vertical' : 'horizontal'}
        data={data}
        margin={{ left: 4, right: 12, top: 8, bottom: 4 }}
      >
        {grid}
        {xAxis}
        {yAxis}
        {tooltip}
        {legend}
        {series.map((s) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            fill={`var(--color-${s.key})`}
            radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
            stackId={stacked ? 'a' : undefined}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
};

export default Chart;
