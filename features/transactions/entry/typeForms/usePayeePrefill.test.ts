import { describe, expect, it } from 'vitest';
import { expenseAdapter, type ExpenseFields } from '../types/expense';
import { fillEmptyFields } from './usePayeePrefill';

const empty = expenseAdapter.emptyFields({ defaultCurrency: 'USD' });
const earlier: ExpenseFields = {
  ...empty,
  payee: 'delivery tip',
  amount: '200',
  currency: 'KIRT',
  paidFrom: 'Assets:Bank:Blubank',
  spentOn: 'Expenses:Restaurant',
};
const fill = (current: ExpenseFields) =>
  fillEmptyFields(current, earlier, ['paidFrom', 'spentOn'], 'USD');

describe('fillEmptyFields', () => {
  it('fills the empty accounts and a currency still at the default, never the amount', () => {
    expect(fill({ ...empty, payee: 'delivery tip' })).toEqual({
      ...empty,
      payee: 'delivery tip',
      currency: 'KIRT',
      paidFrom: 'Assets:Bank:Blubank',
      spentOn: 'Expenses:Restaurant',
    });
  });

  it('keeps an account and a currency the user already set', () => {
    const typed = {
      ...empty,
      amount: '7',
      currency: 'EUR',
      paidFrom: 'Assets:Wallet',
    };
    expect(fill(typed)).toEqual({
      ...typed,
      spentOn: 'Expenses:Restaurant',
    });
  });

  it('keeps a default currency that belongs to a typed amount', () => {
    const typed = { ...empty, amount: '50', currency: 'USD' };
    expect(fill(typed).currency).toBe('USD');
  });
});
