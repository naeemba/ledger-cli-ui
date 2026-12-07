'use client';

import { Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import RecurringPostingLine from './RecurringPostingLine';
import { createRecurringAction } from './actions/createRecurring';
import { deleteRecurringAction } from './actions/deleteRecurring';
import type { RecurringActionState } from './actions/types';
import {
  accountPlaceholder,
  entryHint,
  entryKind,
  isAmountDerived,
  openingPostings,
  postingsText,
  removalText,
  type PostingRow,
} from './recurringPostings';
import { useRecurringDraft, useResetAfterSave } from './useRecurringDraft';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';
import type { PaidFrom } from '@/features/notebook/notebookLedger';
import type { ScheduleUnit } from '@/lib/journal/schedule';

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
  /** The account the newest expense was paid from, and its commodity. */
  paidFrom: PaidFrom;
};

const emptyPosting = (currency: string): PostingRow => ({
  id: crypto.randomUUID(),
  account: '',
  amount: '',
  currency,
});

const RecurringView = ({ rows, baseCurrency, accounts, paidFrom }: Props) => {
  const [state, formAction, isPending] = useActionState<
    RecurringActionState | null,
    FormData
  >(createRecurringAction, null);

  const [unit, setUnit] = useState<ScheduleUnit>('month');
  const [count, setCount] = useState('1');
  const [anchor, setAnchor] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState('');
  const opening = () => openingPostings(paidFrom, accounts, baseCurrency);
  const [postings, setPostings] = useState<PostingRow[]>(opening);
  useResetAfterSave(state, () => {
    setNote('');
    setPostings(opening());
  });

  const [isDeleting, startDelete] = useTransition();
  const [deletingUid, setDeletingUid] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDelete = (uid: string, fingerprint: string) => {
    setDeleteError(null);
    setDeletingUid(uid);
    startDelete(async () => {
      const result = await deleteRecurringAction(uid, fingerprint);
      setDeletingUid(null);
      if (!result.ok) setDeleteError(result.message);
    });
  };

  const { draft, saveError, clearSaveError, onSubmit } = useRecurringDraft(
    { unit, count, anchor },
    note,
    postings
  );
  const kind = entryKind(postings);

  const changePostings = (change: (current: PostingRow[]) => PostingRow[]) => {
    clearSaveError();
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

  return (
    <div className="space-y-8">
      <form
        action={formAction}
        onSubmit={onSubmit}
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
                onChange={(e) => setUnit(e.target.value as ScheduleUnit)}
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
              accountPlaceholder={accountPlaceholder(kind, i)}
              amountDerived={isAmountDerived(postings, i)}
              onChange={(patch) => updatePosting(i, patch)}
              onRemove={postings.length > 2 ? () => removePosting(i) : null}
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
          <p className="text-muted-foreground text-xs">{entryHint(postings)}</p>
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
        {/* A stopped save never reaches the server, so the last save's
            note would otherwise sit beside the refusal. */}
        {state?.ok && !saveError && (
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
                    <td>{postingsText(row.postings)}</td>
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
                        <ConfirmDialog
                          title="Delete this recurring transaction?"
                          description={removalText(row)}
                          confirmLabel="Delete"
                          onConfirm={() =>
                            handleDelete(row.uid!, row.fingerprint)
                          }
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete recurring ${row.period}`}
                            disabled={isDeleting && deletingUid === row.uid}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </ConfirmDialog>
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
