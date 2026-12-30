'use client';

import React from 'react';
import { decimalsRefusal } from './AmountInput.util';
import type { DraftState } from './entry/draftReducer';
import { optionsForRoles } from './entry/typeForms/fields';
import { MONEY_ROLES } from './entry/types/accountRole';
import type {
  HeaderFields,
  TransactionTypeAdapter,
  TypeContext,
} from './entry/types/adapter';
import type { TransferFields } from './entry/types/transfer';

export type QuickEntryContext = { accounts: string[]; defaultCurrency: string };

export type FieldsProps<F> = {
  fields: F;
  update: (patch: Partial<F>) => void;
} & QuickEntryContext;

/**
 * A single quick-entry form: how to seed it, validate it, name it, render its
 * handful of inputs, and compile it to a ledger draft. `compile` delegates to a
 * shared type adapter, so this file never does accounting math — it only builds
 * the simple fields and hands them off.
 */
export type QuickEntrySpec<F extends HeaderFields> = {
  kind: string;
  label: string;
  icon: string;
  compile: (fields: F, ctx: TypeContext) => DraftState;
  makeEmpty: (ctx: QuickEntryContext) => F;
  validate: (fields: F) => string | null;
  // Fallback payee when the user leaves it blank (the journal requires one).
  resolvePayee?: (fields: F) => string;
  Fields: (props: FieldsProps<F>) => React.JSX.Element;
};

/** The payee a quick entry saves: the typed one, else the spec's fallback,
 * else its label (the journal requires one). */
export const resolvedPayee = <F extends HeaderFields>(
  spec: QuickEntrySpec<F>,
  fields: F
): string => fields.payee.trim() || spec.resolvePayee?.(fields) || spec.label;

// Every amount a quick entry's fields hold, its split rows' included.
const typedAmounts = (fields: object): string[] =>
  Object.entries(fields).flatMap(([name, value]) =>
    Array.isArray(value)
      ? name === 'extraItems'
        ? value.flatMap(typedAmounts)
        : []
      : typeof value === 'string' && /amount$/i.test(name)
        ? [value]
        : []
  );

/** Why these fields cannot be saved, or null. The decimals first: the spec
 * reads `12,50` as no number and would ask for an amount already typed. */
export const quickEntryRefusal = <F extends HeaderFields>(
  spec: QuickEntrySpec<F>,
  fields: F,
  usesDecimalComma: boolean
): string | null =>
  typedAmounts(fields)
    .map((amount) => decimalsRefusal(amount, usesDecimalComma))
    .find(Boolean) ?? spec.validate(fields);

export const todayLocal = () => new Date().toLocaleDateString('en-CA');
export const leafOf = (account: string) =>
  account.split(':').pop()?.trim() ?? '';
export { MONEY_ROLES };
export const firstMoneyAccount = (accounts: string[]) =>
  optionsForRoles(accounts, MONEY_ROLES)[0] ?? '';
export const isPositive = (raw: string) => Number(raw) > 0;
export const isNumber = (raw: string) =>
  raw.trim() !== '' && !Number.isNaN(Number(raw));

// A person name becomes a single account segment: colons would fake a
// sub-hierarchy and doubled spaces are rejected by the account schema.
export const cleanPerson = (raw: string) =>
  raw.replace(/:/g, ' ').replace(/\s+/g, ' ').trim();

// Existing people, parsed from the receivable/payable account leaves, so the
// same person reuses the same account instead of spawning a near-duplicate.
export const knownPeople = (accounts: string[]): string[] => {
  const people = new Set<string>();
  for (const account of accounts) {
    const match = account.match(
      /^(?:Assets:Receivable|Liabilities:Payable):([^:]+)$/
    );
    if (match) people.add(match[1]);
  }
  return [...people];
};

// Every quick entry starts with a blank description so the "(optional)" field
// is consistently empty across types; when left blank, save() derives the payee
// from resolvePayee/label. Adapters otherwise seed a non-empty default payee.
export const seed = <F extends HeaderFields>(
  adapter: TransactionTypeAdapter<F>,
  ctx: TypeContext
): F => ({ ...adapter.emptyFields(ctx), payee: '', date: todayLocal() });

// A two-account entry (debt, settle-up) is mechanically a transfer: the header
// and amount carry over unchanged and only the account pair differs.
export const asTransfer = (
  fields: HeaderFields & { amount: string; currency: string },
  [to, from]: [to: string, from: string]
): TransferFields => ({
  date: fields.date,
  payee: fields.payee,
  status: fields.status,
  note: fields.note,
  uid: fields.uid,
  amount: fields.amount,
  currency: fields.currency,
  from,
  to,
  extraItems: [],
});
