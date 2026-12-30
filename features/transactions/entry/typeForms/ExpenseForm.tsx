// features/transactions/entry/typeForms/ExpenseForm.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { FUNDING_ROLES } from '../types/accountRole';
import { headerForOtherType } from '../types/adapter';
import { expenseAdapter, type ExpenseFields } from '../types/expense';
import { readAs } from '../types/registry';
import { ExtraItemsField } from './ExtraItemsField';
import { HeaderFieldsEditor } from './HeaderFields';
import { AmountRow, SectionLabel, AccountField } from './fields';
import type { TypeFormProps } from './props';
import { usePayeePrefill } from './usePayeePrefill';

export function ExpenseForm({
  draft,
  dispatch,
  accounts,
  payees,
  defaultCurrency,
}: TypeFormProps): React.JSX.Element {
  const ctx = useMemo(() => ({ defaultCurrency }), [defaultCurrency]);
  const [fields, setFields] = useState<ExpenseFields>(
    () =>
      readAs(expenseAdapter, draft) ?? {
        ...expenseAdapter.emptyFields(ctx),
        ...headerForOtherType(draft),
      }
  );

  const update = (next: ExpenseFields) => {
    setFields(next);
    dispatch({ type: 'replaceAll', state: expenseAdapter.compile(next, ctx) });
  };
  const onHeaderChange = usePayeePrefill(
    expenseAdapter,
    ['paidFrom', 'spentOn'],
    {
      fields,
      update,
      payees,
      defaultCurrency,
    }
  );

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(240px,1fr)_1.6fr] md:gap-8 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <HeaderFieldsEditor
        header={fields}
        payees={payees}
        onChange={onHeaderChange}
      />

      <section className="flex flex-col gap-5 md:border-l md:border-border md:pl-8">
        <SectionLabel>Expense</SectionLabel>

        <AmountRow
          label="Amount"
          placeholder="Amount"
          amount={fields.amount}
          currency={fields.currency}
          onAmount={(amount) => update({ ...fields, amount })}
          onCurrency={(currency) => update({ ...fields, currency })}
        />

        <AccountField
          label="Paid from"
          role={FUNDING_ROLES}
          accounts={accounts}
          value={fields.paidFrom}
          onChange={(paidFrom) => update({ ...fields, paidFrom })}
        />

        <AccountField
          label="Spent on"
          role="expense"
          accounts={accounts}
          value={fields.spentOn}
          onChange={(spentOn) => update({ ...fields, spentOn })}
        />

        <ExtraItemsField
          items={fields.extraItems}
          accounts={accounts}
          defaultCurrency={fields.currency || defaultCurrency}
          baseCount={2}
          onChange={(extraItems) => update({ ...fields, extraItems })}
        />
      </section>
    </div>
  );
}
