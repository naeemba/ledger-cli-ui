'use client';

import React, { useId, useTransition } from 'react';
import AmountInput from '../../AmountInput';
import DecimalsHint from '../../DecimalsHint';
import type { DraftStatus } from '../draftReducer';
import {
  accountsForRole,
  accountUnderRole,
  isFundingRole,
  type AccountRole,
} from '../types/accountRole';
import { newAccountLabel } from '../types/newAccountLabel';
import Combobox from '@/components/Combobox';
import CommodityCombobox from '@/components/CommodityCombobox';
import { Label, labelText } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { upsertMappingAction } from '@/features/currencies/actions';

export const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:text-[0.7rem]">
    {children}
  </div>
);

export const Field = ({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {error && <span className="text-xs text-destructive">{error}</span>}
  </div>
);

export const optionsForRoles = (
  accounts: string[],
  roleOrRoles: AccountRole | AccountRole[]
): string[] => {
  const roles = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];
  const seen = new Set<string>();
  for (const role of roles)
    for (const account of accountsForRole(accounts, role)) seen.add(account);
  return [...seen];
};

const ROLE_EXAMPLE: Record<AccountRole, string> = {
  asset: 'Assets:Checking',
  liability: 'Liabilities:CreditCard',
  income: 'Income:Salary',
  expense: 'Expenses:Food',
  equity: 'Equity:Opening Balances',
  unknown: 'Assets:Checking',
};

const primaryRole = (role: AccountRole | AccountRole[]): AccountRole =>
  (Array.isArray(role) ? role[0] : role) ?? 'unknown';

/**
 * The role a name typed into the field is created under. A field mixing money
 * with categories ("Received into or spent on") cannot tell whether `Dinner` is
 * an account or a spending category, so it keeps the name as typed rather than
 * turn a category into an asset.
 */
export const newAccountRole = (
  role: AccountRole | AccountRole[]
): AccountRole => {
  const roles = Array.isArray(role) ? role : [role];
  return roles.length > 1 && !roles.every(isFundingRole)
    ? 'unknown'
    : primaryRole(role);
};

/**
 * Builds a placeholder whose example matches the account role of the field, so
 * an asset picker doesn't suggest "Food". The example is a bare name where
 * the picker puts a new one under the field's role, so the root is never
 * typed, and the full account where it cannot tell the role and keeps the
 * name as typed. For multi-role fields the first role wins (it's the primary
 * one — e.g. "asset" for "Paid from").
 */
export const placeholderForRole = (
  role: AccountRole | AccountRole[],
  createUnder?: AccountRole
): string => {
  // The role a new name goes under is the one the example is of.
  const created = createUnder ?? newAccountRole(role);
  const example = ROLE_EXAMPLE[createUnder ?? primaryRole(role)];
  const shown =
    created === 'unknown' ? example : example.slice(example.indexOf(':') + 1);
  return `Account, e.g. ${shown}`;
};

type AccountPickerProps = {
  /** Ties the picker to a `<label htmlFor>`. */
  'id'?: string;
  /** Names the picker where no visible label does. */
  'aria-label'?: string;
  'role': AccountRole | AccountRole[];
  /**
   * The role a typed name is created under, when the field offers more roles
   * than it creates in: a recurring entry lists income accounts, but a bare
   * name typed there is still an expense.
   */
  'createUnder'?: AccountRole;
  'accounts': string[];
  'value': string;
  'onChange': (value: string) => void;
  'placeholder'?: string;
};

/** The account picker on its own, for a form that lays out its own label. */
export const AccountCombobox = ({
  id,
  'aria-label': ariaLabel,
  role,
  createUnder,
  accounts,
  value,
  onChange,
  placeholder,
}: AccountPickerProps) => (
  <Combobox
    id={id}
    aria-label={ariaLabel}
    value={value}
    onChange={onChange}
    options={optionsForRoles(accounts, role)}
    // Every account, not only the offered ones: one left out still exists.
    freeTextLabel={newAccountLabel(accounts)}
    // The row spells out the account a new name becomes before it is picked.
    freeTextValue={(typed) =>
      accountUnderRole(typed, createUnder ?? newAccountRole(role), accounts)
    }
    placeholder={placeholder ?? placeholderForRole(role, createUnder)}
  />
);

export const AccountField = ({
  label,
  error,
  ...picker
}: Omit<AccountPickerProps, 'id'> & { label: string; error?: string }) => {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} error={error}>
      <AccountCombobox {...picker} id={id} />
    </Field>
  );
};

/**
 * Inline currency picker used alongside an amount input. Searches the commodity
 * provider and persists a mapping when the user picks a suggestion for the first
 * time. Free-typed tickers are accepted without persisting a mapping (the
 * classifier covers them at fetch time).
 */
export const CurrencyCombobox = ({
  id,
  value,
  onChange,
  className,
}: {
  /** Ties the picker to a `<label htmlFor>`. */
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) => {
  const [, startPersist] = useTransition();
  return (
    <CommodityCombobox
      id={id}
      // Most forms set it beside an amount with no label of its own; where
      // one is shown it reads "Currency" too.
      aria-label="Currency"
      value={value}
      placeholder="Currency"
      triggerClassName={className}
      onSelect={(suggestion) => {
        onChange(suggestion.symbol);
        startPersist(
          () =>
            void upsertMappingAction({
              symbol: suggestion.symbol,
              kind: suggestion.kind,
              providerId: suggestion.providerId,
            })
        );
      }}
      onFreeText={(raw) => onChange(raw.toUpperCase())}
    />
  );
};

/** An amount input paired with its currency picker — the row every money form
 * opens with. */
export const AmountRow = ({
  label,
  amount,
  currency,
  onAmount,
  onCurrency,
  placeholder = '0.00',
  hint,
}: {
  label: string;
  amount: string;
  currency: string;
  onAmount: (value: string) => void;
  onCurrency: (value: string) => void;
  placeholder?: string;
  /** Shown under the amount, and read out with it. */
  hint?: string;
}) => {
  const id = useId();
  const hintId = useId();
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex flex-wrap gap-2">
        <AmountInput
          id={id}
          aria-describedby={hint ? hintId : undefined}
          value={amount}
          onChange={onAmount}
          placeholder={placeholder}
          className="flex-1 text-right tabular-nums"
        />
        <CurrencyCombobox
          value={currency}
          onChange={onCurrency}
          className="w-24"
        />
      </div>
      {hint && (
        <span
          id={hintId}
          role="status"
          className="text-xs text-muted-foreground"
        >
          {hint}
        </span>
      )}
      <DecimalsHint amount={amount} currency={currency} />
    </Field>
  );
};

/** One-of-N picker: mutually exclusive options whose pressed state a screen
 * reader can announce. Every entry form that offers a choice (status, debt
 * direction) renders it through here. */
export const ChoiceToggle = <C extends string>({
  label,
  'aria-label': ariaLabel,
  value,
  onChange,
  options,
  size,
}: {
  value: C;
  onChange: (choice: C) => void;
  options: { value: C; label: string }[];
  size?: React.ComponentProps<typeof ToggleGroup>['size'];
} & (
  | {
      /** Shown above the choices, and names the group. */ 'label': string;
      'aria-label'?: never;
    }
  | {
      'label'?: never;
      /** Names the group where no label shows. */ 'aria-label': string;
    }
)) => {
  const labelId = useId();
  const group = (
    <ToggleGroup
      aria-labelledby={label ? labelId : undefined}
      aria-label={ariaLabel}
      value={[value]}
      onValueChange={(values) => {
        if (values.length > 0) onChange(values[0] as C);
      }}
      spacing={0}
      variant="outline"
      size={size}
      className="w-full"
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="flex-1"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
  if (!label) return group;
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className={labelText}>
        {label}
      </span>
      {group}
    </div>
  );
};

/** The journal's three transaction states, worded as the form shows them. */
export const STATUS_OPTIONS: { value: DraftStatus; label: string }[] = [
  { value: 'none', label: 'Unmarked' },
  { value: 'pending', label: 'Pending (!)' },
  { value: 'cleared', label: 'Cleared (*)' },
];
