'use client';

import { useEffect, useRef } from 'react';
import { getLatestPayeeTransaction } from '../actions/getLatestPayeeTransaction';
import type { HeaderFields, TransactionTypeAdapter } from '../types/adapter';
import { Transaction } from '@/lib/transactions/model';

type PrefillableFields = HeaderFields & { currency: string };

/**
 * `current` with each of `keys` that is still empty taken from `earlier`, and
 * the currency too while it still holds the default.
 */
// ponytail: a currency the user picked back to the default reads as untouched
// and is filled; track a touched flag if that ever surprises someone.
export const fillEmptyFields = <F extends PrefillableFields>(
  current: F,
  earlier: F,
  keys: readonly (keyof F)[],
  defaultCurrency: string
): F => {
  const next = { ...current };
  for (const key of keys) if (!current[key]) next[key] = earlier[key];
  if (current.currency === defaultCurrency) next.currency = earlier.currency;
  return next;
};

/**
 * The header change handler for a type form: applies the patch, and when the
 * payee becomes one already in the journal, fills the empty `keys` and the
 * currency from that payee's newest transaction, read through the form's own
 * adapter. A newest transaction of another shape fills nothing.
 */
export const usePayeePrefill = <F extends PrefillableFields>(
  adapter: TransactionTypeAdapter<F>,
  keys: readonly (keyof F)[],
  {
    fields,
    update,
    payees,
    defaultCurrency,
  }: {
    fields: F;
    update: (next: F) => void;
    payees: string[];
    defaultCurrency: string;
  }
): ((patch: Partial<HeaderFields>) => void) => {
  // The answer comes back after more edits; it fills what they left empty.
  const latest = useRef(fields);
  useEffect(() => {
    latest.current = fields;
  });

  return (patch) => {
    update({ ...fields, ...patch });
    const payee = patch.payee;
    const nothingToFill =
      keys.every((key) => fields[key]) && fields.currency !== defaultCurrency;
    if (payee === undefined || nothingToFill || !payees.includes(payee)) return;
    getLatestPayeeTransaction(payee)
      .then((data) => {
        const earlier = data && adapter.detect(Transaction.from(data));
        if (!earlier || latest.current.payee !== payee) return;
        update(fillEmptyFields(latest.current, earlier, keys, defaultCurrency));
      })
      .catch(() => {});
  };
};
