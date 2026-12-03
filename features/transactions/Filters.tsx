'use client';

import { useState } from 'react';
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

// The placeholders are appended by hand: URLSearchParams would encode them as
// %7Bfrom%7D, and DateFilter's replace of '{from}' would never match.
export const transactionsDateUrlPattern = (search: string) => {
  const u = new URLSearchParams(search);
  u.delete('start');
  u.delete('end');
  const rest = u.toString();
  return `/transactions?${rest ? rest + '&' : ''}start={from}&end={to}`;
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
  const [q, setQ] = useState(params.get('q') ?? '');
  const [account, setAccount] = useState(params.get('account') ?? '');
  const [payee, setPayee] = useState(params.get('payee') ?? '');

  const apply = (next: Partial<Record<'q' | 'account' | 'payee', string>>) => {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    router.push('/transactions?' + u.toString());
  };

  const dateUrlPattern = transactionsDateUrlPattern(params.toString());

  const hasFilters = q || account || payee || start || end;

  // The export endpoint reuses the same filter params, so the user downloads
  // whatever subset the table is currently showing.
  const exportHref = (() => {
    const u = new URLSearchParams(params.toString());
    return (
      '/api/transactions/export' + (u.toString() ? '?' + u.toString() : '')
    );
  })();

  const search = params.toString();
  const currentPath = '/transactions' + (search ? '?' + search : '');

  return (
    <div className="flex flex-col gap-4">
      <DateFilter urlPattern={dateUrlPattern} from={start} to={end} />
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex flex-col gap-1 min-w-[200px]">
          <label className="text-xs text-muted-foreground">Account</label>
          <Combobox
            value={account}
            onChange={(v) => {
              setAccount(v);
              apply({ account: v });
            }}
            options={accounts}
            placeholder="Any account"
          />
        </div>
        <div className="flex flex-col gap-1 min-w-[200px]">
          <label className="text-xs text-muted-foreground">Payee</label>
          <Combobox
            value={payee}
            onChange={(v) => {
              setPayee(v);
              apply({ payee: v });
            }}
            options={payees}
            placeholder="Any payee"
          />
        </div>
        <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
          <label className="text-xs text-muted-foreground">Search</label>
          <Input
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
              setQ('');
              setAccount('');
              setPayee('');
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
