'use client';

import { useState, useTransition } from 'react';
import type { PaidFrom } from './notebookLedger';
import { useDecimalMark } from '@/components/DecimalMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AmountInput from '@/features/transactions/AmountInput';
import DecimalsHint from '@/features/transactions/DecimalsHint';
import {
  AccountField,
  CurrencyCombobox,
  Field,
} from '@/features/transactions/entry/typeForms/fields';
import { FUNDING_ROLES } from '@/features/transactions/entry/types/accountRole';
import type { ExpenseFields } from '@/features/transactions/entry/types/expense';
import {
  leafOf,
  quickEntryRefusal,
  resolvedPayee,
} from '@/features/transactions/quickEntryKit';
import { expenseSpec } from '@/features/transactions/quickEntrySpecs';
import { saveErrorMessage } from '@/features/transactions/saveErrorMessage';
import { saveNewTransaction } from '@/features/transactions/saveNewTransaction';
import { useRouter } from 'next/navigation';

// AmountInput keeps its own ref for the caret, so focus goes by id.
const AMOUNT_ID = 'notebook-amount';

type Props = {
  accounts: string[];
  base: string;
  chips: string[];
  paidFrom: PaidFrom;
};

/**
 * The notebook line: always open, Enter saves. It builds the same fields the
 * header's Expense entry does and compiles through the same spec, so the
 * journal text is identical; ledger is the verdict on save.
 */
export default function NotebookEntryLine({
  accounts,
  base,
  chips,
  paidFrom,
}: Props) {
  const router = useRouter();
  const usesDecimalComma = useDecimalMark() === ',';
  const [fields, setFields] = useState<ExpenseFields>(() => ({
    // Open on what the last expense was paid in: an account that only holds
    // KIRT should not start the line in the base currency.
    ...expenseSpec.makeEmpty({
      accounts,
      defaultCurrency: paidFrom.commodity || base,
    }),
    ...(paidFrom.account ? { paidFrom: paidFrom.account } : {}),
  }));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const update = (patch: Partial<ExpenseFields>) =>
    setFields((previous) => ({ ...previous, ...patch }));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const invalid = quickEntryRefusal(expenseSpec, fields, usesDecimalComma);
    if (invalid) return setError(invalid);
    setError(undefined);
    const payee = resolvedPayee(expenseSpec, fields);
    startTransition(async () => {
      const result = await saveNewTransaction(
        expenseSpec.compile({ ...fields, payee }, { defaultCurrency: base }),
        expenseSpec.label,
        () => router.refresh()
      );
      if (!result.ok) return setError(saveErrorMessage(result));
      // Keep currency, account and date for the next line; clear the rest.
      update({ amount: '', payee: '', spentOn: '' });
      document.getElementById(AMOUNT_ID)?.focus();
    });
  };

  return (
    <form
      onSubmit={save}
      aria-label="Write an expense"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap gap-2">
        <AmountInput
          id={AMOUNT_ID}
          autoFocus
          aria-label="Amount"
          value={fields.amount}
          onChange={(amount) => update({ amount })}
          placeholder="0.00"
          className="h-11 flex-1 text-right text-lg tabular-nums"
        />
        <CurrencyCombobox
          value={fields.currency}
          onChange={(currency) => update({ currency })}
          className="h-11 w-24"
        />
      </div>
      <DecimalsHint amount={fields.amount} currency={fields.currency} />

      <div className="flex flex-col gap-1.5">
        <AccountField
          label="What for"
          role="expense"
          accounts={accounts}
          value={fields.spentOn}
          onChange={(spentOn) => update({ spentOn })}
          placeholder="Search categories"
        />
        {chips.length > 0 && (
          <div
            role="group"
            aria-label="Recent categories"
            className="flex flex-wrap gap-1.5"
          >
            {chips.map((chip) => (
              <Button
                key={chip}
                type="button"
                size="sm"
                variant={fields.spentOn === chip ? 'default' : 'outline'}
                aria-pressed={fields.spentOn === chip}
                title={chip}
                onClick={() => update({ spentOn: chip })}
                className="rounded-full"
              >
                {leafOf(chip)}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <AccountField
          label="Paid from"
          role={FUNDING_ROLES}
          accounts={accounts}
          value={fields.paidFrom}
          onChange={(paidFrom) => update({ paidFrom })}
        />
        <Field label="Note" htmlFor="notebook-note">
          <Input
            id="notebook-note"
            value={fields.payee}
            onChange={(event) => update({ payee: event.target.value })}
            placeholder="Optional"
          />
        </Field>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Input
          type="date"
          aria-label="Date"
          value={fields.date}
          onChange={(event) => update({ date: event.target.value })}
          className="h-8 w-auto text-xs text-muted-foreground"
        />
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
