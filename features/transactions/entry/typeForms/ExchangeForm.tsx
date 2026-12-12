'use client';

import React, { useMemo, useState } from 'react';
import { FUNDING_ROLES, MONEY_ROLES } from '../types/accountRole';
import { blankedAssertion, headerOf } from '../types/adapter';
import { exchangeAdapter, type ExchangeFields } from '../types/exchange';
import { ExtraItemsField } from './ExtraItemsField';
import { HeaderFieldsEditor } from './HeaderFields';
import { AmountRow, SectionLabel, AccountField } from './fields';
import type { TypeFormProps } from './props';

export function ExchangeForm({
  draft,
  dispatch,
  onBlocked,
  accounts,
  payees,
  defaultCurrency,
}: TypeFormProps): React.JSX.Element {
  const ctx = useMemo(() => ({ defaultCurrency }), [defaultCurrency]);
  const [fields, setFields] = useState<ExchangeFields>(
    () =>
      exchangeAdapter.detect(draft) ?? {
        ...exchangeAdapter.emptyFields(ctx),
        ...headerOf(draft),
      }
  );
  const update = (next: ExchangeFields) => {
    setFields(next);
    const state = exchangeAdapter.compile(next, ctx);
    dispatch({ type: 'replaceAll', state });
    onBlocked?.(blankedAssertion(next, state));
  };

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(240px,1fr)_1.6fr] md:gap-8 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <HeaderFieldsEditor
        header={fields}
        payees={payees}
        onChange={(patch) => update({ ...fields, ...patch })}
      />
      <section className="flex flex-col gap-5 md:border-l md:border-border md:pl-8">
        <SectionLabel>Gave</SectionLabel>
        <AmountRow
          label="Amount"
          placeholder="Amount"
          amount={fields.gaveAmount}
          currency={fields.gaveCurrency}
          onAmount={(gaveAmount) => update({ ...fields, gaveAmount })}
          onCurrency={(gaveCurrency) => update({ ...fields, gaveCurrency })}
        />
        <AccountField
          label="From"
          role={FUNDING_ROLES}
          accounts={accounts}
          value={fields.gaveFrom}
          onChange={(gaveFrom) => update({ ...fields, gaveFrom })}
        />

        <SectionLabel>Got</SectionLabel>
        <AmountRow
          label="Amount"
          placeholder="Amount"
          amount={fields.gotAmount}
          currency={fields.gotCurrency}
          onAmount={(gotAmount) => update({ ...fields, gotAmount })}
          onCurrency={(gotCurrency) => update({ ...fields, gotCurrency })}
        />
        <AccountField
          label="Into"
          role={MONEY_ROLES}
          accounts={accounts}
          value={fields.gotInto}
          onChange={(gotInto) => update({ ...fields, gotInto })}
        />

        <ExtraItemsField
          items={fields.extraItems}
          accounts={accounts}
          defaultCurrency={fields.gaveCurrency || defaultCurrency}
          baseCount={2}
          onChange={(extraItems) => update({ ...fields, extraItems })}
        />
      </section>
    </div>
  );
}
