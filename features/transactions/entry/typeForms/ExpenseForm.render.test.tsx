// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLatestPayeeTransaction } from '../actions/getLatestPayeeTransaction';
import { initDraft } from '../draftReducer';
import { ExpenseForm } from './ExpenseForm';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  typeIntoCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
import { Transaction } from '@/lib/transactions/model';
import { screen } from '@testing-library/dom';

vi.mock('../actions/getLatestPayeeTransaction', () => ({
  getLatestPayeeTransaction: vi.fn(),
}));

// What ledger printed for the newest "delivery tip" (see
// latestPayeeTransaction.test.ts for the real run).
const DELIVERY_TIP = Transaction.of('2026/01/08', 'delivery tip', 'none', '', [
  { account: 'Expenses:Restaurant', amount: '200', currency: 'KIRT' },
  { account: 'Assets:Bank:Blubank', amount: '', currency: '' },
]).toData();

// The newest entry of a payee that was income, not an expense.
const SALARY = Transaction.of('2026/01/01', 'delivery tip', 'none', '', [
  { account: 'Assets:Bank:Blubank', amount: '100', currency: 'USD' },
  { account: 'Income:Salary', amount: '', currency: '' },
]).toData();

const accounts = [
  'Assets:Bank:Blubank',
  'Assets:Wallet',
  'Expenses:Restaurant',
];

const comboboxes = () => [
  ...document.querySelectorAll<HTMLElement>('[role="combobox"]'),
];
const shown = () => comboboxes().map((box) => box.textContent);

// Opens the picker at `index`, types `text` and picks the first row.
const pick = async (index: number, text: string) => {
  const [row] = await typeIntoCombobox(comboboxes()[index], text);
  await act(async () => row.click());
};

const typeAmount = (text: string) =>
  typeIntoInput(
    document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!,
    text
  );

const render = (dispatch: () => void = () => {}) =>
  renderInDom(
    <ExpenseForm
      draft={initDraft({ date: '2026-12-16' }, 'USD')}
      dispatch={dispatch}
      accounts={accounts}
      payees={['delivery tip', 'grocer']}
      defaultCurrency="USD"
    />
  );

describe('ExpenseForm, picking a payee', () => {
  beforeEach(() => {
    vi.mocked(getLatestPayeeTransaction).mockReset();
    vi.mocked(getLatestPayeeTransaction).mockResolvedValue(DELIVERY_TIP);
  });

  it('fills Paid from, Spent on and the currency from the payee’s newest entry', async () => {
    await render();
    await pick(0, 'delivery tip');
    expect(getLatestPayeeTransaction).toHaveBeenCalledWith('delivery tip');
    expect(shown()).toEqual([
      'delivery tip',
      'KIRT',
      'Assets:Bank:Blubank',
      'Expenses:Restaurant',
    ]);
    expect(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')
        ?.value
    ).toBe('');
  });

  it('keeps an account typed before the payee', async () => {
    await render();
    await pick(2, 'Assets:Wallet');
    await pick(0, 'delivery tip');
    expect(shown()).toContain('Assets:Wallet');
    expect(shown()).toContain('Expenses:Restaurant');
    expect(shown()).not.toContain('Assets:Bank:Blubank');
  });

  it('fills nothing for a payee the journal does not have', async () => {
    await render();
    await pick(0, 'Corner shop');
    expect(shown()[0]).toBe('Corner shop');
    expect(getLatestPayeeTransaction).not.toHaveBeenCalled();
    expect(shown()).not.toContain('Expenses:Restaurant');
  });

  it('drops an answer for a payee that was since replaced', async () => {
    let answer: (data: typeof DELIVERY_TIP) => void = () => {};
    vi.mocked(getLatestPayeeTransaction)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValueOnce(null);
    await render();
    await pick(0, 'delivery tip');
    await pick(0, 'grocer');
    await act(async () => answer(DELIVERY_TIP));
    expect(shown()[0]).toBe('grocer');
    expect(shown()).not.toContain('Expenses:Restaurant');
    expect(shown()).not.toContain('KIRT');
  });

  it('drops an answer that lands after the form unmounted', async () => {
    let answer: (data: typeof DELIVERY_TIP) => void = () => {};
    vi.mocked(getLatestPayeeTransaction).mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve))
    );
    const dispatch = vi.fn();
    const unmount = await render(dispatch);
    await pick(0, 'delivery tip');
    unmount();
    dispatch.mockClear();
    await act(async () => answer(DELIVERY_TIP));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('fills nothing when the payee’s newest entry is not an expense', async () => {
    vi.mocked(getLatestPayeeTransaction).mockResolvedValue(SALARY);
    await render();
    await pick(0, 'delivery tip');
    expect(getLatestPayeeTransaction).toHaveBeenCalledWith('delivery tip');
    expect(shown()).not.toContain('Assets:Bank:Blubank');
    expect(shown()).not.toContain('Income:Salary');
  });

  it('asks ledger nothing when both accounts and the amount are already set', async () => {
    await render();
    await typeAmount('50');
    await pick(2, 'Assets:Wallet');
    await pick(3, 'Expenses:Restaurant');
    await pick(0, 'delivery tip');
    expect(getLatestPayeeTransaction).not.toHaveBeenCalled();
    expect(shown()).toContain('USD');
  });
});

describe('ExpenseForm, read by a screen reader', () => {
  it('names every picker after its label', async () => {
    await render();
    for (const name of ['Payee', 'Currency', 'Paid from', 'Spent on'])
      expect(screen.getByRole('combobox', { name })).toBeTruthy();
  });
});
