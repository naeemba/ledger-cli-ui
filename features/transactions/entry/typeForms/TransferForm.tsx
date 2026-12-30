// features/transactions/entry/typeForms/TransferForm.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { FUNDING_ROLES, MONEY_ROLES } from '../types/accountRole';
import { headerForOtherType } from '../types/adapter';
import { readAs } from '../types/registry';
import { transferAdapter, type TransferFields } from '../types/transfer';
import { ExtraItemsField } from './ExtraItemsField';
import { HeaderFieldsEditor } from './HeaderFields';
import { AmountRow, SectionLabel, AccountField } from './fields';
import type { TypeFormProps } from './props';
import { usePayeePrefill } from './usePayeePrefill';

export function TransferForm({
  draft,
  dispatch,
  accounts,
  payees,
  defaultCurrency,
}: TypeFormProps): React.JSX.Element {
  const ctx = useMemo(() => ({ defaultCurrency }), [defaultCurrency]);
  const [fields, setFields] = useState<TransferFields>(
    () =>
      readAs(transferAdapter, draft) ?? {
        ...transferAdapter.emptyFields(ctx),
        ...headerForOtherType(draft),
      }
  );

  const update = (next: TransferFields) => {
    setFields(next);
    dispatch({ type: 'replaceAll', state: transferAdapter.compile(next, ctx) });
  };
  const onHeaderChange = usePayeePrefill(transferAdapter, ['from', 'to'], {
    fields,
    update,
    payees,
    defaultCurrency,
  });

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(240px,1fr)_1.6fr] md:gap-8 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <HeaderFieldsEditor
        header={fields}
        payees={payees}
        onChange={onHeaderChange}
      />

      <section className="flex flex-col gap-5 md:border-l md:border-border md:pl-8">
        <SectionLabel>Transfer</SectionLabel>

        <AmountRow
          label="Amount"
          placeholder="Amount"
          amount={fields.amount}
          currency={fields.currency}
          onAmount={(amount) => update({ ...fields, amount })}
          onCurrency={(currency) => update({ ...fields, currency })}
        />

        <AccountField
          label="From"
          role={FUNDING_ROLES}
          accounts={accounts}
          value={fields.from}
          onChange={(from) => update({ ...fields, from })}
        />

        <AccountField
          label="To"
          role={MONEY_ROLES}
          accounts={accounts}
          value={fields.to}
          onChange={(to) => update({ ...fields, to })}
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
