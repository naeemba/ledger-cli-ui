import Chart from '@/components/Chart';
import DateFilter from '@/components/DateFilter';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import LedgerTotal from '@/components/LedgerTotal';
import PageContainer from '@/components/PageContainer';
import { Card, CardContent } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import SaveViewButton from '@/features/savedViews/SaveViewButton';
import { requireUser } from '@/lib/auth/require-user';
import { rowAmounts } from '@/lib/balance/parse';
import { payeeRegisterArgs, parsePayeeRows } from '@/lib/payees/parse';
import { savedViewService } from '@/lib/savedViews';
import { getBaseCurrency } from '@/lib/settings';
import { parseAmountParts } from '@/utils/amountParts';
import { parseISODate, toISODate } from '@/utils/date';
import formatDate, { Format } from '@/utils/formatDate';
import runLedger from '@/utils/runLedger';

const TOP_N = 15;

type Props = {
  from: string;
  to: string;
};

const Payees = async ({ from: fromParam, to: toParam }: Props) => {
  const currency = (await getBaseCurrency()).toUpperCase();
  const from = parseISODate(fromParam);
  const to = parseISODate(toParam);
  const user = await requireUser();
  const existingViewNames = await savedViewService.listNames(user.id);
  const currentPath = `/payees/${fromParam}/${toParam}`;
  const stdout = await runLedger(
    payeeRegisterArgs(currency, toISODate(from), toISODate(to)),
    { sortByDate: false }
  );

  const rows = parsePayeeRows(stdout);
  // Ledger lists the payees it converted whole first, ranked.
  const sorted = rows.filter((r) => r.inBaseCurrency).slice(0, TOP_N);
  const unconverted = rows.filter((r) => !r.inBaseCurrency);
  // Ledger's running total where the last ranked payee ends is their total.
  const topTotal = sorted.at(-1)?.runningTotal ?? [];

  return (
    <PageContainer>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Payees</h1>
            <Help label="About payees">
              Top {TOP_N} payees by expense amount in the chosen period.
              Aggregates every <code>Expenses:*</code> posting by payee and
              ranks them. Useful for &ldquo;where is the money actually
              going?&rdquo; A payee with spending in a currency that has no
              price to convert it is listed after them, not ranked.
            </Help>
            <ExportButton
              href={`/api/payees/export?start=${fromParam}&end=${toParam}`}
            />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(from.toISOString(), Format.DATE)} –{' '}
            {formatDate(to.toISOString(), Format.DATE)}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Top {sorted.length} total
          </div>
          <div className="text-2xl font-semibold tracking-tight">
            <LedgerTotal lines={topTotal} />
          </div>
        </div>
      </div>

      <DateFilter
        urlPattern="/payees/{from}/{to}"
        from={fromParam}
        to={toParam}
        saveViewSlot={
          <SaveViewButton
            targetPath={currentPath}
            existingNames={existingViewNames}
          />
        }
      />

      <Card className="gap-0 overflow-hidden p-0">
        <TableScroll bleed={false}>
          <table>
            <thead>
              <tr>
                <th>Payee</th>
                <th className="text-right whitespace-nowrap">
                  Total ({currency})
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && unconverted.length === 0 ? (
                <tr>
                  <td
                    colSpan={2}
                    className="py-6 text-center text-muted-foreground"
                  >
                    No payee data in this period
                  </td>
                </tr>
              ) : (
                <>
                  {sorted.map((r) => (
                    <tr key={r.payee}>
                      <td>{r.payee}</td>
                      <td className="text-right whitespace-nowrap">
                        <LedgerTotal lines={rowAmounts(r)} withUnit={false} />
                      </td>
                    </tr>
                  ))}
                  {unconverted.length > 0 && (
                    <tr>
                      <td colSpan={2} className="text-xs text-muted-foreground">
                        Not ranked, no price to convert to {currency}:
                      </td>
                    </tr>
                  )}
                  {unconverted.map((r) => (
                    <tr key={r.payee}>
                      <td>{r.payee}</td>
                      <td className="text-right whitespace-nowrap">
                        <LedgerTotal lines={rowAmounts(r)} />
                      </td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </TableScroll>
      </Card>

      {sorted.length > 0 && (
        <Card>
          <CardContent>
            <Chart
              type="bar"
              data={sorted.map((r) => ({
                payee: r.payee,
                total: parseAmountParts(r.amount).signed,
              }))}
              xKey="payee"
              series={[
                {
                  key: 'total',
                  label: `Total spend (${currency})`,
                  color: 'var(--chart-3)',
                },
              ]}
              showLegend={false}
              horizontalBars
            />
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
};

export default Payees;
