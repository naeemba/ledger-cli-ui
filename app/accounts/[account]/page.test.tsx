import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Account from './page';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

// An account with a sub-account too small to show at BTC's decimals.
const JOURNAL = `${TINY_HOLDING_JOURNAL}
2026/07/04 Bank opening
    Assets:Bank               BTC 0.91
    Assets:Bank:Dust          USDT 0.00315853
    Equity:Opening

2026/07/05 Salary
    Assets:Wallet             BTC 3.00
    Income:Salary

2026/07/06 Tax withheld
    Expenses:Income Tax       USDT 0.003
    Equity:Opening
`;

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(JOURNAL, (ledger) => ledger(args)),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'BTC' }));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user', name: 'Owner' }),
}));
vi.mock('@/lib/savedViews', () => ({
  savedViewService: { listNames: async () => [] },
}));
vi.mock('@/features/savedViews/SaveViewButton', () => ({
  default: () => null,
}));

it('shows a balance whose converted total rounds to zero, above its entries (ledger 3.4.1)', async () => {
  const params = Promise.resolve({
    account: encodeURIComponent('Assets:Tangem Second'),
  });
  const html = renderToStaticMarkup(await Account({ params }));
  expect(html).toContain('Opening balances');
  expect(html).toContain('USDT\u00a00.00315853');
  expect(html).toContain('BTC\u00a00.00000003');
});

it('shows one balance for an account with a small sub-account (ledger 3.4.1)', async () => {
  const params = Promise.resolve({
    account: encodeURIComponent('Assets:Bank'),
  });
  const html = renderToStaticMarkup(await Account({ params }));
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  // The header's whole text, up to the first entry below it.
  expect(text.split(' Bank opening')[0]).toBe(
    ' Account Assets:Bank Balance BTC 0.91'
  );
});

it('leaves out an account in another section whose name contains this one (ledger 3.4.1)', async () => {
  const params = Promise.resolve({ account: 'Income' });
  const html = renderToStaticMarkup(await Account({ params }));
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  expect(text.split(' Salary')[0]).toBe(' Account Income Balance BTC (3.00)');
  expect(text).not.toContain('Tax withheld');
});
