// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import {
  ALL_ROLES,
  FUNDING_ROLES,
  type AccountRole,
} from '../types/accountRole';
import { AccountField, AmountRow } from './fields';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  openCombobox,
  typeIntoCombobox,
} from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

// Opening the currency picker searches at once.
vi.mock('@/features/currencies/actions', () => ({
  loadCommodityContextAction: vi.fn(),
  searchCommoditiesAction: vi.fn().mockResolvedValue([]),
  upsertMappingAction: vi.fn(),
}));

const accounts = [
  'Assets:Bank',
  'Assets:Bank:Blubank',
  'Assets:Wallet',
  // Under no known root, so no picker lists it.
  'Dinner',
  'Equity:Opening',
  'Expenses:Dinner',
  'Expenses:Food',
  'Expenses:Restaurant',
];

const typeInto = async (
  label: string,
  role: AccountRole | AccountRole[],
  typed: string
) => {
  await renderInDom(
    <AccountField
      label={label}
      role={role}
      accounts={accounts}
      value=""
      onChange={() => {}}
    />
  );
  const rows = await typeIntoCombobox(
    document.querySelector<HTMLElement>('[role="combobox"]')!,
    typed
  );
  return {
    rows: rows.map((row) => row.textContent),
    highlighted: rows.find((row) => row.dataset.selected === 'true')
      ?.textContent,
  };
};

// The real picker, opened and typed into: what Enter would pick is the row
// cmdk highlights.
describe('AccountField, typed into', () => {
  it('highlights "Use …" for a new name above an account matching scattered letters', async () => {
    const picker = await typeInto('Category', 'expense', 'Rent');
    expect(picker.highlighted).toBe('Use "Expenses:Rent"');
    expect(picker.rows).toEqual(['Use "Expenses:Rent"', 'Expenses:Restaurant']);
  });

  it('lists an account ending in the typed name first, and labels the other a new account', async () => {
    const picker = await typeInto('Paid from', FUNDING_ROLES, 'blubank');
    expect(picker.highlighted).toBe('Assets:Bank:Blubank');
    expect(picker.rows).toEqual([
      'Assets:Bank:Blubank',
      'Assets:blubank (new account)',
    ]);
  });

  it('keeps "Use …" when the typed text is only part of an account name', async () => {
    const picker = await typeInto('Paid from', FUNDING_ROLES, 'Blu');
    expect(picker.highlighted).toBe('Assets:Bank:Blubank');
    expect(picker.rows).toEqual(['Assets:Bank:Blubank', 'Use "Assets:Blu"']);
  });

  it('does not call an existing account the picker leaves out a new one', async () => {
    const picker = await typeInto('Spent on', ALL_ROLES, 'dinner');
    expect(picker.rows).toEqual(['Expenses:Dinner', 'Use "Dinner"']);
  });
});

describe('AmountRow, read by a screen reader', () => {
  it('names the amount after the row label', async () => {
    await renderInDom(
      <AmountRow
        label="Amount spent"
        amount=""
        currency="USD"
        onAmount={() => {}}
        onCurrency={() => {}}
      />
    );
    expect(screen.getByRole('textbox', { name: 'Amount spent' })).toBeTruthy();
  });
});

describe('an open picker, read by a screen reader', () => {
  const open = (name: string) =>
    openCombobox(screen.getByRole('combobox', { name }));

  it('names the account dialog and its search box after the field label', async () => {
    await renderInDom(
      <AccountField
        label="Received into"
        role="asset"
        accounts={accounts}
        value=""
        onChange={() => {}}
      />
    );
    await open('Received into');
    expect(
      screen.getByRole('combobox', { name: 'Search Received into' })
    ).toBeTruthy();
    expect(
      screen.getByRole('dialog', { name: 'Search Received into' })
    ).toBeTruthy();
  });

  it('names the currency dialog and its search box after the picker', async () => {
    await renderInDom(
      <AmountRow
        label="Amount spent"
        amount=""
        currency="USD"
        onAmount={() => {}}
        onCurrency={() => {}}
      />
    );
    await open('Currency');
    expect(
      screen.getByRole('combobox', { name: 'Search Currency' })
    ).toBeTruthy();
    expect(
      screen.getByRole('dialog', { name: 'Search Currency' })
    ).toBeTruthy();
  });
});
