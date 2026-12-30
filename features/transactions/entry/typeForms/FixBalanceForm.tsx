// features/transactions/entry/typeForms/FixBalanceForm.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { ALL_ROLES } from '../types/accountRole';
import { headerForOtherType } from '../types/adapter';
import { fixBalanceAdapter, type FixBalanceFields } from '../types/fixBalance';
import { DifferenceAccountField } from './DifferenceAccountField';
import { FixBalancePreviewLine } from './FixBalancePreviewLine';
import { HeaderFieldsEditor } from './HeaderFields';
import { AmountRow, SectionLabel, AccountField } from './fields';
import type { TypeFormProps } from './props';

export function FixBalanceForm({
  draft,
  dispatch,
  accounts,
  payees,
  defaultCurrency,
}: TypeFormProps): React.JSX.Element {
  const ctx = useMemo(() => ({ defaultCurrency }), [defaultCurrency]);
  const [fields, setFields] = useState<FixBalanceFields>(
    () =>
      fixBalanceAdapter.detect(draft) ?? {
        ...fixBalanceAdapter.emptyFields(ctx),
        ...headerForOtherType(draft),
      }
  );
  const update = (next: FixBalanceFields) => {
    setFields(next);
    dispatch({
      type: 'replaceAll',
      state: fixBalanceAdapter.compile(next, ctx),
    });
  };

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(240px,1fr)_1.6fr] md:gap-8 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <HeaderFieldsEditor
        header={fields}
        payees={payees}
        onChange={(patch) => update({ ...fields, ...patch })}
      />
      <section className="flex flex-col gap-5 md:border-l md:border-border md:pl-8">
        <SectionLabel>Fix balance</SectionLabel>

        <AccountField
          label="Account"
          role={ALL_ROLES}
          accounts={accounts}
          value={fields.account}
          onChange={(account) => update({ ...fields, account })}
        />

        <AmountRow
          label="Target balance"
          placeholder="Target"
          amount={fields.targetAmount}
          currency={fields.targetCurrency}
          onAmount={(targetAmount) => update({ ...fields, targetAmount })}
          onCurrency={(targetCurrency) => update({ ...fields, targetCurrency })}
        />

        <FixBalancePreviewLine
          account={fields.account}
          targetAmount={fields.targetAmount}
          targetCurrency={fields.targetCurrency}
          date={fields.date}
          editedUid={fields.uid}
        />

        <DifferenceAccountField
          accounts={accounts}
          value={fields.differenceAccount}
          onChange={(differenceAccount) =>
            update({ ...fields, differenceAccount })
          }
        />
      </section>
    </div>
  );
}
