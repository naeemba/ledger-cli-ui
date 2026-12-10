import type { MonthlyRegisterRow } from './monthlyRegister';
import Chart from '@/components/Chart';
import LedgerTotal from '@/components/LedgerTotal';
import { Card, CardContent } from '@/components/ui/card';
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
}) => {
  const charted = rows.filter((row) => row.inBaseCurrency);
  return (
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

      {charted.length < rows.length && (
        <p className="text-xs text-muted-foreground">
          Months with amounts that have no price in {currency} are not charted.
        </p>
      )}
      {charted.length > 0 && (
        <Card>
          <CardContent>
            <Chart
              type="bar"
              data={charted.map((row) => ({
                month: formatDate(row.month, Format.SHORT_MONTH_YEAR),
                balance: parseAmountParts(row.lines[0] ?? '').signed,
              }))}
              xKey="month"
              series={[
                {
                  key: 'balance',
                  label: `Balance (${currency})`,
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

export default MonthlyRegister;
