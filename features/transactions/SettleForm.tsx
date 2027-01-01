'use client';

import React, { useRef, useState } from 'react';
import {
  AccountField,
  AmountRow,
  ChoiceToggle,
  Field,
} from './entry/typeForms/fields';
import { FUNDING_ROLES } from './entry/types/accountRole';
import type { HeaderFields } from './entry/types/adapter';
import {
  type FieldsProps,
  MONEY_ROLES,
  cleanPerson,
  isPositive,
  knownPeople,
} from './quickEntryKit';
import Combobox from '@/components/Combobox';
import { personBalancesAction } from '@/features/debts/actions/personBalances';
import type { OpenBalance } from '@/features/debts/parse';
import { parseQuantity } from '@/lib/balance/parse';

// A debt lives in one currency, but the repayment may move another (an AUD debt
// paid back in USDT). Then `amount`/`currency` is how much of the debt it
// clears and `paidAmount`/`paidCurrency` is what actually moved; there is no
// rate field — the two totals are what the people agreed that day.
type SettleDirection = 'they-paid-you' | 'you-paid-them';

export type SettleFields = HeaderFields & {
  direction: SettleDirection;
  person: string;
  amount: string;
  currency: string;
  paidAmount: string;
  paidCurrency: string;
  cashAccount: string;
};

// The fields picking a person can fill in.
type DebtSide = Pick<SettleFields, 'direction' | 'amount' | 'currency'>;

export const debtDefaults = (defaultCurrency: string): DebtSide => ({
  direction: 'they-paid-you',
  amount: '',
  currency: defaultCurrency,
});

const balanceHint = (person: string, balances: OpenBalance[]): string =>
  balances
    .map(({ amount, direction }) =>
      direction === 'owes-you'
        ? `${person} owes you ${amount}`
        : `You owe ${person} ${amount}`
    )
    .join(', ');

export const SettleForm = ({
  fields,
  update,
  accounts,
  defaultCurrency,
}: FieldsProps<SettleFields>) => {
  const theyPaid = fields.direction === 'they-paid-you';
  const people = knownPeople(accounts);
  const latestPerson = useRef('');
  const [hint, setHint] = useState('');
  // What the user set by hand, which outlives a suggestion.
  const chosen = useRef<Partial<DebtSide>>({});
  const choose = (patch: Partial<DebtSide>) => {
    chosen.current = { ...chosen.current, ...patch };
    update(patch);
  };
  // Suggests settling the whole open balance, in the direction that clears it:
  // the same amount the other way round would double the debt. Several
  // currencies is ambiguous, so the pick stays the user's. An amount the user
  // typed means what it says in the currency beside it, so it is left alone.
  const amountTyped = () => Boolean(chosen.current.amount?.trim());
  const choosePerson = (person: string) => {
    // A suggestion belongs to the person it was read for, so all of it goes.
    update(
      amountTyped()
        ? { person }
        : { person, ...debtDefaults(defaultCurrency), ...chosen.current }
    );
    setHint('');
    const name = cleanPerson(person);
    latestPerson.current = name;
    if (!people.includes(name)) return;
    void personBalancesAction(name).then((balances) => {
      if (latestPerson.current !== name) return;
      // A balance too small to show at its commodity's precision reads 0.
      const open = balances.filter(
        ({ magnitude }) => parseQuantity(magnitude) > 0
      );
      setHint(balanceHint(name, open));
      if (amountTyped() || open.length !== 1) return;
      const [{ commodity, magnitude, direction }] = open;
      // `12,5`, from a --decimal-comma journal, is an amount this form refuses.
      if (!isPositive(magnitude)) return;
      update({
        amount: magnitude,
        currency: commodity,
        direction: direction === 'owes-you' ? 'they-paid-you' : 'you-paid-them',
      });
    });
  };
  return (
    <>
      <ChoiceToggle
        aria-label="Who paid whom"
        value={fields.direction}
        onChange={(direction) => choose({ direction })}
        options={[
          { value: 'they-paid-you', label: 'They paid you back' },
          { value: 'you-paid-them', label: 'You paid them back' },
        ]}
      />

      <Field label="Name" htmlFor="settle-person">
        <Combobox
          id="settle-person"
          value={fields.person}
          onChange={choosePerson}
          options={people}
          placeholder="e.g. Alex"
        />
      </Field>

      <AmountRow
        label="Amount of the debt"
        amount={fields.amount}
        currency={fields.currency || defaultCurrency}
        onAmount={(amount) => choose({ amount })}
        onCurrency={(currency) => choose({ currency })}
        hint={hint}
      />

      <AmountRow
        label={
          theyPaid
            ? 'Received in another currency (optional)'
            : 'Paid in another currency (optional)'
        }
        amount={fields.paidAmount}
        currency={fields.paidCurrency}
        onAmount={(paidAmount) => update({ paidAmount })}
        onCurrency={(paidCurrency) => update({ paidCurrency })}
      />

      <AccountField
        label={theyPaid ? 'Received into' : 'Paid from'}
        role={theyPaid ? MONEY_ROLES : FUNDING_ROLES}
        accounts={accounts}
        value={fields.cashAccount}
        onChange={(cashAccount) => update({ cashAccount })}
      />
    </>
  );
};
