'use client';

import { transactionsDateUrlPattern } from './transactionsDateUrlPattern';
import { useUrlSeededState } from './useUrlSeededState';
import Combobox from '@/components/Combobox';
import DateFilter from '@/components/DateFilter';
import ExportButton from '@/components/ExportButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SaveViewButton from '@/features/savedViews/SaveViewButton';
import { useRouter, useSearchParams } from 'next/navigation';

type Props = {
  payees: string[];
  accounts: string[];
  start?: string;
  end?: string;
  existingViewNames: string[];
};

const Filters = ({
  payees,
  accounts,
  start,
  end,
  existingViewNames,
}: Props) => {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ, markQPushed, resetQ] = useUrlSeededState(
    params.get('q') ?? ''
  );
  const [account, setAccount, markAccountPushed, resetAccount] =
    useUrlSeededState(params.get('account') ?? '');
  const [payee, setPayee, markPayeePushed, resetPayee] = useUrlSeededState(
    params.get('payee') ?? ''
  );
  const markPushed = {
    q: markQPushed,
    account: markAccountPushed,
    payee: markPayeePushed,
  };

  const apply = (next: Partial<Record<'q' | 'account' | 'payee', string>>) => {
    const query = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      markPushed[key as keyof typeof markPushed](value);
      if (value) query.set(key, value);
      else query.delete(key);
    }
    router.push('/transactions?' + query.toString());
  };

  const search = params.toString();
  const dateUrlPattern = transactionsDateUrlPattern(search);

  const hasFilters = q || account || payee || start || end;

  // The export endpoint reuses the same filter params, so the user downloads
  // whatever subset the table is currently showing.
  const exportHref = '/api/transactions/export' + (search ? '?' + search : '');
  const currentPath = '/transactions' + (search ? '?' + search : '');

  return (
    <div className="flex flex-col gap-4">
      <DateFilter urlPattern={dateUrlPattern} from={start} to={end} />
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex flex-col gap-1 min-w-[200px]">
          <label
            htmlFor="filter-account"
            className="text-xs text-muted-foreground"
          >
            Account
          </label>
          <Combobox
            id="filter-account"
            value={account}
            onChange={(selectedAccount) => {
              setAccount(selectedAccount);
              apply({ account: selectedAccount });
            }}
            options={accounts}
            placeholder="Any account"
          />
        </div>
        <div className="flex flex-col gap-1 min-w-[200px]">
          <label
            htmlFor="filter-payee"
            className="text-xs text-muted-foreground"
          >
            Payee
          </label>
          <Combobox
            id="filter-payee"
            value={payee}
            onChange={(selectedPayee) => {
              setPayee(selectedPayee);
              apply({ payee: selectedPayee });
            }}
            options={payees}
            placeholder="Any payee"
          />
        </div>
        <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
          <label
            htmlFor="filter-search"
            className="text-xs text-muted-foreground"
          >
            Search
          </label>
          <Input
            id="filter-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onBlur={() => apply({ q })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') apply({ q });
            }}
            placeholder="payee, note, account…"
          />
        </div>
        {hasFilters && (
          <Button
            variant="ghost"
            onClick={() => {
              // Reset by hand too: a Search typed but not yet applied has no
              // URL change to follow, so it would survive the navigation.
              resetQ();
              resetAccount();
              resetPayee();
              router.push('/transactions');
            }}
          >
            Clear
          </Button>
        )}
        <ExportButton href={exportHref} />
        <SaveViewButton
          targetPath={currentPath}
          existingNames={existingViewNames}
        />
      </div>
    </div>
  );
};

export default Filters;
