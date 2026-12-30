'use client';

import React from 'react';
import AmountInput from '../AmountInput';
import DecimalsHint from '../DecimalsHint';
import type { DraftAction, DraftPosting, DraftState } from './draftReducer';
import {
  ChoiceToggle,
  CurrencyCombobox,
  Field,
  STATUS_OPTIONS,
  SectionLabel,
} from './typeForms/fields';
import { newAccountLabel } from './types/newAccountLabel';
import Combobox from '@/components/Combobox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Balance } from '@/lib/transactions/model';

type Props = {
  draft: DraftState;
  dispatch: (a: DraftAction) => void;
  accounts: string[];
  payees: string[];
  defaultCurrency: string;
  currencies?: string[];
  fieldErrors?: Record<string, string>;
};

/**
 * The commodity an added posting starts in: the transaction's own, as the
 * type forms' "+ item" does. A cost annotation speaks for it first (an
 * exchange's "+ item" starts in the gave side), then a posting with an
 * amount, since an edited draft stamps the base currency on its amount-less
 * legs. The entry currency only when the draft has none.
 */
export function addedPostingCurrency(
  postings: readonly DraftPosting[],
  defaultCurrency: string
): string {
  const source =
    postings.find((p) => p.cost?.currency)?.cost ??
    postings.find((p) => p.amount && p.currency) ??
    postings.find((p) => p.currency);
  return source?.currency || defaultCurrency;
}

export function FormLens({
  draft,
  dispatch,
  accounts,
  payees,
  defaultCurrency,
  fieldErrors,
}: Props): React.JSX.Element {
  const balance = draft.balance();

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(240px,1fr)_1.6fr] md:gap-8 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <section className="flex flex-col gap-5">
        <SectionLabel>Details</SectionLabel>

        <Field label="Date" htmlFor="tx-date" error={fieldErrors?.['date']}>
          <Input
            id="tx-date"
            type="date"
            value={draft.date}
            onChange={(e) =>
              dispatch({
                type: 'setField',
                field: 'date',
                value: e.target.value,
              })
            }
            aria-invalid={!!fieldErrors?.['date']}
            required
          />
        </Field>

        <ChoiceToggle
          label="Status"
          value={draft.status}
          onChange={(status) =>
            dispatch({ type: 'setField', field: 'status', value: status })
          }
          options={STATUS_OPTIONS}
          size="sm"
        />

        <Field label="Payee" htmlFor="tx-payee" error={fieldErrors?.['payee']}>
          <Combobox
            id="tx-payee"
            value={draft.payee}
            onChange={(v) =>
              dispatch({ type: 'setField', field: 'payee', value: v })
            }
            options={payees}
            placeholder="Type or pick a payee…"
          />
        </Field>

        <Field
          label="Note (optional)"
          htmlFor="tx-note"
          error={fieldErrors?.['note']}
        >
          <Textarea
            id="tx-note"
            value={draft.note}
            onChange={(e) =>
              dispatch({
                type: 'setField',
                field: 'note',
                value: e.target.value,
              })
            }
            rows={4}
            placeholder="Comment lines — written below the payee with a ; prefix"
            aria-invalid={!!fieldErrors?.['note']}
          />
        </Field>
      </section>

      <section className="flex flex-col gap-3 md:border-l md:border-border md:pl-8">
        <div className="flex items-baseline justify-between">
          <SectionLabel>Postings</SectionLabel>
          <BalanceIndicator balance={balance} />
        </div>

        <div className="@container flex flex-col gap-2">
          {draft.postings.map((posting, idx) => (
            <PostingRow
              key={idx}
              posting={posting}
              accounts={accounts}
              canRemove={draft.postings.length > 2}
              onChange={(patch) =>
                dispatch({ type: 'setPosting', index: idx, patch })
              }
              onRemove={() => dispatch({ type: 'removePosting', index: idx })}
            />
          ))}
        </div>

        <div className="flex items-center justify-between">
          <Button
            type="button"
            onClick={() =>
              dispatch({
                type: 'addPosting',
                currency: addedPostingCurrency(draft.postings, defaultCurrency),
              })
            }
            variant="link"
            size="sm"
            className="px-0"
          >
            + Add posting
          </Button>
          {fieldErrors?.['postings'] && (
            <span className="text-xs text-destructive">
              {fieldErrors['postings']}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

// ─── Private sub-components ─────────────────────────────────────────────────

const PostingRow = ({
  posting,
  accounts,
  canRemove,
  onChange,
  onRemove,
}: {
  posting: DraftPosting;
  accounts: string[];
  canRemove: boolean;
  onChange: (patch: Partial<DraftPosting>) => void;
  onRemove: () => void;
}) => (
  <div className="grid grid-cols-1 items-center gap-2 rounded-lg border border-border p-2 @sm:grid-cols-[1fr_140px_90px_auto] @sm:rounded-none @sm:border-0 @sm:p-0">
    <Combobox
      // The row has no label of its own; the section heads it as postings.
      aria-label="Account"
      value={posting.account}
      onChange={(v) => onChange({ account: v })}
      options={accounts}
      freeTextLabel={newAccountLabel(accounts)}
      placeholder="Account (e.g. Expenses:Food)"
    />
    <div className="flex flex-wrap items-center gap-2 @sm:contents">
      <AmountInput
        aria-label="Amount"
        value={posting.amount}
        onChange={(amount) => onChange({ amount })}
        placeholder="Amount"
        className="flex-1 text-right tabular-nums @sm:flex-none"
      />
      <CurrencyCombobox
        value={posting.currency}
        onChange={(currency) => onChange({ currency })}
        className="w-24 @sm:w-auto"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onRemove}
        disabled={!canRemove}
        title={canRemove ? 'Remove posting' : 'At least two postings required'}
      >
        ×
      </Button>
    </div>
    <DecimalsHint
      amount={posting.amount}
      currency={posting.currency}
      className="@sm:col-span-full"
    />
  </div>
);

const BalanceIndicator = ({ balance }: { balance: Balance }) => {
  if (balance.kind === 'balanced') {
    return <span className="text-xs text-positive">Balanced</span>;
  }
  if (balance.kind === 'auto-balance') {
    return (
      <span className="text-xs text-muted-foreground">
        Blank posting will auto-balance
      </span>
    );
  }
  if (balance.kind === 'too-many-blanks') {
    return (
      <span className="text-xs text-negative">
        Only one posting may be blank
      </span>
    );
  }
  if (balance.kind === 'invalid') {
    return <span className="text-xs text-negative">Invalid amount</span>;
  }
  return (
    <span className="text-xs text-negative tabular-nums">
      Off by{' '}
      {balance.issues
        .map(([ccy, total]) => `${ccy} ${total.toFixed(2)}`)
        .join(', ')}
    </span>
  );
};
