import CashFlowAmount from './CashFlowAmount';
import { getCashFlow } from './MonthlyComparison.utils';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import InBaseBarChart from '@/components/InBaseBarChart';
import PageContainer from '@/components/PageContainer';
import { Card } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import { getBaseCurrency } from '@/lib/settings';
import formatDate, { Format } from '@/utils/formatDate';

const MonthlyComparison = async () => {
  const currency = await getBaseCurrency();
  const rows = await getCashFlow(currency);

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
                [...rows].reverse().map((row) => (
                  <tr key={row.month}>
                    <td className="whitespace-nowrap">
                      {formatDate(row.month, Format.MONTH_YEAR)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount
                        figure={row.income}
                        tone="text-positive"
                      />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount
                        figure={row.expenses}
                        tone="text-negative"
                      />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <CashFlowAmount figure={row.net} />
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
          values: { income: row.income.value, expenses: row.expenses.value },
          inBaseCurrency:
            row.income.inBaseCurrency && row.expenses.inBaseCurrency,
        }))}
        series={[
          { key: 'income', label: 'Income', color: 'var(--positive)' },
          { key: 'expenses', label: 'Expenses', color: 'var(--negative)' },
        ]}
        notChartedNote={`Months with amounts that have no price in ${currency} are not charted.`}
      />
    </PageContainer>
  );
};

export default MonthlyComparison;
