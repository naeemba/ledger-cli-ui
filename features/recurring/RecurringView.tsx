'use client';

import { Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import RecurringPostingLine from './RecurringPostingLine';
import { createRecurringAction } from './actions/createRecurring';
import { deleteRecurringAction } from './actions/deleteRecurring';
import type { RecurringActionState } from './actions/types';
import {
  buildRecurringDraft,
  isAmountDerived,
  entryKind,
  type PostingRow,
} from './recurringPostings';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';

export type RecurringRowView = {
  uid?: string;
  period: string;
  note?: string;
  fingerprint: string;
  postings: PostingRow[];
  nextDue?: string;
  unsupported: boolean;
};

type Props = {
  rows: RecurringRowView[];
  baseCurrency: string;
  accounts: string[];
};

const ENTRY_HINT = {
  expense:
    'Type the amount: it is paid from the account below. A line added after it is one more thing paid for.',
  income:
    'Type the income: it lands in the account below, less any line added after it.',
  other:
    'Leave one amount blank to auto-balance, just like a normal transaction.',
};

const emptyPosting = (currency: string): PostingRow => ({
  id: crypto.randomUUID(),
  account: '',
  amount: '',
  currency,
});

const RecurringView = ({ rows, baseCurrency, accounts }: Props) => {
  const [state, formAction, isPending] = useActionState<
    RecurringActionState | null,
    FormData
  >(createRecurringAction, null);

  const [unit, setUnit] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [count, setCount] = useState('1');
  const [anchor, setAnchor] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState('');
  const [postings, setPostings] = useState<PostingRow[]>([
    emptyPosting(baseCurrency),
    emptyPosting(''),
  ]);

  const [isDeleting, startDelete] = useTransition();
  const [deletingUid, setDeletingUid] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Why the last save was stopped, until the lines change.
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleDelete = (uid: string, fingerprint: string) => {
    setDeleteError(null);
    setDeletingUid(uid);
    startDelete(async () => {
      const result = await deleteRecurringAction(uid, fingerprint);
      setDeletingUid(null);
      if (!result.ok) setDeleteError(result.message);
    });
  };

  const changePostings = (change: (ps: PostingRow[]) => PostingRow[]) => {
    setSaveError(null);
    setPostings(change);
  };
  const updatePosting = (i: number, patch: Partial<PostingRow>) =>
    changePostings((ps) =>
      ps.map((p, j) => (j === i ? { ...p, ...patch } : p))
    );
  const addPosting = () =>
    changePostings((ps) => [...ps, emptyPosting(baseCurrency)]);
  const removePosting = (i: number) =>
    changePostings((ps) => (ps.length > 2 ? ps.filter((_, j) => j !== i) : ps));

  const { draft, error } = buildRecurringDraft(
    { unit, count, anchor },
    note,
    postings
  );

  return (
    <div className="space-y-8">
      <form
        action={formAction}
        onSubmit={(event) => {
          setSaveError(error);
          if (error) event.preventDefault();
        }}
        className="space-y-4 rounded-lg border p-4"
      >
        <input type="hidden" name="draft" value={draft} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="recurring-count">Repeats</Label>
            <div className="flex gap-2">
              <Input
                id="recurring-count"
                type="number"
                min={1}
                max={366}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-20"
                required
              />
              <select
                id="recurring-unit"
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value as 'day' | 'week' | 'month' | 'year')
                }
                className="border-input bg-background rounded-md border px-3 py-2 text-sm"
              >
                <option value="day">Day(s)</option>
                <option value="week">Week(s)</option>
                <option value="month">Month(s)</option>
                <option value="year">Year(s)</option>
              </select>
              <Input
                id="recurring-anchor"
                type="date"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
                required
              />
            </div>
            <p className="text-muted-foreground text-xs">
              Repeats on the anchor&apos;s day — e.g. every 1 months starting
              2026-01-05 runs on the 5th.
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="recurring-note">Note (optional)</Label>
            <Input
              id="recurring-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Netflix subscription"
            />
          </div>
        </div>

        <div className="space-y-2">
          {postings.map((p, i) => (
            <RecurringPostingLine
              key={p.id ?? i}
              index={i}
              posting={p}
              accounts={accounts}
              removable={postings.length > 2}
              amountDerived={isAmountDerived(postings, i)}
              onChange={(patch) => updatePosting(i, patch)}
              onRemove={() => removePosting(i)}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addPosting}
          >
            Add posting
          </Button>
          <p className="text-muted-foreground text-xs">
            {ENTRY_HINT[entryKind(postings) ?? 'other']}
          </p>
        </div>

        {saveError && (
          <p role="alert" className="text-destructive text-sm">
            {saveError}
          </p>
        )}

        {state?.formError && (
          <p className="text-destructive text-sm">{state.formError}</p>
        )}
        {state?.fieldErrors &&
          Object.entries(state.fieldErrors).map(([field, message]) => (
            <p key={field} className="text-destructive text-sm">
              {field}: {message}
            </p>
          ))}
        {state?.ok && (
          <p className="text-sm text-green-600">Recurring saved.</p>
        )}

        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save recurring transaction'}
        </Button>
      </form>

      <section className="space-y-2">
        <h2 className="text-lg font-medium">Your recurring transactions</h2>
        {deleteError && (
          <p className="text-destructive text-sm">{deleteError}</p>
        )}
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nothing recurring yet. Add your rent, salary, and subscriptions to
            unlock upcoming bills on the dashboard.
          </p>
        ) : (
          <TableScroll>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground text-left">
                  <th className="py-1 whitespace-nowrap">Repeats</th>
                  <th>Note</th>
                  <th>Postings</th>
                  <th className="whitespace-nowrap">Next due</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.uid ?? `nouid:${i}`} className="border-t">
                    <td className="py-1 whitespace-nowrap">{row.period}</td>
                    <td>{row.note ?? ''}</td>
                    <td>
                      {row.postings
                        .map((p) =>
                          p.amount
                            ? `${p.account} ${p.currency} ${p.amount}`
                            : p.account
                        )
                        .join(' → ')}
                    </td>
                    <td className="whitespace-nowrap">
                      {row.unsupported ? (
                        <span className="text-muted-foreground text-xs">
                          unsupported schedule
                        </span>
                      ) : (
                        (row.nextDue ?? '')
                      )}
                    </td>
                    <td className="text-right">
                      {row.uid ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete recurring ${row.period}`}
                          disabled={isDeleting && deletingUid === row.uid}
                          onClick={() =>
                            handleDelete(row.uid!, row.fingerprint)
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          no uid
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    </div>
  );
};

export default RecurringView;
