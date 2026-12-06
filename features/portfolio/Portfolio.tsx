import { Briefcase } from 'lucide-react';
import 'server-only';
import PriceStatus from './PriceStatus';
import RefreshPricesButton from './RefreshPricesButton';
import {
  extractTotal,
  mergePortfolio,
  type PortfolioRow,
} from './parsePortfolio';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import PageContainer from '@/components/PageContainer';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TableScroll } from '@/components/ui/table';
import { env } from '@/lib/env';
import { getBaseCurrency } from '@/lib/settings';
import { cn } from '@/lib/utils';
import formatAmount from '@/utils/formatAmount';
import runLedger from '@/utils/runLedger';
import Link from 'next/link';

const Portfolio = async () => {
  const defaultCurrency = await getBaseCurrency();
  const prefix = env.PORTFOLIO_ACCOUNT_PREFIX;

  // `--flat` keeps the rollup hierarchy from interleaving sub-account totals
  // with the leaf rows we want to display.
  const [nativeStdout, convertedStdout, totalStdout] = await Promise.all([
    runLedger(['balance', prefix, '--flat', '--format', '%A|%T\n']),
    runLedger([
      'balance',
      prefix,
      '-X',
      defaultCurrency,
      '--flat',
      '--format',
      '%A|%T\n',
    ]),
    // Separate `--depth 1` run: collapses the subtree to one row so the grand
    // total is read from ledger's own rollup, not guessed from the last line
    // of the per-account dump (which is an unpriced commodity when one exists).
    runLedger([
      'balance',
      prefix,
      '-X',
      defaultCurrency,
      '--depth',
      '1',
      '--format',
      '%A|%T\n',
    ]),
  ]);

  const rows: PortfolioRow[] = mergePortfolio(nativeStdout, convertedStdout);
  const total = extractTotal(totalStdout);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">Portfolio</h1>
            <Help label="About portfolio">
              Per-account holdings under <code>{prefix}</code> in their native
              commodities, plus the value converted to your default currency.
            </Help>
            <ExportButton href="/api/portfolio/export" />
          </div>
          <div className="flex items-start justify-between gap-4">
            <PriceStatus />
            <RefreshPricesButton />
          </div>
        </header>
        <Card className="flex flex-col items-center gap-4 p-10 text-center">
          <Briefcase className="h-6 w-6 opacity-50" />
          <div className="text-base font-medium">No investments tracked</div>
          <p className="max-w-md text-sm text-muted-foreground">
            Nothing found under <code>{prefix}</code>. Set the{' '}
            <code>PORTFOLIO_ACCOUNT_PREFIX</code> env var if your journal uses a
            different account tree.
          </p>
          <Link
            href="/transactions/new"
            className={cn(buttonVariants({ size: 'sm' }))}
          >
            Add a transaction
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <PageContainer>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                Portfolio
              </h1>
              <Help label="About portfolio">
                Per-account holdings under <code>{prefix}</code> in their native
                commodities, plus the value converted to your default currency.
                Prices come from your journal, your <code>price-db.ledger</code>{' '}
                if you have one, and the fetched rates; missing prices show a
                blank converted column.
              </Help>
              <ExportButton href="/api/portfolio/export" />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              <code>{prefix}</code>
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total ({defaultCurrency.toUpperCase()})
            </div>
            <div className="text-2xl font-semibold tracking-tight">
              {formatAmount(total, true)}
            </div>
          </div>
        </div>
        <div className="flex items-start justify-between gap-4">
          <PriceStatus />
          <RefreshPricesButton />
        </div>
      </header>

      <Card className="gap-0 overflow-hidden p-0">
        <TableScroll bleed={false}>
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th className="text-right whitespace-nowrap">Native</th>
                <th className="text-right whitespace-nowrap">
                  Value ({defaultCurrency.toUpperCase()})
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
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
                    {formatAmount(row.native, true)}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {row.converted ? (
                      formatAmount(row.converted, true)
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </PageContainer>
  );
};

export default Portfolio;
