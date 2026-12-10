import CashFlowAmount from './CashFlowAmount';
import { getCashFlow } from './MonthlyComparison.utils';
import Chart from '@/components/Chart';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { Card, CardContent } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import { getBaseCurrency } from '@/lib/settings';
import { parseAmountParts } from '@/utils/amountParts';
import formatDate, { Format } from '@/utils/formatDate';

const MonthlyComparison = async () => {
  const currency = await getBaseCurrency();
  const rows = await getCashFlow(currency);
  // Only months ledger converted wholly can be drawn against one axis.
  const charted = rows.filter(
    (r) => r.income.inBaseCurrency && r.expenses.inBaseCurrency
  );

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Cash Flow</h1>
          <Help label="About cash flow">
            Income and expenses side-by-side for each month, plus net savings
            (income minus expenses). Income is shown as a positive number even
            though Ledger records it as a credit.
          </Help>
          <ExportButton href="/api/monthly/export" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Income vs expenses by month
        </p>
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <TableScroll bleed={false}>
          <table>
            <thead>
              <tr>
                <th className="whitespace-nowrap">Month</th>
                <th className="text-right whitespace-nowrap">
                  Income ({currency.toUpperCase()})
                </th>
                <th className="text-right whitespace-nowrap">
                  Expenses ({currency.toUpperCase()})
                </th>
                <th className="text-right whitespace-nowrap">
                  Net ({currency.toUpperCase()})
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-6 text-center text-muted-foreground"
                  >
                    No data
                  </td>
                </tr>
              ) : (
                [...rows].reverse().map((r) => (
                  <tr key={r.month}>
                    <td className="whitespace-nowrap">
                      {formatDate(r.month, Format.MONTH_YEAR)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount figure={r.income} tone="text-positive" />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount
                        figure={r.expenses}
                        tone="text-negative"
                      />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount figure={r.net} />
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
              data={charted.map((r) => ({
                month: formatDate(r.month, Format.SHORT_MONTH_YEAR),
                income: parseAmountParts(r.income.lines[0] ?? '').signed,
                expenses: parseAmountParts(r.expenses.lines[0] ?? '').signed,
              }))}
              xKey="month"
              series={[
                {
                  key: 'income',
                  label: 'Income',
                  color: 'var(--positive)',
                },
                {
                  key: 'expenses',
                  label: 'Expenses',
                  color: 'var(--negative)',
                },
              ]}
              height={320}
            />
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
};

export default MonthlyComparison;
