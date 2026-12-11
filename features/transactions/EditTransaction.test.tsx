import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import EditTransaction from './EditTransaction';
import { Transaction } from '@/lib/transactions/model';

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user' }),
}));
vi.mock('@/lib/journal', () => ({
  journalService: {
    findTransaction: async () =>
      Transaction.of('2026-01-02', 'Lunch', 'none', '', [
        { account: 'Expenses:Food', amount: '5', currency: 'KIRT' },
        { account: 'Assets:Bank', amount: '', currency: '' },
        { account: 'Expenses:Fees', amount: '1', currency: 'AUD' },
      ]),
  },
}));
vi.mock('@/lib/settings', () => ({
  getAvailableCurrencies: async () => ({
    currencies: ['USD', 'KIRT', 'AU$'],
    base: 'USD',
  }),
  getCommodityAliasMap: async () => new Map([['AUD', 'AU$']]),
  getEntryTabOrder: async () => [],
}));
// The journal's `default` commodity, as #195 reads it for a new transaction.
vi.mock('./getEntryCurrency', () => ({
  getEntryCurrency: async () => 'KIRT',
}));
vi.mock('@/lib/transactions/suggestions', () => ({
  getAccountSuggestions: async () => [],
  getPayeeSuggestions: async () => [],
}));
vi.mock('./actions', () => ({ updateTransactionAction: vi.fn() }));
vi.mock('./entry/actions/getAccountBalance', () => ({
  getAccountBalance: vi.fn(),
}));
vi.mock('./entry/TransactionEntry', () => ({
  default: ({
    defaultCurrency,
    initialDraft,
  }: {
    defaultCurrency: string;
    initialDraft: { postings: { currency: string }[] };
  }) => (
    <output>
      {defaultCurrency}|{initialDraft.postings.map((p) => p.currency).join(',')}
    </output>
  ),
}));

describe('EditTransaction', () => {
  it('hands the journal default to the entry form as its fallback commodity', async () => {
    const html = renderToStaticMarkup(await EditTransaction({ uid: 'uid' }));
    expect(html).toMatch(/<output>KIRT\|/);
  });

  // Bare amounts keep the base currency; only the added-posting fallback moved.
  it('stamps a bare posting with the base currency, not the journal default', async () => {
    const html = renderToStaticMarkup(await EditTransaction({ uid: 'uid' }));
    expect(html).toMatch(/\|KIRT,USD,/);
  });

  it('loads an aliased posting under its commodity', async () => {
    const html = renderToStaticMarkup(await EditTransaction({ uid: 'uid' }));
    expect(html).toMatch(/,AU\$<\/output>/);
  });
});
