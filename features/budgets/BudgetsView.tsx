'use client';

import { Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import NoPriceAmounts from './NoPriceAmounts';
import NoPriceNote from './NoPriceNote';
import { createBudgetAction } from './actions/createBudget';
import { deleteBudgetAction } from './actions/deleteBudget';
import type { BudgetActionState } from './actions/types';
import type { BudgetReport } from './report';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';
import type { PaidFrom } from '@/features/notebook/notebookLedger';
import RecurringPostingLines from '@/features/recurring/RecurringPostingLines';
import {
  accountPlaceholder,
  openingPostings,
  postingsText,
  removalText,
  type PostingRow,
} from '@/features/recurring/recurringPostings';
import {
  useRecurringDraft,
  useResetAfterSave,
} from '@/features/recurring/useRecurringDraft';
import type { AccountRole } from '@/features/transactions/entry/types/accountRole';
import type { ScheduleUnit } from '@/lib/journal/schedule';

export type BudgetLineView = {
  uid?: string;
  fingerprint: string;
  period: string;
  note?: string;
  postings: PostingRow[];
};

type Props = {
  report: BudgetReport;
  lines: BudgetLineView[];
  baseCurrency: string;
  accounts: string[];
  /** The account the newest expense was paid from, and its commodity. */
  paidFrom: PaidFrom;
};

const BUDGET_ROLES: AccountRole[] = ['expense'];

const barColor = (usedRatio: number | null): string => {
  if (usedRatio === null) return 'bg-muted-foreground/40';
  if (usedRatio > 1) return 'bg-destructive';
  if (usedRatio > 0.85) return 'bg-amber-500';
  return 'bg-primary';
};

/** The converted amount, or `0` when there is no amount of either kind. */
const convertedOrZero = (converted: string, noPrice: string[] = []): string =>
  converted || (noPrice.length === 0 ? '0' : '');

const BudgetsView = ({
  report,
  lines,
  baseCurrency,
  accounts,
  paidFrom,
}: Props) => {
  const [state, formAction, isPending] = useActionState<
    BudgetActionState | null,
    FormData
  >(createBudgetAction, null);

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
      const result = await deleteBudgetAction(uid, fingerprint);
      setDeletingUid(null);
      if (!result.ok) setDeleteError(result.message);
    });
  };

  // A budget line is a recurring bill: the allowance is typed positive and
  // the account that pays takes the other side.
  const { draft, saveError, clearSaveError, onSubmit } = useRecurringDraft(
    { unit, count, anchor },
    note,
    postings,
    { budget: true }
  );
  const changePostings = (change: (current: PostingRow[]) => PostingRow[]) => {
    clearSaveError();
    setPostings(change);
  };

  const accountsWithBudgetLines = new Set(
    lines.map((line) => line.postings[0]?.account)
  );
  const yearToDateByAccount = new Map(
    report.yearToDate.map((row) => [row.account, row])
  );

  const form = (
    <form
      action={formAction}
      onSubmit={onSubmit}
      className="space-y-4 rounded-lg border p-4"
    >
      <input type="hidden" name="draft" value={draft} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="budget-count">Repeats</Label>
          <div className="flex gap-2">
            <Input
              id="budget-count"
              type="number"
              min={1}
              max={366}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              onFocus={(e) => e.target.select()}
              className="w-20"
              required
            />
            <select
              id="budget-unit"
              aria-label="Repeat unit"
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
              id="budget-anchor"
              aria-label="Start date"
              type="date"
              value={anchor}
              onChange={(e) => setAnchor(e.target.value)}
              required
            />
          </div>
          <p className="text-muted-foreground text-xs">
            Non-monthly schedules bucket on calendar boundaries — e.g. a
            biweekly budget still measures against &quot;this month&quot; and
            &quot;year to date&quot;, not a rolling window.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="budget-note">Note (optional)</Label>
          <Input
            id="budget-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Groceries allowance"
          />
        </div>
      </div>

      {/* The allowance is for spending; the second line is what pays, and
          its amount is worked out. */}
      <RecurringPostingLines
        idPrefix="budget"
        postings={postings}
        onChange={changePostings}
        baseCurrency={baseCurrency}
        accounts={accounts}
        entryRoles={BUDGET_ROLES}
        accountPlaceholder={(index) =>
          index === 0 ? 'e.g. Groceries' : accountPlaceholder('expense', index)
        }
        amountPlaceholder="500.00"
        isAmountDerived={(index) => index === 1}
        hint="Type the allowance: the second account is what pays for it. A line added after it is one more thing paid for, or an account that pays part of it."
        fieldErrors={state?.fieldErrors}
      />

      {saveError && (
        <p role="alert" className="text-destructive text-sm">
          {saveError}
        </p>
      )}

      {state?.formError && (
        <p className="text-destructive text-sm">{state.formError}</p>
      )}
      {state?.ok && !saveError && (
        <p className="text-sm text-green-600">Budget saved.</p>
      )}

      <Button type="submit" disabled={isPending}>
        {isPending ? 'Saving…' : 'Save budget'}
      </Button>
    </form>
  );

  const linesSection = (
    <section className="space-y-2">
      <h2 className="text-lg font-medium">Your budget lines</h2>
      {deleteError && <p className="text-destructive text-sm">{deleteError}</p>}
      {lines.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No budget lines yet. Add one above.
        </p>
      ) : (
        <TableScroll>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground text-left">
                <th className="py-1 whitespace-nowrap">Repeats</th>
                <th>Note</th>
                <th>Postings</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={line.uid ?? `nouid:${i}`} className="border-t">
                  <td className="py-1 whitespace-nowrap">{line.period}</td>
                  <td>{line.note ?? ''}</td>
                  <td>{postingsText(line.postings)}</td>
                  <td className="text-right">
                    {line.uid ? (
                      <ConfirmDialog
                        title="Delete this budget line?"
                        description={removalText(line)}
                        confirmLabel="Delete"
                        onConfirm={() =>
                          handleDelete(line.uid!, line.fingerprint)
                        }
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete budget line ${line.uid}`}
                          disabled={isDeleting && deletingUid === line.uid}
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
  );

  if (report.month.length === 0) {
    return (
      <div className="space-y-8">
        <p className="text-muted-foreground text-sm">
          No budgets yet. Set an allowance per account and this page will
          compare it against actual spending from ledger.
        </p>
        {form}
        {linesSection}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {form}

      <section className="space-y-2">
        <h2 className="text-lg font-medium">This month</h2>
        {report.month.some(
          (row) => row.noPrice ?? yearToDateByAccount.get(row.account)?.noPrice
        ) && <NoPriceNote />}
        <TableScroll>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground text-left">
                <th className="py-1">Account</th>
                <th>Progress</th>
                <th>Actual</th>
                <th>Budgeted</th>
                <th>Difference</th>
                <th className="whitespace-nowrap">YTD difference</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {report.month.map((row) => {
                const ytd = yearToDateByAccount.get(row.account);
                const widthPercent =
                  row.usedRatio === null
                    ? 0
                    : Math.min(100, row.usedRatio * 100);
                return (
                  <tr key={row.account} className="border-t">
                    <td className="py-1">{row.account}</td>
                    <td className="w-32">
                      <div className="bg-muted h-2 w-32 overflow-hidden rounded-full">
                        <div
                          className={`h-2 rounded-full ${barColor(row.usedRatio)}`}
                          style={{ width: `${widthPercent}%` }}
                        />
                      </div>
                    </td>
                    <td>
                      {convertedOrZero(row.actual, row.noPrice?.actual)}
                      <NoPriceAmounts amounts={row.noPrice?.actual} />
                    </td>
                    <td>
                      {convertedOrZero(row.budgeted, row.noPrice?.budgeted)}
                      <NoPriceAmounts amounts={row.noPrice?.budgeted} />
                    </td>
                    <td>
                      {convertedOrZero(row.difference, row.noPrice?.difference)}
                      <NoPriceAmounts amounts={row.noPrice?.difference} />
                    </td>
                    <td>
                      {ytd &&
                        convertedOrZero(
                          ytd.difference,
                          ytd.noPrice?.difference
                        )}
                      <NoPriceAmounts amounts={ytd?.noPrice?.difference} />
                    </td>
                    <td className="text-right">
                      {!accountsWithBudgetLines.has(row.account) && (
                        <span className="text-muted-foreground text-xs">
                          from your bills
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      </section>

      {linesSection}

      {report.unbudgeted.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Not budgeted</h2>
          {report.unbudgeted.some((row) => row.noPrice) && <NoPriceNote />}
          <TableScroll>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground text-left">
                  <th className="py-1">Account</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {report.unbudgeted.map((row) => (
                  <tr key={row.account} className="border-t">
                    <td className="py-1">{row.account}</td>
                    <td>
                      {row.amount}
                      <NoPriceAmounts amounts={row.noPrice} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </section>
      )}
    </div>
  );
};

export default BudgetsView;
