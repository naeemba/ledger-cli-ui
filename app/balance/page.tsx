import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import LedgerAmount from '@/components/LedgerAmount';
import PageContainer from '@/components/PageContainer';
import { Card } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import {
  ACCOUNT_TOTAL_FORMAT,
  HELD_ACCOUNTS,
  parseBalanceRows,
  rowAmounts,
} from '@/lib/balance/parse';
import { getBaseCurrency } from '@/lib/settings';
import runLedger from '@/utils/runLedger';
import Link from 'next/link';

const Balance = async () => {
  const defaultCurrency = await getBaseCurrency();
  const stdout = await runLedger([
    'balance',
    'Assets',
    'Liabilities',
    '-X',
    defaultCurrency,
    ...HELD_ACCOUNTS,
    '--format',
    ACCOUNT_TOTAL_FORMAT,
  ]);
  const rows = parseBalanceRows(stdout);
  const totalRow = rows.find((r) => r.account === 'Total');
  const result = rows.filter((r) => r.account !== 'Total');
  // Every commodity of a balance, each with its unit: one ledger found no
  // price for is shown as it is, never dropped or read as the base currency.
  const amounts = (row: (typeof rows)[number] | undefined) =>
    row ? (
      rowAmounts(row).map((amount) => (
        <div key={amount}>
          <LedgerAmount amount={amount} withUnit />
        </div>
      ))
    ) : (
      <LedgerAmount amount="" withUnit />
    );
  return (
    <PageContainer>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Balance</h1>
            <Help label="About the balance report">
              Current point-in-time balance for every Assets and Liabilities
              account, converted to your default currency. Click an account to
              drill into its transactions.
            </Help>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Assets & liabilities
          </p>
        </div>
        <div className="flex items-end gap-3">
          <div className="text-right">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total
            </div>
            <div className="text-2xl font-semibold tracking-tight">
              {amounts(totalRow)}
            </div>
          </div>
          <ExportButton href="/api/balance/export" />
        </div>
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <TableScroll bleed={false}>
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th className="text-right whitespace-nowrap">
                  Balance ({defaultCurrency.toUpperCase()})
                </th>
              </tr>
            </thead>
            <tbody>
              {result.length === 0 ? (
                <tr>
                  <td
                    colSpan={2}
                    className="py-6 text-center text-muted-foreground"
                  >
                    No data
                  </td>
                </tr>
              ) : (
                result.map((row) => (
                  <tr key={row.account}>
                    <td>
                      <Link
                        className="block text-fg hover:text-accent-text"
                        href={`/accounts/${encodeURIComponent(row.account)}`}
                      >
                        {row.account}
                      </Link>
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {amounts(row)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </PageContainer>
  );
};

export default Balance;
