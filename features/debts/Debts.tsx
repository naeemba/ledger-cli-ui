import { NativeBalances } from './NativeBalances';
import { NoNet } from './NoNet';
import { SeveralCurrenciesNote } from './SeveralCurrenciesNote';
import { getPersonDebts } from './getPersonDebts';
import { directionClass, directionLabel } from './parse';
import { personDebtsPath } from './personDebtsPath';
import ExportButton from '@/components/ExportButton';
import Help from '@/components/Help';
import LedgerErrorCard from '@/components/LedgerErrorCard';
import PageContainer from '@/components/PageContainer';
import { TableScroll } from '@/components/ui/table';
import { SharedLinksList, loadSharedLinks } from '@/features/debtShare';
import { requireUser } from '@/lib/auth/require-user';
import { createLogger } from '@/lib/log';
import { getBaseCurrency } from '@/lib/settings';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';

const log = createLogger('debts');

const Debts = async () => {
  const base = await getBaseCurrency();
  let debts, sharedLinks;
  try {
    [debts, sharedLinks] = await Promise.all([
      getPersonDebts(base),
      requireUser().then((user) => loadSharedLinks(user.id)),
    ]);
  } catch (error) {
    // redirect() and the prerender bailout signal by throwing; re-throw those
    // so a signed-out user reaches /sign-in instead of a "ledger broke" card.
    unstable_rethrow(error);
    log.error({ err: error }, 'failed to load debts');
    return <LedgerErrorCard what="debts" />;
  }
  const shared = new Set(sharedLinks.map((link) => link.person));

  return (
    <PageContainer>
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Debts</h1>
          <Help label="About debts">
            Net balance per person across <code>Assets:Receivable</code> (money
            owed to you) and <code>Liabilities:Payable</code> (money you owe).
            Someone is hidden once every currency between you is back to zero;
            any link you shared with them stays listed under Shared links.
          </Help>
          <ExportButton href="/api/debts/export" />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {debts.length} open {debts.length === 1 ? 'balance' : 'balances'}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <TableScroll bleed={false}>
          <table>
            <thead>
              <tr>
                <th>Person</th>
                <th className="whitespace-nowrap text-right">
                  Net ({base.toUpperCase()})
                </th>
              </tr>
            </thead>
            <tbody>
              {debts.length === 0 ? (
                <tr>
                  <td
                    colSpan={2}
                    className="py-6 text-center text-muted-foreground"
                  >
                    No open debts
                  </td>
                </tr>
              ) : (
                debts.map((debt) => (
                  <tr key={debt.person}>
                    <td>
                      <Link
                        href={personDebtsPath(debt.person)}
                        className="text-fg hover:underline"
                      >
                        {debt.person}
                      </Link>
                      {!('noNet' in debt) && (
                        <span
                          className={`ml-2 text-xs ${directionClass(debt.direction)}`}
                        >
                          {directionLabel(debt.direction)}
                        </span>
                      )}
                      {shared.has(debt.person) && (
                        <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                          Shared
                        </span>
                      )}
                      <SeveralCurrenciesNote balances={debt.balances} />
                    </td>
                    <td className="text-right tabular-nums">
                      {'noNet' in debt ? (
                        <NoNet base={base} reason={debt.noNet} />
                      ) : (
                        <span
                          className={`whitespace-nowrap ${directionClass(debt.direction)}`}
                        >
                          {debt.amount}
                        </span>
                      )}
                      <div className="mt-1 text-xs">
                        <NativeBalances balances={debt.balances} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableScroll>
      </div>

      <SharedLinksList links={sharedLinks} />
    </PageContainer>
  );
};

export default Debts;
