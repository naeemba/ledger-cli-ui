import type { MonthlyRegisterRow } from './monthlyRegister';
import InBaseBarChart from '@/components/InBaseBarChart';
import LedgerTotal from '@/components/LedgerTotal';
import { Card } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import { parseAmountParts } from '@/utils/amountParts';
import formatDate, { Format } from '@/utils/formatDate';

/**
 * The account's months as a table and a bar chart. An amount ledger found no
 * price for keeps its unit in the table, and only months converted whole to
 * the base currency are charted, with a note whenever one is left out.
 */
const MonthlyRegister = ({
  rows,
  currency,
}: {
  rows: MonthlyRegisterRow[];
  currency: string;
}) => (
  <>
    <Card className="gap-0 overflow-hidden p-0">
      <TableScroll bleed={false}>
        <table>
          <thead>
            <tr>
              <th className="whitespace-nowrap">Month</th>
              <th className="text-right whitespace-nowrap">
                Balance ({currency})
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={2}
                  className="py-6 text-center text-muted-foreground"
                >
                  No transactions
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.month}>
                  <td className="whitespace-nowrap">
                    {formatDate(row.month, Format.MONTH_YEAR)}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <LedgerTotal
                      lines={row.lines}
                      withUnit={!row.inBaseCurrency}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableScroll>
    </Card>

    <InBaseBarChart
      bars={rows.map((row) => ({
        label: formatDate(row.month, Format.SHORT_MONTH_YEAR),
        values: { amount: parseAmountParts(row.lines[0] ?? '').signed },
        inBaseCurrency: row.inBaseCurrency,
      }))}
      series={[
        {
          key: 'amount',
          label: `Balance (${currency})`,
          color: 'var(--chart-1)',
        },
      ]}
      notChartedNote={`Months with amounts that have no price in ${currency} are not charted.`}
    />
  </>
);

export default MonthlyRegister;
