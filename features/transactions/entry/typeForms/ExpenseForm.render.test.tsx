// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLatestPayeeTransaction } from '../actions/getLatestPayeeTransaction';
import { initDraft } from '../draftReducer';
import { ExpenseForm } from './ExpenseForm';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { Transaction } from '@/lib/transactions/model';

vi.mock('../actions/getLatestPayeeTransaction', () => ({
  getLatestPayeeTransaction: vi.fn(),
}));

// What ledger printed for the newest "delivery tip" (see
// latestPayeeTransaction.test.ts for the real run).
const DELIVERY_TIP = Transaction.of('2026/01/08', 'delivery tip', 'none', '', [
  { account: 'Expenses:Restaurant', amount: '200', currency: 'KIRT' },
  { account: 'Assets:Bank:Blubank', amount: '', currency: '' },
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
  await act(async () => comboboxes()[index].click());
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const row = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')][0];
  await act(async () => row.click());
};

const render = () =>
  renderInDom(
    <ExpenseForm
      draft={initDraft({ date: '2026-12-16' }, 'USD')}
      dispatch={() => {}}
      accounts={accounts}
      payees={['delivery tip']}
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
});
