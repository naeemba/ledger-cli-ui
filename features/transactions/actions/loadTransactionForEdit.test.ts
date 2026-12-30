import { describe, expect, it, vi } from 'vitest';
import { loadTransactionForEditAction } from './loadTransactionForEdit';
import { Transaction } from '@/lib/transactions/model';

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user' }),
}));
vi.mock('@/lib/journal', () => ({
  journalService: {
    usesDecimalComma: async () => false,
    findTransaction: async () =>
      Transaction.of('2026-01-02', 'Lunch', 'none', '', [
        { account: 'Expenses:Food', amount: '5', currency: 'AUD' },
        { account: 'Assets:Bank', amount: '', currency: '' },
      ]),
  },
}));
vi.mock('@/lib/settings', () => ({
  getAvailableCurrencies: async () => ({ currencies: ['AU$'], base: 'AU$' }),
  getCommodityAliasMap: async () => new Map([['AUD', 'AU$']]),
}));
vi.mock('@/lib/transactions/suggestions', () => ({
  getAccountSuggestions: async () => [],
  getPayeeSuggestions: async () => [],
}));

describe('loadTransactionForEditAction', () => {
  it('loads an aliased posting under its commodity', async () => {
    const result = await loadTransactionForEditAction('uid');
    if (!result.ok) throw new Error('not loaded');
    expect(result.draft.postings.map((posting) => posting.currency)).toEqual([
      'AU$',
      'AU$',
    ]);
  });
});
