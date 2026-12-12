// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { FUNDING_ROLES, type AccountRole } from '../types/accountRole';
import { AccountField } from './fields';
import { renderInDom } from '@/lib/test-utils/renderInDom';

const accounts = [
  'Assets:Bank',
  'Assets:Bank:Blubank',
  'Assets:Wallet',
  'Equity:Opening',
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
  await act(async () =>
    document.querySelector<HTMLElement>('[role="combobox"]')!.click()
  );
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!.call(input, typed);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const rows = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')];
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

  it('highlights the account holding the typed name over "Use …"', async () => {
    const picker = await typeInto('Paid from', FUNDING_ROLES, 'blubank');
    expect(picker.highlighted).toBe('Assets:Bank:Blubank');
    expect(picker.rows).toEqual([
      'Assets:Bank:Blubank',
      'Use "Assets:blubank"',
    ]);
  });
});
