import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, it, expect, vi } from 'vitest';
import { FUNDING_ROLES } from '../types/accountRole';
import {
  Field,
  SectionLabel,
  AccountField,
  optionsForRoles,
  placeholderForRole,
} from './fields';
import { freeTextOption } from '@/components/Combobox/freeTextOption';
import type { AccountRole } from '@/features/transactions/entry/types/accountRole';

// The real Combobox, with the props of the last one rendered kept: its
// "Use …" row only exists once the popup is open and typed into.
const { combobox } = vi.hoisted(() => ({
  combobox: {
    freeTextValue: undefined as ((typed: string) => string) | undefined,
  },
}));
vi.mock('@/components/Combobox', async (importOriginal) => {
  const { default: Combobox } =
    await importOriginal<typeof import('@/components/Combobox')>();
  return {
    default: (props: React.ComponentProps<typeof Combobox>) => {
      combobox.freeTextValue = props.freeTextValue;
      return <Combobox {...props} />;
    },
  };
});

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('fields primitives', () => {
  it('Field renders label and error', () => {
    const out = html(
      <Field label="Paid from" htmlFor="paid-from" error="Required">
        <input id="paid-from" />
      </Field>
    );
    expect(out).toContain('Paid from');
    expect(out).toContain('Required');
  });

  it('SectionLabel renders its text', () => {
    expect(html(<SectionLabel>Details</SectionLabel>)).toContain('Details');
  });

  it('optionsForRoles filters accounts by a single role', () => {
    expect(
      optionsForRoles(['Expenses:Food', 'Assets:Checking'], 'expense')
    ).toEqual(['Expenses:Food']);
  });

  it('optionsForRoles unions across an array of roles and dedupes', () => {
    expect(
      optionsForRoles(
        ['Assets:Checking', 'Liabilities:Card', 'Expenses:Food'],
        ['asset', 'liability']
      )
    ).toEqual(['Assets:Checking', 'Liabilities:Card']);
  });

  it('AccountField renders its label', () => {
    const out = html(
      <AccountField
        label="Spent on"
        role="expense"
        accounts={['Expenses:Food']}
        value=""
        onChange={() => {}}
      />
    );
    // Clicking the label focuses the picker only while the two ids match.
    const labelFor = out.match(/<label[^>]*\sfor="([^"]+)"/)?.[1];
    expect(labelFor).toBeTruthy();
    expect(out).toContain(`id="${labelFor}"`);
    expect(out).toContain('Spent on');
  });

  it('placeholderForRole derives a role-appropriate example', () => {
    expect(placeholderForRole('asset')).toBe('Account, e.g. Checking');
    expect(placeholderForRole('income')).toBe('Account, e.g. Salary');
    expect(placeholderForRole('expense')).toBe('Account, e.g. Food');
    expect(placeholderForRole('liability')).toBe('Account, e.g. CreditCard');
    expect(placeholderForRole('equity')).toBe('Account, e.g. Opening Balances');
    // A field offering more roles than it creates in shows the one it
    // creates in.
    expect(placeholderForRole(['expense', 'income'], 'expense')).toBe(
      'Account, e.g. Food'
    );
    // No role to create under, so the name is kept as typed.
    expect(placeholderForRole('unknown')).toBe('Account, e.g. Assets:Checking');
    // A field that cannot tell what a new name is keeps it as typed, so its
    // example shows the whole account.
    expect(placeholderForRole(['asset', 'expense'])).toBe(
      'Account, e.g. Assets:Checking'
    );
  });

  it('placeholderForRole uses the first (primary) role for multi-role fields', () => {
    expect(placeholderForRole(['asset', 'liability'])).toBe(
      'Account, e.g. Checking'
    );
  });

  it('AccountField uses the role-derived placeholder when none is passed', () => {
    const out = html(
      <AccountField
        label="Paid from"
        role={['asset', 'liability']}
        accounts={[]}
        value=""
        onChange={() => {}}
      />
    );
    expect(out).toContain('Account, e.g. Checking');
    expect(out).not.toContain('e.g. Food');
  });

  it('AccountField creates a typed name under its primary role', () => {
    html(
      <AccountField
        label="Paid from"
        role={['asset', 'liability']}
        accounts={['Assets:Bank']}
        value=""
        onChange={() => {}}
      />
    );
    expect(combobox.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
  });

  it('AccountField still creates a typed name as an asset when it also offers equity', () => {
    html(
      <AccountField
        label="From"
        role={FUNDING_ROLES}
        accounts={['Assets:Bank', 'Equity:Samin']}
        value=""
        onChange={() => {}}
      />
    );
    expect(combobox.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
    expect(combobox.freeTextValue?.('equity:samin')).toBe('Equity:Samin');
  });

  it('AccountField keeps a typed name as is when its roles mix money and spending', () => {
    html(
      <AccountField
        label="Received into or spent on"
        role={['asset', 'liability', 'expense']}
        accounts={['Assets:Bank', 'Expenses:Groceries']}
        value=""
        onChange={() => {}}
      />
    );
    expect(combobox.freeTextValue?.('Dinner')).toBe('Dinner');
    expect(combobox.freeTextValue?.('groceries')).toBe('groceries');
    expect(combobox.freeTextValue?.('Expenses:Dinner')).toBe('Expenses:Dinner');
  });

  describe('over the accounts of a real journal, one of them nested', () => {
    // SEVERAL_COMMODITIES_JOURNAL's accounts, with the nested bank account
    // that "Blubank" was typed against live.
    const accounts = [
      'Assets:Bank',
      'Assets:Bank:Blubank',
      'Assets:Wallet',
      'Equity:Opening',
      'Expenses:Food',
    ];
    const role: AccountRole[] = ['asset', 'liability'];
    const options = optionsForRoles(accounts, role);
    beforeAll(() => {
      html(
        <AccountField
          label="Paid from"
          role={role}
          accounts={accounts}
          value=""
          onChange={() => {}}
        />
      );
    });
    const offered = (typed: string) =>
      freeTextOption(typed, options, combobox.freeTextValue!);

    it('still offers a new account for a leaf name an account ends in, prefixed', () => {
      expect(offered('Blubank')).toBe('Assets:Blubank');
    });

    it('still creates a brand-new name through "Use …"', () => {
      expect(offered('Brokerage')).toBe('Assets:Brokerage');
    });
  });
});
