// features/transactions/entry/typeForms/IncomeForm.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { headerForOtherType } from '../types/adapter';
import { incomeAdapter, type IncomeFields } from '../types/income';
import { readAs } from '../types/registry';
import { ExtraItemsField } from './ExtraItemsField';
import { HeaderFieldsEditor } from './HeaderFields';
import { AmountRow, SectionLabel, AccountField } from './fields';
import type { TypeFormProps } from './props';
import { usePayeePrefill } from './usePayeePrefill';

export function IncomeForm({
  draft,
  dispatch,
  accounts,
  payees,
  defaultCurrency,
}: TypeFormProps): React.JSX.Element {
  const ctx = useMemo(() => ({ defaultCurrency }), [defaultCurrency]);
  const [fields, setFields] = useState<IncomeFields>(
    () =>
      readAs(incomeAdapter, draft) ?? {
        ...incomeAdapter.emptyFields(ctx),
        ...headerForOtherType(draft),
      }
  );

  const update = (next: IncomeFields) => {
    setFields(next);
    dispatch({ type: 'replaceAll', state: incomeAdapter.compile(next, ctx) });
  };
  const onHeaderChange = usePayeePrefill(
    incomeAdapter,
    ['receivedInto', 'from'],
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
        <SectionLabel>Income</SectionLabel>

        <AmountRow
          label="Amount"
          placeholder="Amount"
          amount={fields.amount}
          currency={fields.currency}
          onAmount={(amount) => update({ ...fields, amount })}
          onCurrency={(currency) => update({ ...fields, currency })}
        />

        <AccountField
          label="Received into"
          role="asset"
          accounts={accounts}
          value={fields.receivedInto}
          onChange={(receivedInto) => update({ ...fields, receivedInto })}
        />

        <AccountField
          label="Source"
          role="income"
          accounts={accounts}
          value={fields.from}
          onChange={(from) => update({ ...fields, from })}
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
